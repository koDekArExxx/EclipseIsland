using System.Runtime.InteropServices;
using System.Text.Json;
// This class is shared by the Windows microphone host and real-model tests.
// Never discard an unfinished utterance just because our silence gate expires.
interface IVoiceEngine:IDisposable{int Accept(byte[] bytes);string Result();string Final();void Reset();bool EmptyVerification=>false;bool Verify(string command,IReadOnlyList<byte[]> audio,double confidence=1)=>true;bool VerifyAfterWake(string command,IReadOnlyList<byte[]> audio,double confidence,double start)=>Verify(command,audio,confidence);}
sealed class VoskVoiceEngine:IVoiceEngine {
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern nint vosk_recognizer_new(nint model,float rate);
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern nint vosk_recognizer_new_grm(nint model,float rate,[MarshalAs(UnmanagedType.LPUTF8Str)]string grammar);
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern void vosk_recognizer_set_words(nint recognizer,int words);
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern int vosk_recognizer_accept_waveform(nint recognizer,byte[] data,int length);
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern nint vosk_recognizer_result(nint recognizer);
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern nint vosk_recognizer_final_result(nint recognizer);
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern void vosk_recognizer_free(nint recognizer);
 public bool EmptyVerification{get;private set;}
 nint handle;readonly nint model;readonly string? grammar;VoskVoiceEngine? verifier;
 internal VoskVoiceEngine(nint source,bool constrained=true,string? grammar=null){model=source;this.grammar=constrained?grammar??VoicePhrases.GrammarJson:null;handle=Create();}
 nint Create(){nint next=grammar==null?vosk_recognizer_new(model,16000):vosk_recognizer_new_grm(model,16000,grammar);if(next==0)throw new InvalidOperationException("Voice grammar failed");vosk_recognizer_set_words(next,1);return next;}

 public int Accept(byte[] bytes)=>vosk_recognizer_accept_waveform(handle,bytes,bytes.Length);
 public string Result()=>Marshal.PtrToStringUTF8(vosk_recognizer_result(handle))??"{}";
 public string Final()=>Marshal.PtrToStringUTF8(vosk_recognizer_final_result(handle))??"{}";
 public void Reset(){
  // Vosk 0.3.45 Reset preserves its cumulative word clock. Our verification
  // crops audio relative to this utterance, so a reset handle must also start
  // its clock at zero. Keep the loaded model and replace only the decoder.
  nint next=Create(),previous=handle;handle=next;if(previous!=0)vosk_recognizer_free(previous);
 }
 public bool VerifyAfterWake(string command,IReadOnlyList<byte[]> audio,double confidence,double start){
  // Verify the action separately from the uncommon product name. The
  // action vocabulary includes confusable words and unrelated requests.
  bool Check(double boundary){int skip=Math.Max(0,(int)(boundary*16000)*2);var tail=new List<byte[]>();foreach(var bytes in audio){if(skip>=bytes.Length){skip-=bytes.Length;continue;}tail.Add(skip>0?bytes.AsSpan(skip).ToArray():bytes);skip=0;}return Verify(command,tail,confidence);}
  // Word boundaries are quantized to 30 ms. Retry only rejected phrases
  // with two bounded offsets, preserving independent action verification.
  return Check(start)||(confidence>=.40&&(Check(start-.06)||Check(start+.06)||Check(start-.12)||Check(start+.12)));
 }
 public bool Verify(string command,IReadOnlyList<byte[]> audio,double confidence=1){
  EmptyVerification=false;verifier??=new VoskVoiceEngine(model,true,VoicePhrases.VerificationGrammarJson);verifier.Reset();var text=new List<string>();var scores=new List<double>();
  void Collect(string json){using var doc=JsonDocument.Parse(json);var root=doc.RootElement;if(root.TryGetProperty("text",out var value)&&value.GetString() is string phrase&&phrase.Length>0){text.Add(phrase);if(root.TryGetProperty("result",out var words)&&words.ValueKind==JsonValueKind.Array)foreach(var word in words.EnumerateArray())scores.Add(word.TryGetProperty("conf",out var c)&&c.TryGetDouble(out double score)?score:0);}}

  foreach(var bytes in audio)if(verifier.Accept(bytes)==1)Collect(verifier.Result());
  // A short quiet word may finish in the constrained decoder before the
  // action decoder closes its endpoint. Flush bounded silence without making
  // the user wait or repeat the command.
  if(text.Count==0){var tail=new byte[6400];for(int i=0;i<6;i++)if(verifier.Accept(tail)==1)Collect(verifier.Result());}
  Collect(verifier.Final());EmptyVerification=text.Count==0;return VoicePhrases.VerifyAction(command,string.Join(' ',text),scores);
 }
 public void Dispose(){verifier?.Dispose();verifier=null;if(handle!=0){vosk_recognizer_free(handle);handle=0;}}
}
sealed class VoiceRecognizer:IDisposable {
 internal bool InputSignal{get;private set;}
 internal double InputRms{get;private set;}
 internal double InputGain{get;private set;}=1;
 readonly VoiceInput conditioner=new();
 readonly IVoiceEngine engine;bool disposed;readonly Action<object> send;readonly Queue<byte[]> preroll=new();readonly List<byte[]> utterance=new();readonly List<byte[]> pending=new();string? wakeSegment;double idleMS,elapsedMS,silenceMS;bool active,calibrated;
 internal VoiceRecognizer(nint model,Action<object> output):this(new VoskVoiceEngine(model),output){}
 internal VoiceRecognizer(IVoiceEngine decoder,Action<object> output){engine=decoder;send=output;}

