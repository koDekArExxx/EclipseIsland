const path=require('node:path');
const {backgroundWindowOptions}=require('./window-style.cjs');
const core=require('../src/crosshair-core.js');
function crosshairBounds(display,scale){const size=core.surfaceSize(scale);return {x:Math.round(display.bounds.x+(display.bounds.width-size)/2),y:Math.round(display.bounds.y+(display.bounds.height-size)/2),width:size,height:size};}
class Crosshair {
 constructor({BrowserWindow,screen,ipcMain,platform=process.platform}){
  Object.assign(this,{BrowserWindow,screen,ipcMain,platform});this.ready=false;
  this.init=event=>{if(event.sender!==this.window?.webContents)throw Error('Unknown sender');return this.config();};
  ipcMain.handle('crosshair:init',this.init);
  this.reposition=()=>this.configure(this.settings);for(const e of ['display-metrics-changed','display-added','display-removed'])screen.on(e,this.reposition);
 }
 config(){const s=this.settings;return {preset:s.crosshairPreset,pixels:core.pixels(s),cell:core.normalizeScale(s.crosshairScale),color:s.crosshairColor,opacity:s.crosshairOpacity,outline:s.crosshairOutline};}
 configure(settings){
  if(!settings)return;this.settings=settings;
  if(!settings.crosshairEnabled){this.window?.hide();return;}
  const display=this.screen.getAllDisplays().find(d=>d.id===settings.monitor)||this.screen.getPrimaryDisplay();
  const bounds=crosshairBounds(display,settings.crosshairScale);
  if(!this.window||this.window.isDestroyed()){
   const window=this.window=new this.BrowserWindow({...backgroundWindowOptions(this.platform),...bounds,show:false,frame:false,transparent:true,resizable:false,movable:false,hasShadow:false,alwaysOnTop:true,backgroundColor:'#00000000',title:'EclipseIsland Crosshair',webPreferences:{preload:path.join(__dirname,'crosshair-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:true}});
   this.ready=false;window.setIgnoreMouseEvents(true);window.setFocusable(false);window.setAlwaysOnTop(true,'screen-saver');
   window.webContents.setWindowOpenHandler(()=>({action:'deny'}));window.webContents.on('will-navigate',event=>event.preventDefault());
   window.once('closed',()=>{if(this.window===window){this.window=null;this.ready=false;}});
   window.once('ready-to-show',()=>{if(this.window!==window||window.isDestroyed())return;this.ready=true;this.configure(this.settings);});
   window.loadFile(path.join(__dirname,'../src/crosshair.html'));
  }
  this.window.setBounds(bounds);this.window.webContents.send('crosshair:update',this.config());if(this.ready)this.window.showInactive();
 }
 stop(){for(const e of ['display-metrics-changed','display-added','display-removed'])this.screen.removeListener(e,this.reposition);this.ipcMain.removeHandler('crosshair:init');this.window?.destroy();this.window=null;}
}
module.exports={Crosshair,crosshairBounds};
