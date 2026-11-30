using System;

internal static class TimelinePolicy
{
	public static double Duration(double start, double end)
	{
		return Math.Max(0.0, end - start);
	}

	public static double Position(double start, double position, double end)
	{
		return Math.Clamp(position - start, 0.0, Duration(start, end));
	}

	public static double Advance(double position, double duration, bool playing, double rate, double elapsed)
	{
		double num = ((playing && double.IsFinite(elapsed) && elapsed >= 0.0 && elapsed <= 604800.0) ? (elapsed * (double.IsFinite(rate) ? rate : 1.0)) : 0.0);
		return Math.Clamp(position + num, 0.0, (duration > 0.0) ? duration : 604800.0);
	}

	public static long SeekTicks(double seconds, double start, double end, double minimum, double maximum)
	{
		double num = Math.Max(start, minimum);
		double val = ((maximum > num) ? Math.Min(end, maximum) : end);
		return (long)(Math.Clamp(start + seconds, num, Math.Max(num, val)) * 10000000.0);
	}
}