 internal static double Rms(byte[] bytes){double energy=0;int count=0;for(int i=0;i+1<bytes.Length;i+=2){short sample=(short)(bytes[i]|bytes[i+1]<<8);energy+=(double)sample*sample;count++;}return count>0?Math.Sqrt(energy/count):0;}
 internal void Push(byte[] bytes,double rms){
  if(disposed)throw new ObjectDisposedException(nameof(VoiceRecognizer));double duration=bytes.Length/32.0;bool signal=conditioner.Observe(bytes,rms,active);InputSignal=signal;InputRms=rms;
  if(!active){if(!signal){InputGain=1;preroll.Enqueue(bytes);idleMS+=duration;while(preroll.Count>0&&idleMS>600)idleMS-=preroll.Dequeue().Length/32.0;return;}active=true;pending.AddRange(preroll);preroll.Clear();idleMS=0;}
  elapsedMS+=duration;silenceMS=signal?0:silenceMS+duration;
  if(!calibrated){pending.Add(bytes);if(elapsedMS<400)return;conditioner.Calibrate(pending);calibrated=true;foreach(var frame in pending)if(FeedAmplified(frame)){Idle();return;}pending.Clear();}
  else if(FeedAmplified(bytes)){Idle();return;}
  // Complete the phrase before resetting even if the decoder endpoint did not
  // fire. Quiet input is amplified at one consistent gain for the utterance.
  if(silenceMS>=2600||elapsedMS>=6000){Emit(engine.Final());engine.Reset();Idle();}
 }
 bool FeedAmplified(byte[] bytes){var amplified=VoiceInput.ApplyGain(bytes,conditioner.Gain,out double gain);InputGain=gain;InputRms=Rms(amplified);return Feed(amplified);}

 bool Feed(byte[] bytes){utterance.Add(bytes);int result=engine.Accept(bytes);if(result<0)throw new InvalidOperationException("Voice decoding failed");if(result!=1)return false;string json=engine.Result();using(var doc=JsonDocument.Parse(json)){string text=doc.RootElement.TryGetProperty("text",out var t)?t.GetString()??"":"";if(wakeSegment==null&&VoicePhrases.WakeOnly(text)&&doc.RootElement.TryGetProperty("result",out var words)&&words.GetArrayLength()>0&&words.EnumerateArray().All(w=>w.TryGetProperty("conf",out var c)&&c.GetDouble()>=.35)){wakeSegment=json;return false;}}Emit(json);engine.Reset();return true;}
 void Emit(string json){
  if(wakeSegment!=null){using var first=JsonDocument.Parse(wakeSegment);using var last=JsonDocument.Parse(json);string text=first.RootElement.GetProperty("text").GetString()+" "+(last.RootElement.TryGetProperty("text",out var t)?t.GetString():"");var words=new List<JsonElement>();foreach(var root in new[]{first.RootElement,last.RootElement})if(root.TryGetProperty("result",out var items))foreach(var word in items.EnumerateArray())words.Add(word.Clone());json=JsonSerializer.Serialize(new{text,result=words});}
  var value=VoicePhrases.Parse(json);if(value.status=="ignored")return;bool accepted=false;
  if(value.status=="recognized"){
   accepted=engine.VerifyAfterWake(value.command!,utterance,value.confidence,value.commandStart);

  }
  if(accepted)send(new{type="voice-command",text="эклипс "+value.command,confidence=value.confidence});else send(new{type="voice-feedback",status=value.status=="recognized"?"uncertain":value.status,command=value.command==null?null:"эклипс "+value.command,reason=value.status=="recognized"?"verification":value.reason});
 }

 void Idle(){wakeSegment=null;utterance.Clear();pending.Clear();conditioner.ResetGain();calibrated=false;active=false;silenceMS=elapsedMS=idleMS=0;preroll.Clear();}
 public void Dispose(){if(disposed)return;disposed=true;engine.Dispose();preroll.Clear();utterance.Clear();pending.Clear();}
}
