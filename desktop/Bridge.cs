using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace MoyuDesktop
{
    public static class DesktopBridge
    {
        public static void Handle(ShellWindow window, CoreWebView2 core, string message)
        {
            JavaScriptSerializer serializer = new JavaScriptSerializer();
            Dictionary<string, object> root = null;
            try { root = serializer.Deserialize<Dictionary<string, object>>(message); }
            catch { return; }
            if (root == null) return;
            string id = root.ContainsKey("id") ? Convert.ToString(root["id"]) : "";
            string type = root.ContainsKey("type") ? Convert.ToString(root["type"]) : "";
            Dictionary<string, object> payload = null;
            if (root.ContainsKey("payload") && root["payload"] is Dictionary<string, object>)
                payload = (Dictionary<string, object>)root["payload"];

            Dictionary<string, object> response = new Dictionary<string, object>();
            response["id"] = id;
            response["ok"] = true;
            try
            {
                switch (type)
                {
                    case "new-window":
                        window.App.OpenWindow();
                        response["data"] = new Dictionary<string, object>();
                        break;
                    case "choose-folder":
                        string initial = payload != null && payload.ContainsKey("initial") ? Convert.ToString(payload["initial"]) : "";
                        FolderBrowserDialog dialog = new FolderBrowserDialog();
                        dialog.Description = "选择墨屿备份文件夹";
                        dialog.ShowNewFolderButton = true;
                        if (!string.IsNullOrEmpty(initial) && Directory.Exists(initial)) dialog.SelectedPath = initial;
                        if (dialog.ShowDialog(window) == DialogResult.OK)
                        {
                            Dictionary<string, object> data = new Dictionary<string, object>();
                            data["path"] = dialog.SelectedPath;
                            response["data"] = data;
                        }
                        else
                        {
                            response["data"] = new Dictionary<string, object>();
                        }
                        break;
                    case "open-path":
                        string folder = payload != null && payload.ContainsKey("path") ? Convert.ToString(payload["path"]) : "";
                        if (!string.IsNullOrEmpty(folder))
                        {
                            Directory.CreateDirectory(folder);
                            Process.Start("explorer.exe", "\"" + folder + "\"");
                        }
                        response["data"] = new Dictionary<string, object>();
                        break;
                    case "show-menu":
                        response["data"] = new Dictionary<string, object>();
                        break;
                    default:
                        response["ok"] = false;
                        response["error"] = "未知的桌面操作: " + type;
                        break;
                }
            }
            catch (Exception ex)
            {
                response["ok"] = false;
                response["error"] = ex.Message;
            }
            try
            {
                core.PostWebMessageAsJson(serializer.Serialize(response));
            }
            catch { }
        }
    }
}
