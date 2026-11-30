"""Optional dictionary/C API probe. Full production decoding is tested by scripts/test-voice.ps1.
Set ECLIPSE_VOSK_LIBRARY and ECLIPSE_VOSK_MODEL to extracted official components.
An optional 16 kHz mono PCM16 WAV and expected command can be passed as arguments.
"""
import ctypes as c,json,os,re,sys,wave
from pathlib import Path
source=(Path(__file__).resolve().parents[1]/'native/VoicePhrases.cs').read_text()
def phrases(name):return json.loads('['+re.search(name+r'=\{([^}]+)\}',source)[1]+']')
base=phrases('ActionPhrases')+phrases('OtherPhrases')
grammar=[x for p in base for x in (p,'эклипс '+p)]+['эклипс','алиса пауза','остров пауза','[unk]']
lib=c.CDLL(os.environ['ECLIPSE_VOSK_LIBRARY'])
def api(name,args,result):
 f=getattr(lib,name);f.argtypes=args;f.restype=result;return f
api('vosk_set_log_level',[c.c_int],None)(-1)
model=api('vosk_model_new',[c.c_char_p],c.c_void_p)(os.fsencode(os.environ['ECLIPSE_VOSK_MODEL']))
assert model,'Model failed to load'
find=api('vosk_model_find_word',[c.c_void_p,c.c_char_p],c.c_int)
new=api('vosk_recognizer_new_grm',[c.c_void_p,c.c_float,c.c_char_p],c.c_void_p)
accept=api('vosk_recognizer_accept_waveform',[c.c_void_p,c.c_char_p,c.c_int],c.c_int)
result=api('vosk_recognizer_result',[c.c_void_p],c.c_char_p)
free=api('vosk_recognizer_free',[c.c_void_p],None)
try:
 for word in {w for phrase in grammar if phrase!='[unk]' for w in phrase.split()}:
  assert find(model,word.encode())>=0,'Unsupported grammar word: '+word
 rec=new(model,16000,json.dumps(grammar,ensure_ascii=False).encode());assert rec
 api('vosk_recognizer_set_words',[c.c_void_p,c.c_int],None)(rec,1)
 try:
  for _ in range(15):
   data=b'\0'*6400
   if accept(rec,data,len(data)):assert not json.loads(result(rec))['text'],'Command on silence'
 finally:free(rec)
 print('Production grammar: every word exists in the model; silence triggers no command')
 if len(sys.argv)>1:
  with wave.open(sys.argv[1],'rb') as wav:
   assert (wav.getframerate(),wav.getnchannels(),wav.getsampwidth())==(16000,1,2)
   audio=wav.readframes(wav.getnframes())+b'\0'*64000
  rec=new(model,16000,json.dumps(grammar,ensure_ascii=False).encode());api('vosk_recognizer_set_words',[c.c_void_p,c.c_int],None)(rec,1);found=[]
  try:
   for i in range(0,len(audio),6400):
    data=audio[i:i+6400]
    if accept(rec,data,len(data)):
     value=json.loads(result(rec));words=value.get('result',[])
     if words and sum(w['conf'] for w in words)/len(words)>=.7:found.append(value['text'].replace('от кати','откати'))
  finally:free(rec)
  assert sys.argv[2] in found,found
  print('Expected command recognized above the API probe confidence threshold')
finally:api('vosk_model_free',[c.c_void_p],None)(model)
