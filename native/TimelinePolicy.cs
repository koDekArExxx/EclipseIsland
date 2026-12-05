using System;

internal static class TimelinePolicy
{
    const double MaxSeconds=604800;

    internal static (double Start, double End) Bounds(double start, double end, double minimum, double maximum)
    {
        if(end>start)return (start,end);
        if(maximum>minimum)return (minimum,maximum);
        return (start,start);
    }

    internal static (double Duration,double? Position) Read(double start,double end,double minimum,double maximum,double position)
    {
        var bounds=Bounds(start,end,minimum,maximum);
        double duration=bounds.End-bounds.Start;
        if(!double.IsFinite(position))return (duration,null);
        var relative=Math.Max(0,position-bounds.Start);
        // A missing span must not clamp a real position to zero. An all-zero
        // snapshot, however, cannot tell us where the track actually is.
        if(duration<=0)return (0,relative>0&&relative<=MaxSeconds?relative:null);
        return (duration,Math.Min(relative,duration));
    }

    internal static double? Advance(double? position,double duration,bool playing,double rate,double elapsed)
    {
        if(position is not double value)return null;
        var advance=playing&&double.IsFinite(elapsed)&&elapsed>=0&&elapsed<=MaxSeconds?elapsed*Rate(rate):0;
        return Math.Clamp(value+advance,0,duration>0?duration:MaxSeconds);
    }

    internal static double Rate(double value)=>double.IsFinite(value)&&value>0?value:1;

    internal static long? SeekTicks(double seconds,double start,double end,double minimum,double maximum)
    {
        var bounds=Bounds(start,end,minimum,maximum);
        if(bounds.End<=bounds.Start)return null;
        var lower=Math.Max(bounds.Start,minimum);
        var upper=maximum>lower?Math.Min(bounds.End,maximum):bounds.End;
        if(upper<=lower)return null;
        return (long)(Math.Clamp(bounds.Start+seconds,lower,upper)*TimeSpan.TicksPerSecond);
    }
}
