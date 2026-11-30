using System.Runtime.InteropServices;
using System.Text.Json;
static class Program{
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern void vosk_set_log_level(int level);
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern nint vosk_model_new([MarshalAs(UnmanagedType.LPUTF8Str)]string path);
 [DllImport("vosk",CallingConvention=CallingConvention.Cdecl)]static extern void vosk_model_free(nint model);
 static void Main(string[] args){
  if(OperatingSystem.IsWindows())foreach(string name in new[]{"libwinpthread-1.dll","libgcc_s_seh-1.dll","libstdc++-6.dll"})NativeLibrary.Load(Path.Combine(Path.GetDirectoryName(Path.GetFullPath(args[0]))!,name));
  nint library=NativeLibrary.Load(Path.GetFullPath(args[0]));NativeLibrary.SetDllImportResolver(typeof(Program).Assembly,(name,_,_)=>name=="vosk"?library:0);vosk_set_log_level(-1);nint model=vosk_model_new(Path.GetFullPath(args[1]));if(model==0)throw new Exception("Model load failed");
  var seen=new HashSet<string>();int positives=0,matched=0,negatives=0;var failures=new List<string>();
  try{using var manifest=JsonDocument.Parse(File.ReadAllText(args[2]));foreach(var item in manifest.RootElement.EnumerateArray()){
   string name=item.GetProperty("name").GetString()!,expected=item.GetProperty("expected").GetString()!;byte[] pcm=File.ReadAllBytes(Path.Combine(Path.GetDirectoryName(Path.GetFullPath(args[2]))!,item.GetProperty("file").GetString()!));var commands=new List<string>();var feedback=new List<string>();
   using(var decoder=new VoiceRecognizer(model,value=>{var packet=JsonSerializer.SerializeToElement(value);if(packet.GetProperty("type").GetString()=="voice-command")commands.Add(packet.GetProperty("text").GetString()!);else feedback.Add(packet.ToString());})){
    for(int offset=0;offset<pcm.Length;offset+=6400){var chunk=pcm.AsSpan(offset,Math.Min(6400,pcm.Length-offset)).ToArray();decoder.Push(chunk,VoiceRecognizer.Rms(chunk));}
   }
   if(expected.Length==0){negatives++;if(commands.Count>0)throw new Exception("False command on non-command sample: "+name);Console.WriteLine("PASS rejection: "+name);}
   else{positives++;if(commands.Count==1&&commands[0]==expected){seen.Add(expected);matched++;Console.WriteLine("PASS "+name);}else{failures.Add(name);Console.WriteLine("MISS "+name+" => "+string.Join(",",commands)+" feedback="+string.Join(";",feedback));}}
  }}finally{vosk_model_free(model);}
  if(seen.Count!=9)throw new Exception("Not all nine actions recognized: "+string.Join(",",seen));
  if(matched!=positives)throw new Exception("A command fixture was not recognized");
  Console.WriteLine($"Production decoder: {matched}/{positives} synthetic command samples; all 9 commands, {negatives} negative samples without false actions");
 }
}
