from pathlib import Path
import re,json,subprocess,os
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];src=root/'src';(root/'test-results').mkdir(exist_ok=True)
settings=json.loads(subprocess.check_output(['node','-p','JSON.stringify(require("./electron/settings.cjs").defaults)'],cwd=root))
settings.update(sounds=False,hoverExpand=False,showLyrics=True)
initial=dict(settings=settings,lyrics={'status':'ready','trackKey':'demo','synced':True,'lines':[{'at':0,'text':'Слова рядом с музыкой'},{'at':10,'text':'И всё — в вашем островке'},{'at':20,'text':'Следующая строка'}]},media=dict(available=True,active=True,trackKey='demo',title='Eclipse Radio',artist='EclipseIsland',source='YandexMusic.exe',duration=180,position=12,playing=False,canSeek=True,canToggle=True,canNext=True,canPrevious=True),weather={'status':'empty'},platform='win32',version='1.0.9',shortcuts={},monitors=[],capture={'status':'idle','settings':{},'recent':[]},tools={'entries':[],'recent':[],'settings':{}},transfers={'items':[]})
files=['winter.js','icons.js','model.js','browser-api.js','audio.js','controls.js','crosshair-core.js','crosshair-editor.js','lyrics-core.js','media-seek.js','app.js']
js='\n'.join(re.sub(r'^export ', '', re.sub(r'^import .*;\s*$', '',(src/name).read_text(),flags=re.M),flags=re.M)+ ('\nconst esc=escapeHTML;const escape=escapeHTML;' if name=='model.js' else '') for name in files)
fixture='''const fixture=INITIAL;let listener;window.saved=[];window.volumeCalls=[];window.island={volume:async delta=>{window.volumeCalls.push(delta);return {ok:true,level:52,muted:false}},init:async()=>fixture,on:fn=>listener=fn,save:async value=>{fixture.settings=value;window.saved.push(value);return value},bounds:()=>{},media:async()=>({ok:true}),showSettings:()=>{},captureSources:async()=>[]};window.dispatchState=(type,value)=>listener({type,value});'''.replace('INITIAL',json.dumps(initial))
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,executable_path=os.environ.get('ECLIPSE_CHECK_BROWSER'),args=['--no-sandbox','--disable-dev-shm-usage'])
 page=browser.new_page(viewport={'width':600,'height':760},device_scale_factor=1);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 css=(src/'styles.css').read_text()+'\n'+(src/'overlay.css').read_text()
 page.set_content('<html class="overlay-document"><head><style>'+css+'</style></head><body class="overlay-mode"><div id="app"></div><div id="toast"></div></body></html>')
 page.add_script_tag(content=fixture+'\n'+js);page.wait_for_selector('.island')
 initial_width=page.locator('.island').bounding_box()['width']
 page.locator('.island-compact').hover();page.mouse.wheel(0,-100);page.wait_for_timeout(120)
 assert page.evaluate('window.volumeCalls.at(-1)')==2
 assert page.locator('[data-system-volume-value]').inner_text()=='52%'
 assert page.locator('[data-system-volume]').is_visible()
 page.wait_for_timeout(1250);assert page.locator('[data-system-volume]').is_hidden()
 page.evaluate("window.dispatchState('lyrics',{status:'ready',trackKey:'demo',synced:true,lines:[{at:0,text:'Отомстим не за всё, обиды запомним и отпустим'}]})")
 page.wait_for_timeout(80);middle_width=page.locator('.island').bounding_box()['width'];page.wait_for_timeout(700)
 final_box=page.locator('.island').bounding_box();assert initial_width<middle_width<final_box['width'],(initial_width,middle_width,final_box)
 assert abs(final_box['x']+final_box['width']/2-300)<1,final_box
 assert page.locator('.compact-track').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
 page.evaluate("window.dispatchState('lyrics',{status:'ready',trackKey:'demo',synced:true,lines:[{at:0,text:'Коротко'}]})")
 page.wait_for_timeout(80);shrinking=page.locator('.island').bounding_box()['width'];page.wait_for_timeout(700);assert initial_width<=page.locator('.island').bounding_box()['width']<shrinking<final_box['width']
 page.evaluate("window.dispatchState('lyrics',fixture.lyrics)")
 page.locator('[data-expand]').click();page.locator('[data-island-tab="music"]').click();page.wait_for_timeout(450)
 assert page.locator('.compact-track').inner_text()=='И всё — в вашем островке'
 assert page.locator('[data-lyrics],.lyrics-card').count()==0

 page.evaluate("window.dispatchState('lyrics',{status:'error',trackKey:'demo',reason:'network'})")
 assert 'Не удалось загрузить' in page.locator('[data-lyrics-state]').inner_text()
 page.evaluate("()=>{window.island.retryLyrics=async()=>{window.dispatchState('lyrics',fixture.lyrics);return {ok:true}}}")
 page.locator('[data-lyrics-retry]').click();assert page.locator('.compact-track').inner_text()=='И всё — в вашем островке'
 page.evaluate("window.dispatchState('lyrics',{status:'ready',trackKey:'demo',synced:false,text:'Первая строка\\nВторая строка'})")
 assert page.locator('.compact-track').inner_text()=='Первая строка'
 page.locator('[data-lyric-step="1"]').click();assert page.locator('.compact-track').inner_text()=='Вторая строка'
 page.evaluate("window.dispatchState('lyrics',fixture.lyrics)")
 page.screenshot(path=str(root/'test-results/music-109.png'))
 page.locator('[data-island-tab="crosshair"]').click();page.wait_for_timeout(450)
 grid=page.locator('[data-crosshair-grid]');box=grid.bounding_box();assert 208<=box['width']<=212,box
 page.locator('[data-crosshair-clear]').click()
 page.mouse.move(box['x']+7,box['y']+7);page.mouse.down();page.mouse.move(box['x']+box['width']-6,box['y']+box['height']-6,steps=20);page.mouse.up();page.wait_for_timeout(100)
 saved=page.evaluate('window.saved.at(-1)');assert saved['crosshairPreset']=='custom';assert saved['crosshairPixels'].count('1')>=21,saved
 page.locator('[data-crosshair-preset="ring"]').click();assert page.evaluate('window.saved.at(-1).crosshairPreset')=='ring'
 assert page.locator('[data-setting-value="crosshairOpacity"]').inner_text()=='100%'
 power=page.locator('[data-crosshair-toggle]');assert power.inner_text()=='Включить прицел'
 power.click();assert page.evaluate('window.saved.at(-1).crosshairEnabled');assert power.inner_text()=='Выключить прицел'
 power.click();assert not page.evaluate('window.saved.at(-1).crosshairEnabled');assert power.inner_text()=='Включить прицел'
 power.click()
 size=page.locator('[data-setting="crosshairScale"]');size.press('ArrowLeft');assert abs(page.evaluate('window.saved.at(-1).crosshairScale')-1.9)<.01
 page.locator('[data-crosshair-size="1"]').click();assert page.evaluate('window.saved.at(-1).crosshairScale')==2
 page.locator('[data-crosshair-size="-1"]').click();assert abs(page.evaluate('window.saved.at(-1).crosshairScale')-1.9)<.01
 assert page.locator('[data-setting-value="crosshairScale"]').inner_text()=='1.9×'
 size.fill('0.7');size.press('ArrowLeft');assert abs(page.evaluate('window.saved.at(-1).crosshairScale')-.6)<.01
 page.locator('[data-color-target="crosshairColor"]').click();page.locator('[data-pick-hex="#5b9dff"]').click();page.locator('[data-picker-apply]').click();assert page.evaluate('window.saved.at(-1).crosshairColor')=='#5b9dff'
 page.wait_for_timeout(200);page.screenshot(path=str(root/'test-results/crosshair-109.png'))
 assert not errors,errors
 # Verify tab/footer bounds at 80/100/120% without hard clipping.
 for scale in [80,100,120]:
  page.evaluate('(scale)=>window.dispatchState("settings",{...fixture.settings,scale})',scale);page.wait_for_timeout(450)
  bounds=page.locator('.island').bounding_box();assert bounds['x']>=0 and bounds['y']+bounds['height']<=760,bounds
  footer=page.locator('.island-bottom').bounding_box();assert footer['y']+footer['height']<=bounds['y']+bounds['height']+1,(bounds,footer)
 print(json.dumps({'errors':errors,'pixelStroke':'passed','presets':'passed','scale80_100_120':'passed'}));browser.close()
