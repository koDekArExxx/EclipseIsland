// Only the command recognizer uses this conditioning. Windows input volume and
// microphone audio in screen recordings are not changed.
sealed class VoiceInput {
 double noise=1,minimum=double.PositiveInfinity,windowMS;
 internal double Gain{get;private set;}=1;
 internal double Threshold=>Math.Max(3,noise*1.6);
 internal bool Observe(byte[] bytes,double rms,bool active){
  bool signal=rms>=(active?Math.Max(2,noise*1.25):Threshold);
  minimum=Math.Min(minimum,rms);windowMS+=bytes.Length/32.0;
  if(rms<noise)noise=noise*.65+rms*.35;
  if(windowMS>=1000){noise=noise*.75+minimum*.25;minimum=double.PositiveInfinity;windowMS=0;}
  return signal;
 }
 internal void Calibrate(IEnumerable<byte[]> frames){
  var levels=frames.Select(VoiceRecognizer.Rms).Where(level=>level>0).Order().ToArray();
  // Ignore an isolated peak in the pre-roll when selecting one gain for the phrase.
  double reference=levels.Length>0?Math.Max(1,levels[(levels.Length-1)*3/4]):1;
  Gain=Math.Clamp(1800/reference,1,128);
 }
 internal void ResetGain()=>Gain=1;
 internal static byte[] ApplyGain(byte[] bytes,double requested)=>ApplyGain(bytes,requested,out _);
 internal static byte[] ApplyGain(byte[] bytes,double requested,out double actual){
  actual=1;if(requested<=1.01)return bytes;int peak=0;for(int i=0;i+1<bytes.Length;i+=2)peak=Math.Max(peak,Math.Abs((int)(short)(bytes[i]|bytes[i+1]<<8)));
  actual=Math.Max(1,Math.Min(requested,peak>0?30000.0/peak:requested));if(actual<=1.01)return bytes;
  var output=new byte[bytes.Length];for(int i=0;i+1<bytes.Length;i+=2){short value=(short)Math.Clamp(Math.Round((short)(bytes[i]|bytes[i+1]<<8)*actual),short.MinValue,short.MaxValue);output[i]=(byte)(value&255);output[i+1]=(byte)((value>>8)&255);}return output;
 }
}
