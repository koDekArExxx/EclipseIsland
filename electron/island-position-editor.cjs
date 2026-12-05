const path=require('node:path');
const {backgroundWindowOptions}=require('./window-style.cjs');
const {normalize}=require('../src/island-position-core.js');

class IslandPositionEditor{
 constructor({BrowserWindow,ipcMain}){
  this.BrowserWindow=BrowserWindow;
  const trusted=event=>this.active?.window.webContents===event.sender;
  ipcMain.handle('island-position:init',event=>{
   if(!trusted(event))throw Error('Unknown position editor');
   return this.active.data;
  });
  ipcMain.on('island-position:ready',event=>{
   if(!trusted(event))return;
   this.active.window.show();
   this.active.window.focus();
  });
  ipcMain.on('island-position:finish',(event,value)=>{
   if(!trusted(event))return;
   const position=normalize(value?.position);
   this.close(position?{position}:value?.reset===true?{reset:true}:null);
  });
 }

 open(display,data){
  if(this.active)throw Error('Редактор позиции уже открыт');
  const window=new this.BrowserWindow({
   ...backgroundWindowOptions(process.platform,{keyboard:true}),...(display.workArea||display.bounds),
   frame:false,resizable:false,movable:false,hasShadow:false,transparent:true,alwaysOnTop:true,
   backgroundColor:'#00000000',title:'EclipseIsland — Позиция острова',
   webPreferences:{preload:path.join(__dirname,'island-position-preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}
  });
  window.setAlwaysOnTop(true,'screen-saver');
  window.setMenuBarVisibility(false);
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  window.webContents.on('will-navigate',event=>event.preventDefault());
  return new Promise((resolve,reject)=>{
   this.active={window,data,result:null};
   window.once('closed',()=>{
    const active=this.active;
    if(active?.window!==window)return;
    this.active=null;
    clearTimeout(active.timer);
    if(active.error)reject(active.error);else resolve(active.result);
   });
   window.webContents.once('render-process-gone',()=>this.close(null));
   this.active.timer=setTimeout(()=>this.close(null),120000);
   this.active.timer.unref();
   window.loadFile(path.join(__dirname,'../src/island-position.html')).catch(error=>{
    if(this.active?.window===window)this.close(null,error);
   });
  });
 }

 close(result=null,error){
  const active=this.active;
  if(!active||active.window.isDestroyed())return;
  active.result=result;
  active.error=error;
  active.window.setIgnoreMouseEvents(true);
  active.window.setFocusable(false);
  active.window.hide();
  active.window.destroy();
 }
}

module.exports={IslandPositionEditor};
