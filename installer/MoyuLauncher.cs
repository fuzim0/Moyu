using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

namespace MoyuLauncher
{
    internal static class Program
    {
        private static void Main(string[] args)
        {
            int installerPid = 0;
            string exe = "";
            string dir = "";
            string task = "";
            foreach (string arg in args)
            {
                if (arg.StartsWith("/pid=")) int.TryParse(arg.Substring(5), out installerPid);
                else if (arg.StartsWith("/exe=")) exe = arg.Substring(5).Trim('"');
                else if (arg.StartsWith("/dir=")) dir = arg.Substring(5).Trim('"');
                else if (arg.StartsWith("/task=")) task = arg.Substring(6).Trim('"');
            }
            try
            {
                File.AppendAllText(Path.Combine(Path.GetTempPath(), "MoyuLauncher.log"), DateTime.Now + " launcher start pid=" + installerPid + " task=" + task + Environment.NewLine);
                if (installerPid > 0)
                {
                    try
                    {
                        Process installer = Process.GetProcessById(installerPid);
                        installer.WaitForExit(30000);
                        File.AppendAllText(Path.Combine(Path.GetTempPath(), "MoyuLauncher.log"), DateTime.Now + " installer exited" + Environment.NewLine);
                    }
                    catch (Exception ex) { File.AppendAllText(Path.Combine(Path.GetTempPath(), "MoyuLauncher.log"), DateTime.Now + " wait installer: " + ex.Message + Environment.NewLine); }
                }
                Thread.Sleep(1200);
                if (!string.IsNullOrEmpty(task))
                {
                    ProcessStartInfo run = new ProcessStartInfo("schtasks.exe", "/Run /TN " + task);
                    run.UseShellExecute = false;
                    run.CreateNoWindow = true;
                    run.WindowStyle = ProcessWindowStyle.Hidden;
                    using (Process process = Process.Start(run))
                    {
                        if (process != null) process.WaitForExit(10000);
                    }
                    Thread.Sleep(3000);
                    int count = Process.GetProcessesByName("MoyuDesktop").Length;
                    File.AppendAllText(Path.Combine(Path.GetTempPath(), "MoyuLauncher.log"), DateTime.Now + " task run requested, app count=" + count + Environment.NewLine);
                    if (count > 0)
                    {
                        Thread.Sleep(2000);
                        ProcessStartInfo disable = new ProcessStartInfo("schtasks.exe", "/Change /TN " + task + " /DISABLE");
                        disable.UseShellExecute = false;
                        disable.CreateNoWindow = true;
                        disable.WindowStyle = ProcessWindowStyle.Hidden;
                        using (Process process = Process.Start(disable))
                        {
                            if (process != null) process.WaitForExit(10000);
                        }
                        File.AppendAllText(Path.Combine(Path.GetTempPath(), "MoyuLauncher.log"), DateTime.Now + " startup task disabled" + Environment.NewLine);
                    }
                    return;
                }
                if (string.IsNullOrEmpty(exe) || !File.Exists(exe)) return;
                string work = string.IsNullOrEmpty(dir) ? Path.GetDirectoryName(exe) : dir;
                NativeProcess.StartDetached(exe, work);
            }
            catch (Exception ex)
            {
                try { File.AppendAllText(Path.Combine(Path.GetTempPath(), "MoyuLauncher.log"), DateTime.Now + " " + ex + Environment.NewLine); } catch { }
            }
        }
    }
}
internal static class NativeProcess
{
    private const uint CREATE_BREAKAWAY_FROM_JOB = 0x01000000;
    private const uint CREATE_NEW_PROCESS_GROUP = 0x00000200;
    private const uint CREATE_UNICODE_ENVIRONMENT = 0x00000400;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct STARTUPINFO
    {
        public int cb;
        public string lpReserved;
        public string lpDesktop;
        public string lpTitle;
        public int dwX;
        public int dwY;
        public int dwXSize;
        public int dwYSize;
        public int dwXCountChars;
        public int dwYCountChars;
        public int dwFillAttribute;
        public int dwFlags;
        public short wShowWindow;
        public short cbReserved2;
        public IntPtr lpReserved2;
        public IntPtr hStdInput;
        public IntPtr hStdOutput;
        public IntPtr hStdError;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct PROCESS_INFORMATION
    {
        public IntPtr hProcess;
        public IntPtr hThread;
        public int dwProcessId;
        public int dwThreadId;
    }

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CreateProcess(string lpApplicationName, string lpCommandLine, IntPtr lpProcessAttributes, IntPtr lpThreadAttributes, bool bInheritHandles, uint dwCreationFlags, IntPtr lpEnvironment, string lpCurrentDirectory, ref STARTUPINFO si, out PROCESS_INFORMATION pi);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);

    public static bool StartDetached(string exe, string workingDirectory)
    {
        STARTUPINFO si = new STARTUPINFO();
        si.cb = Marshal.SizeOf(si);
        PROCESS_INFORMATION pi;
        string command = "\"" + exe + "\"";
        uint flags = CREATE_BREAKAWAY_FROM_JOB | CREATE_NEW_PROCESS_GROUP | CREATE_UNICODE_ENVIRONMENT;
        bool ok = CreateProcess(exe, command, IntPtr.Zero, IntPtr.Zero, false, flags, IntPtr.Zero, workingDirectory, ref si, out pi);
        if (ok)
        {
            try { CloseHandle(pi.hThread); CloseHandle(pi.hProcess); } catch { }
            return true;
        }
        try
        {
            ProcessStartInfo info = new ProcessStartInfo(exe);
            info.WorkingDirectory = workingDirectory;
            info.UseShellExecute = true;
            Process.Start(info);
            return true;
        }
        catch { return false; }
    }
}