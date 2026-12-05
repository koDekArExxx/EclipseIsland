const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('positionEditor',{
  init:()=>ipcRenderer.invoke('island-position:init'),
  ready:()=>ipcRenderer.send('island-position:ready'),
  save:value=>ipcRenderer.send('island-position:finish',{position:value}),
  reset:()=>ipcRenderer.send('island-position:finish',{reset:true}),
  cancel:()=>ipcRenderer.send('island-position:finish',null)
});
