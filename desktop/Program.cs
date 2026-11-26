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
                    if (!InstancePipe.SignalNewWindow())
                    {
                        MessageBox.Show("墨屿已经在运行。", "墨屿", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    }
                    return;
                }

                DesktopApp app = new DesktopApp();
                app.UiContext = SynchronizationContext.Current;
                if (!app.Start())
                {
                    MessageBox.Show(
                        "墨屿无法启动本地数据服务。\n\n" + (app.LastError ?? "未知错误") + "\n\n日志：" + app.LogFile,
                        "墨屿启动失败",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                    return;
                }

                InstancePipe.StartServer(app);
                app.CreateWindow();
                Application.Run();
            }
        }
    }
}
