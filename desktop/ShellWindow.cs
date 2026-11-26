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
        private MenuStrip menu;
        private bool closingForQuit;

        public ShellWindow(DesktopApp app)
        {
            App = app;
            Text = "墨屿";
            Width = 1280;
            Height = 860;
            MinimumSize = new Size(880, 560);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(245, 243, 238);
            try { Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            menu = BuildMenu();
            MainMenuStrip = menu;

            webView = new WebView2();
            webView.Dock = DockStyle.Fill;

            TableLayoutPanel layout = new TableLayoutPanel();
            layout.Dock = DockStyle.Fill;
            layout.ColumnCount = 1;
            layout.RowCount = 2;
            layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));
            layout.Controls.Add(menu, 0, 0);
            layout.Controls.Add(webView, 0, 1);
            Controls.Add(layout);

            Load += async delegate(object sender, EventArgs e)
            {
                await InitializeWebView();
            };
            FormClosed += delegate(object sender, FormClosedEventArgs e)
            {
                if (!closingForQuit) App.Log("window closed");
            };
        }

        private MenuStrip BuildMenu()
        {
            MenuStrip strip = new MenuStrip();
            ToolStripMenuItem file = new ToolStripMenuItem("文件(&F)");
            file.DropDownItems.Add(Item("新建窗口", Keys.Control | Keys.Shift | Keys.N, delegate { App.OpenWindow(); }));
            file.DropDownItems.Add(Item("立即备份", Keys.Control | Keys.Shift | Keys.B, delegate { App.RequestBackup(); }));
            file.DropDownItems.Add(new ToolStripSeparator());
            file.DropDownItems.Add(Item("打开数据文件夹", Keys.None, delegate { App.OpenDataFolder(); }));
            file.DropDownItems.Add(new ToolStripSeparator());
            file.DropDownItems.Add(Item("退出", Keys.None, delegate { Close(); }));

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

        private async System.Threading.Tasks.Task InitializeWebView()
        {
            try
            {
                App.Log("initializing webview");
                CoreWebView2Environment env = await App.GetEnvironmentAsync();
                await webView.EnsureCoreWebView2Async(env);
                CoreWebView2 core = webView.CoreWebView2;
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
                    if (Uri.TryCreate(args.Uri, UriKind.Absolute, out uri))
                    {
                        if (uri.Scheme == "http" || uri.Scheme == "https")
                        {
                            if (uri.Host == "127.0.0.1" && uri.Port == App.Port) return;
                            if (uri.Host == "localhost" && uri.Port == App.Port) return;
                            args.Cancel = true;
                            try { System.Diagnostics.Process.Start(uri.AbsoluteUri); } catch { }
                        }
                    }
                };
                core.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs args)
                {
                    args.Handled = true;
                    App.OpenWindow();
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
                    App.Log("webview process failed: " + args.ProcessFailedKind + " " + args.Reason);
                };

                App.Log("webview ready, loading " + App.Url);
                webView.Source = new Uri(App.Url);
            }
            catch (Exception ex)
            {
                App.Log("webview init failed: " + ex);
                MessageBox.Show(
                    "无法启动桌面界面。\n\n" + ex.Message + "\n\n请确认已安装 Microsoft Edge WebView2 Runtime。",
                    "墨屿启动失败",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                Close();
            }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            base.OnFormClosing(e);
        }
    }
}