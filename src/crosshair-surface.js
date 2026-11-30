// Redraw on settings, geometry and DPI changes.
const core=globalThis.EclipseCrosshair;
let latest,revision=0;
function render(config){
 latest=config;
 const canvas=document.querySelector('canvas'),cell=core.normalizeScale(config.cell),size=core.surfaceSize(cell);
 const ctx=core.prepareCanvas(canvas,size,size,window.devicePixelRatio||1);
 if(!ctx)return;
 ctx.translate((size-core.size*cell)/2,(size-core.size*cell)/2);
 core.draw(ctx,config.pixels,{...config,cell});
}
window.crosshair.on(config=>{revision++;render(config);});
const initialRevision=revision;
window.crosshair.init().then(config=>{if(revision===initialRevision)render(config);});
window.addEventListener('resize',()=>{if(latest)render(latest);});
