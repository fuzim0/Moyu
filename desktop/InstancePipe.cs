using System;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace MoyuDesktop
{
    public static class InstancePipe
    {
        private static string PipeName
        {
            get
            {
                string user = Environment.UserName;
                foreach (char c in Path.GetInvalidFileNameChars()) user = user.Replace(c, '_');
                return "MoyuDesktop." + user;
            }
        }

        public static void StartServer(DesktopApp app)
        {
            Thread thread = new Thread(delegate()
            {
                while (true)
                {
                    try
                    {
                        using (NamedPipeServerStream server = new NamedPipeServerStream(PipeName, PipeDirection.In, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous))
                        {
                            server.WaitForConnection();
                            StreamReader reader = new StreamReader(server, Encoding.UTF8);
                            string command = reader.ReadToEnd();
                            if (command.Trim() == "activate") app.ActivateMainWindow();
                        }
                    }
                    catch (Exception ex)
                    {
                        app.Log("instance pipe error: " + ex.Message);
                        Thread.Sleep(500);
                    }
                }
            });
            thread.IsBackground = true;
            thread.Start();
        }

        public static bool SignalActivate()
        {
            for (int attempt = 0; attempt < 8; attempt++)
            {
                try
                {
                    using (NamedPipeClientStream client = new NamedPipeClientStream(".", PipeName, PipeDirection.Out))
                    {
                        client.Connect(750);
                        StreamWriter writer = new StreamWriter(client, Encoding.UTF8);
                        writer.Write("activate");
                        writer.Flush();
                        return true;
                    }
                }
                catch
                {
                    Thread.Sleep(350);
                }
            }
            return false;
        }
    }
}
