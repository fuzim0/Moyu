using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace MoyuInstaller
{
    internal static class Program
    {
        private static readonly string DefaultDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Programs", "Moyu");

        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            bool silent = false;
            bool autoStart = false;
            string dir = Installer.GetInstalledPath();
            if (string.IsNullOrEmpty(dir)) dir = DefaultDir;
            foreach (string arg in args)
            {
                if (arg.Equals("/S", StringComparison.OrdinalIgnoreCase) || arg.Equals("/SILENT", StringComparison.OrdinalIgnoreCase))
                    silent = true;
                if (arg.Equals("/AUTOSTART", StringComparison.OrdinalIgnoreCase)) autoStart = true;
                if (arg.StartsWith("/DIR=", StringComparison.OrdinalIgnoreCase))
                    dir = arg.Substring(5).Trim('"');
            }
            if (silent)
            {
                try
                {
                    Installer.Install(dir, true, false, null);
                    if (autoStart) Installer.StartApp(dir);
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
        private string appDir;
        private readonly Label status;
        private readonly ProgressBar progress;
        private readonly CheckBox desktop;
        private readonly CheckBox launch;
        private readonly Button installButton;
        private readonly TextBox pathBox;

        public SetupForm(string dir)
        {
            appDir = dir;
            Text = "安装墨屿";
            ClientSize = new Size(590, 350);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(247, 245, 240);
            Font = new Font("Microsoft YaHei UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            Label title = new Label();
            title.Text = "墨屿";
            title.Font = new Font("Microsoft YaHei UI", 20, FontStyle.Bold);
            title.ForeColor = Color.FromArgb(63, 110, 90);
            title.AutoSize = true;
            title.Location = new Point(28, 22);
            Controls.Add(title);

            Label subtitle = new Label();
            subtitle.Text = "本地优先的个人知识工作空间 · 版本 1.0.0";
            subtitle.ForeColor = Color.FromArgb(110, 108, 102);
            subtitle.AutoSize = true;
            subtitle.Location = new Point(31, 65);
            Controls.Add(subtitle);

            Label pathLabel = new Label();
            pathLabel.Text = "安装位置（可直接输入，或浏览选择）";
            pathLabel.ForeColor = Color.FromArgb(110, 108, 102);
            pathLabel.AutoSize = true;
            pathLabel.Location = new Point(31, 101);
            Controls.Add(pathLabel);

            pathBox = new TextBox();
            pathBox.Text = appDir;
            pathBox.Width = 420;
            pathBox.Location = new Point(31, 122);
            Controls.Add(pathBox);

            Button browse = new Button();
            browse.Text = "浏览…";
            browse.Width = 78;
            browse.Height = 25;
            browse.Location = new Point(458, 121);
            browse.FlatStyle = FlatStyle.Flat;
            browse.Click += delegate
            {
                FolderBrowserDialog dialog = new FolderBrowserDialog();
                dialog.Description = "选择墨屿安装文件夹";
                dialog.ShowNewFolderButton = true;
                string current = pathBox.Text.Trim();
                if (Directory.Exists(current)) dialog.SelectedPath = current;
                else dialog.SelectedPath = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                if (dialog.ShowDialog(this) == DialogResult.OK) pathBox.Text = dialog.SelectedPath;
            };
            Controls.Add(browse);

            desktop = new CheckBox();
            desktop.Text = "创建桌面快捷方式";
            desktop.Checked = true;
            desktop.AutoSize = true;
            desktop.Location = new Point(31, 160);
            Controls.Add(desktop);

            launch = new CheckBox();
            launch.Text = "安装完成后启动墨屿";
            launch.Checked = true;
            launch.AutoSize = true;
            launch.Location = new Point(230, 160);
            Controls.Add(launch);

            status = new Label();
            status.Text = "数据保存在 %APPDATA%\\Moyu，与安装位置分离；卸载时默认保留。";
            status.ForeColor = Color.FromArgb(110, 108, 102);
            status.AutoSize = false;
            status.Width = 510;
            status.Height = 42;
            status.Location = new Point(31, 194);
            Controls.Add(status);

            progress = new ProgressBar();
            progress.Location = new Point(31, 244);
            progress.Width = 380;
            progress.Height = 10;
            progress.Style = ProgressBarStyle.Continuous;
            progress.Visible = false;
            Controls.Add(progress);

            installButton = new Button();
            installButton.Text = "安装";
            installButton.Width = 112;
            installButton.Height = 34;
            installButton.Location = new Point(429, 284);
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
            close.Location = new Point(349, 284);
            close.FlatStyle = FlatStyle.Flat;
            close.Click += delegate { Close(); };
            Controls.Add(close);
        }

        private void StartInstall()
        {
            installButton.Enabled = false;
            progress.Visible = true;
            progress.Style = ProgressBarStyle.Marquee;
            status.Text = "正在检查安装位置…";
            Application.DoEvents();
            try
            {
                string chosen = pathBox.Text.Trim();
                chosen = Installer.ValidateAndPrepare(chosen);
                pathBox.Text = chosen;
                string previous = Installer.GetInstalledPath();
                if (!string.IsNullOrEmpty(previous) && !Installer.SamePath(previous, chosen) && Directory.Exists(previous))
                {
                    DialogResult move = MessageBox.Show(
                        "检测到墨屿已安装在：\n" + previous + "\n\n将安装到新位置：\n" + chosen + "\n\n旧位置只移除程序文件，知识数据（%APPDATA%\\Moyu）会保留。是否继续？",
                        "更改安装位置",
                        MessageBoxButtons.YesNo,
                        MessageBoxIcon.Question);
                    if (move != DialogResult.Yes)
                    {
                        installButton.Enabled = true;
                        progress.Visible = false;
                        status.Text = "已取消安装。";
                        return;
                    }
                }
                appDir = chosen;
                status.Text = "正在复制文件…";
                Application.DoEvents();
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
                    if (!Installer.StartApp(appDir))
                    {
                        MessageBox.Show("安装已完成，但自动启动失败。\n\n请从桌面快捷方式启动，或查看启动日志：\n%APPDATA%\\Moyu\\logs\\desktop.log", "墨屿启动", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    }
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

        public static string GetInstalledPath()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Moyu"))
                {
                    if (key == null) return "";
                    string value = Convert.ToString(key.GetValue("InstallLocation"));
                    return string.IsNullOrEmpty(value) ? "" : value;
                }
            }
            catch { return ""; }
        }

        public static bool SamePath(string a, string b)
        {
            try { return string.Equals(Path.GetFullPath(a).TrimEnd('\\'), Path.GetFullPath(b).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase); }
            catch { return false; }
        }

        public static string ValidateAndPrepare(string input)
        {
            if (string.IsNullOrWhiteSpace(input)) throw new Exception("请输入安装路径。");
            string expanded = Environment.ExpandEnvironmentVariables(input.Trim());
            if (expanded.Length > 235)
                throw new Exception("安装路径过长（超过 235 个字符）。请选择较短的位置。");
            string full;
            try { full = Path.GetFullPath(expanded).TrimEnd('\\'); }
            catch (PathTooLongException) { throw new Exception("安装路径过长，请选择较短的位置。"); }
            catch (Exception) { throw new Exception("安装路径无效，请检查路径格式。"); }
            if (full.Length > 235)
                throw new Exception("安装路径过长（超过 235 个字符）。请选择较短的位置。");
            if (!Path.IsPathRooted(full) || full == Path.GetPathRoot(full).TrimEnd('\\'))
                throw new Exception("不能直接安装到磁盘根目录，请选择一个文件夹。");
            foreach (char c in Path.GetInvalidPathChars())
                if (full.IndexOf(c) >= 0) throw new Exception("安装路径包含非法字符。");
            string dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Moyu").TrimEnd('\\');
            if (full.StartsWith(dataDir + "\\", StringComparison.OrdinalIgnoreCase) || string.Equals(full, dataDir, StringComparison.OrdinalIgnoreCase))
                throw new Exception("安装位置不能放在知识数据目录内，请选择其他文件夹。");
            try
            {
                Directory.CreateDirectory(full);
            }
            catch (Exception ex)
            {
                throw new Exception("无法创建安装目录：\n" + ex.Message + "\n\n请检查路径权限，或选择其他位置。");
            }
            try
            {
                string probe = Path.Combine(full, ".moyu-write-test-" + Guid.NewGuid().ToString("N") + ".tmp");
                File.WriteAllText(probe, "test", Encoding.UTF8);
                File.Delete(probe);
            }
            catch (Exception ex)
            {
                throw new Exception("安装目录没有写入权限：\n" + ex.Message + "\n\n请选择有权限的位置。");
            }
            try
            {
                string root = Path.GetPathRoot(full);
                DriveInfo drive = new DriveInfo(root);
                if (drive.IsReady && drive.AvailableFreeSpace < 250L * 1024 * 1024)
                    throw new Exception("安装磁盘空间不足，至少需要约 250 MB 可用空间。\n当前可用：" + (drive.AvailableFreeSpace / 1024 / 1024) + " MB");
            }
            catch (Exception ex)
            {
                if (ex.Message.StartsWith("安装磁盘空间不足")) throw;
            }
            return full;
        }

        public static void Install(string appDir, bool silent, bool desktopShortcut, Action<string, int> progress)
        {
            appDir = ValidateAndPrepare(appDir);
            Log("install to " + appDir + " silent=" + silent);
            if (IsAppRunning())
                throw new Exception("墨屿正在运行，请先正常保存并关闭所有墨屿窗口，再重新安装。");
            string previous = GetInstalledPath();
            bool same = !string.IsNullOrEmpty(previous) && SamePath(previous, appDir);
            if (!string.IsNullOrEmpty(previous) && !same)
            {
                string p = Path.GetFullPath(previous).TrimEnd('\\') + "\\";
                string n = Path.GetFullPath(appDir).TrimEnd('\\') + "\\";
                if (n.StartsWith(p, StringComparison.OrdinalIgnoreCase))
                    throw new Exception("新安装位置不能位于旧安装位置内部，请选择其他文件夹。");
            }
            if (Directory.Exists(appDir)) Log("existing directory, files will be overwritten");
            Directory.CreateDirectory(appDir);
            RestorePayload(appDir, progress);
            InstallerIntegration.CreateShortcuts(appDir, desktopShortcut, silent);
            InstallerIntegration.WriteUninstallKey(appDir);
            InstallerIntegration.EnsureWebView2(appDir, silent);
            if (!string.IsNullOrEmpty(previous) && !same) RemovePreviousInstall(previous);
            Log("install finished");
        }

        private static void RemovePreviousInstall(string previous)
        {
            try
            {
                string old = Path.GetFullPath(previous).TrimEnd('\\');
                if (old.Length < 4 || !Directory.Exists(old)) return;
                if (!File.Exists(Path.Combine(old, "MoyuDesktop.exe"))) return;
                Directory.Delete(old, true);
                Log("removed previous install: " + old);
            }
            catch (Exception ex)
            {
                Log("could not remove previous install: " + ex.Message);
            }
        }

        public static bool StartApp(string appDir)
        {
            try
            {
                string exe = Path.Combine(appDir, "MoyuDesktop.exe");
                if (!File.Exists(exe)) throw new Exception("未找到 MoyuDesktop.exe");

                // Create a one-shot task but do not run it while this installer is
                // still alive. A small launcher waits for the installer process
                // to exit, then asks Task Scheduler to start the app. This avoids
                // CO_E_SERVER_EXEC_FAILURE caused by the installer's process context.
                string taskName;
                string output;
                int createCode = StartupTask.Create(exe, appDir, out taskName, out output);
                Log("schtasks create exit=" + createCode + " " + output);
                if (createCode == 0)
                {
                    string launcher = Path.Combine(appDir, "MoyuLauncher.exe");
                    if (File.Exists(launcher))
                    {
                        string args = "/pid=" + Process.GetCurrentProcess().Id + " /task=" + taskName;
                        if (NativeProcess.StartDetached(launcher, args, appDir))
                        {
                            Log("delayed task launcher started: " + launcher);
                            return true;
                        }
                    }
                    StartupTask.Run(taskName, out output);
                    Log("fallback task run: " + output);
                    return true;
                }

                string launcherFallback = Path.Combine(appDir, "MoyuLauncher.exe");
                if (File.Exists(launcherFallback))
                {
                    string args = "/pid=" + Process.GetCurrentProcess().Id + " /exe=\"" + exe + "\" /dir=\"" + appDir + "\"";
                    if (NativeProcess.StartDetached(launcherFallback, args, appDir))
                    {
                        Log("delayed launcher started detached: " + launcherFallback);
                        return true;
                    }
                }
                ProcessStartInfo fallback = new ProcessStartInfo(exe);
                fallback.WorkingDirectory = appDir;
                fallback.UseShellExecute = true;
                Process.Start(fallback);
                Log("app started directly (fallback): " + exe);
                Thread.Sleep(2600);
                return IsAppRunning();
            }
            catch (Exception ex)
            {
                Log("start app failed: " + ex);
                return false;
            }
        }

        private static int RunSchTasks(string arguments, out string output)
        {
            output = "";
            try
            {
                ProcessStartInfo info = new ProcessStartInfo("schtasks.exe", arguments);
                info.UseShellExecute = false;
                info.CreateNoWindow = true;
                info.RedirectStandardOutput = true;
                info.RedirectStandardError = true;
                using (Process process = Process.Start(info))
                {
                    if (process == null) return -1;
                    string stdout = process.StandardOutput.ReadToEnd();
                    string stderr = process.StandardError.ReadToEnd();
                    if (!process.WaitForExit(15000))
                    {
                        try { process.Kill(); } catch { }
                        output = "timeout";
                        return -2;
                    }
                    output = (stdout + " " + stderr).Trim();
                    return process.ExitCode;
                }
            }
            catch (Exception ex)
            {
                output = ex.Message;
                return -3;
            }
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

        public static bool EnsureWebView2(string appDir, bool silent)
        {
            try
            {
                string version = FindRuntimeVersion();
                if (version != "")
                {
                    Installer.Log("webview2 runtime present: " + version);
                    return true;
                }
                Installer.Log("webview2 runtime missing, running bootstrapper");
                string setup = Path.Combine(appDir, "MicrosoftEdgeWebView2Setup.exe");
                if (File.Exists(setup))
                {
                    ProcessStartInfo info = new ProcessStartInfo(setup, "/silent /install");
                    info.UseShellExecute = false;
                    info.CreateNoWindow = true;
                    Process process = Process.Start(info);
                    if (process != null) process.WaitForExit(180000);
                }
                version = FindRuntimeVersion();
                if (version != "")
                {
                    Installer.Log("webview2 runtime installed: " + version);
                    return true;
                }
                Installer.Log("webview2 runtime still not detected after bootstrapper");
                if (!silent)
                {
                    MessageBox.Show(
                        "未检测到可用的 Microsoft Edge WebView2 Runtime。\n\n安装程序已尝试运行随包附带的官方引导程序，但未能完成。\n\n请联网后运行安装目录中的 MicrosoftEdgeWebView2Setup.exe，或从 Microsoft 官方网站安装 Evergreen Runtime。\n\n墨屿程序文件已经安装完成，修复 Runtime 后即可启动。",
                        "WebView2 Runtime 未就绪",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Warning);
                }
                return false;
            }
            catch (Exception ex)
            {
                Installer.Log("webview2 check failed: " + ex);
                return false;
            }
        }

        private static string FindRuntimeVersion()
        {
            string[] roots = new string[]
            {
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)
            };
            foreach (string root in roots)
            {
                if (string.IsNullOrEmpty(root)) continue;
                string basePath = Path.Combine(root, "Microsoft", "EdgeWebView", "Application");
                if (!Directory.Exists(basePath)) continue;
                try
                {
                    foreach (string dir in Directory.GetDirectories(basePath))
                    {
                        string executable = Path.Combine(dir, "msedgewebview2.exe");
                        if (!File.Exists(executable)) continue;
                        FileVersionInfo info = FileVersionInfo.GetVersionInfo(executable);
                        string version = info.FileVersion;
                        if (!string.IsNullOrEmpty(version)) return version;
                    }
                }
                catch { }
            }
            foreach (RegistryKey root in new RegistryKey[] { Registry.LocalMachine, Registry.CurrentUser })
            {
                foreach (string sub in new string[] { @"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients", @"SOFTWARE\Microsoft\EdgeUpdate\Clients" })
                {
                    try
                    {
                        using (RegistryKey clients = root.OpenSubKey(sub))
                        {
                            if (clients == null) continue;
                            foreach (string name in clients.GetSubKeyNames())
                            {
                                using (RegistryKey client = clients.OpenSubKey(name))
                                {
                                    if (client == null) continue;
                                    string display = Convert.ToString(client.GetValue("name"));
                                    if (display.IndexOf("WebView2", StringComparison.OrdinalIgnoreCase) < 0) continue;
                                    string version = Convert.ToString(client.GetValue("pv"));
                                    if (!string.IsNullOrEmpty(version)) return version;
                                }
                            }
                        }
                    }
                    catch { }
                }
            }
            return "";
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

        public static bool StartDetached(string exe, string arguments, string workingDirectory)
        {
            STARTUPINFO si = new STARTUPINFO();
            si.cb = Marshal.SizeOf(si);
            PROCESS_INFORMATION pi;
            string command = "\"" + exe + "\" " + arguments;
            uint flags = CREATE_BREAKAWAY_FROM_JOB | CREATE_NEW_PROCESS_GROUP | CREATE_UNICODE_ENVIRONMENT;
            bool ok = CreateProcess(exe, command, IntPtr.Zero, IntPtr.Zero, false, flags, IntPtr.Zero, workingDirectory, ref si, out pi);
            if (ok)
            {
                try { CloseHandle(pi.hThread); CloseHandle(pi.hProcess); } catch { }
                return true;
            }
            try
            {
                ProcessStartInfo info = new ProcessStartInfo(exe, arguments);
                info.WorkingDirectory = workingDirectory;
                info.UseShellExecute = false;
                info.CreateNoWindow = true;
                Process.Start(info);
                return true;
            }
            catch { return false; }
        }
    }

}