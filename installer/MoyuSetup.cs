using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

namespace MoyuInstaller
{
    internal static class Program
    {
        private const string AppVersion = "1.0.0";
        private const string AppName = "墨屿";
        private static readonly string DefaultDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Programs", "Moyu");

        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            bool silent = false;
            string dir = DefaultDir;
            foreach (string arg in args)
            {
                if (arg.Equals("/S", StringComparison.OrdinalIgnoreCase) || arg.Equals("/SILENT", StringComparison.OrdinalIgnoreCase))
                    silent = true;
                if (arg.StartsWith("/DIR=", StringComparison.OrdinalIgnoreCase))
                    dir = arg.Substring(5).Trim('"');
            }
            if (silent)
            {
                try
                {
                    Installer.Install(dir, true, false, null);
                    Environment.Exit(0);
                }
                catch (Exception ex)
                {
                    Installer.Log("fatal: " + ex);
                    Environment.Exit(1);
                }
            }
            Application.Run(new SetupForm(dir));
        }
    }

    internal class SetupForm : Form
    {
        private readonly string appDir;
        private readonly Label status;
        private readonly ProgressBar progress;
        private readonly CheckBox desktop;
        private readonly CheckBox launch;
        private readonly Button installButton;

        public SetupForm(string dir)
        {
            appDir = dir;
            Text = "安装墨屿";
            ClientSize = new Size(560, 300);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(247, 245, 240);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            Label title = new Label();
            title.Text = "墨屿";
            title.Font = new Font("Microsoft YaHei UI", 20, FontStyle.Bold);
            title.ForeColor = Color.FromArgb(63, 110, 90);
            title.AutoSize = true;
            title.Location = new Point(28, 24);
            Controls.Add(title);

            Label subtitle = new Label();
            subtitle.Text = "本地优先的个人知识工作空间 · " + ProgramVersion();
            subtitle.ForeColor = Color.FromArgb(110, 108, 102);
            subtitle.AutoSize = true;
            subtitle.Location = new Point(31, 68);
            Controls.Add(subtitle);

            Label pathLabel = new Label();
            pathLabel.Text = "安装位置";
            pathLabel.ForeColor = Color.FromArgb(110, 108, 102);
            pathLabel.AutoSize = true;
            pathLabel.Location = new Point(31, 104);
            Controls.Add(pathLabel);

            TextBox pathBox = new TextBox();
            pathBox.Text = appDir;
            pathBox.ReadOnly = true;
            pathBox.Width = 490;
            pathBox.Location = new Point(31, 125);
            Controls.Add(pathBox);

            desktop = new CheckBox();
            desktop.Text = "创建桌面快捷方式";
            desktop.Checked = true;
            desktop.AutoSize = true;
            desktop.Location = new Point(31, 164);
            Controls.Add(desktop);

            launch = new CheckBox();
            launch.Text = "安装完成后启动墨屿";
            launch.Checked = true;
            launch.AutoSize = true;
            launch.Location = new Point(210, 164);
            Controls.Add(launch);

            status = new Label();
            status.Text = "将安装到当前用户目录，不需要管理员权限。知识数据保存在本地应用数据目录，卸载时默认保留。";
            status.ForeColor = Color.FromArgb(110, 108, 102);
            status.AutoSize = false;
            status.Width = 490;
            status.Height = 40;
            status.Location = new Point(31, 198);
            Controls.Add(status);

            progress = new ProgressBar();
            progress.Location = new Point(31, 244);
            progress.Width = 360;
            progress.Height = 10;
            progress.Style = ProgressBarStyle.Continuous;
            progress.Visible = false;
            Controls.Add(progress);

            installButton = new Button();
            installButton.Text = "安装";
            installButton.Width = 112;
            installButton.Height = 34;
            installButton.Location = new Point(409, 236);
            installButton.BackColor = Color.FromArgb(63, 110, 90);
            installButton.ForeColor = Color.White;
            installButton.FlatStyle = FlatStyle.Flat;
            installButton.FlatAppearance.BorderSize = 0;
            installButton.Click += delegate { StartInstall(); };
            Controls.Add(installButton);

            Button close = new Button();
            close.Text = "取消";
            close.Width = 72;
            close.Height = 34;
            close.Location = new Point(329, 236);
            close.FlatStyle = FlatStyle.Flat;
            close.Click += delegate { Close(); };
            Controls.Add(close);
        }

        private static string ProgramVersion()
        {
            return "版本 1.0.0";
        }

        private void StartInstall()
        {
            installButton.Enabled = false;
            progress.Visible = true;
            progress.Style = ProgressBarStyle.Marquee;
            status.Text = "正在复制文件…";
            Application.DoEvents();
            try
            {
                Installer.Install(appDir, false, desktop.Checked, delegate(string message, int percent)
                {
                    status.Text = message;
                    if (percent >= 0)
                    {
                        progress.Style = ProgressBarStyle.Continuous;
                        progress.Value = Math.Min(100, Math.Max(0, percent));
                    }
                    Application.DoEvents();
                });
                status.Text = "安装完成。";
                MessageBox.Show("墨屿已安装。\n\n程序：" + appDir + "\n数据：%APPDATA%\\Moyu（卸载时保留）", "安装完成", MessageBoxButtons.OK, MessageBoxIcon.Information);
                if (launch.Checked)
                {
                    Installer.StartApp(appDir);
                }
                Close();
            }
            catch (Exception ex)
            {
                Installer.Log("UI install failed: " + ex);
                status.Text = "安装失败：" + ex.Message;
                MessageBox.Show("安装失败：\n\n" + ex.Message + "\n\n日志：" + Installer.LogPath, "墨屿安装", MessageBoxButtons.OK, MessageBoxIcon.Error);
                progress.Visible = false;
                installButton.Enabled = true;
            }
        }
    }

    internal static class Installer
    {
        public static readonly string LogPath = Path.Combine(Path.GetTempPath(), "MoyuSetup.log");

        public static void Log(string text)
        {
            try
            {
                File.AppendAllText(LogPath, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + " " + text + Environment.NewLine, Encoding.UTF8);
            }
            catch { }
        }

        public static void Install(string appDir, bool silent, bool desktopShortcut, Action<string, int> progress)
        {
            appDir = Path.GetFullPath(appDir);
            Log("install to " + appDir + " silent=" + silent);
            if (IsAppRunning())
                throw new Exception("墨屿正在运行，请先关闭所有墨屿窗口再安装。");

            if (Directory.Exists(appDir))
            {
                Log("existing directory, files will be overwritten");
            }
            Directory.CreateDirectory(appDir);
            RestorePayload(appDir, progress);
            InstallerIntegration.CreateShortcuts(appDir, desktopShortcut, silent);
            InstallerIntegration.WriteUninstallKey(appDir);
            InstallerIntegration.EnsureWebView2(appDir, silent);
            Log("install finished");
        }

        public static void StartApp(string appDir)
        {
            try
            {
                ProcessStartInfo info = new ProcessStartInfo(Path.Combine(appDir, "MoyuDesktop.exe"));
                info.WorkingDirectory = appDir;
                info.UseShellExecute = true;
                Process.Start(info);
            }
            catch (Exception ex) { Log("start app failed: " + ex); }
        }

        private static bool IsAppRunning()
        {
            return Process.GetProcessesByName("MoyuDesktop").Length > 0;
        }

        private static void RestorePayload(string appDir, Action<string, int> progress)
        {
            Assembly assembly = Assembly.GetExecutingAssembly();
            using (Stream stream = assembly.GetManifestResourceStream("Payload.zip"))
            {
                if (stream == null) throw new Exception("安装包缺少 Payload.zip");
                using (ZipArchive archive = new ZipArchive(stream, ZipArchiveMode.Read))
                {
                    int total = archive.Entries.Count;
                    int index = 0;
                    string root = appDir.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
                    foreach (ZipArchiveEntry entry in archive.Entries)
                    {
                        index++;
                        string destination = Path.GetFullPath(Path.Combine(appDir, entry.FullName));
                        if (!destination.StartsWith(root, StringComparison.OrdinalIgnoreCase))
                            throw new Exception("安装包包含非法路径");
                        if (string.IsNullOrEmpty(entry.Name))
                        {
                            Directory.CreateDirectory(destination);
                        }
                        else
                        {
                            Directory.CreateDirectory(Path.GetDirectoryName(destination));
                            entry.ExtractToFile(destination, true);
                        }
                        if (progress != null && (index % 8 == 0 || index == total))
                            progress("正在复制文件… " + index + " / " + total, total == 0 ? 0 : (index * 100 / total));
                    }
                }
            }
        }
    }

    internal static class InstallerIntegration
    {
        public static void CreateShortcuts(string appDir, bool desktopShortcut, bool silent)
        {
            string exe = Path.Combine(appDir, "MoyuDesktop.exe");
            try
            {
                string startMenu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                    "Microsoft", "Windows", "Start Menu", "Programs", "墨屿");
                Directory.CreateDirectory(startMenu);
                CreateShortcut(Path.Combine(startMenu, "墨屿.lnk"), exe, appDir, exe);
                Installer.Log("start menu shortcut created");
            }
            catch (Exception ex)
            {
                Installer.Log("start menu shortcut failed: " + ex.Message);
            }
            if (desktopShortcut)
            {
                try
                {
                    string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                    CreateShortcut(Path.Combine(desktop, "墨屿.lnk"), exe, appDir, exe);
                    Installer.Log("desktop shortcut created");
                }
                catch (Exception ex)
                {
                    Installer.Log("desktop shortcut failed: " + ex.Message);
                }
            }
        }

        public static void CreateShortcut(string linkPath, string target, string workingDir, string icon)
        {
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType == null) throw new Exception("WScript.Shell 不可用");
            object shell = Activator.CreateInstance(shellType);
            try
            {
                object shortcut = shellType.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { linkPath });
                Type shortcutType = shortcut.GetType();
                shortcutType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] { target });
                shortcutType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut, new object[] { workingDir });
                shortcutType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, shortcut, new object[] { icon + ",0" });
                shortcutType.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);
                Marshal.ReleaseComObject(shortcut);
            }
            finally
            {
                Marshal.ReleaseComObject(shell);
            }
        }

        public static void WriteUninstallKey(string appDir)
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Moyu"))
                {
                    key.SetValue("DisplayName", "墨屿");
                    key.SetValue("DisplayVersion", "1.0.0");
                    key.SetValue("Publisher", "Moyu");
                    key.SetValue("InstallLocation", appDir);
                    key.SetValue("DisplayIcon", Path.Combine(appDir, "MoyuDesktop.exe") + ",0");
                    key.SetValue("UninstallString", "\"" + Path.Combine(appDir, "MoyuUninstall.exe") + "\"");
                    key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                    key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                }
                Installer.Log("uninstall registry written");
            }
            catch (Exception ex)
            {
                Installer.Log("uninstall registry failed: " + ex.Message);
                throw;
            }
        }

        public static void EnsureWebView2(string appDir, bool silent)
        {
            try
            {
                string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
                string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
                if (Directory.Exists(Path.Combine(pf86, "Microsoft", "EdgeWebView", "Application")) ||
                    Directory.Exists(Path.Combine(pf, "Microsoft", "EdgeWebView", "Application")))
                {
                    Installer.Log("webview2 runtime present");
                    return;
                }
                string setup = Path.Combine(appDir, "MicrosoftEdgeWebView2Setup.exe");
                if (File.Exists(setup))
                {
                    Installer.Log("webview2 runtime missing, running bootstrapper");
                    ProcessStartInfo info = new ProcessStartInfo(setup, "/silent /install");
                    info.UseShellExecute = false;
                    info.CreateNoWindow = true;
                    Process process = Process.Start(info);
                    if (process != null) process.WaitForExit(180000);
                }
            }
            catch (Exception ex)
            {
                Installer.Log("webview2 check failed: " + ex.Message);
            }
        }
    }
}