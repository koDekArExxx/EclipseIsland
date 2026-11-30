using System;
using System.Runtime.InteropServices;
using System.Text.Json;

internal static class SystemVolume
{
	[ComImport]
	[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6")]
	[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
	private interface Enumerator
	{
		void EnumAudioEndpoints(int flow, uint mask, out nint devices);

		void GetDefaultAudioEndpoint(int flow, int role, out Device device);
	}

	[ComImport]
	[Guid("D666063F-1587-4E43-81F1-B948E807363F")]
	[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
	private interface Device
	{
		void Activate(in Guid iid, uint context, nint parameters, [MarshalAs(UnmanagedType.IUnknown)] out object result);
	}

	[ComImport]
	[Guid("5CDF2C82-841E-4546-9722-0CF74078229A")]
	[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
	private interface Endpoint
	{
		void RegisterControlChangeNotify(nint callback);

		void UnregisterControlChangeNotify(nint callback);

		void GetChannelCount(out uint count);

		void SetMasterVolumeLevel(float db, in Guid context);

		void SetMasterVolumeLevelScalar(float level, in Guid context);

		void GetMasterVolumeLevel(out float db);

		void GetMasterVolumeLevelScalar(out float level);

		void SetChannelVolumeLevel(uint channel, float db, in Guid context);

		void SetChannelVolumeLevelScalar(uint channel, float level, in Guid context);

		void GetChannelVolumeLevel(uint channel, out float db);

		void GetChannelVolumeLevelScalar(uint channel, out float level);

		void SetMute([MarshalAs(UnmanagedType.Bool)] bool muted, in Guid context);

		void GetMute([MarshalAs(UnmanagedType.Bool)] out bool muted);
	}

	private static readonly Guid EndpointId = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");

	private static readonly Guid Context = new Guid("4EDDA6C3-3679-4D77-B851-6586848976C5");

	private static object Adjust(int delta)
	{
		object obj = null;
		object result = null;
		Device device = null;
		try
		{
			obj = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")));
			((Enumerator)obj).GetDefaultAudioEndpoint(0, 0, out device);
			device.Activate(in EndpointId, 23u, 0, out result);
			Endpoint endpoint = (Endpoint)result;
			endpoint.GetMasterVolumeLevelScalar(out var level);
			endpoint.GetMute(out var muted);
			float level2 = Math.Clamp(level + (float)delta / 100f, 0f, 1f);
			endpoint.SetMasterVolumeLevelScalar(level2, in Context);
			if (delta > 0 && muted)
			{
				endpoint.SetMute(muted: false, in Context);
			}
			endpoint.GetMasterVolumeLevelScalar(out var level3);
			endpoint.GetMute(out muted);
			return new
			{
				ok = true,
				level = (int)Math.Round(level3 * 100f),
				muted = muted
			};
		}
		finally
		{
			if (result != null)
			{
				Marshal.ReleaseComObject(result);
			}
			if (device != null)
			{
				Marshal.ReleaseComObject(device);
			}
			if (obj != null)
			{
				Marshal.ReleaseComObject(obj);
			}
		}
	}

	public static void Run()
	{
		string text;
		while ((text = Console.ReadLine()) != null)
		{
			if (text.Length > 512)
			{
				continue;
			}
			int num = 0;
			try
			{
				using JsonDocument jsonDocument = JsonDocument.Parse(text);
				JsonElement rootElement = jsonDocument.RootElement;
				num = rootElement.GetProperty("id").GetInt32();
				int @int = rootElement.GetProperty("delta").GetInt32();
				if (num <= 0 || @int == 0 || Math.Abs((long)@int) > 20)
				{
					throw new ArgumentException();
				}
				Console.WriteLine(JsonSerializer.Serialize(new
				{
					id = num,
					result = Adjust(@int)
				}));
			}
			catch (Exception ex)
			{
				Console.WriteLine(JsonSerializer.Serialize(new
				{
					id = num,
					result = new
					{
						ok = false,
						error = ex.GetType().Name
					}
				}));
			}
		}
	}
}
