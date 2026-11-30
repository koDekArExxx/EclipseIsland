using System.Text.Json;
class FakeVoiceEngine:IVoiceEngine{public List<byte[]> Frames=new();public List<string> Events=new();public int Endpoint;public bool RejectVerification;public bool EmptyVerification{get;set;}public bool Verify(string c,IReadOnlyList<byte[]> audio,double confidence=1)=>!RejectVerification;public string Value=Program.Phrase("эклипс пауза",.76);public int Accept(byte[] b){Frames.Add(b);return Endpoint;}public string Result(){Events.Add("result");return Value;}public string Final(){Events.Add("final");return Value;}public void Reset()=>Events.Add("reset");public void Dispose()=>Events.Add("dispose");}
class StalledStream:MemoryStream{public override async ValueTask<int> ReadAsync(Memory<byte> buffer,CancellationToken stop=default){await Task.Delay(Timeout.Infinite,stop);return 0;}}
static class Program{
 internal static string Phrase(string text,double confidence=.99)=>JsonSerializer.Serialize(new{text,result=text.Split(' ').Select((word,i)=>new{word,conf=i==0&&word=="эклипс"?.99:confidence,start=i*.5,end=(i+1)*.5})});
 static void Check(bool value,string name){if(!value)throw new Exception(name);Console.WriteLine("PASS "+name);}
 static List<JsonElement> QuietPackets(FakeVoiceEngine engine,short sample=20,int repeats=2){var packets=new List<JsonElement>();using var decoder=new VoiceRecognizer(engine,value=>packets.Add(JsonSerializer.SerializeToElement(value)));var pcm=new byte[6400];for(int i=0;i<pcm.Length;i+=2){pcm[i]=(byte)(sample&255);pcm[i+1]=(byte)((sample>>8)&255);}for(int i=0;i<repeats;i++)decoder.Push(pcm,Math.Abs(sample));for(int i=0;i<14;i++)decoder.Push(new byte[6400],0);return packets;}
 static async Task Main(string[] args){
  Check(System.Runtime.InteropServices.Marshal.SizeOf<VoiceDevices.Caps>()==80,"Unicode waveIn capabilities have the expected native layout");
  var devices=new[]{new VoiceDevices.Device(7,"endpoint:usb","USB"),new VoiceDevices.Device(2,"endpoint:headset","Headset")};
  Check(VoiceDevices.Resolve("default",devices)==uint.MaxValue,"default microphone uses the Windows mapper");
  Check(VoiceDevices.Resolve("endpoint:usb",devices)==7&&VoiceDevices.Resolve("endpoint:usb",new[]{new VoiceDevices.Device(1,"endpoint:usb","USB")})==1,"persisted endpoint ID resolves the device after numeric reordering");
  try{VoiceDevices.Resolve("endpoint:unplugged",devices);throw new Exception("Unplugged microphone accepted");}catch(InvalidOperationException error)when(error.Message.Contains("selected device unavailable")){Check(true,"unplugged selection fails instead of silently using a different microphone");}

  try{await VoiceFiles.ReadWithDeadline(new StalledStream(),new byte[16],CancellationToken.None,40);throw new Exception("No timeout");}catch(TimeoutException){Check(true,"stalled body read has a deadline");}
  using(var stop=new CancellationTokenSource(20)){try{await VoiceFiles.ReadWithDeadline(new StalledStream(),new byte[16],stop.Token,1000);throw new Exception("No cancellation");}catch(OperationCanceledException){Check(true,"user cancellation remains cancellation");}}
  Check(VoicePhrases.GrammarJson.Contains("пауза")&&!VoicePhrases.GrammarJson.Contains("\\u043"),"Vosk grammar contains literal UTF-8 Russian words, not unsupported Unicode escapes");
  Check(VoicePhrases.Verify("громче","эклипс короче")&&VoicePhrases.Verify("начни запись","эклипс начнём запись")&&!VoicePhrases.Verify("пауза","пауза")&&!VoicePhrases.Verify("начни запись","эклипс запись"),"verification requires wake and rejects unrelated speech");
  string moderate=JsonSerializer.Serialize(new{text="эклипс пауза",result=new[]{new{word="эклипс",conf=.58,start=.0,end=.4},new{word="пауза",conf=.68,start=.4,end=.9}}});
  Check(VoicePhrases.Parse(moderate).status=="recognized"&&QuietPackets(new FakeVoiceEngine{Value=moderate}).Any(p=>p.GetProperty("type").GetString()=="voice-command"),"moderate wake and action confidence can execute after independent confirmation");
  Check(VoicePhrases.Parse(moderate.Replace("0.58","0.2")).status=="uncertain","weak wake evidence still cannot execute");
  Check(VoicePhrases.VerifyAction("пауза","пауза",new[]{.62})&&!VoicePhrases.VerifyAction("пауза","папа",new[]{1.0})&&!VoicePhrases.VerifyAction("пауза","пара",new[]{1.0}),"action verifier recognizes moderate confidence and rejects papa-like words");
  Check(!VoicePhrases.VerifyAction("начни запись","не начинай запись",new[]{1.0,1.0,1.0})&&!VoicePhrases.VerifyAction("громче","включи свет",new[]{1.0,1.0})&&!VoicePhrases.VerifyAction("пауза","",Array.Empty<double>()),"unrelated, negated and empty action transcripts cannot execute");
  Check(VoicePhrases.VerifyAction("след","следующий",new[]{.8})&&VoicePhrases.VerifyAction("откати","от кати",new[]{.8,.8}),"equivalent action forms agree between both recognizers");
  foreach(var group in VoicePhrases.Aliases)foreach(string alias in group.Value){
   Check(VoicePhrases.Normalize("эклипс "+alias)==group.Key,"synonym normalizes: "+alias);
   Check(VoicePhrases.Parse(Phrase("эклипс "+alias)).status=="recognized","synonym parses: "+alias);
   Check(VoicePhrases.VerifyAction(group.Key,alias,new[]{.8}),"synonym verifies: "+alias);
   Check(VoicePhrases.Normalize(alias)==null&&VoicePhrases.Normalize("эклипс не "+alias)==null,"synonym requires wake and rejects negation: "+alias);
   Check(VoicePhrases.Grammar.Contains("эклипс "+alias)&&VoicePhrases.VerificationGrammar.Contains(alias),"both decoders include synonym: "+alias);
  }
  var barelyAudible=new byte[6400];for(int i=0;i<barelyAudible.Length;i+=2)barelyAudible[i]=3;
  var sensitive=new VoiceInput();Check(sensitive.Observe(barelyAudible,3,false),"three-unit quiet speech opens the gate");
  var quietCalibration=new byte[6400];for(int i=0;i<quietCalibration.Length;i+=2)quietCalibration[i]=20;
  var transient=new byte[6400];for(int i=0;i<transient.Length;i+=2){transient[i]=0x10;transient[i+1]=0x27;}
  sensitive.Calibrate(new[]{quietCalibration,quietCalibration,quietCalibration,transient});Check(sensitive.Gain>64&&sensitive.Gain<=128,"isolated loud transient does not suppress quiet-phrase gain");
  var alternating=new byte[16];alternating[2]=100;Check(VoiceRecognizer.Rms(alternating)>0,"RMS includes samples between the former stride positions");
  Check(VoicePhrases.VerifyAction("предыдущий","предыдущий",new[]{.52})&&!VoicePhrases.VerifyAction("пауза","пауза",new[]{.49}),"moderate long-command confidence is accepted while pause keeps its stricter threshold");
  string softWake=moderate.Replace("0.58","0.38");
  Check(VoicePhrases.Parse(softWake).status=="recognized"&&QuietPackets(new FakeVoiceEngine{Value=softWake}).Any(p=>p.GetProperty("type").GetString()=="voice-command"),"ordinary softer wake reaches independent verification");
  Check(!QuietPackets(new FakeVoiceEngine{RejectVerification=true,Value=softWake}).Any(p=>p.GetProperty("type").GetString()=="voice-command"),"soft wake never bypasses independent action confirmation");
  var conditioner=new VoiceInput();var reference=new byte[6400];for(int i=0;i<reference.Length;i+=2)reference[i]=20;
  Check(conditioner.Observe(reference,20,false),"very quiet input below the former gate starts speech capture");
  conditioner.Calibrate(new[]{reference});var boosted=VoiceInput.ApplyGain(reference,conditioner.Gain,out double boost);Check(boost>1&&Math.Abs(VoiceRecognizer.Rms(boosted)-1800)<1,"automatic gain brings a quiet phrase into the recognizer range");
  var louder=(byte[])reference.Clone();for(int i=0;i<louder.Length;i+=2)louder[i]=40;var stable=VoiceInput.ApplyGain(louder,conditioner.Gain);Check(Math.Abs(VoiceRecognizer.Rms(stable)/VoiceRecognizer.Rms(boosted)-2)<.01,"one phrase keeps the same gain instead of pumping phoneme volume");
  var peak=new byte[6400];for(int i=0;i<peak.Length;i+=2){peak[i]=0x10;peak[i+1]=0x27;}var limited=VoiceInput.ApplyGain(peak,64,out double peakGain);Check(peakGain==3&&VoiceRecognizer.Rms(limited)==30000,"peak limiting prevents amplified PCM overflow");
  var noiseGate=new VoiceInput();for(int i=0;i<30;i++)noiseGate.Observe(reference,30,false);Check(!noiseGate.Observe(reference,30,false)&&noiseGate.Observe(reference,60,false),"steady background noise raises the gate while speech above it remains audible");
  Check(VoicePhrases.Parse(Phrase("эклипс пауза",.76)).status=="recognized"&&VoicePhrases.Verify("пауза","эклипс пауза",true)&&!VoicePhrases.Verify("пауза","эклипс папа",true),"quiet pause still requires the exact action");
  foreach(string bare in new[]{"пауза","продолжить","следующий","предыдущий","громче","тише","откати","начни запись","закончи запись","остров пауза","алиса пауза","пауза эклипс","эклипс"})Check(!QuietPackets(new FakeVoiceEngine{Value=Phrase(bare)}).Any(p=>p.GetProperty("type").GetString()=="voice-command"),"reject missing or misplaced wake: "+bare);
  Check(!QuietPackets(new FakeVoiceEngine{RejectVerification=true,EmptyVerification=true,Value=Phrase("эклипс пауза")}).Any(p=>p.GetProperty("type").GetString()=="voice-command"),"pause never bypasses papa verification");
  Check(QuietPackets(new FakeVoiceEngine{Value=Phrase("эклипс громче")},4).Any(p=>p.GetProperty("type").GetString()=="voice-command"),"confident quiet wake phrase survives at four PCM units with independent action verification");
  Check(VoicePhrases.Normalize("ЕКЛИПС, ПАУЗА!")=="пауза"&&VoicePhrases.Normalize("Эклипс, продолжить")=="продолжить","pause and continue remain separate named commands");
  var engine=new FakeVoiceEngine();var packets=new List<JsonElement>();using(var decoder=new VoiceRecognizer(engine,value=>packets.Add(JsonSerializer.SerializeToElement(value)))){
   var quiet=new byte[6400];for(int i=0;i<quiet.Length;i+=2)quiet[i]=80;
   Check(Math.Abs(VoiceRecognizer.Rms(quiet)-80)<0.01,"quiet speech RMS is measured in PCM16 units");
   for(int i=0;i<20;i++)decoder.Push(new byte[6400],0);Check(engine.Frames.Count==0,"idle silence never runs the decoder");
   decoder.Push(quiet,80);decoder.Push(quiet,80);Check(engine.Frames.Count==5,"quiet speech triggers capture with bounded pre-roll");
   for(int i=0;i<14;i++)decoder.Push(new byte[6400],0);Check(engine.Events.SequenceEqual(new[]{"final","reset"})&&packets.Count==1&&packets[0].GetProperty("type").GetString()=="voice-command","unfinished phrase is finalized before reset, including 76 percent confidence");
   int count=engine.Frames.Count;for(int i=0;i<20;i++)decoder.Push(new byte[6400],0);Check(engine.Frames.Count==count,"completed command does not keep decoding or fire again on silence");
  }
  var endpointEngine=new FakeVoiceEngine{Endpoint=1};int completed=0;using(var decoder=new VoiceRecognizer(endpointEngine,value=>completed++)){decoder.Push(new byte[6400],80);decoder.Push(new byte[6400],80);for(int i=0;i<20;i++)decoder.Push(new byte[6400],0);Check(completed==1&&endpointEngine.Events.SequenceEqual(new[]{"result","reset"}),"normal decoder endpoint emits once without an extra final result");}
  Check(VoicePhrases.Parse(Phrase("неизвестная речь")).status=="ignored"&&VoicePhrases.Parse(Phrase("эклипс пауза",.2)).status=="uncertain","unknown speech and uncertain actions do not execute");
  string root=Path.GetFullPath("test-results/voice-files-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(root);string assets=Path.GetFullPath(args[0]);var events=new List<string>();
  try{
   await VoiceFiles.Prepare(root,value=>events.Add(JsonSerializer.Serialize(value)),CancellationToken.None,assets);
   Check(File.Exists(Path.Combine(root,VoiceFiles.Model,"am/final.mdl"))&&File.Exists(Path.Combine(root,VoiceFiles.Engine,"libvosk.dll"))&&!events.Any(x=>x.Contains("downloading")),"complete components prepare offline without a network request");
   events.Clear();await VoiceFiles.Prepare(root,value=>events.Add(JsonSerializer.Serialize(value)),CancellationToken.None,Path.Combine(root,"missing-assets"));Check(events.Count==0,"validated cache reuses the model without network or extraction");
   string bad=Path.Combine(root,"bad");Directory.CreateDirectory(bad);await File.WriteAllTextAsync(Path.Combine(bad,"engine.zip"),"corrupt");
   try{await VoiceFiles.Prepare(Path.Combine(root,"corrupt-cache"),_=>{},CancellationToken.None,bad);throw new Exception("Corrupt bundle accepted");}catch(IOException error)when(error.Message.Contains("checksum")){Check(true,"corrupt bundled archive is rejected before extraction");}
   Check(!Directory.GetDirectories(Path.Combine(root,"corrupt-cache"),".stage-*").Any(),"failed preparation removes its temporary stage");
  }finally{Directory.Delete(root,true);}
 }
}
