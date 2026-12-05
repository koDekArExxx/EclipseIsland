using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

internal static class ForegroundMonitor
{
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint process);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder name, ref uint size);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);

    static string? Image(uint pid)
    {
        if (pid == 0) return null;
        var handle = OpenProcess(0x1000, false, pid);
        if (handle == IntPtr.Zero) return null;
        try {
            var name = new StringBuilder(32768);
            uint size = (uint)name.Capacity;
            return QueryFullProcessImageName(handle, 0, name, ref size) ? name.ToString() : null;
        } finally { CloseHandle(handle); }
    }

    internal static async Task Run(int parentId)
    {
        using var parent = Process.GetProcessById(parentId);
        uint? previous = null;
        while (!parent.HasExited) {
            uint pid = 0;
            var window = GetForegroundWindow();
            if (window != IntPtr.Zero) GetWindowThreadProcessId(window, out pid);
            if (pid != previous) {
                Console.WriteLine(JsonSerializer.Serialize(new { pid, path = Image(pid) }));
                previous = pid;
            }
            await Task.Delay(150);
        }
    }
}
