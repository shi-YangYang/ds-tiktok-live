import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';
import {makeDesktopSetup} from '../src/desktop-setup.mjs';

const files={voiceInstalled:false};
let releaseVoice,voiceLoads=0;
const voice={warm:()=>{voiceLoads++;return new Promise((ok,fail)=>{releaseVoice={ok,fail};});}};
const ctl=makeDesktopSetup({inventory:async()=>({...files}),voice,changed(){}});
await ctl.startup();
assert.equal(ctl.state.phase,'idle');
assert(!ctl.retryLoad());ctl.signal('FISH_SETUP OK');assert.equal(voiceLoads,0);
ctl.signal('FISH_SETUP START');ctl.signal('FISH_SETUP FAILED');
assert.equal(ctl.state.retry,'install');assert(!ctl.retryLoad());
ctl.signal('FISH_SETUP START');files.voiceInstalled=true;
ctl.signal('FISH_SETUP OK');await tick();
assert.equal(ctl.state.phase,'loading');
releaseVoice.fail(Error('voice unavailable'));await tick();
assert.equal(ctl.state.retry,'load');assert(ctl.retryLoad());assert(!ctl.retryLoad());await tick();
assert.equal(voiceLoads,2);releaseVoice.ok();await tick();
assert.equal(ctl.state.phase,'ready');
ctl.signal('FISH_SETUP START');ctl.signal('FISH_SETUP OK');await tick();
ctl.signal('FISH_SETUP START');releaseVoice.ok();await tick();
assert.equal(ctl.state.phase,'installing'); // an older load cannot mark a new installation ready
ctl.signal('FISH_SETUP FAILED VC');assert.match(ctl.state.error,/Visual C\+\+/);
assert(ctl.retryLoad(true));await tick();releaseVoice.ok();await tick();assert.equal(ctl.state.phase,'ready');
console.log('PASS: voice-only install, load retry and stale completion ignored; no text model is installed or loaded.');
