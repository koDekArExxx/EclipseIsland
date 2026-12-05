const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
const {GameFps,PresentSamples}=require('../electron/game-fps.cjs');
const header='Application,ProcessID,SwapChainAddress,MsBetweenPresents';

test('FPS is computed only from foreground PID and the main swap chain',()=>{
  const samples=new PresentSamples(42);
  samples.accept('\uFEFF'+header,0);
  for(let i=0;i<110;i++)samples.accept('"Fortnite, game.exe",42,0xa,9.0909',i*9);
  for(let i=0;i<180;i++)samples.accept('overlay.exe,99,0xb,5.5556',i*5);
  for(let i=0;i<25;i++)samples.accept('Fortnite.exe,42,0xc,40',i*40);
  assert.equal(samples.read(1000),110);
  assert.equal(samples.read(2400),null);
});

test('ETW attaches to a new foreground PID and clears the previous result',()=>{
  let now=100;
  const children=[];
  const spawnProcess=(_binary,args)=>{
    const child=new EventEmitter();
    child.stdout=new PassThrough();
    child.stderr=new PassThrough();
    child.exitCode=null;
    child.args=args;
    child.kill=()=>{child.exitCode=0;child.emit('close');};
    children.push(child);
    return child;
  };
  const fps=new GameFps({spawnProcess,now:()=>now,binary:__filename,platform:'win32'});
  try{
    assert.equal(fps.read(0).fps,null);
    assert.equal(children.length,0);
    fps.read(42);
    assert.equal(children[0].args[1],'42');
    children[0].stdout.write(header+'\nGame.exe,42,0xa,10\nGame.exe,42,0xa,10\n');
    assert.equal(fps.read(42).fps,100);
    assert.equal(fps.read(77).fps,null);
    assert.ok(children[1].args.includes('--terminate_existing_session'));
    children[1].emit('close');
    fps.read(77);
    assert.equal(children[2].args[1],'77');
    children[2].stderr.write('failed to start trace session (access denied)');
    children[2].emit('close');
    now+=100;
    assert.equal(fps.read(77).fpsStatus,'permission');
    assert.equal(children.length,3);
  }finally{fps.stop();}
});
