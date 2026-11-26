using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace MoyuDesktop
{
    public class ShellWindow : Form
    {
        public DesktopApp App { get; private set; }
        private WebView2 webView;
        private ContextMenuStrip menu;
        private Timer stateTimer;
        private bool restoredMaximized;
        private bool lastMaximized;
        private bool stateLoaded;
        private bool hasSavedState;
        private Rectangle dragStartBounds;
        private Point dragStartPoint;
        private Timer dragTimer;
        private NotifyIcon trayIcon;
        private bool exitRequested;
        private bool trayHintShown;

        public ShellWindow(DesktopApp app)
        {
            App = app;
            Text = "墨屿";
            AutoScaleMode = AutoScaleMode.Dpi;
            FormBorderStyle = FormBorderStyle.None;
            MinimumSize = new Size(640, 520);
            BackColor = Color.FromArgb(245, 243, 238);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            WindowState saved = WindowStateStore.Load(app.DataDir);
            hasSavedState = saved != null && saved.Width > 0 && saved.Height > 0;
            bool maximized;
            Rectangle bounds = WindowStateStore.Normalize(saved, MinimumSize, out maximized);
            restoredMaximized = maximized;
            lastMaximized = maximized;
            StartPosition = FormStartPosition.Manual;
            Bounds = bounds;

            menu = BuildMenu();

            webView = new WebView2();
            webView.Dock = DockStyle.Fill;

            TableLayoutPanel layout = new TableLayoutPanel();
            layout.Dock = DockStyle.Fill;
            layout.ColumnCount = 1;
            layout.RowCount = 1;
            layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));
            layout.Controls.Add(webView, 0, 0);
            Controls.Add(layout);
            CreateTrayIcon();
            KeyPreview = true;
            KeyDown += delegate(object sender, KeyEventArgs args)
            {
                if (args.Control && args.Shift && args.KeyCode == Keys.B)
                {
                    args.Handled = true;
                    App.RequestBackup();
                }
                else if (args.KeyCode == Keys.F5)
                {
                    args.Handled = true;
                    if (webView.CoreWebView2 != null) webView.CoreWebView2.Reload();
                }
            };

            stateTimer = new Timer();
            stateTimer.Interval = 650;
            stateTimer.Tick += delegate
            {
                stateTimer.Stop();
                SaveWindowState();
            };
            Resize += delegate
            {
                if (WindowState == FormWindowState.Minimized)
                {
                    BeginInvoke(new Action(HideToTray));
                    return;
                }
                ScheduleWindowStateSave();
            };
            Move += delegate { ScheduleWindowStateSave(); };
            Shown += delegate
            {
                stateLoaded = true;
                if (restoredMaximized)
                {
                    WindowState = FormWindowState.Maximized;
                }
                else if (!hasSavedState)
                {
                    // Bounds assigned before the handle exists can be displaced by
                    // DPI/theme initialization. Center with the actual work area once
                    // the native window exists, then persist that placement.
                    Rectangle work = Screen.FromControl(this).WorkingArea;
                    int width = Math.Min(1500, Math.Max(MinimumSize.Width, (int)(work.Width * 0.88)));
                    int height = Math.Min(980, Math.Max(MinimumSize.Height, (int)(work.Height * 0.88)));
                    width = Math.Min(width, work.Width);
                    height = Math.Min(height, work.Height);
                    Bounds = new Rectangle(
                        work.Left + Math.Max(0, (work.Width - width) / 2),
                        work.Top + Math.Max(0, (work.Height - height) / 2),
                        width,
                        height);
                }
                SaveWindowState();
            };
            FormClosing += delegate(object sender, FormClosingEventArgs e)
            {
                SaveWindowState();
                if (!exitRequested
                    && e.CloseReason != CloseReason.ApplicationExitCall
                    && e.CloseReason != CloseReason.WindowsShutDown
                    && e.CloseReason != CloseReason.TaskManagerClosing)
                {
                    e.Cancel = true;
                    HideToTray();
                }
                else
                {
                    exitRequested = true;
                }
            };
            FormClosed += delegate
            {
                if (trayIcon != null) { trayIcon.Visible = false; trayIcon.Dispose(); trayIcon = null; }
            };
            Load += async delegate(object sender, EventArgs e)
            {
                await InitializeWebView();
            };
        }

        private void ScheduleWindowStateSave()
        {
            if (!stateLoaded || WindowState == FormWindowState.Minimized) return;
            if (WindowState == FormWindowState.Maximized) lastMaximized = true;
            else if (WindowState == FormWindowState.Normal) lastMaximized = false;
            stateTimer.Stop();
            stateTimer.Start();
        }

        private void SaveWindowState()
        {
            try
            {
                if (!stateLoaded && !Visible) return;
                Rectangle normal = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                if (normal.Width < MinimumSize.Width) normal.Width = MinimumSize.Width;
                if (normal.Height < MinimumSize.Height) normal.Height = MinimumSize.Height;
                WindowStateStore.Save(App.DataDir, new WindowState
                {
                    Left = normal.Left,
                    Top = normal.Top,
                    Width = normal.Width,
                    Height = normal.Height,
                    Maximized = lastMaximized || WindowState == FormWindowState.Maximized
                });
            }
            catch (Exception ex)
            {
                App.Log("save window state failed: " + ex.Message);
            }
        }

        private ContextMenuStrip BuildMenu()
        {
            ContextMenuStrip strip = new ContextMenuStrip();
            ToolStripMenuItem file = new ToolStripMenuItem("文件(&F)");
            file.DropDownItems.Add(Item("立即备份", Keys.Control | Keys.Shift | Keys.B, delegate { App.RequestBackup(); }));
            file.DropDownItems.Add(new ToolStripSeparator());
            file.DropDownItems.Add(Item("打开数据文件夹", Keys.None, delegate { App.OpenDataFolder(); }));
            file.DropDownItems.Add(new ToolStripSeparator());
            file.DropDownItems.Add(Item("退出", Keys.None, delegate { App.BeginQuit(); }));

            ToolStripMenuItem edit = new ToolStripMenuItem("编辑(&E)");
            edit.DropDownItems.Add(Item("撤销", Keys.Control | Keys.Z, delegate { SendCommand("undo"); }));
            edit.DropDownItems.Add(Item("重做", Keys.Control | Keys.Shift | Keys.Z, delegate { SendCommand("redo"); }));
            edit.DropDownItems.Add(new ToolStripSeparator());
            edit.DropDownItems.Add(Item("剪切", Keys.Control | Keys.X, delegate { SendKeysCommand("^x"); }));
            edit.DropDownItems.Add(Item("复制", Keys.Control | Keys.C, delegate { SendKeysCommand("^c"); }));
            edit.DropDownItems.Add(Item("粘贴", Keys.Control | Keys.V, delegate { SendKeysCommand("^v"); }));

            ToolStripMenuItem view = new ToolStripMenuItem("视图(&V)");
            view.DropDownItems.Add(Item("重新加载", Keys.F5, delegate { if (webView.CoreWebView2 != null) webView.CoreWebView2.Reload(); }));
            view.DropDownItems.Add(Item("放大", Keys.Control | Keys.Oemplus, delegate { ChangeZoom(0.1); }));
            view.DropDownItems.Add(Item("缩小", Keys.Control | Keys.OemMinus, delegate { ChangeZoom(-0.1); }));
            view.DropDownItems.Add(Item("重置缩放", Keys.Control | Keys.D0, delegate { if (webView.CoreWebView2 != null) webView.ZoomFactor = 1.0; }));
            if (App.DebugMode)
            {
                view.DropDownItems.Add(new ToolStripSeparator());
                view.DropDownItems.Add(Item("开发者工具", Keys.F12, delegate { if (webView.CoreWebView2 != null) webView.CoreWebView2.OpenDevToolsWindow(); }));
            }

            ToolStripMenuItem help = new ToolStripMenuItem("帮助(&H)");
            help.DropDownItems.Add(Item("快捷键", Keys.None, delegate { App.OpenShortcuts(); }));
            help.DropDownItems.Add(Item("打开数据文件夹", Keys.None, delegate { App.OpenDataFolder(); }));
            help.DropDownItems.Add(new ToolStripSeparator());
            help.DropDownItems.Add(Item("关于墨屿", Keys.None, delegate
            {
                MessageBox.Show(
                    "墨屿 1.0.0\n\n本地优先的个人知识工作空间\n数据保存在：" + App.DataDir + "\n\n无需账号，所有内容保存在本机。",
                    "关于墨屿",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information);
            }));

            strip.Items.Add(file);
            strip.Items.Add(edit);
            strip.Items.Add(view);
            strip.Items.Add(help);
            strip.ShowImageMargin = false;
            strip.ShowItemToolTips = true;
            return strip;
        }

        private ToolStripMenuItem Item(string text, Keys shortcut, EventHandler handler)
        {
            ToolStripMenuItem item = new ToolStripMenuItem(text);
            item.ShortcutKeys = shortcut;
            item.Click += handler;
            return item;
        }

        private void SendKeysCommand(string keys)
        {
            webView.Focus();
            try { SendKeys.SendWait(keys); } catch { }
        }

        private void SendCommand(string command)
        {
            if (webView.CoreWebView2 == null) return;
            webView.CoreWebView2.ExecuteScriptAsync("document.execCommand('" + command + "')");
            webView.Focus();
        }

        private void ChangeZoom(double delta)
        {
            if (webView.CoreWebView2 == null) return;
            double next = webView.ZoomFactor + delta;
            if (next < 0.5) next = 0.5;
            if (next > 2.0) next = 2.0;
            webView.ZoomFactor = next;
        }

        private void CreateTrayIcon()
        {
            try
            {
                trayIcon = new NotifyIcon();
                try { trayIcon.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { trayIcon.Icon = SystemIcons.Application; }
                trayIcon.Text = "墨屿";
                trayIcon.Visible = true;
                ContextMenuStrip trayMenu = new ContextMenuStrip();
                trayMenu.Items.Add("打开墨屿", null, delegate { RestoreFromTray(); });
                trayMenu.Items.Add(new ToolStripSeparator());
                trayMenu.Items.Add("退出墨屿", null, delegate { ExitFromTray(); });
                trayIcon.ContextMenuStrip = trayMenu;
                trayIcon.DoubleClick += delegate { RestoreFromTray(); };
            }
            catch (Exception ex) { App.Log("tray init failed: " + ex.Message); }
        }

        private void HideToTray()
        {
            try
            {
                ShowInTaskbar = false;
                Hide();
                if (!trayHintShown && trayIcon != null)
                {
                    trayHintShown = true;
                    trayIcon.BalloonTipTitle = "墨屿仍在运行";
                    trayIcon.BalloonTipText = "已最小化到系统托盘；右键托盘图标可退出墨屿。";
                    trayIcon.ShowBalloonTip(2600);
                }
            }
            catch (Exception ex) { App.Log("hide to tray failed: " + ex.Message); }
        }

        public void RestoreFromTray()
        {
            try
            {
                ShowInTaskbar = true;
                Show();
                if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
                Activate();
                BringToFront();
                Focus();
            }
            catch (Exception ex) { App.Log("restore from tray failed: " + ex.Message); }
        }

        private void ExitFromTray()
        {
            exitRequested = true;
            if (trayIcon != null) { trayIcon.Visible = false; }
            App.BeginQuit();
        }

        public void ShowAppMenu(int x, int y)
        {
            try
            {
                Point point = x > 0 || y > 0 ? PointToScreen(new Point(x, y)) : Cursor.Position;
                menu.Show(point);
            }
            catch (Exception ex) { App.Log("show app menu failed: " + ex.Message); }
        }

        public void BeginWindowDrag(int x, int y)
        {
            if (WindowState == FormWindowState.Maximized) return;
            if (InvokeRequired)
            {
                BeginInvoke(new Action<int, int>(BeginWindowDrag), x, y);
                return;
            }
            dragStartBounds = Bounds;
            dragStartPoint = Cursor.Position;
            if (dragTimer == null)
            {
                dragTimer = new Timer();
                dragTimer.Interval = 15;
                dragTimer.Tick += delegate
                {
                    try
                    {
                        if ((Control.MouseButtons & MouseButtons.Left) == MouseButtons.None)
                        {
                            EndWindowDrag();
                            return;
                        }
                        Point cursor = Cursor.Position;
                        Location = new Point(
                            dragStartBounds.Left + cursor.X - dragStartPoint.X,
                            dragStartBounds.Top + cursor.Y - dragStartPoint.Y);
                    }
                    catch { EndWindowDrag(); }
                };
            }
            dragTimer.Start();
        }

        public void MoveWindowDrag(int x, int y)
        {
            // The native timer follows Cursor.Position; JS pointer deltas are not used
            // so high-DPI scaling cannot displace the window.
        }

        public void EndWindowDrag()
        {
            if (InvokeRequired)
            {
                BeginInvoke(new Action(EndWindowDrag));
                return;
            }
            if (dragTimer != null) dragTimer.Stop();
            dragStartBounds = Rectangle.Empty;
        }

        public void ToggleMaximize()
        {
            WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
        }

        public void MinimizeWindow()
        {
            WindowState = FormWindowState.Minimized;
        }

        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

        [System.Runtime.InteropServices.DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            try
            {
                int border = unchecked((int)0x00EEF3F5); // COLORREF #F5F3EE
                DwmSetWindowAttribute(Handle, 34, ref border, sizeof(int)); // DWMWA_BORDER_COLOR
                int round = 2; // DWMWCP_ROUND
                DwmSetWindowAttribute(Handle, 33, ref round, sizeof(int)); // DWMWA_WINDOW_CORNER_PREFERENCE
            }
            catch { }
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                // Keep the native resize frame (and therefore edge resizing / snap)
                // while removing the caption and menu strip from the visual chrome.
                cp.Style |= 0x00040000; // WS_THICKFRAME
                cp.Style &= ~0x00C00000; // WS_CAPTION
                return cp;
            }
        }

        private async System.Threading.Tasks.Task InitializeWebView()
        {
            try
            {
                App.Log("initializing webview host");
                string runtime = App.GetRuntimeVersion();
                App.Log("webview2 runtime before init: " + (string.IsNullOrEmpty(runtime) ? "not detected" : runtime));
                CoreWebView2Environment env = await App.GetEnvironmentAsync();

                CoreWebView2 core = null;
                Exception last = null;
                for (int attempt = 1; attempt <= 3; attempt++)
                {
                    try
                    {
                        App.Log("initializing webview controller attempt " + attempt);
                        await webView.EnsureCoreWebView2Async(env);
                        core = webView.CoreWebView2;
                        if (core != null) break;
                    }
                    catch (Exception ex)
                    {
                        last = ex;
                        App.Log("webview controller attempt " + attempt + " failed: " + DesktopApp.DescribeError(ex));
                    }
                    if (core == null && attempt < 3) await System.Threading.Tasks.Task.Delay(1000 * attempt);
                }
                if (core == null) throw new Exception("WebView2 Controller 初始化失败（已重试 3 次）。\n" + DesktopApp.DescribeError(last));

                core.Settings.AreDevToolsEnabled = App.DebugMode;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreDefaultContextMenusEnabled = true;
                core.Settings.IsWebMessageEnabled = true;
                core.Settings.AreBrowserAcceleratorKeysEnabled = true;
                core.Settings.IsSwipeNavigationEnabled = false;

                core.DocumentTitleChanged += delegate(object sender, object args)
                {
                    if (!string.IsNullOrEmpty(core.DocumentTitle)) Text = core.DocumentTitle;
                };
                core.WebMessageReceived += delegate(object sender, CoreWebView2WebMessageReceivedEventArgs args)
                {
                    string message = args.TryGetWebMessageAsString();
                    if (string.IsNullOrEmpty(message)) message = args.WebMessageAsJson;
                    DesktopBridge.Handle(this, core, message);
                };
                core.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs args)
                {
                    Uri uri;
                    if (!Uri.TryCreate(args.Uri, UriKind.Absolute, out uri)) return;
                    if (uri.Scheme == "about") return;
                    if (uri.Scheme == "http" || uri.Scheme == "https")
                    {
                        if (uri.Host == "127.0.0.1" && uri.Port == App.Port) return;
                        if (uri.Host == "localhost" && uri.Port == App.Port) return;
                        args.Cancel = true;
                        try { System.Diagnostics.Process.Start(uri.AbsoluteUri); } catch { }
                    }
                    else
                    {
                        args.Cancel = true;
                    }
                };
                core.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs args)
                {
                    args.Handled = true;
                    Uri uri;
                    if (Uri.TryCreate(args.Uri, UriKind.Absolute, out uri) && (uri.Scheme == "http" || uri.Scheme == "https") &&
                        !(uri.Host == "127.0.0.1" && uri.Port == App.Port) && !(uri.Host == "localhost" && uri.Port == App.Port))
                    {
                        try { System.Diagnostics.Process.Start(uri.AbsoluteUri); } catch { }
                    }
                    else
                    {
                        App.ActivateMainWindow();
                    }
                };
                core.DownloadStarting += delegate(object sender, CoreWebView2DownloadStartingEventArgs args)
                {
                    SaveFileDialog dialog = new SaveFileDialog();
                    string suggested = args.ResultFilePath;
                    if (!string.IsNullOrEmpty(suggested)) dialog.FileName = Path.GetFileName(suggested);
                    dialog.Filter = "所有文件|*.*";
                    dialog.Title = "保存导出文件";
                    if (dialog.ShowDialog(this) == DialogResult.OK)
                    {
                        args.ResultFilePath = dialog.FileName;
                        args.Handled = true;
                    }
                    else
                    {
                        args.Cancel = true;
                        args.Handled = true;
                    }
                };
                core.ProcessFailed += delegate(object sender, CoreWebView2ProcessFailedEventArgs args)
                {
                    App.Log("webview process failed: " + args.ProcessFailedKind + " reason=" + args.Reason);
                };

                App.Log("webview ready, loading " + App.Url);
                webView.Source = new Uri(App.Url);
            }
            catch (Exception ex)
            {
                string runtime = App.GetRuntimeVersion();
                string details = DesktopApp.DescribeError(ex);
                App.Log("webview init failed: " + details + " runtime=" + (string.IsNullOrEmpty(runtime) ? "not detected" : runtime));
                string reason = string.IsNullOrEmpty(runtime)
                    ? "未检测到可用的 Microsoft Edge WebView2 Runtime。"
                    : "WebView2 Runtime 已检测到（版本 " + runtime + "），但桌面界面初始化失败。";
                string hint = string.IsNullOrEmpty(runtime)
                    ? "请运行安装目录中的 MicrosoftEdgeWebView2Setup.exe，或从 Microsoft 官网安装 WebView2 Evergreen Runtime。"
                    : "可能原因：安全软件阻止 WebView2 子进程、用户数据目录不可写、Runtime 损坏或系统资源暂时不足。\n请稍候重试；如仍失败，请查看日志并将日志内容提供给维护者。";
                MessageBox.Show(
                    "无法启动墨屿的桌面界面。\n\n" + reason + "\n\n" + details +
                    "\n\n用户数据目录：" + Path.Combine(App.DataDir, "WebView2") +
                    "\n日志：" + App.LogFile + "\n\n" + hint,
                    "墨屿启动失败",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                Close();
            }
        }
    }
}