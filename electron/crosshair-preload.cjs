const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('crosshair',{init:()=>ipcRenderer.invoke('crosshair:init'),on:fn=>ipcRenderer.on('crosshair:update',(_,value)=>fn(value))});
