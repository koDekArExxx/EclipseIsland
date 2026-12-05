using System.Text.Json;
static class VoicePhrases {
 internal static readonly Dictionary<string,string[]> Aliases=new(){
  ["пауза"]=new[]{"пауза","поставь на паузу","поставить на паузу","приостанови музыку","приостановить музыку","останови музыку","остановить музыку","пауза музыки"},
  ["продолжить"]=new[]{"продолжить","продолжи","воспроизвести","воспроизведи","продолжи музыку","продолжить музыку","возобнови музыку","возобновить музыку","включи музыку","включить музыку","играй"},
  ["следующий"]=new[]{"следующий","след","следующий трек","следующая песня","переключи трек","переключи песню","включи следующий трек","включи следующую песню","трек вперед"},
  ["предыдущий"]=new[]{"предыдущий","предыдущ","предыдущий трек","предыдущая песня","прошлый трек","прошлая песня","включи предыдущий трек","включи предыдущую песню","трек назад"},
  ["громче"]=new[]{"громче","сделай громче","погромче","увеличь громкость","увеличить громкость","прибавь громкость","прибавить громкость","добавь громкости","подними громкость"},
  ["тише"]=new[]{"тише","сделай тише","потише","уменьши громкость","уменьшить громкость","убавь громкость","убавить громкость","убери громкость","снизь громкость"},
  ["откати"]=new[]{"откати","от кати","сохрани повтор","сохранить повтор","сохрани момент","сохранить момент","сохрани последние секунды","сохранить последние секунды","сделай повтор"},
  ["начни запись"]=new[]{"начни запись","начать запись","включи запись","включить запись","запусти запись","запустить запись","запиши экран","записать экран","начни запись экрана"},
  ["закончи запись"]=new[]{"закончи запись","закончить запись","останови запись","остановить запись","заверши запись","завершить запись","выключи запись","выключить запись","стоп запись","сохрани запись","сохранить запись"},
  ["скрыть остров"]=new[]{"скрыть остров","можно скрыть остров","спрячь остров","спрятать остров","убери остров","убрать остров","скрыть островок","спрячь островок"},
  ["показать остров"]=new[]{"показать остров","покажи остров","верни остров","вернуть остров","покажи островок","верни островок","отобрази остров","отобразить остров"},
 };
 internal static readonly string[] ActionPhrases=Aliases.Values.SelectMany(phrases=>phrases).Distinct().ToArray();
 internal static string? Canonical(string phrase)=>Aliases.FirstOrDefault(group=>group.Value.Contains(phrase)).Key;
 // Alternatives are intentionally present so ordinary speech need not be
 // forced into the closest executable command.
 internal static readonly string[] OtherPhrases={"папа","папу","пара","погода","привет","спасибо","да","нет","музыка","запись","стоп","как дела","не надо","включи свет","включи музыку","выключи музыку","открой окно","сегодня хорошая погода","не начинай запись","не закончи запись","не пауза","не продолжай","не громче","не тише","не следующий","не предыдущий","не от кати","не продолжить","папа сказал продолжить"};
 internal static readonly string[] Grammar=ActionPhrases.Concat(OtherPhrases).Concat(ActionPhrases.Select(phrase=>"не "+phrase)).Distinct().SelectMany(p=>new[]{p,"эклипс "+p}).Concat(new[]{"эклипс","алиса пауза","остров пауза","[unk]"}).ToArray();
 internal static readonly string[] VerificationGrammar=ActionPhrases.Concat(OtherPhrases).Concat(ActionPhrases.Select(phrase=>"не "+phrase)).Distinct().Concat(new[]{"эклипс","[unk]"}).ToArray();
 static string Json(string[] grammar)=>JsonSerializer.Serialize(grammar,new JsonSerializerOptions{Encoder=System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping});
 internal static readonly string GrammarJson=Json(Grammar);
 internal static readonly string VerificationGrammarJson=Json(VerificationGrammar);

