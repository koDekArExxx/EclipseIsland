using System.Runtime.InteropServices;
using System.Text.Json;
static class Program {
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern void vosk_set_log_level(int level);
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern nint vosk_model_new([MarshalAs(UnmanagedType.LPUTF8Str)]string path);
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern void vosk_model_free(nint model);
 static void Main(string[] args){
  string libraryPath=Path.GetFullPath(args[0]);if(OperatingSystem.IsWindows())foreach(string name in new[]{"libwinpthread-1.dll","libgcc_s_seh-1.dll","libstdc++-6.dll"})NativeLibrary.Load(Path.Combine(Path.GetDirectoryName(libraryPath)!,name));
  nint library=NativeLibrary.Load(libraryPath);NativeLibrary.SetDllImportResolver(typeof(Program).Assembly,(name,_,_)=>name=="vosk"?library:0);vosk_set_log_level(-1);nint model=vosk_model_new(Path.GetFullPath(args[1]));if(model==0)throw new Exception("Model load failed");
  try {
   string folder=Path.GetFullPath(args[2]);var commands=new List<string>();var feedback=new List<string>();double seconds=0;
   using var decoder=new VoiceRecognizer(model,value=>{var p=JsonSerializer.SerializeToElement(value);if(p.GetProperty("type").GetString()=="voice-command")commands.Add(p.GetProperty("text").GetString()!);else if(p.TryGetProperty("reason",out var reason))feedback.Add(reason.GetString()??"unknown");});
   void Feed(string file,string? expected){int before=commands.Count;byte[] pcm=File.ReadAllBytes(Path.Combine(folder,file));seconds+=pcm.Length/32000d;for(int at=0;at<pcm.Length;at+=6400){var frame=pcm.AsSpan(at,Math.Min(6400,pcm.Length-at)).ToArray();decoder.Push(frame,VoiceRecognizer.Rms(frame));}if(expected==null){if(commands.Count!=before)throw new Exception("False action on "+file);}else if(commands.Count!=before+1||commands[^1]!=expected)throw new Exception($"Persistent recognizer failed after {seconds:F1}s on {file}; feedback={string.Join(',',feedback.TakeLast(3))}");}
   // A real application hears unrelated speech before the first command.
   for(int i=0;i<4;i++)Feed("negative-12-1.pcm",null);
   string[] names={"пауза","продолжить","следующий","предыдущий","громче","тише","откати","начни запись","закончи запись"};
   for(int round=0;round<4;round++)for(int i=0;i<names.Length;i++){Feed($"wake-{i}-{(round%2==0?"1":"0.008")}.pcm","эклипс "+names[i]);if(i%3==0)Feed("negative-1-1.pcm",null);}
   for(int i=0;i<names.Length;i++)Feed($"pause-after-name-{i}.pcm","эклипс "+names[i]);
   Feed("expired-name-0.pcm",null);Feed("wake-2-1.pcm","эклипс следующий");
   Console.WriteLine($"PASS persistent production recognizer: {commands.Count} named commands, {seconds:F1}s audio, unrelated speech and expired wake phrases; no restart between samples");
  }finally{vosk_model_free(model);}
 }
}
