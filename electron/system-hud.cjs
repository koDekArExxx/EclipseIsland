const path=require('node:path');
const {backgroundWindowOptions}=require('./window-style.cjs');

const displayEvents=['display-metrics-changed','display-added','display-removed'];

function hudBounds(display,side,lines){
  const area=display.workArea||display.bounds;
  const margin=12;
  const width=Math.min(320,Math.max(1,area.width-2*margin));
  const height=Math.min(12+lines*23,Math.max(1,area.height-2*margin));
  return {
    x:side==='left'?area.x+margin:area.x+area.width-width-margin,
    y:area.y+margin,width,height
  };
}

class SystemHud {
  constructor({BrowserWindow,screen,platform=process.platform},sample){
    Object.assign(this,{BrowserWindow,screen,platform,sample});
    this.reposition=()=>this.configure(this.settings);
    for(const event of displayEvents)screen.on(event,this.reposition);
  }

  configure(settings){
    if(!settings)return;
    this.settings=settings;
    const entries=[
      {key:'cpu',enabled:settings.hudCpu,color:settings.hudCpuColor},
      {key:'memory',enabled:settings.hudMemory,color:settings.hudMemoryColor},
      {key:'disk',enabled:settings.hudDisk,color:settings.hudDiskColor},
      {key:'gpu',enabled:settings.hudGpu,color:settings.hudGpuColor},
      {key:'vram',enabled:settings.hudVram,color:settings.hudVramColor}
    ].filter(entry=>entry.enabled);
    if(!settings.hudEnabled||!entries.length){this.close();return;}
    this.config={side:settings.hudSide,entries};
    if(!this.window||this.window.isDestroyed())this.create();
    this.position();

    if(this.ready)this.refresh();
    this.timer??=setInterval(()=>this.refresh(),1000);
  }

  position(){
    const display=this.screen.getAllDisplays().find(d=>d.id===this.settings.monitor)||this.screen.getPrimaryDisplay();
    const bounds=hudBounds(display,this.config.side,this.config.entries.length);
    const current=this.window.getBounds();
    if(Object.keys(bounds).some(key=>bounds[key]!==current[key]))this.window.setBounds(bounds);
  }

  create(){
    const window=new this.BrowserWindow({
      ...backgroundWindowOptions(this.platform),
      frame:false,transparent:true,resizable:false,movable:false,hasShadow:false,
      alwaysOnTop:true,backgroundColor:'#00000000',title:'EclipseIsland — Нагрузка ПК',
      webPreferences:{
        preload:path.join(__dirname,'system-hud-preload.cjs'),
        sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:true
      }
    });
    this.window=window;
    this.ready=false;
    window.setIgnoreMouseEvents(true);
    window.setAlwaysOnTop(true,'screen-saver');
    window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    window.webContents.on('will-navigate',event=>event.preventDefault());
    window.once('ready-to-show',()=>{
      if(this.window!==window||window.isDestroyed())return;
      this.ready=true;
      this.position();
      this.refresh();
      window.showInactive();
    });
    window.once('closed',()=>{
      if(this.window===window)this.close();
    });
    window.loadFile(path.join(__dirname,'../src/system-hud.html')).catch(error=>{
      if(this.window!==window)return;
      console.error('System HUD:',error.message);
      this.close();
    });
  }

  refresh(){
    if(!this.ready||!this.window||this.window.isDestroyed())return;
    const {side,entries}=this.config;
    const stats=this.sample(false,entries.map(entry=>entry.key));
    this.window.webContents.send('system-hud:update',{side,entries,stats});
  }

  close(){
    clearInterval(this.timer);
    this.timer=null;
    const window=this.window;
    this.window=null;
    this.ready=false;
    if(window&&!window.isDestroyed())window.destroy();
  }

  stop(){
    for(const event of displayEvents)this.screen.removeListener(event,this.reposition);
    this.close();
  }
}

module.exports={SystemHud,hudBounds};
