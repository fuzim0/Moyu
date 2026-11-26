using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace MoyuDesktop
{
    public class DesktopApp
    {
        public string BaseDir;
        public string DataDir;
        public string AppDir;
        public string NodeExe;
        public string ServerScript;
        public string Url;
        public int Port;
        public bool DebugMode;
        public bool PortableMode;
        public bool ExternalServer;
        public ServerProcess Server;
        public string LastError;
        public SynchronizationContext UiContext;
        public string RuntimeVersion;

        private Task<CoreWebView2Environment> environmentTask;
        private readonly object environmentLock = new object();
        private ShellWindow mainWindow;
        private volatile bool pendingActivate;
        private int quitting;
        private readonly string logFile;

        public string LogFile { get { return logFile; } }

        public DesktopApp()
        {
            BaseDir = AppDomain.CurrentDomain.BaseDirectory;
            DataDir = Environment.GetEnvironmentVariable("MOYU_DATA_DIR");
            bool portable = File.Exists(Path.Combine(BaseDir, "portable.marker"));
            if (string.IsNullOrEmpty(DataDir))
            {
                DataDir = portable
                    ? Path.Combine(BaseDir, "data")
                    : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Moyu");
            }
            DataDir = Path.GetFullPath(DataDir);
            PortableMode = portable;
            Directory.CreateDirectory(DataDir);
            Directory.CreateDirectory(Path.Combine(DataDir, "logs"));
            logFile = Path.Combine(DataDir, "logs", "desktop.log");

            NodeExe = Environment.GetEnvironmentVariable("MOYU_NODE");
            if (string.IsNullOrEmpty(NodeExe))
            {
                string packaged = Path.Combine(BaseDir, "node", "node.exe");
                if (File.Exists(packaged)) NodeExe = packaged;
                else if (File.Exists(@"C:\Program Files\nodejs\node.exe")) NodeExe = @"C:\Program Files\nodejs\node.exe";
                else NodeExe = "node.exe";
            }

            ServerScript = Environment.GetEnvironmentVariable("MOYU_SERVER");
            if (string.IsNullOrEmpty(ServerScript))
            {
                string packaged = Path.Combine(BaseDir, "server.mjs");
                if (File.Exists(packaged)) ServerScript = packaged;
                else ServerScript = Path.Combine(BaseDir, "server", "main.mjs");
            }

            AppDir = Environment.GetEnvironmentVariable("MOYU_APP_DIR");
            if (string.IsNullOrEmpty(AppDir))
            {
                string packaged = Path.Combine(BaseDir, "app");
                if (Directory.Exists(packaged)) AppDir = packaged;
                else AppDir = Path.Combine(BaseDir, "dist");
            }
            AppDir = Path.GetFullPath(AppDir);

            string portValue = Environment.GetEnvironmentVariable("MOYU_PORT");
            Port = 4177;
            if (!string.IsNullOrEmpty(portValue)) int.TryParse(portValue, out Port);
            DebugMode = !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("MOYU_DEBUG_PORT"));
        }

        public void Log(string text)
        {
            try
            {
                File.AppendAllText(logFile, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + " " + text + Environment.NewLine, Encoding.UTF8);
            }
            catch { }
        }

        public void LogStartupEnvironment()
        {
            Log("starting app version 1.0.0");
            Log("os=" + Environment.OSVersion.VersionString + " arch=" + (IntPtr.Size * 8) + "bit clr=" + Environment.Version);
            Log("base=" + BaseDir + " data=" + DataDir + " app=" + AppDir + " portable=" + PortableMode);
            Log("user=" + Environment.UserName + " session=" + Process.GetCurrentProcess().SessionId);
            Log("cwd=" + Environment.CurrentDirectory);
            Log("command=" + Environment.CommandLine);
            try
            {
                WindowsIdentity identity = WindowsIdentity.GetCurrent();
                Log("identity=" + identity.Name + " authenticated=" + identity.IsAuthenticated);
                foreach (IdentityReference group in identity.Groups)
                {
                    string sid = group.Value;
                    if (sid.StartsWith("S-1-16-") || sid.StartsWith("S-1-15-2-")) Log("token-group=" + sid + " " + group.Translate(typeof(NTAccount)).Value);
                }
            }
            catch (Exception ex)
            {
                Log("token inspection failed: " + ex.Message);
            }
            try
            {
                Log("webview2 runtime=" + GetRuntimeVersion());
            }
            catch (Exception ex)
            {
                Log("webview2 runtime detection failed: " + DescribeError(ex));
            }
        }

        public string GetRuntimeVersion()
        {
            try
            {
                RuntimeVersion = CoreWebView2Environment.GetAvailableBrowserVersionString();
                return RuntimeVersion ?? "";
            }
            catch (Exception ex)
            {
                RuntimeVersion = "";
                Log("GetAvailableBrowserVersionString failed: " + DescribeError(ex));
                return "";
            }
        }

        public static string DescribeError(Exception ex)
        {
            if (ex == null) return "未知错误";
            string hresult = "0x" + ex.HResult.ToString("X8");
            Exception inner = ex;
            string details = ex.Message + " (HRESULT " + hresult + ")";
            while (inner.InnerException != null)
            {
                inner = inner.InnerException;
                details += " -> " + inner.Message + " (HRESULT 0x" + inner.HResult.ToString("X8") + ")";
            }
            return details;
        }

        public bool Start()
        {
            LogStartupEnvironment();
            string externalUrl = Environment.GetEnvironmentVariable("MOYU_SERVER_URL");
            if (!string.IsNullOrEmpty(externalUrl))
            {
                ExternalServer = true;
                Url = externalUrl;
                Log("using external server " + Url);
                return true;
            }
            Server = new ServerProcess(NodeExe, ServerScript, DataDir, AppDir, Port, logFile);
            string error;
            if (!Server.Start(out error))
            {
                LastError = error;
                Log("local server failed: " + error);
                return false;
            }
            Port = Server.Port;
            Url = "http://127.0.0.1:" + Port + "/?desktop=1";
            return true;
        }

        public Task<CoreWebView2Environment> GetEnvironmentAsync()
        {
            lock (environmentLock)
            {
                if (environmentTask == null) environmentTask = CreateEnvironmentWithRetryAsync();
                return environmentTask;
            }
        }

        private async Task<CoreWebView2Environment> CreateEnvironmentWithRetryAsync()
        {
            string userData = Path.Combine(DataDir, "WebView2");
            Directory.CreateDirectory(userData);
            string probe = Path.Combine(userData, ".moyu-write-test-" + Guid.NewGuid().ToString("N") + ".tmp");
            try
            {
                File.WriteAllText(probe, "test", Encoding.UTF8);
                File.Delete(probe);
                Log("webview2 user data writable: " + userData);
            }
            catch (Exception ex)
            {
                throw new Exception("WebView2 用户数据目录不可写：\n" + userData + "\n\n" + DescribeError(ex));
            }

            CoreWebView2EnvironmentOptions options = null;
            string debugPort = Environment.GetEnvironmentVariable("MOYU_DEBUG_PORT");
            if (!string.IsNullOrEmpty(debugPort))
            {
                options = new CoreWebView2EnvironmentOptions("--remote-debugging-port=" + debugPort + " --remote-allow-origins=*");
            }

            Exception last = null;
            for (int attempt = 1; attempt <= 3; attempt++)
            {
                try
                {
                    Log("creating webview2 environment attempt " + attempt + " runtime=" + (RuntimeVersion == null ? "" : RuntimeVersion));
                    CoreWebView2Environment environment = await CoreWebView2Environment.CreateAsync(null, userData, options).ConfigureAwait(false);
                    if (environment == null) throw new Exception("CoreWebView2Environment.CreateAsync 返回 null");
                    Log("webview2 environment ready");
                    return environment;
                }
                catch (Exception ex)
                {
                    last = ex;
                    Log("webview2 environment attempt " + attempt + " failed: " + DescribeError(ex));
                }
                if (attempt < 3) await Task.Delay(450 * attempt).ConfigureAwait(false);
            }
            throw new Exception("WebView2 环境创建失败（已重试 3 次）。\n" + DescribeError(last));
        }

        public void CreateMainWindow()
        {
            if (mainWindow != null && !mainWindow.IsDisposed)
            {
                ActivateMainWindow();
                return;
            }
            ShellWindow window = new ShellWindow(this);
            mainWindow = window;
            window.FormClosed += delegate(object sender, FormClosedEventArgs args)
            {
                if (mainWindow == window) mainWindow = null;
                BeginQuit();
            };
            window.Show();
            if (pendingActivate)
            {
                pendingActivate = false;
                ActivateMainWindow();
            }
        }

        public void ActivateMainWindow()
        {
            if (mainWindow == null || mainWindow.IsDisposed)
            {
                pendingActivate = true;
                return;
            }
            if (mainWindow.InvokeRequired)
            {
                try { mainWindow.BeginInvoke(new Action(ActivateMainWindow)); } catch { }
                return;
            }
            try
            {
                if (mainWindow.WindowState == FormWindowState.Minimized) mainWindow.WindowState = FormWindowState.Normal;
                if (!mainWindow.Visible) mainWindow.Show();
                mainWindow.Activate();
                mainWindow.BringToFront();
                mainWindow.Focus();
                Log("existing main window activated");
            }
            catch (Exception ex) { Log("activate main window failed: " + ex.Message); }
        }

        public void BeginQuit()
        {
            if (Interlocked.Exchange(ref quitting, 1) == 1) return;
            Log("quitting");
            Task.Run(delegate()
            {
                try { if (Server != null) Server.Stop(); }
                catch (Exception ex) { Log("quit failed: " + ex.Message); }
                if (UiContext != null) UiContext.Post(delegate(object state) { Application.Exit(); }, null);
                else Application.Exit();
            });
        }

        public void OpenDataFolder()
        {
            Directory.CreateDirectory(DataDir);
            try { Process.Start("explorer.exe", "\"" + DataDir + "\""); } catch { }
        }

        public void RequestBackup()
        {
            if (ExternalServer) return;
            try
            {
                HttpClient client = new HttpClient();
                client.Timeout = TimeSpan.FromSeconds(120);
                StringContent content = new StringContent("{\"kind\":\"manual\"}", Encoding.UTF8, "application/json");
                HttpResponseMessage response = client.PostAsync("http://127.0.0.1:" + Port + "/api/backups/create", content).Result;
                string text = response.Content.ReadAsStringAsync().Result;
                client.Dispose();
                if (response.IsSuccessStatusCode)
                {
                    MessageBox.Show("备份已保存到本地备份文件夹。\n\n" + text, "墨屿备份", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                else
                {
                    MessageBox.Show("备份失败：\n" + text, "墨屿备份", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("备份失败：\n" + ex.Message, "墨屿备份", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        public void OpenShortcuts()
        {
            string text =
                "页面与导航\n" +
                "Ctrl/⌘ + K    全局搜索\n" +
                "Ctrl/⌘ + N    新建页面\n" +
                "Ctrl/⌘ + S    立即保存\n" +
                "Ctrl/⌘ + ,    设置\n" +
                "Ctrl/⌘ + \\    收起/展开侧边栏\n\n" +
                "文本格式\n" +
                "Ctrl/⌘ + B / I / U    加粗 / 斜体 / 下划线\n" +
                "Ctrl/⌘ + Z           撤销\n" +
                "Ctrl/⌘ + Shift + Z   重做\n\n" +
                "块操作\n" +
                "/                    呼出块菜单\n" +
                "Alt + Shift + 上/下   上移 / 下移当前块";
            MessageBox.Show(text, "墨屿快捷键", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
    }
}