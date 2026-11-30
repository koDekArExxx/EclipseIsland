import './crosshair-core.js';
import { colorControl } from './controls.js';
const core=globalThis.EclipseCrosshair;
export function crosshairMarkup(settings){return `<section class="crosshair-editor"><header><span class="eyebrow">ТОЧНО В ЦЕНТРЕ</span><h3>Ваш прицел</h3><p>Рисуйте по клеткам. Правая кнопка или ластик стирают.</p></header><div class="crosshair-workbench"><canvas data-crosshair-grid width="252" height="252" aria-label="Пиксельный редактор прицела, 21 на 21 клетку"></canvas><div class="crosshair-preview"><canvas data-crosshair-preview width="192" height="192" aria-label="Предпросмотр прицела"></canvas><small>На экране</small></div></div><div class="crosshair-presets">${Object.entries({...core.presets,custom:'Свой'}).map(([id,name])=>`<button type="button" data-crosshair-preset="${id}" aria-pressed="${settings.crosshairPreset===id}">${name}</button>`).join('')}</div><div class="crosshair-tools"><button data-crosshair-pen aria-pressed="true">Карандаш</button><button data-crosshair-eraser aria-pressed="false">Ластик</button><button data-crosshair-clear>Очистить</button><div class="crosshair-color">${colorControl('crosshairColor','Цвет прицела',settings.crosshairColor)}</div></div><div class="crosshair-size"><span>Размер прицела</span><div class="crosshair-size-controls"><button type="button" data-crosshair-size="-1" aria-label="Уменьшить прицел">−</button><input type="range" min="0.5" max="8" step="0.1" value="${settings.crosshairScale}" data-setting="crosshairScale" aria-label="Размер прицела"><button type="button" data-crosshair-size="1" aria-label="Увеличить прицел">+</button><output data-setting-value="crosshairScale">${settings.crosshairScale}×</output></div></div><label class="crosshair-range">Непрозрачность <input type="range" min="15" max="100" value="${settings.crosshairOpacity}" data-setting="crosshairOpacity" aria-label="Непрозрачность прицела"><output data-setting-value="crosshairOpacity">${settings.crosshairOpacity}</output></label><label class="crosshair-switch"><span>Чёрная обводка</span><input class="toggle" type="checkbox" data-setting="crosshairOutline" ${settings.crosshairOutline?'checked':''}></label><button type="button" class="crosshair-power" data-crosshair-toggle aria-pressed="${settings.crosshairEnabled}">${settings.crosshairEnabled?'Выключить прицел':'Включить прицел'}</button><small class="crosshair-note">Центр выбранного экрана. Прицел пропускает нажатия. Для игры используйте оконный режим без рамки.</small></section>`;}
export function initCrosshairEditor(app,getSettings,save){
 let stroke=null,erase=false;
 function refresh(settings=getSettings()){
  const bits=core.pixels(settings);
  app.querySelectorAll('[data-crosshair-toggle]').forEach(el=>{el.textContent=settings.crosshairEnabled?'Выключить прицел':'Включить прицел';el.setAttribute('aria-pressed',String(settings.crosshairEnabled));});
  app.querySelectorAll('[data-crosshair-size]').forEach(el=>el.disabled=Number(el.dataset.crosshairSize)<0?settings.crosshairScale<=.5:settings.crosshairScale>=8);
  app.querySelectorAll('[data-crosshair-grid]').forEach(canvas=>{const width=canvas.closest('.island')?210:252,ctx=core.prepareCanvas(canvas,width,width,window.devicePixelRatio||1);core.draw(ctx,bits,{cell:width/core.size,color:settings.crosshairColor,grid:true,outline:false});});
  app.querySelectorAll('[data-crosshair-preview]').forEach(canvas=>{
   const ctx=core.prepareCanvas(canvas,192,192,window.devicePixelRatio||1),cell=core.normalizeScale(settings.crosshairScale);
   if(!ctx)return;
   ctx.translate((192-core.size*cell)/2,(192-core.size*cell)/2);
   core.draw(ctx,bits,{preset:settings.crosshairPreset,cell,color:settings.crosshairColor,opacity:settings.crosshairOpacity,outline:settings.crosshairOutline});
  });
  app.querySelectorAll('[data-crosshair-preset]').forEach(el=>el.setAttribute('aria-pressed',String(settings.crosshairPreset===el.dataset.crosshairPreset)));
 }
 function point(event,canvas){const r=canvas.getBoundingClientRect();return [Math.max(0,Math.min(20,Math.floor((event.clientX-r.left)/r.width*21))),Math.max(0,Math.min(20,Math.floor((event.clientY-r.top)/r.height*21)))];}
 function paint(event){if(!stroke||event.pointerId!==stroke.id)return;const to=point(event,stroke.canvas);stroke.bits=core.line(stroke.bits,stroke.last,to,stroke.value);stroke.last=to;refresh({...getSettings(),crosshairPreset:'custom',crosshairPixels:stroke.bits});}
 function finish(event){if(!stroke||event&&event.pointerId!==stroke.id)return;const current=stroke;stroke=null;try{current.canvas.releasePointerCapture(current.id);}catch{}save({crosshairPreset:'custom',crosshairPixels:current.bits});}
 app.addEventListener('pointerdown',event=>{const canvas=event.target.closest('[data-crosshair-grid]');if(!canvas||stroke||![0,2].includes(event.button))return;event.preventDefault();const bits=core.pixels(getSettings()),p=point(event,canvas);stroke={canvas,id:event.pointerId,bits,last:p,value:erase||event.button===2?'0':'1'};canvas.setPointerCapture(event.pointerId);paint(event);});
 app.addEventListener('pointermove',paint);for(const type of ['pointerup','pointercancel','lostpointercapture'])app.addEventListener(type,finish);
 window.addEventListener('blur',()=>finish());
 app.addEventListener('contextmenu',event=>{if(event.target.matches('[data-crosshair-grid]'))event.preventDefault();});
 app.addEventListener('click',event=>{const el=event.target.closest('button');if(!el)return;
  if(el.hasAttribute('data-crosshair-toggle'))save({crosshairEnabled:!getSettings().crosshairEnabled});
  if(el.hasAttribute('data-crosshair-size'))save({crosshairScale:core.normalizeScale(getSettings().crosshairScale+Number(el.dataset.crosshairSize)*.1)});
  if(el.dataset.crosshairPreset)save({crosshairPreset:el.dataset.crosshairPreset});
  if(el.hasAttribute('data-crosshair-clear'))save({crosshairPreset:'custom',crosshairPixels:'0'.repeat(441)});
  if(el.matches('[data-crosshair-pen],[data-crosshair-eraser]')){erase=el.hasAttribute('data-crosshair-eraser');app.querySelectorAll('[data-crosshair-pen]').forEach(b=>b.setAttribute('aria-pressed',String(!erase)));app.querySelectorAll('[data-crosshair-eraser]').forEach(b=>b.setAttribute('aria-pressed',String(erase)));}
 });
 app.addEventListener('input',event=>{if(event.target.dataset.setting?.startsWith('crosshair'))refresh({...getSettings(),[event.target.dataset.setting]:event.target.type==='range'?Number(event.target.value):event.target.value});});
 return {refresh,cancel:()=>finish()};
}
