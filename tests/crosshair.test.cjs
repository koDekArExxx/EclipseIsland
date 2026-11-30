const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {Crosshair,crosshairBounds}=require('../electron/crosshair.cjs');
const {defaults}=require('../electron/settings.cjs');
test('crosshair is a click-through non-activating utility window, centers on the selected display and cleans up',()=>{
 const windows=[],handlers={};
 class Window extends EventEmitter{
  constructor(options){super();this.options=options;this.webContents=new EventEmitter();this.webContents.send=(channel,value)=>this.last={channel,value};this.webContents.setWindowOpenHandler=fn=>this.open=fn;windows.push(this);}
  isDestroyed(){return !!this.destroyed;}setIgnoreMouseEvents(value){this.ignores=value;}setFocusable(value){this.focusable=value;}setAlwaysOnTop(...args){this.top=args;}setBounds(value){this.bounds=value;}showInactive(){this.visible=true;}hide(){this.visible=false;}loadFile(file){this.file=file;}destroy(){this.destroyed=true;this.emit('closed');}
 }
 const screen=new EventEmitter(),primary={id:1,bounds:{x:0,y:0,width:1920,height:1080}},second={id:2,bounds:{x:-1280,y:100,width:1280,height:720}};
 screen.getAllDisplays=()=>[primary,second];screen.getPrimaryDisplay=()=>primary;
 const ipcMain={handle:(name,fn)=>handlers[name]=fn,removeHandler:name=>delete handlers[name]};
 const crosshair=new Crosshair({BrowserWindow:Window,screen,ipcMain,platform:'win32'});
 crosshair.configure(defaults);assert.equal(windows.length,0);
 crosshair.configure({...defaults,crosshairEnabled:true,monitor:2});const w=windows[0];assert.equal(w.options.type,'toolbar');assert.equal(w.options.skipTaskbar,true);assert.equal(w.options.focusable,false);assert.equal(w.options.webPreferences.sandbox,true);assert.equal(w.ignores,true);assert.equal(w.visible,undefined);
 w.emit('ready-to-show');assert.equal(w.visible,true);assert.deepEqual(w.bounds,crosshairBounds(second,2));assert.equal(w.bounds.x+w.bounds.width/2,-640);assert.equal(w.bounds.y+w.bounds.height/2,460);assert.equal(handlers['crosshair:init']({sender:w.webContents}).cell,2);assert.throws(()=>handlers['crosshair:init']({sender:{}}));
 crosshair.configure({...defaults,crosshairEnabled:true,crosshairColor:'#123456',crosshairScale:4,monitor:2});assert.equal(w.last.value.color,'#123456');assert.equal(w.last.value.cell,4);assert.equal(windows.length,1);
 crosshair.configure({...defaults,crosshairEnabled:false});assert.equal(w.visible,false);crosshair.stop();assert.equal(w.destroyed,true);assert.equal(screen.listenerCount('display-added'),0);assert.equal(handlers['crosshair:init'],undefined);
});
test('a late crosshair ready event cannot make an explicitly disabled surface visible',()=>{
 const screen=new EventEmitter(),windows=[],ipcMain={handle(){},removeHandler(){}};
 screen.getAllDisplays=()=>[];screen.getPrimaryDisplay=()=>({bounds:{x:0,y:0,width:1920,height:1080}});
 class Window extends EventEmitter{constructor(){super();this.webContents=new EventEmitter();this.webContents.send=()=>{};this.webContents.setWindowOpenHandler=()=>{};windows.push(this);}isDestroyed(){return false;}setIgnoreMouseEvents(){}setFocusable(){}setAlwaysOnTop(){}setBounds(){}loadFile(){}hide(){this.visible=false;}showInactive(){this.visible=true;}destroy(){}}
 const c=new Crosshair({BrowserWindow:Window,screen,ipcMain});c.configure({...defaults,crosshairEnabled:true});c.configure(defaults);windows[0].emit('ready-to-show');assert.equal(windows[0].visible,false);c.stop();
});

test('fractional sizes always produce integer native bounds and stay centered',()=>{
 const display={bounds:{x:-1280,y:100,width:1280,height:720}};
 for(const scale of [.5,.6,.7,1.1,1.9,2.5,8]){
  const b=crosshairBounds(display,scale);for(const v of Object.values(b))assert.equal(Number.isInteger(v),true);
  assert.equal(b.x+b.width/2,-640);assert.equal(b.y+b.height/2,460);
 }
});

test('HiDPI canvas sizes stay stable and smooth presets use geometric paths',()=>{
 const core=require('../src/crosshair-core.js'),calls=[];
 const ctx=new Proxy({canvas:null},{get(target,key){if(key in target)return target[key];return (...args)=>calls.push([key,...args]);}});
 const canvas={width:0,height:0,style:{},getContext:()=>ctx};ctx.canvas=canvas;
 for(const ratio of [1,1.25,1.5,2,3]){
  for(let i=0;i<5;i++)core.prepareCanvas(canvas,192,192,ratio);
  assert.equal(canvas.width,Math.round(192*ratio));assert.equal(canvas.height,canvas.width);
 }
 for(const cell of [.5,1.1,2,3.7,8]){
  for(const preset of ['ring','dot','diamond','cross','tee']){
   calls.length=0;core.draw(ctx,core.pattern(preset),{preset,cell});
   assert.equal(calls.some(call=>call[0]==='fillRect'),false,'preset uses geometry instead of a cell bitmap');
   assert.ok(calls.some(call=>['arc','lineTo'].includes(call[0])));
   for(const call of calls)for(const arg of call.slice(1))if(typeof arg==='number')assert.ok(Number.isFinite(arg));
  }
 }
});

test('a late initial crosshair snapshot cannot overwrite a newer size update',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');let listener,resolveInit;const rendered=[];
 const context={translate(){}};
 const sandbox={globalThis:{EclipseCrosshair:{normalizeScale:v=>v,surfaceSize:()=>50,size:21,prepareCanvas:()=>context,draw:(_ctx,_pixels,config)=>rendered.push(config.cell)}},document:{querySelector:()=>({})},window:{devicePixelRatio:2,addEventListener(){},crosshair:{on:fn=>listener=fn,init:()=>new Promise(resolve=>resolveInit=resolve)}}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/crosshair-surface.js'),'utf8'),sandbox);
 listener({cell:4,pixels:''});resolveInit({cell:1,pixels:''});await Promise.resolve();
 assert.deepEqual(rendered,[4]);
});