 internal record Result(string status,string? command,double confidence,double commandStart=0,string? reason=null);
 internal static string Clean(string text)=>string.Join(' ',text.ToLowerInvariant().Replace('ё','е').Replace(',', ' ').Replace('!', ' ').Replace('?', ' ').Replace('.', ' ').Split((char[]?)null,StringSplitOptions.RemoveEmptyEntries));
 internal static bool SplitWake(string text,out string command){string value=Clean(text);foreach(string name in new[]{"эклипс","еклипс","э клипс"}){if(value==name){command="";return true;}if(value.StartsWith(name+" ")){command=value[(name.Length+1)..];return true;}}command="";return false;}
 internal static bool WakeOnly(string text)=>SplitWake(text,out string rest)&&rest.Length==0;
 internal static string? Normalize(string text){if(!SplitWake(text,out string value))return null;return Canonical(value);}
 internal static bool Verify(string command,string speech,bool strict=false){
  if(!SplitWake(speech,out string value))return false;
  return VerifyCommand(command,value,strict);
 }
 internal static bool VerifyCommand(string command,string value,bool strict=false){
  if(Canonical(command) is string action&&Canonical(Clean(value))==action)return true;
  if(Canonical(command)=="пауза")return false;
  if(value.Length==0||value.Contains("[unk]"))return false;int words=value.Split(' ').Length,expected=command.Split(' ').Length;
  if(command=="откати"){if(words>2)return false;}else if(words!=expected)return false;
  string left=command.Replace(" ",""),right=value.Replace(" ","");if(Math.Abs(left.Length-right.Length)>Math.Max(1,left.Length/2))return false;
  var row=Enumerable.Range(0,right.Length+1).ToArray();for(int i=1;i<=left.Length;i++){int previous=row[0];row[0]=i;for(int j=1;j<=right.Length;j++){int old=row[j];row[j]=Math.Min(Math.Min(row[j]+1,row[j-1]+1),previous+(left[i-1]==right[j-1]?0:1));previous=old;}}
  return row[right.Length]<=Math.Max(1,left.Length/(strict?6:2));
 }
 internal static bool VerifyAction(string command,string text,IReadOnlyList<double> confidence){
  string? expected=Canonical(Clean(command)),actual=Canonical(Clean(text));
  return expected!=null&&expected==actual&&confidence.Count>0&&confidence.All(double.IsFinite)&&confidence.Average()>=(expected=="пауза"?.50:.45)&&confidence.Min()>=.12;
 }
 internal static Result Parse(string json){
  using var doc=JsonDocument.Parse(json);var root=doc.RootElement;
  if(!root.TryGetProperty("text",out var text)||text.ValueKind!=JsonValueKind.String||Normalize(text.GetString()??"") is not string command)return new("ignored",null,0);
  if(!root.TryGetProperty("result",out var words)||words.ValueKind!=JsonValueKind.Array)return new("uncertain",command,0,reason:"command");
  var confidences=new List<double>();foreach(var word in words.EnumerateArray()){if(!word.TryGetProperty("conf",out var value)||!value.TryGetDouble(out double confidence)||!double.IsFinite(confidence)||confidence<0||confidence>1)return new("uncertain",command,0,reason:"command");confidences.Add(confidence);}
  double commandStart=0;if(words.GetArrayLength()>1&&words[0].TryGetProperty("end",out var end)&&end.TryGetDouble(out double seconds)&&double.IsFinite(seconds)&&seconds>=.08&&seconds<=6)commandStart=seconds;
  double average=confidences.Count>1?confidences.Skip(1).Average():0;double threshold=0.40;
  bool wake=confidences.Count>=2&&confidences[0]>=.35&&commandStart>0;
  bool action=average>=threshold&&confidences.Min()>=.10;
  return new(wake&&action?"recognized":"uncertain",command,average,commandStart,wake?"command":"wake");
 }
}
