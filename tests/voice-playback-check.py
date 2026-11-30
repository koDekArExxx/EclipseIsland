"""Optional real Chromium smoke: voice settings UI and H.264 replay decoding/seek."""
from pathlib import Path
import os,json,subprocess,http.server,threading,functools,re
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];out=root/'test-results';out.mkdir(exist_ok=True)
clip=out/'preview-smoke.mp4';source=out/'preview-source.mp4'
clip.unlink(missing_ok=True)
subprocess.run(['/usr/bin/ffmpeg','-hide_banner','-v','error','-y','-f','lavfi','-i','testsrc2=size=320x180:rate=60','-f','lavfi','-i','sine=sample_rate=48000','-t','4','-c:v','libx264','-threads','2','-preset','veryfast','-bf','2','-g','60','-c:a','aac','-movflags','+frag_keyframe+empty_moov',str(source)],check=True)
subprocess.run(['node','-e',r"""
const fs=require('node:fs/promises'),path=require('node:path');const {ReplayMuxer}=require('./electron/replay-muxer.cjs'),{exportMP4}=require('./electron/mp4-export.cjs');
(async()=>{const root=path.resolve('test-results/preview-mux');await fs.mkdir(root,{recursive:true});const entries=[],muxer=new ReplayMuxer('/usr/bin/ffmpeg',root,x=>entries.push(x));await muxer.append(await fs.readFile('test-results/preview-source.mp4'));await muxer.finish();const list=path.join(root,'list.ffconcat');await fs.writeFile(list,'ffconcat version 1.0\n'+entries.map(x=>"file '"+x.file+"'\nduration "+x.duration).join('\n')+'\n');await exportMP4({file:path.resolve('test-results/preview-smoke.webm'),concatFile:list,duration:entries.reduce((sum,x)=>sum+x.duration,0),videoCodec:'h264',audioCodec:'aac'},{},()=>{},{binary:'/usr/bin/ffmpeg'});})().catch(error=>{console.error(error);process.exitCode=1});
"""],cwd=root,check=True)
settings=json.loads(subprocess.check_output(['node','-p','JSON.stringify(require("./electron/settings.cjs").defaults)'],cwd=root))
capture=json.loads(subprocess.check_output(['node','-p','JSON.stringify(require("./electron/capture-store.cjs").defaults)'],cwd=root))
initial={'settings':{**settings,'sounds':False},'voice':{'status':'off'},'media':{},'weather':{'status':'empty'},'platform':'win32','version':'1.0.9','monitors':[],'shortcuts':{},'capture':{'status':'idle','settings':capture,'recent':[]},'tools':{'entries':[],'recent':[],'settings':{}},'transfers':{'items':[]}}
class Server(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):
  if self.path.split('?')[0]=='/clip.mp4':
   size=clip.stat().st_size;match=re.match(r'bytes=(\d+)-(\d*)',self.headers.get('Range',''));start=int(match[1]) if match else 0;end=min(size-1,int(match[2]) if match and match[2] else size-1)
   self.send_response(206 if match else 200);self.send_header('Content-Type','video/mp4');self.send_header('Accept-Ranges','bytes');self.send_header('Content-Length',str(end-start+1))
   if match:self.send_header('Content-Range',f'bytes {start}-{end}/{size}')
   self.end_headers()
   with clip.open('rb') as source:source.seek(start);self.wfile.write(source.read(end-start+1))
  elif self.path=='/recording-preview.html':
   data=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>','',(root/'src/recording-preview.html').read_text()).encode();self.send_response(200);self.send_header('Content-Type','text/html');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
  else:super().do_GET()
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Server,directory=str(root/'src')));threading.Thread(target=server.serve_forever,daemon=True).start();base='http://127.0.0.1:'+str(server.server_port)
fixture='''const initial=INITIAL;window.saved=[];window.island={init:async()=>initial,on:fn=>window.pushState=fn,save:async value=>{initial.settings=value;window.saved.push(value);return value},bounds:()=>{},captureSources:async()=>[],launcherProcesses:async()=>({ok:true,items:[]}),activityHeartbeat:()=>{},voiceDevices:async()=>({ok:true,items:[{id:'endpoint:usb',name:'USB microphone'},{id:'endpoint:headset',name:'Headset microphone'}]}),retryVoice:async()=>{window.voiceRetries=(window.voiceRetries||0)+1;return {status:'preparing'}}};'''.replace('INITIAL',json.dumps(initial))
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path=os.environ.get('ECLIPSE_CHECK_BROWSER'),args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']);page=browser.new_page(viewport={'width':1180,'height':830});errors=[];page.on('pageerror',lambda error:errors.append(str(error)));page.add_init_script(fixture);page.goto(base+'/index.html');page.wait_for_selector('[data-nav="voice"]');page.locator('.sidebar [data-nav="voice"]').click();page.wait_for_selector('[data-setting="voiceEnabled"]',state='attached');assert page.locator('[data-setting="voiceEnabled"]').input_value()=='false'
  page.get_by_role('combobox',name='Включить голосовые команды').click();page.locator('[data-choice-value="true"]').click();page.wait_for_timeout(100);assert page.evaluate('window.saved.at(-1).voiceEnabled') is True
  page.get_by_role('combobox',name='Микрофон для голосовых команд').click();page.locator('[data-choice-value="endpoint:usb"]').click();page.wait_for_timeout(100);assert page.evaluate('window.saved.at(-1).voiceMicrophone')=='endpoint:usb'
  page.evaluate('window.pushState({type:"voice",value:{status:"downloading",progress:40}})');assert page.locator('[data-voice-retry]').is_visible();page.locator('[data-voice-retry]').click();page.wait_for_timeout(50);assert page.evaluate('window.voiceRetries')==1
  page.evaluate('window.pushState({type:"voice",value:{status:"listening",lastCommand:"начни запись",level:61,signal:true,microphone:"USB microphone"}})');assert 'Слушаю' in page.locator('[data-voice-status]').inner_text();assert page.locator('[data-voice-input-meter]').get_attribute('aria-valuenow')=='61';assert page.locator('[data-voice-input-monitor]').is_visible();page.evaluate('window.pushState({type:"voice",value:{status:"listening",recognition:"uncertain",heardCommand:"пауза",level:61,signal:true,microphone:"USB microphone"}})');assert 'Неуверенно' in page.locator('[data-voice-recognition]').inner_text();page.evaluate('window.pushState({type:"voice",value:{status:"listening",recognition:"executed",heardCommand:"пауза",level:61,signal:true,microphone:"USB microphone"}})');assert 'Команда отправлена' in page.locator('[data-voice-recognition]').inner_text();page.screenshot(path=str(out/'voice-settings.png'))
  player=browser.new_page(viewport={'width':1020,'height':720});player.on('pageerror',lambda error:errors.append(str(error)));player.add_init_script('window.recordingPreview={info:async()=>({name:"Replay smoke.mp4",url:'+json.dumps(base+'/clip.mp4')+',bytes:100000,duration:4,theme:{}}),action:async()=>({fullscreen:false,maximized:false}),onState:()=>{},onTheme:()=>{}};');player.goto(base+'/recording-preview.html')
  player.wait_for_function('document.querySelector("video").readyState>=2',timeout=10000);player.wait_for_function('document.querySelector("video").currentTime>.2',timeout=5000)
  player.locator('#play').click();player.evaluate('document.querySelector("video").currentTime=2.2');player.wait_for_function('Math.abs(document.querySelector("video").currentTime-2.2)<.15');assert player.evaluate('document.querySelector("video").error') is None;assert player.locator('#repair').is_hidden();player.screenshot(path=str(out/'replay-playback.png'));assert not errors,errors
  browser.close();print('Chromium: voice yes/no, live status, H.264/AAC video playback and seeking passed; no JS errors')
finally:server.shutdown()
