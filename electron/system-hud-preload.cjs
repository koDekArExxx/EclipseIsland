const {contextBridge,ipcRenderer}=require('electron');

contextBridge.exposeInMainWorld('systemHud',{
  onUpdate:callback=>{ipcRenderer.on('system-hud:update',(_,value)=>callback(value));}
});
