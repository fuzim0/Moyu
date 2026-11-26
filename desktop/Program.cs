using System;
using System.Threading;
using System.Windows.Forms;

namespace MoyuDesktop
{
    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());

            bool createdNew;
            using (Mutex mutex = new Mutex(true, @"Local\MoyuDesktopInstance", out createdNew))
            {
                if (!createdNew)
                {
                    if (!InstancePipe.SignalActivate())
                    {
                        MessageBox.Show("墨屿已经启动，正在尝试恢复已有窗口。\n若窗口仍未出现，请稍候再试。", "墨屿", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    }
                    return;
                }

                DesktopApp app;
                try
                {
                    app = new DesktopApp();
                }
                catch (Exception ex)
                {
                    MessageBox.Show("墨屿无法创建本地数据目录。\n\n" + DesktopApp.DescribeError(ex), "墨屿启动失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return;
                }

                app.UiContext = SynchronizationContext.Current;
                InstancePipe.StartServer(app);
                if (!app.Start())
                {
                    MessageBox.Show(
                        "墨屿无法启动本地数据服务。\n\n" + (app.LastError ?? "未知错误") + "\n\n日志：" + app.LogFile,
                        "墨屿启动失败",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                    return;
                }

                app.CreateMainWindow();
                Application.Run();
            }
        }
    }
}
