import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';
import {makeDesktopSetup} from '../src/desktop-setup.mjs';

const files={voiceInstalled:false,model:false};
let releaseVoice,voiceLoads=0,localLoads=0;
const brain={state:{mode:'api'},ready:()=>{localLoads++;}};
const voice={warm:()=>{voiceLoads++;return new Promise((ok,fail)=>{releaseVoice={ok,fail};});}};
const ctl=makeDesktopSetup({inventory:async()=>({...files}),brain,voice,changed(){}});
await ctl.startup();
assert.equal(ctl.state.phase,'idle');
assert(!ctl.retryLoad());ctl.signal('FISH_SETUP OK');assert.equal(voiceLoads,0);
ctl.signal('FISH_SETUP START');ctl.signal('FISH_SETUP FAILED');
assert.equal(ctl.state.retry,'install');assert(!ctl.retryLoad());
ctl.signal('FISH_SETUP START');files.voiceInstalled=true;
ctl.signal('FISH_SETUP OK');await tick();
assert.equal(ctl.state.phase,'loading');assert.equal(localLoads,0);
releaseVoice.fail(Error('voice unavailable'));await tick();
assert.equal(ctl.state.retry,'load');assert(ctl.retryLoad());assert(!ctl.retryLoad());await tick();
assert.equal(voiceLoads,2);assert.equal(localLoads,0);releaseVoice.ok();await tick();
assert.equal(ctl.state.phase,'ready');
ctl.signal('FISH_SETUP START');ctl.signal('FISH_SETUP OK');await tick();
ctl.signal('FISH_SETUP START');releaseVoice.ok();await tick();
assert.equal(ctl.state.phase,'installing'); // an older load cannot mark a new installation ready
console.log('PASS: install failure, load-only retry, API stays selected, stale completion ignored.');
