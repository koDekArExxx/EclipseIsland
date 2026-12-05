const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {SystemHud}=require('../electron/system-hud.cjs');
const {defaults,sanitize}=require('../electron/settings.cjs');

test('HUD applies monitor, side and filters, passes clicks through and shuts down without polling',()=>{
  const windows=[],sampleCalls=[];
  class Window extends EventEmitter{
    constructor(options){
      super();
      this.options=options;
      this.bounds={};
      this.webContents=new EventEmitter();
      this.webContents.setWindowOpenHandler=()=>{};
      this.webContents.send=(channel,value)=>{this.packet={channel,value};};
      windows.push(this);
    }
    getBounds(){return this.bounds;}
    setBounds(bounds){this.bounds=bounds;}
    setIgnoreMouseEvents(value){this.clickThrough=value;}
    setAlwaysOnTop(...args){this.top=args;}
    showInactive(){this.visible=true;}
    async loadFile(){}
    isDestroyed(){return !!this.destroyed;}
    destroy(){this.destroyed=true;this.emit('closed');}
  }
  const screen=new EventEmitter();
  const primary={id:1,workArea:{x:0,y:0,width:1920,height:1040}};
  const secondary={id:2,workArea:{x:-1280,y:140,width:1280,height:680}};
  screen.getAllDisplays=()=>[primary,secondary];
  screen.getPrimaryDisplay=()=>primary;
  const hud=new SystemHud({BrowserWindow:Window,screen,platform:'win32'},(includeProcesses,metrics)=>{
    sampleCalls.push([includeProcesses,metrics]);
    return {cpu:34,gpu:81};
  });
  const selected={...defaults,hudEnabled:true,monitor:2,hudSide:'right',hudMemory:false,hudCpuColor:'#aabbcc'};
  try{
    hud.configure(defaults);
    assert.equal(windows.length,0);
    hud.configure(selected);
    const w=windows[0];
    assert.equal(w.options.focusable,false);
    assert.equal(w.options.skipTaskbar,true);
    assert.equal(w.options.transparent,true);
    assert.equal(w.clickThrough,true);
    assert.deepEqual(w.top,[true,'screen-saver']);
    assert.deepEqual(w.bounds,{x:-332,y:152,width:320,height:35});
    assert.equal(w.visible,undefined);

    w.emit('ready-to-show');
    assert.equal(w.visible,true);
    assert.equal(w.packet.channel,'system-hud:update');
    assert.deepEqual(w.packet.value.entries,[{key:'cpu',enabled:true,color:'#aabbcc'}]);
    assert.deepEqual(sampleCalls,[[false,['cpu']]]);

    hud.configure({...selected,hudSide:'left',hudCpu:false,hudGpu:true});
    assert.equal(w.bounds.x,-1268);
    assert.equal(w.packet.value.stats.gpu,81);
    assert.ok(hud.timer);
    assert.equal(windows.length,1);

    hud.configure({...selected,hudCpu:false});
    assert.equal(w.destroyed,true);
    assert.equal(hud.timer,null);
    assert.deepEqual(sampleCalls,[[false,['cpu']],[false,['gpu']]]);
  }finally{hud.stop();}
  assert.equal(screen.listenerCount('display-added'),0);
});

test('HUD preferences round trip and invalid colors or edges fall back to defaults',()=>{
  const settings=sanitize({hudEnabled:true,hudSide:'right',hudCpu:false,hudCpuColor:'#AAbbCC',hudMemoryColor:'url(x)',hudGpu:true});
  assert.equal(settings.hudEnabled,true);
  assert.equal(settings.hudSide,'right');
  assert.equal(settings.hudCpu,false);
  assert.equal(settings.hudCpuColor,'#aabbcc');
  assert.equal(settings.hudMemoryColor,defaults.hudMemoryColor);
  assert.equal(settings.hudGpu,true);
  assert.equal(sanitize({hudSide:'bottom'}).hudSide,'left');
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(settings))),settings);
});

test('HUD paints hardware telemetry and ignores obsolete FPS data',()=>{
  const {readFileSync}=require('node:fs');
  const path=require('node:path');
  const {JSDOM}=require('jsdom');
  const dom=new JSDOM('<main id="hud"></main>',{runScripts:'outside-only'});
  const w=dom.window;
  let deliver;
  w.systemHud={onUpdate:callback=>{deliver=callback;}};
  w.requestAnimationFrame=()=>{throw Error('HUD must not count renderer frames');};
  try{
    w.eval(readFileSync(path.join(__dirname,'../src/system-hud.js'),'utf8'));
    deliver({side:'right',entries:[{key:'cpu',color:'#abcdef'},{key:'gpu',color:'#112233'}],stats:{cpu:27,gpu:81}});
    const root=w.document.querySelector('#hud');
    assert.equal(root.dataset.side,'right');
    assert.equal(root.firstElementChild.textContent,'ЦП 27%');
    assert.equal(root.firstElementChild.style.color,'rgb(171, 205, 239)');
    assert.equal(root.lastElementChild.textContent,'GPU 81%');
    deliver({side:'left',entries:[{key:'memory',color:'#00ff00'}],stats:{used:4*1024**3,total:8*1024**3}});
    assert.equal(root.dataset.side,'left');
    assert.deepEqual([...root.children].map(row=>row.textContent),['ОЗУ 4 / 8 ГБ']);
    deliver({side:'left',entries:[{key:'gpu',color:'#abcdef'},{key:'disk',color:'#112233'},{key:'vram',color:'#223344'}],stats:{gpu:81,disk:42,diskSpace:77,systemDrive:'C:',vram:5*1024**3,fps:null}});
    assert.deepEqual([...root.children].map(row=>row.textContent),['GPU 81%','Диск 42% · C: 77% занято','Видеопамять 5 ГБ']);
  }finally{w.close();}
});
