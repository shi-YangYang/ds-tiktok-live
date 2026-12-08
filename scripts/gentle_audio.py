"""Conservative post-filter for complete 24 kHz C3 utterances; never time-stretch."""
import numpy as np
from scipy.signal import stft, istft


def clean_utterance(wave, sample_rate):
    x = np.asarray(wave, dtype=np.float32).reshape(-1)
    hop = max(1, round(.010 * sample_rate))
    if x.size < 5 * hop:
        return x.copy()

    pad = (-len(x)) % hop
    frames = np.pad(x, (0, pad)).reshape(-1, hop)
    level = 10 * np.log10(np.maximum((frames * frames).mean(axis=1), 1e-12))
    # Inside a pause a narrow electronic tick is not a new syllable. Use a
    # robust level, relative to *this* speaker/utterance rather than an
    # absolute noise gate. Look ahead and hold across weak consonants.
    window = np.lib.stride_tricks.sliding_window_view
    med = np.median(window(np.pad(level, (2, 2), mode='edge'), 5), axis=1)
    ref = max(float(np.percentile(med, 93)), float(med.max()) - 10)
    confidence = np.clip((med - (ref - 25)) / 9, 0, 1)
    protect = window(np.pad(confidence, (9, 6), mode='edge'), 16).max(axis=1)
    protect = np.convolve(np.pad(protect, (2, 2), mode='edge'), [1, 2, 3, 2, 1], 'valid') / 9
    pause_gain = 10 ** ((-16 / 20) * (1 - protect)**2)
    centers = (np.arange(len(level)) + .5) * hop
    envelope = np.interp(np.arange(x.size), centers, pause_gain).astype(np.float32)

    # Suppress only bins near the measured pause floor. A strong vowel or
    # sibilant keeps its original spectrum. No global low-pass or auto gain.
    quiet = (protect < .14) & (level > ref - 56)
    y = x
    if np.count_nonzero(quiet) >= 12:
        size = 2 * hop
        _, times, spectrum = stft(x, fs=sample_rate, nperseg=size, noverlap=hop,
                                   boundary='zeros', padded=True)
        bins = np.minimum((times * sample_rate / hop).astype(int), len(level)-1)
        power = np.abs(spectrum)**2
        floor = np.median(power[:, quiet[bins]], axis=1) if quiet[bins].any() else np.zeros(power.shape[0])
        floor = np.convolve(np.pad(floor, (1, 1), mode='edge'), [.2, .6, .2], 'valid')
        # Limited to 3 dB even in a floor-dominated bin; less than 0.2 dB
        # for components 15 dB above the estimated noise power.
        gain = np.sqrt(1 - np.minimum(.5, floor[:, None] / np.maximum(power, 1e-16)))
        _, rec = istft(spectrum * gain.astype(np.float32), fs=sample_rate, nperseg=size, noverlap=hop)
        y = rec[:x.size].astype(np.float32)
    return (y * envelope).astype(np.float32)
