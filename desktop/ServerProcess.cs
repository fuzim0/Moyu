using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace MoyuDesktop
{
    public class ServerProcess
    {
        private Process process;
        private readonly string nodeExe;
        private readonly string serverScript;
        private readonly string dataDir;
        private readonly string appDir;
        private readonly string logFile;
        private readonly int requestedPort;
        private readonly object logLock = new object();
        public int Port { get; private set; }
        public string LastError { get; private set; }

        public ServerProcess(string nodeExe, string serverScript, string dataDir, string appDir, int requestedPort, string logFile)
        {
            this.nodeExe = nodeExe;
            this.serverScript = serverScript;
            this.dataDir = dataDir;
            this.appDir = appDir;
            this.requestedPort = requestedPort;
            this.logFile = logFile;
        }

        private void Log(string text)
        {
            lock (logLock)
            {
                try
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(logFile));
                    File.AppendAllText(logFile, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + " " + text + Environment.NewLine, Encoding.UTF8);
                }
                catch { }
            }
        }

        private static string Quote(string value)
        {
            return "\"" + value.Replace("\"", "\\\"") + "\"";
        }

        public bool Start(out string error)
        {
            error = null;
            try
            {
                Directory.CreateDirectory(dataDir);
                Log("starting server: " + nodeExe + " " + serverScript);
                ProcessStartInfo info = new ProcessStartInfo();
                info.FileName = nodeExe;
                info.Arguments = Quote(serverScript) + " --port " + requestedPort + " --data-dir " + Quote(dataDir) + " --app-dir " + Quote(appDir);
                info.WorkingDirectory = Path.GetDirectoryName(serverScript);
                info.UseShellExecute = false;
                info.CreateNoWindow = true;
                info.RedirectStandardOutput = true;
                info.RedirectStandardError = true;
                info.StandardOutputEncoding = Encoding.UTF8;
                info.StandardErrorEncoding = Encoding.UTF8;
                process = new Process();
                process.StartInfo = info;
                if (!process.Start())
                {
                    error = "无法启动本地数据服务";
                    LastError = error;
                    return false;
                }

                Thread errorThread = new Thread(delegate()
                {
                    try
                    {
                        string line;
                        while ((line = process.StandardError.ReadLine()) != null) Log("[stderr] " + line);
                    }
                    catch { }
                });
                errorThread.IsBackground = true;
                errorThread.Start();

                TaskCompletionSource<int> ready = new TaskCompletionSource<int>();
                Thread outputThread = new Thread(delegate()
                {
                    try
                    {
                        string line;
                        while ((line = process.StandardOutput.ReadLine()) != null)
                        {
                            Log("[server] " + line);
                            if (line.StartsWith("MOYU_READY"))
                            {
                                try
                                {
                                    string payload = line.Substring("MOYU_READY".Length).Trim();
                                    JavaScriptSerializer serializer = new JavaScriptSerializer();
                                    Dictionary<string, object> infoObject = serializer.Deserialize<Dictionary<string, object>>(payload);
                                    int port = Convert.ToInt32(infoObject["port"]);
                                    ready.TrySetResult(port);
                                }
                                catch (Exception ex)
                                {
                                    ready.TrySetException(ex);
                                }
                            }
                        }
                        ready.TrySetException(new Exception("本地数据服务已退出"));
                    }
                    catch (Exception ex)
                    {
                        ready.TrySetException(ex);
                    }
                });
                outputThread.IsBackground = true;
                outputThread.Start();

                Task<int> readyTask = ready.Task;
                if (!readyTask.Wait(30000))
                {
                    error = "本地数据服务启动超时（30 秒）";
                    LastError = error;
                    try { process.Kill(); } catch { }
                    return false;
                }
                Port = readyTask.Result;
                Log("server ready on port " + Port);
                return true;
            }
            catch (Exception ex)
            {
                error = ex.Message;
                LastError = error;
                Log("server start failed: " + ex);
                return false;
            }
        }

        public void Stop()
        {
            if (process == null) return;
            try
            {
                if (!process.HasExited)
                {
                    HttpClient client = new HttpClient();
                    client.Timeout = TimeSpan.FromSeconds(20);
                    try
                    {
                        StringContent content = new StringContent("{}", Encoding.UTF8, "application/json");
                        client.PostAsync("http://127.0.0.1:" + Port + "/api/quit", content).Wait(20000);
                    }
                    catch (Exception ex) { Log("quit request failed: " + ex.Message); }
                    client.Dispose();
                    if (!process.WaitForExit(4000))
                    {
                        try { process.Kill(); } catch { }
                    }
                }
            }
            catch (Exception ex)
            {
                Log("server stop failed: " + ex.Message);
                try { if (!process.HasExited) process.Kill(); } catch { }
            }
        }
    }
}
