"""Inference shortcuts for the pinned Gentle C3 model. Never rewrite its checkpoints."""
import os

import torch
from torch.nn import Linear, functional as F


def _metal_projection(layer):
    # Store only these large matrices in FP16. A full FP16/BF16 acoustic
    # model changed the voice in our N10 comparison. Residuals, attention,
    # position/time conditioning, the solver and the vocoder stay FP32.
    layer.to(device="mps", dtype=torch.float16)
    def project(x):
        return F.linear(x.half(), layer.weight, layer.bias).float()
    layer.forward = project


def configure(voice):
    mode = os.getenv("FISH_VOICE_DEVICE", "auto").lower()
    if mode not in ("auto", "cpu", "mps"):
        raise ValueError("FISH_VOICE_DEVICE must be auto, cpu or mps")
    metal = mode != "cpu" and torch.backends.mps.is_available()
    if mode == "mps" and not metal:
        raise RuntimeError("MPS requested but not available")

    encoder = voice.model.llm.llm
    backbone = encoder.model.model
    if metal:
        # The caller embeds text on the CPU. Only the transformer and its
        # per-utterance KV cache move; no second copy of the vocabulary table.
        backbone.layers.to("mps")
        backbone.norm.to("mps")
        backbone.rotary_emb.to("mps")

    def hidden_step(xs, masks, cache=None):
        # One unpadded utterance: SDPA supplies causal masking on Metal.
        # Only the last hidden state feeds C3's original speech-token decoder.
        # Do not compute 151936 unused text logits or save all 24 hidden states.
        out = backbone(inputs_embeds=xs.to("mps") if metal else xs,
                       attention_mask=None if metal else masks[:, -1, :],
                       past_key_values=cache, use_cache=True, return_dict=True,
                       output_hidden_states=False)
        return out.last_hidden_state[:, -1:, :].to(xs.device), out.past_key_values

    encoder.forward_one_step = hidden_step
    if not metal:
        return ("PyTorch CUDA · FP32" if torch.cuda.is_available() else "PyTorch CPU · FP32"), lambda: None

    cfm = voice.model.flow.decoder
    estimator = cfm.estimator
    for block in estimator.transformer_blocks:
        for submodule in (block.attn, block.ff):
            for layer in submodule.modules():
                if isinstance(layer, Linear):
                    _metal_projection(layer)
    # Move the remaining FP32 parameters without staging FP32 copies of the
    # already-half projections in the Metal allocator.
    estimator.to("mps")

    def estimate(x, mask, mu, t, spks, cond, streaming=False):
        inputs = (v.to("mps") for v in (x, mask, mu, t, spks, cond))
        return estimator(*inputs, streaming=streaming).to(x.device)

    cfm.forward_estimator = estimate
    return "Apple Metal · FP32 + FP16 projections / CPU vocoder", torch.mps.empty_cache
