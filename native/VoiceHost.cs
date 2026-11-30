using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading.Channels;
using System.Text;

static class VoiceHost {
 [StructLayout(LayoutKind.Sequential,Pack=2)]struct Format{public ushort tag,channels;public uint rate,bytes;public ushort align,bits,size;}
 [StructLayout(LayoutKind.Sequential)]struct Header{public nint data;public uint length,recorded;public nuint user;public uint flags,loops;public nint next;public nuint reserved;}
 delegate void Callback(nint device,uint message,nuint instance,nint first,nint second);
 [DllImport("winmm.dll")]static extern uint waveInOpen(out nint input,uint device,ref Format format,Callback callback,nuint instance,uint flags);
 [DllImport("winmm.dll")]static extern uint waveInPrepareHeader(nint input,nint header,uint size);
 [DllImport("winmm.dll")]static extern uint waveInUnprepareHeader(nint input,nint header,uint size);
 [DllImport("winmm.dll")]static extern uint waveInAddBuffer(nint input,nint header,uint size);
 [DllImport("winmm.dll")]static extern uint waveInStart(nint input);
 [DllImport("winmm.dll")]static extern uint waveInReset(nint input);
 [DllImport("winmm.dll")]static extern uint waveInClose(nint input);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)]static extern uint GetShortPathName(string path,StringBuilder result,uint size);
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern void vosk_set_log_level(int level);
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern nint vosk_model_new([MarshalAs(UnmanagedType.LPUTF8Str)]string path);
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern void vosk_model_free(nint model);
 static readonly object Gate=new();static void Send(object data){lock(Gate)Console.WriteLine(JsonSerializer.Serialize(data));}
 static void Check(uint code){if(code!=0)throw new InvalidOperationException("Microphone unavailable: "+code);}
 public static async Task Run(string root,string assets="",string microphone="default"){
  using var stop=new CancellationTokenSource();_ =Task.Run(()=>{try{while(Console.ReadLine() is string line){if(line=="stop")break;}}finally{stop.Cancel();}});
  try{await VoiceFiles.Prepare(root,Send,stop.Token,assets);stop.Token.ThrowIfCancellationRequested();Send(new{type="voice-state",status="loading"});
   string engine=Path.Combine(root,VoiceFiles.Engine);foreach(string dll in new[]{"libwinpthread-1.dll","libgcc_s_seh-1.dll","libstdc++-6.dll"})NativeLibrary.Load(Path.Combine(engine,dll));nint library=NativeLibrary.Load(Path.Combine(engine,"libvosk.dll"));
   NativeLibrary.SetDllImportResolver(typeof(VoiceHost).Assembly,(name,_,_)=>name=="vosk"?library:0);vosk_set_log_level(-1);
   await Listen(Path.Combine(root,VoiceFiles.Model),stop,microphone);
  }catch(OperationCanceledException){}catch(Exception error){Send(new{type="voice-state",status="error",error=error.GetType().Name,message=error.Message});}
 }
 static async Task Listen(string modelPath,CancellationTokenSource stop,string microphone){
  nint model=0,input=0;bool stopping=false;var buffers=new List<(nint header,nint data)>();
  var chunks=Channel.CreateBounded<byte[]>(new BoundedChannelOptions(16){FullMode=BoundedChannelFullMode.DropOldest,SingleReader=true,SingleWriter=true});
  Callback callback=(device,message,_,pointer,_)=>{if(message!=0x3c0||stopping)return;try{var header=Marshal.PtrToStructure<Header>(pointer);if(header.recorded>0){var bytes=new byte[header.recorded];Marshal.Copy(header.data,bytes,0,bytes.Length);chunks.Writer.TryWrite(bytes);}if(!stopping)waveInAddBuffer(device,pointer,(uint)Marshal.SizeOf<Header>());}catch{stop.Cancel();}};
  try{
   var shortPath=new StringBuilder(32768);uint length=GetShortPathName(modelPath,shortPath,32768);if(length>0&&length<32768)modelPath=shortPath.ToString();
   model=vosk_model_new(modelPath);if(model==0)throw new InvalidOperationException("Voice model failed");
   using var decoder=new VoiceRecognizer(model,Send);
   stop.Token.ThrowIfCancellationRequested();
   var format=new Format{tag=1,channels=1,rate=16000,bytes=32000,align=2,bits=16};var devices=VoiceDevices.Enumerate();uint selected=VoiceDevices.Resolve(microphone,devices);Check(waveInOpen(out input,selected,ref format,callback,0,0x30000));
   for(int i=0;i<4;i++){nint data=Marshal.AllocHGlobal(6400),header=Marshal.AllocHGlobal(Marshal.SizeOf<Header>());buffers.Add((header,data));Marshal.StructureToPtr(new Header{data=data,length=6400},header,false);Check(waveInPrepareHeader(input,header,(uint)Marshal.SizeOf<Header>()));Check(waveInAddBuffer(input,header,(uint)Marshal.SizeOf<Header>()));}
   Check(waveInStart(input));Send(new{type="voice-state",status="listening",microphone=devices.FirstOrDefault(item=>item.index==selected)?.name??"Системный по умолчанию"});long lastLevelAt=0;int lastLevel=-1;bool lastSignal=false;double lastGain=1;
   await foreach(var bytes in chunks.Reader.ReadAllAsync(stop.Token)){
    double rms=VoiceRecognizer.Rms(bytes);decoder.Push(bytes,rms);long now=Environment.TickCount64;
    if(now-lastLevelAt>=500){lastLevelAt=now;int level=(int)Math.Clamp(Math.Round((20*Math.Log10(Math.Max(1,decoder.InputRms)/32768)+60)*100/60),0,100);bool signal=decoder.InputSignal;if(Math.Abs(level-lastLevel)>=2||signal!=lastSignal||Math.Abs(decoder.InputGain-lastGain)>=1){lastLevel=level;lastSignal=signal;lastGain=decoder.InputGain;Send(new{type="voice-level",level,signal,gain=Math.Round(decoder.InputGain,1)});}}
   }
  }catch(OperationCanceledException){}
  finally{stopping=true;if(input!=0){waveInReset(input);foreach(var p in buffers)waveInUnprepareHeader(input,p.header,(uint)Marshal.SizeOf<Header>());waveInClose(input);}foreach(var p in buffers){Marshal.FreeHGlobal(p.header);Marshal.FreeHGlobal(p.data);}GC.KeepAlive(callback);if(model!=0)vosk_model_free(model);}
 }
}
