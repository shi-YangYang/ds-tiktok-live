import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setImmediate as tick} from 'node:timers/promises';
import {voiceSession} from '../src/voice-session.mjs';
import {deviceSettings} from '../src/voice.mjs';

const next=Promise.withResolvers.bind(Promise);
const deviceError=()=>Object.assign(Error('GPU kernel unavailable'),{deviceFailure:true});
function fixture(plans,opts={}){
  const opened=[],calls=[];
  const session=voiceSession({platform:'darwin',changed(){},...opts,open(forced,lost){
    const plan=plans.shift();assert(plan,'unexpected worker');
    const w={forced,stopped:false,
      ready:plan.startError?Promise.reject(plan.startError):Promise.resolve({voice:{device:plan.device},gpuCapable:plan.gpu}),
      async speak(text){calls.push(text);return plan.speak?plan.speak(text):text;},
      async stop(){w.stopped=true;},crash(e){lost(w,e)}
    };
    assert(opened.every(w=>w.stopped),'overlapping workers');opened.push(w);return w;
  }});
  return {session,opened,calls};
}
const driver={flavor:'cu128',installed:false,downloaded:false,baseReady:true,received:0,total:36};
{
  const {session,opened,calls}=fixture([{device:'mps',speak(){throw deviceError();}},{device:'cpu'}]);
  assert.equal(await session.speak('原句'),'原句');await session.speak('下一句');
  assert.deepEqual(calls,['原句','原句','下一句']);assert.deepEqual(opened.map(w=>w.forced),[false,true]);
  assert.equal(session.state.compute.actual,'cpu');assert.equal(session.state.acceleration,'fallback');session.close();
}
{
  const {session,opened}=fixture([{startError:deviceError()},{device:'cpu'}]);
  assert.equal((await session.warm()).device,'cpu');assert.equal(opened.length,2);session.close();
}
{
  const {session,opened}=fixture([{startError:Error('bad checksum')}]);
  await assert.rejects(session.warm(),/checksum/);assert.equal(opened.length,1);assert.equal(session.state.phase,'error');session.close();
}
{
  const {session,opened,calls}=fixture([{device:'cuda',speak(){throw Error('invalid text');}}]);
  await assert.rejects(session.speak(''),/invalid text/);assert.equal(opened.length,1);assert.equal(calls.length,1);
  assert.equal(session.state.voice.device,'cuda');session.close();
}
{
  // Driver exists on first open and throughout voice repairs. Only an explicit
  // click may fetch anything. Download and CPU speech have independent lifetimes.
  const state={...driver},download=next(),turn=next(),persisted=[];let report,installs=0;
  const {session,opened,calls}=fixture([{device:'cpu',speak:()=>turn.promise},{device:'cuda'},{device:'cpu'}],{
    platform:'win32',probeCUDA:async()=>({...state}),persist:v=>persisted.push(v),
    prepareCUDA(flavor,mode,cb){installs++;assert.equal(flavor,'cu128');assert.equal(mode,'prepare');report=cb;
      return {done:download.promise,stop(){assert.fail('stopped active download');}};}
  });
  await session.warm();await session.refreshCompute();await session.warm();
  assert.equal(installs,0);assert.equal(session.state.compute.preference,'cpu');assert.equal(session.state.compute.cuda.phase,'available');
  assert.throws(()=>session.setDevice('gpu'),/NVIDIA/);assert.throws(()=>session.setDevice('auto'),/设备/);
  await Promise.all([session.downloadCUDA(),session.downloadCUDA()]);assert.equal(installs,1);
  const speaking=session.speak('不能被切掉的句子');await tick();
  report({phase:'downloading',received:14,total:36});assert.equal(session.state.compute.cuda.received,14);
  report({phase:'installing',received:36,total:36});assert.equal(session.state.compute.cuda.phase,'installing');
  report({phase:'verifying',received:36,total:36});assert.equal(session.state.compute.cuda.phase,'verifying');
  state.installed=true;download.resolve('ready');await tick();
  assert.equal(session.state.compute.cuda.phase,'ready');assert.equal(session.state.compute.actual,'cpu');
  assert.equal(session.state.compute.preference,'cpu');assert.equal(opened.length,1);
  session.setDevice('gpu');assert(session.state.compute.switching);assert(!opened[0].stopped);
  assert.equal(session.state.compute.actual,'cpu');turn.resolve('完整句子');assert.equal(await speaking,'完整句子');
  assert.equal((await session.warm()).device,'cuda');assert(opened[0].stopped);assert.deepEqual(calls,['不能被切掉的句子']);
  session.setDevice('cpu');assert.equal((await session.warm()).device,'cpu');
  assert.deepEqual(persisted,['gpu','cpu']);assert.deepEqual(opened.map(w=>w.forced),[true,false,true]);session.close();
}
{
  // App Python can finish the download even before the user installs the voice
  // pack. A subsequent voice warm-up can install ONLY the verified local cache.
  const state={...driver,baseReady:false},modes=[],early=next(),install=next();
  const {session}=fixture([{device:'cpu'}],{platform:'win32',probeCUDA:async()=>({...state}),
    prepareCUDA(_,mode){modes.push(mode);return {done:mode==='download-only'?early.promise:install.promise,stop(){}};}});
  await session.downloadCUDA();state.downloaded=true;state.received=36;early.resolve('downloaded');await tick();
  assert.equal(session.state.compute.cuda.phase,'downloaded');await session.downloadCUDA();
  assert.deepEqual(modes,['download-only']);state.baseReady=true;
  await session.warm();await session.refreshCompute();
  assert.deepEqual(modes,['download-only','install-only']);state.installed=true;install.resolve('ready');await tick();
  assert.equal(session.state.compute.actual,'cpu');assert.equal(session.state.compute.cuda.phase,'ready');session.close();
}
{
  const first=next(),last=next(),state={...driver};let attempts=0,stops=0;
  const {session}=fixture([{device:'cpu'}],{platform:'win32',probeCUDA:async()=>({...state}),
    prepareCUDA(_,mode,report){assert.equal(mode,'prepare');const idx=++attempts;
      if(idx===1)report({phase:'downloading',received:8,total:36});
      return {done:idx===1?first.promise:idx===2?Promise.reject(Error('SHA-256 校验失败。')):last.promise,
        stop(){stops++;first.reject(Error('cancelled'));}};}});
  await session.downloadCUDA();session.cancelCUDA();await tick();
  assert.equal(stops,1);assert.equal(session.state.compute.cuda.phase,'available');
  state.received=8;await session.downloadCUDA();await tick();
  assert.equal(session.state.compute.cuda.phase,'error');assert.match(session.state.compute.cuda.detail,/SHA-256/);
  await session.warm();await session.refreshCompute();assert.equal(attempts,2);
  await session.downloadCUDA();assert.equal(attempts,3);state.installed=true;last.resolve('ready');await tick();
  assert.equal(session.state.compute.cuda.phase,'ready');session.close();
}
{
  // Restart with a saved CPU preference even if the acceleration pack is installed.
  const folder=await mkdtemp(join(tmpdir(),'ds-live-device-'));
  try{
    assert.equal(deviceSettings(folder,'win32').preference,'cpu');
    deviceSettings(folder,'win32').persist('gpu');assert.equal(deviceSettings(folder,'win32').preference,'gpu');
    deviceSettings(folder,'win32').persist('cpu');assert.throws(()=>deviceSettings(folder,'win32').persist('invalid'),/设备/);
    const {session,opened}=fixture([{device:'cpu'}],{platform:'win32',...deviceSettings(folder,'win32'),
      probeCUDA:async()=>({...driver,installed:true}),prepareCUDA(){assert.fail('already installed');}});
    await session.warm();await session.refreshCompute();assert(session.state.compute.gpuAvailable);assert(opened[0].forced);
    assert.equal(session.state.compute.preference,'cpu');assert.equal(session.state.compute.actual,'cpu');session.close();
  }finally{await rm(folder,{recursive:true,force:true});}
}
{
  const {session,opened}=fixture([{device:'cpu',speak(){throw deviceError();}}],{cpuOnly:true,
    probeCUDA(){assert.fail('CPU override started probe');},prepareCUDA(){assert.fail('CPU override downloaded CUDA');}});
  await assert.rejects(session.speak('一次'),/kernel/);assert.equal(opened.length,1);assert(opened[0].forced);
  assert.throws(()=>session.setDevice('gpu'),/CPU/);await assert.rejects(session.downloadCUDA(),/NVIDIA/);session.close();
}
console.log('PASS: opt-in CUDA, bytes/phases, pre-voice offline install, cancellation/retry, persisted device and uninterrupted CPU/GPU turns.');
