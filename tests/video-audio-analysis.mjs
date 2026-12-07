import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {analyzeVideoAudio} from '../src/video/video-audio-analysis.mjs';
import {videoRuntimePaths} from '../src/video/video-resource.mjs';

const duration = 4, sampleRate = 16_000, engine = process.env.DS_VIDEO_ENGINE;
// A 55 ms decaying sine is an easily localized onset, not a beat or a song.
function fixture(onsets) {
  const samples = duration * sampleRate, b = Buffer.alloc(44 + samples * 2);
  b.write('RIFF'); b.writeUInt32LE(b.length-8, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sampleRate, 24); b.writeUInt32LE(2*sampleRate, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples*2, 40);
  for (const at of onsets) {
    const start = Math.round(at*sampleRate);
    for (let k=0; k<sampleRate*0.055; k++) {
      const v = 18000*Math.exp(-k/(sampleRate*0.018))*Math.sin(2*Math.PI*440*k/sampleRate);
      b.writeInt16LE(Math.round(v), 44+(start+k)*2);
    }
  }
  return b;
}

test('audio analysis locates transients in the uploaded track and does not invent them in silence', {skip: !engine}, async t => {
  const dir = await mkdtemp(join(tmpdir(),'ds-listen-')), paths = videoRuntimePaths(engine);
  t.after(() => rm(dir,{recursive:true,force:true}));
  await mkdir(join(dir,'assets'));
  for (const [name,points] of [['pulse track.wav',[0.357,0.913,1.626,2.339,3.188]],['silent.wav',[]]]) {
    const audio = 'assets/'+name;
    await writeFile(join(dir,audio), fixture(points));
    const result = await analyzeVideoAudio(dir,{audio},paths);
    assert.ok(Math.abs(result.duration-duration)<0.02);
    assert.equal(result.audio,audio);
    assert.equal(result.onsetCount,points.length);
    assert.equal(result.onsets.length,points.length);
    assert.ok(result.energyWindowSeconds>0 && result.energy.length>0);
    assert.ok(result.energy.every(w=>w.start<w.end && Number.isFinite(w.rms)));
    if (!points.length) {
      assert.ok(result.energy.every(w=>w.rms===0));
      assert.deepEqual(result.quietRegions,[{start:0,end:duration}]);
    } else assert.ok(result.energy.some(w=>w.rms>0));
    for (const [i,at] of points.entries()) assert.ok(Math.abs(result.onsets[i]-at)<0.09);
  }
});

test('foreign paths and cancelled requests do not start a decoder', async t => {
  const dir = await mkdtemp(join(tmpdir(),'ds-listen-input-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  // Missing executables intentionally distinguish a rejected input from a spawned decoder.
  const unavailable = {ffprobe:join(dir,'no-ffprobe'),ffmpeg:join(dir,'no-ffmpeg')};
  await assert.rejects(() => analyzeVideoAudio(dir,{audio:'../outside.wav'},unavailable), /工程|路径/);
  await writeFile(join(dir,'input.wav'), fixture([]));
  await assert.rejects(() => analyzeVideoAudio(dir,{audio:'input.wav'},unavailable,{signal:AbortSignal.abort()}), /取消|abort/i);
});
