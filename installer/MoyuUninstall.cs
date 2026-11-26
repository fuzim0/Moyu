using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

namespace MoyuUninstaller
{
    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            string appDir = Path.GetDirectoryName(Application.ExecutablePath);
            bool silent = false;
            bool run = false;
            foreach (string arg in args)
            {
                if (arg.Equals("/S", StringComparison.OrdinalIgnoreCase)) silent = true;
                if (arg.Equals("/RUN", StringComparison.OrdinalIgnoreCase)) run = true;
                if (arg.StartsWith("/DIR=", StringComparison.OrdinalIgnoreCase)) appDir = arg.Substring(5).Trim('"');
            }
            if (!run)
            {
                if (!silent)
                {
                    DialogResult result = MessageBox.Show(
                        "确定卸载墨屿？\n\n程序文件会被删除；\n本地知识数据（%APPDATA%\\Moyu）会保留。",
                        "卸载墨屿",
                        MessageBoxButtons.YesNo,
                        MessageBoxIcon.Question);
                    if (result != DialogResult.Yes) return;
                }
                string temp = Path.Combine(Path.GetTempPath(), "MoyuUninstall-" + Guid.NewGuid().ToString("N") + ".exe");
                File.Copy(Application.ExecutablePath, temp, true);
                ProcessStartInfo info = new ProcessStartInfo(temp, "/RUN /DIR=\"" + appDir + "\" " + (silent ? "/S" : ""));
                info.UseShellExecute = false;
                Process.Start(info);
                return;
            }

            try
            {
                System.Threading.Thread.Sleep(800);
                CloseApp(appDir);
                DeleteShortcuts();
                DeleteStartupTask();
                DeleteRegistry();
                DeleteDirectory(appDir);
                if (!silent)
                {
                    MessageBox.Show("墨屿已卸载。\n\n本地知识数据仍保留在：\n%APPDATA%\\Moyu", "卸载完成", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                SelfDelete();
            }
            catch (Exception ex)
            {
                if (!silent) MessageBox.Show("卸载时出现问题：\n" + ex.Message, "墨屿卸载", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private static void CloseApp(string appDir)
        {
            try
            {
                foreach (Process process in Process.GetProcessesByName("MoyuDesktop"))
                {
                    try
                    {
                        process.CloseMainWindow();
                        if (!process.WaitForExit(5000)) process.Kill();
                    }
                    catch { }
                }
            }
            catch { }
            try
            {
                foreach (Process process in Process.GetProcessesByName("node"))
                {
                    try
                    {
                        string executable = process.MainModule.FileName;
                        if (!string.IsNullOrEmpty(executable) && executable.StartsWith(appDir, StringComparison.OrdinalIgnoreCase))
                        {
                            process.Kill();
                            process.WaitForExit(3000);
                        }
                    }
                    catch { }
                }
            }
            catch { }
        }

        private static void DeleteShortcuts()
        {
            try
            {
                string startMenu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                    "Microsoft", "Windows", "Start Menu", "Programs", "墨屿");
                if (Directory.Exists(startMenu)) Directory.Delete(startMenu, true);
                string desktop = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "墨屿.lnk");
                if (File.Exists(desktop)) File.Delete(desktop);
            }
            catch { }
        }

        private static void DeleteStartupTask()
        {
            try
            {
                System.Diagnostics.ProcessStartInfo info = new System.Diagnostics.ProcessStartInfo("schtasks.exe", "/Delete /F /TN MoyuStart");
                info.UseShellExecute = false;
                info.CreateNoWindow = true;
                info.WindowStyle = System.Diagnostics.ProcessWindowStyle.Hidden;
                using (System.Diagnostics.Process process = System.Diagnostics.Process.Start(info))
                {
                    if (process != null) process.WaitForExit(10000);
                }
            }
            catch { }
        }

        private static void DeleteRegistry()
        {
            try
            {
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Moyu", false);
            }
            catch { }
        }

        private static void DeleteDirectory(string dir)
        {
            if (!Directory.Exists(dir)) return;
            foreach (string file in Directory.GetFiles(dir, "*", SearchOption.AllDirectories))
            {
                try { File.SetAttributes(file, FileAttributes.Normal); } catch { }
                try { File.Delete(file); } catch { }
            }
            foreach (string sub in Directory.GetDirectories(dir, "*", SearchOption.AllDirectories))
            {
                try { Directory.Delete(sub, true); } catch { }
            }
            try { Directory.Delete(dir, true); } catch { }
        }

        private static void SelfDelete()
        {
            try
            {
                string temp = Application.ExecutablePath;
                ProcessStartInfo info = new ProcessStartInfo("cmd.exe", "/c ping 127.0.0.1 -n 2 > nul & del /f /q \"" + temp + "\"");
                info.UseShellExecute = false;
                info.CreateNoWindow = true;
                Process.Start(info);
            }
            catch { }
        }
    }
}