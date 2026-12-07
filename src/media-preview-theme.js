window.EclipseWinter.mount(document.body,{flakes:document.body.classList.contains('recording-view')?0:20});
window.applyPreviewTheme=(settings={})=>{
 const radius=settings.advancedTheme&&Number.isFinite(settings.cardRadius)?Math.min(24,Math.max(4,settings.cardRadius)):12;
 const root=document.documentElement;
 root.style.setProperty('--window-radius',Math.max(22,radius+12)+'px');
 if(!settings.advancedTheme)root.style.setProperty('--window-radius','26px');
 root.style.setProperty('--preview-radius',radius+'px');
 root.classList.toggle('reduced-motion',settings.reducedMotion===true);
};
