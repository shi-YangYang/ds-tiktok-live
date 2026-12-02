import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';
import {voiceSession} from '../src/voice-session.mjs';

const deviceError=()=>Object.assign(Error('GPU kernel unavailable'),{deviceFailure:true});
function fixture(plans,{prepare,cpuOnly=false}={}){
  const opened=[],calls=[];
  const session=voiceSession({cpuOnly,prepare,changed(){},open(forced,lost){
    const plan=plans.shift();assert(plan,'unexpected worker');
    const w={forced,stopped:false,
      ready:plan.startError?Promise.reject(plan.startError):Promise.resolve({voice:{device:plan.device},prepareCUDA:plan.flavor}),
      async speak(text){calls.push(text);return plan.speak?plan.speak(text):text;},
      async stop(){w.stopped=true;},crash(e){lost(w,e)}
    };
    assert(opened.every(w=>w.stopped),'overlapping workers');opened.push(w);return w;
  }});
  return {session,opened,calls};
}
{
  const {session,opened,calls}=fixture([{device:'mps',speak(){throw deviceError();}},{device:'cpu'}]);
  assert.equal(await session.speak('原句'),'原句');await session.speak('下一句');
  assert.deepEqual(calls,['原句','原句','下一句']);assert.deepEqual(opened.map(w=>w.forced),[false,true]);
  assert.equal(session.state.voice.device,'cpu');assert.equal(session.state.acceleration,'fallback');session.close();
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
  const download=Promise.withResolvers(),turn=Promise.withResolvers();
  let installs=0;
  const {session,opened}=fixture([{device:'cpu',flavor:'cu128',speak:()=>turn.promise},{device:'cuda'}],{
    prepare(){installs++;return {done:download.promise,stop(){}};}
  });
  await session.warm();const active=session.speak('在播');await tick();download.resolve(true);await tick();
  assert.equal(installs,1);assert(!opened[0].stopped);
  turn.resolve('完整句子');assert.equal(await active,'完整句子');assert.equal((await session.warm()).device,'cuda');session.close();
}
{
  let installs=0;
  const {session}=fixture([{device:'cpu',flavor:'cu128'}],{prepare(){installs++;return {done:Promise.resolve(false),stop(){}};}});
  await session.warm();await tick();await session.speak('仍有声音');assert.equal(session.state.acceleration,'unavailable');
  await session.warm({retryAcceleration:true});assert.equal(installs,2);session.close();
}
{
  const {session,opened}=fixture([{device:'cpu',flavor:'cu128',speak(){throw deviceError();}}],{cpuOnly:true,prepare(){assert.fail('forced CPU downloaded CUDA');}});
  await assert.rejects(session.speak('一次'),/kernel/);assert.equal(opened.length,1);assert(opened[0].forced);session.close();
}
console.log('PASS: GPU/CPU selection, same-turn retry, ordinary errors, optional CUDA promotion and download retry.');
