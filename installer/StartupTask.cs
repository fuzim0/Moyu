using System;
using System.Diagnostics;
using System.IO;
using System.Text;

namespace MoyuInstaller
{
    internal static class StartupTask
    {
        public static int Create(string exe, string appDir, out string taskName, out string output)
        {
            taskName = "MoyuStart";
            output = "";
            string xmlPath = Path.Combine(Path.GetTempPath(), taskName + ".xml");
            try
            {
                string user = System.Security.Principal.WindowsIdentity.GetCurrent().Name;
                DateTime start = DateTime.Now.Date.AddDays(1).AddMinutes(-1);
                string xml =
                    "<?xml version=\"1.0\" encoding=\"UTF-16\"?>" +
                    "<Task version=\"1.2\" xmlns=\"http://schemas.microsoft.com/windows/2004/02/mit/task\">" +
                    "<RegistrationInfo><Author>" + XmlEscape(user) + "</Author></RegistrationInfo>" +
                    "<Triggers><TimeTrigger><StartBoundary>" + start.ToString("yyyy-MM-dd'T'HH:mm:ss") + "</StartBoundary><Enabled>true</Enabled></TimeTrigger></Triggers>" +
                    "<Principals><Principal id=\"Author\"><UserId>" + XmlEscape(user) + "</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>" +
                    "<Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><AllowHardTerminate>true</AllowHardTerminate><ExecutionTimeLimit>PT20M</ExecutionTimeLimit><Enabled>true</Enabled></Settings>" +
                    "<Actions Context=\"Author\"><Exec><Command>" + XmlEscape(exe) + "</Command><WorkingDirectory>" + XmlEscape(appDir) + "</WorkingDirectory></Exec></Actions>" +
                    "</Task>";
                File.WriteAllText(xmlPath, xml, Encoding.Unicode);
                return RunSchTasks("/Create /F /XML \"" + xmlPath + "\" /TN " + taskName, out output);
            }
            catch (Exception ex)
            {
                output = ex.Message;
                return -1;
            }
            finally
            {
                try { File.Delete(xmlPath); } catch { }
            }
        }

        public static int Run(string taskName, out string output)
        {
            return RunSchTasks("/Run /TN " + taskName, out output);
        }

        public static int Delete(string taskName, out string output)
        {
            return RunSchTasks("/Delete /F /TN " + taskName, out output);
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

        private static string XmlEscape(string value)
        {
            return (value ?? "").Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace("\"", "&quot;");
        }
    }
}