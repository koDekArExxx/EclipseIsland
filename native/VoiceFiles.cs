using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Net.Http;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;

internal static class VoiceFiles
{
	public const string Model = "vosk-model-small-ru-0.22";

	public const string Engine = "vosk-win64-0.3.45";

	private static readonly Dictionary<string, string> DllHashes = new Dictionary<string, string>
	{
		["libvosk.dll"] = "9331c2f6a32cf77141af27c9750e79532718f51bbc2e3cea3c60f14ca4251e4e",
		["libstdc++-6.dll"] = "a1d96a848a567d7657e152cfe92e2fd62da412968cc11ec8bdb04bf20ebc5747",
		["libwinpthread-1.dll"] = "92caeb8a4ea281c674003462a233f3b445b685b0a6f93eb11254feda2dda9cde",
		["libgcc_s_seh-1.dll"] = "201bf8a54ebb490f93ea4beb20740a483bf67036b90b5720f32d0c746a72d1e9"
	};

	private static async Task<bool> Ready(string root, CancellationToken stop)
	{
		_ = 1;
		try
		{
			if (!File.Exists(Path.Combine(root, "vosk-model-small-ru-0.22", "am", "final.mdl")) || !File.Exists(Path.Combine(root, "vosk-model-small-ru-0.22", "graph", "HCLr.fst")))
			{
				return false;
			}
			foreach (KeyValuePair<string, string> p in DllHashes)
			{
				await using FileStream stream = File.OpenRead(Path.Combine(root, "vosk-win64-0.3.45", p.Key));
				if (!Convert.ToHexString(await SHA256.HashDataAsync(stream, stop)).Equals(p.Value, StringComparison.OrdinalIgnoreCase))
				{
					return false;
				}
			}
			return true;
		}
		catch (OperationCanceledException)
		{
			throw;
		}
		catch
		{
			return false;
		}
	}

