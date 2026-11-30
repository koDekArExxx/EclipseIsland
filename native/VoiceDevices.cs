using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

internal static class VoiceDevices
{
	internal record Device(uint index, string id, string name);

	[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
	internal struct Caps
	{
		public ushort manufacturer;

		public ushort product;

		public uint version;

		[MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
		public string name;

		public uint formats;

		public ushort channels;

		public ushort reserved;
	}

	[DllImport("winmm.dll")]
	private static extern uint waveInGetNumDevs();

	[DllImport("winmm.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
	private static extern uint waveInGetDevCapsW(nuint device, out Caps caps, uint size);

	[DllImport("winmm.dll")]
	private static extern uint waveInMessage(nint device, uint message, nint first, nuint second);

	private static string Endpoint(uint index)
	{
		nint num = Marshal.AllocHGlobal(4);
		nint num2 = 0;
		try
		{
			Marshal.WriteInt32(num, 0);
			if (waveInMessage((nint)index, 2066u, num, 0u) != 0)
			{
				return "";
			}
			int num3 = Marshal.ReadInt32(num);
			if (num3 < 2 || num3 > 8192 || num3 % 2 != 0)
			{
				return "";
			}
			num2 = Marshal.AllocHGlobal(num3);
			Marshal.WriteInt16(num2, num3 - 2, 0);
			if (waveInMessage((nint)index, 2065u, num2, (nuint)num3) != 0)
			{
				return "";
			}
			return Marshal.PtrToStringUni(num2) ?? "";
		}
		finally
		{
			if (num2 != 0)
			{
				Marshal.FreeHGlobal(num2);
			}
			Marshal.FreeHGlobal(num);
		}
	}

	internal static List<Device> Enumerate()
	{
		List<Device> list = new List<Device>();
		uint num = Math.Min(waveInGetNumDevs(), 128u);
		for (uint num2 = 0u; num2 < num; num2++)
		{
			if (waveInGetDevCapsW(num2, out var caps, (uint)Marshal.SizeOf<Caps>()) == 0)
			{
				string text = Endpoint(num2);
				string text2 = (string.IsNullOrWhiteSpace(caps.name) ? ("Микрофон " + (num2 + 1)) : caps.name);
				string id = ((text.Length > 0) ? ("endpoint:" + text) : ("legacy:" + num2 + ":" + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text2 + caps.manufacturer + ":" + caps.product))).Substring(0, 16)));
				list.Add(new Device(num2, id, text2));
			}
		}
		return list;
	}

	internal static uint Resolve(string selected, IEnumerable<Device> devices)
	{
		if (string.IsNullOrEmpty(selected) || selected == "default")
		{
			return uint.MaxValue;
		}
		return (devices.FirstOrDefault((Device item) => string.Equals(item.id, selected, StringComparison.OrdinalIgnoreCase)) ?? throw new InvalidOperationException("Microphone selected device unavailable")).index;
	}

	public static void Print()
	{
		try
		{
			Console.WriteLine(JsonSerializer.Serialize(new
			{
				type = "voice-devices",
				items = Enumerate()
			}));
		}
		catch
		{
			Console.WriteLine(JsonSerializer.Serialize(new
			{
				type = "voice-devices",
				error = "Microphone enumeration unavailable",
				items = Array.Empty<Device>()
			}));
		}
	}
}
