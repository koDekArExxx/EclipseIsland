const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');const {CapturePower}=require('../electron/capture-power.cjs');
test('unlock waits for recording finalization before restoring only the replay buffer',async()=>{const power=new EventEmitter(),calls=[];let release;const gate=new Promise(resolve=>release=resolve);const guard=new CapturePower(power,{restricted:value=>calls.push(value?'blocked':'ready'),stopRecording:async()=>{calls.push('stop');await gate;},suspendReplay:async()=>calls.push('suspend-replay'),resumeReplay:async()=>calls.push('resume-replay')});try{power.emit('lock-screen');power.emit('unlock-screen');await new Promise(resolve=>setTimeout(resolve,1));assert.equal(calls.includes('blocked'),true);assert.equal(calls.includes('resume-replay'),false);release();await guard.queue;assert.deepEqual(calls,['blocked','stop','suspend-replay','ready','resume-replay']);}finally{release();guard.dispose();}});
test('resume does not restart capture while Windows is still locked and disposal removes callbacks',async()=>{const power=new EventEmitter();let resumed=0;const guard=new CapturePower(power,{restricted(){},stopRecording:async()=>{},suspendReplay:async()=>{},resumeReplay:async()=>resumed++});power.emit('lock-screen');power.emit('suspend');power.emit('resume');await guard.queue;assert.equal(resumed,0);power.emit('unlock-screen');await guard.queue;assert.equal(resumed,1);guard.dispose();assert.equal(power.listenerCount('lock-screen'),0);});
test('quitting during suspended capture does not start replay again',async()=>{const power=new EventEmitter();let resumed=0;const guard=new CapturePower(power,{restricted(){},stopRecording:async()=>{},suspendReplay:async()=>{},resumeReplay:async()=>resumed++});power.emit('lock-screen');power.emit('unlock-screen');guard.dispose();await guard.queue;assert.equal(resumed,0);});
test('a protected input desktop suspends capture once and needs two accessible checks before restoring replay',async()=>{
 const power=new EventEmitter(),calls=[],checks=[false,false,true,true];
 const guard=new CapturePower(power,{probeInput:async()=>checks.shift(),watchCapture:()=>true,
  restricted:value=>calls.push(value?'blocked':'ready'),stopRecording:async()=>calls.push('stop'),
  suspendReplay:async()=>calls.push('suspend-replay'),resumeReplay:async()=>calls.push('resume-replay')});
 try{
  await guard.checkInputDesktop();
  await guard.checkInputDesktop();
  power.emit('lock-screen');
  await guard.checkInputDesktop();
  await guard.queue;
  assert.deepEqual(calls,['blocked','stop','suspend-replay']);
  power.emit('unlock-screen');
  await guard.queue;
  assert.equal(calls.length,3);
  await guard.checkInputDesktop();
  await guard.queue;
  assert.deepEqual(calls,['blocked','stop','suspend-replay','ready','resume-replay']);
 }finally{guard.dispose();}
});