	private static async Task Download(string url, string target, string expected, int phase, Action<object> send, CancellationToken stop)
	{
		using HttpClient http = new HttpClient
		{
			Timeout = TimeSpan.FromSeconds(20L)
		};
		using HttpResponseMessage response = await http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, stop);
		response.EnsureSuccessStatusCode();
		await using Stream input = await response.Content.ReadAsStreamAsync(stop);
		await using FileStream output = new FileStream(target, FileMode.CreateNew, FileAccess.Write, FileShare.None, 131072, useAsync: true);
		using IncrementalHash hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
		byte[] buffer = new byte[131072];
		long total = 0L;
		int last = -1;
		while (true)
		{
			int num = await ReadWithDeadline(input, buffer, stop);
			if (num == 0)
			{
				break;
			}
			total += num;
			if (total > 100663296)
			{
				throw new IOException("Voice component too large");
			}
			hash.AppendData(buffer, 0, num);
			await output.WriteAsync(buffer.AsMemory(0, num), stop);
			long? contentLength = response.Content.Headers.ContentLength;
			int num2;
			if (contentLength.HasValue)
			{
				long valueOrDefault = contentLength.GetValueOrDefault();
				num2 = phase + (int)(total * 40 / valueOrDefault);
			}
			else
			{
				num2 = phase;
			}
			int num3 = num2;
			if (num3 != last)
			{
				send(new
				{
					type = "voice-state",
					status = "downloading",
					progress = num3
				});
				last = num3;
			}
		}
		if (!Convert.ToHexString(hash.GetHashAndReset()).Equals(expected, StringComparison.OrdinalIgnoreCase))
		{
			throw new IOException("Voice checksum mismatch");
		}
	}

	internal static async Task<int> ReadWithDeadline(Stream input, byte[] buffer, CancellationToken stop, int idleMS = 20000)
	{
		using CancellationTokenSource idle = CancellationTokenSource.CreateLinkedTokenSource(stop);
		idle.CancelAfter(idleMS);
		try
		{
			return await input.ReadAsync(buffer, idle.Token);
		}
		catch (OperationCanceledException) when (!stop.IsCancellationRequested)
		{
			throw new TimeoutException("Voice download stalled");
		}
	}

	private static void Extract(string zip, string destination, CancellationToken stop)
	{
		using ZipArchive zipArchive = ZipFile.OpenRead(zip);
		if (zipArchive.Entries.Count > 2000)
		{
			throw new IOException("Too many voice files");
		}
		long num = 0L;
		string value = Path.GetFullPath(destination) + Path.DirectorySeparatorChar;
		foreach (ZipArchiveEntry entry in zipArchive.Entries)
		{
			stop.ThrowIfCancellationRequested();
			num += entry.Length;
			if (num > 268435456)
			{
				throw new IOException("Voice archive too large");
			}
			string fullPath = Path.GetFullPath(Path.Combine(destination, entry.FullName));
			if (!fullPath.StartsWith(value, StringComparison.OrdinalIgnoreCase))
			{
				throw new IOException("Unsafe voice archive");
			}
			if (entry.FullName.EndsWith('/'))
			{
				Directory.CreateDirectory(fullPath);
				continue;
			}
			Directory.CreateDirectory(Path.GetDirectoryName(fullPath));
			entry.ExtractToFile(fullPath, overwrite: false);
		}
	}

	private static async Task Component(string assets, string name, string url, string target, string expected, int phase, Action<object> send, CancellationToken stop)
	{
		string path = Path.Combine(assets, name);
		if (File.Exists(path))
		{
			send(new
			{
				type = "voice-state",
				status = "preparing",
				progress = phase
			});
			await using FileStream input = File.OpenRead(path);
			if (!Convert.ToHexString(await SHA256.HashDataAsync(input, stop)).Equals(expected, StringComparison.OrdinalIgnoreCase))
			{
				throw new IOException("Bundled voice component checksum mismatch");
			}
			input.Position = 0L;
			await using (FileStream output = new FileStream(target, FileMode.CreateNew, FileAccess.Write, FileShare.None, 131072, useAsync: true))
			{
				await input.CopyToAsync(output, stop);
			}
			return;
		}
		int num = 0;
		while (true)
		{
			stop.ThrowIfCancellationRequested();
			send(new
			{
				type = "voice-state",
				status = "downloading",
				progress = phase
			});
			try
			{
				await Download(url, target, expected, phase, send, stop);
				break;
			}
			catch (Exception ex) when (!stop.IsCancellationRequested && num < 2 && (ex is HttpRequestException || ex is IOException || ex is OperationCanceledException || ex is TimeoutException))
			{
				File.Delete(target);
				await Task.Delay(500 * (num + 1), stop);
			}
			num++;
		}
	}

	public static async Task Prepare(string root, Action<object> send, CancellationToken stop, string assets = "")
	{
		if (!Path.IsPathFullyQualified(root))
		{
			throw new ArgumentException("Voice path");
		}
		Directory.CreateDirectory(root);
		if (await Ready(root, stop))
		{
			return;
		}
		string stage = Path.Combine(root, ".stage-" + Guid.NewGuid().ToString("N"));
		Directory.CreateDirectory(stage);
		try
		{
			string engine = Path.Combine(stage, "engine.zip");
			string model = Path.Combine(stage, "model.zip");
			await Component(assets, "engine.zip", "https://github.com/alphacep/vosk-api/releases/download/v0.3.45/vosk-win64-0.3.45.zip", engine, "f1dcc9cca460630f81ea8f71794f69c80bed6556d2a4e6237b5785e1d2dff34b", 0, send, stop);
			await Component(assets, "model.zip", "https://alphacephei.com/vosk/models/vosk-model-small-ru-0.22.zip", model, "961d5ff98a17f4aa6de69864d0aa71fa5bac682301d2b5d17a3f24c5c99a46d4", 40, send, stop);
			send(new
			{
				type = "voice-state",
				status = "preparing",
				progress = 85
			});
			Extract(engine, stage, stop);
			Extract(model, stage, stop);
			string[] files = Directory.GetFiles(Path.Combine(stage, "vosk-win64-0.3.45"));
			foreach (string path in files)
			{
				if (!DllHashes.ContainsKey(Path.GetFileName(path)))
				{
					File.Delete(path);
				}
			}
			if (!(await Ready(stage, stop)))
			{
				throw new IOException("Voice files incomplete");
			}
			files = new string[2] { "vosk-win64-0.3.45", "vosk-model-small-ru-0.22" };
			foreach (string path2 in files)
			{
				string text = Path.Combine(root, path2);
				if (Directory.Exists(text))
				{
					Directory.Delete(text, recursive: true);
				}
				Directory.Move(Path.Combine(stage, path2), text);
			}
		}
		finally
		{
			try
			{
				Directory.Delete(stage, recursive: true);
			}
			catch
			{
			}
		}
	}
}
