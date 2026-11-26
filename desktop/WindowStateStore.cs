using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace MoyuDesktop
{
    public class WindowState
    {
        public int Left { get; set; }
        public int Top { get; set; }
        public int Width { get; set; }
        public int Height { get; set; }
        public bool Maximized { get; set; }
    }

    public static class WindowStateStore
    {
        private static string FilePath(string dataDir)
        {
            return Path.Combine(dataDir, "window-state.json");
        }

        public static WindowState Load(string dataDir)
        {
            try
            {
                string path = FilePath(dataDir);
                if (!File.Exists(path)) return new WindowState();
                string json = File.ReadAllText(path, Encoding.UTF8);
                WindowState state = new JavaScriptSerializer().Deserialize<WindowState>(json);
                return state ?? new WindowState();
            }
            catch
            {
                return new WindowState();
            }
        }

        public static void Save(string dataDir, WindowState state)
        {
            try
            {
                Directory.CreateDirectory(dataDir);
                string json = new JavaScriptSerializer().Serialize(state);
                File.WriteAllText(FilePath(dataDir), json, Encoding.UTF8);
            }
            catch { }
        }

        public static bool IsUsable(WindowState state, Size minimum)
        {
            if (state == null || state.Width < minimum.Width || state.Height < minimum.Height) return false;
            Rectangle candidate = new Rectangle(state.Left, state.Top, state.Width, state.Height);
            foreach (Screen screen in Screen.AllScreens)
            {
                Rectangle overlap = Rectangle.Intersect(screen.WorkingArea, candidate);
                if (overlap.Width >= 180 && overlap.Height >= 140) return true;
            }
            return false;
        }

        public static Rectangle Normalize(WindowState state, Size minimum, out bool maximized)
        {
            maximized = state != null && state.Maximized;
            Screen primary = Screen.PrimaryScreen;
            Rectangle work = primary.WorkingArea;
            int defaultWidth = Math.Min(1500, Math.Max(minimum.Width, (int)(work.Width * 0.88)));
            int defaultHeight = Math.Min(980, Math.Max(minimum.Height, (int)(work.Height * 0.88)));
            defaultWidth = Math.Min(defaultWidth, work.Width);
            defaultHeight = Math.Min(defaultHeight, work.Height);
            Rectangle result = new Rectangle(
                work.Left + Math.Max(0, (work.Width - defaultWidth) / 2),
                work.Top + Math.Max(0, (work.Height - defaultHeight) / 2),
                defaultWidth,
                defaultHeight);
            if (state == null || state.Width <= 0 || state.Height <= 0) return result;
            Screen target = null;
            Rectangle candidate = new Rectangle(state.Left, state.Top, Math.Max(minimum.Width, state.Width), Math.Max(minimum.Height, state.Height));
            int best = 0;
            foreach (Screen screen in Screen.AllScreens)
            {
                Rectangle overlap = Rectangle.Intersect(screen.WorkingArea, candidate);
                int area = overlap.Width * overlap.Height;
                if (area > best) { best = area; target = screen; }
            }
            if (target == null) return result;

            int width = Math.Min(Math.Max(minimum.Width, state.Width), target.WorkingArea.Width);
            int height = Math.Min(Math.Max(minimum.Height, state.Height), target.WorkingArea.Height);
            int left = state.Left;
            int top = state.Top;
            if (left < target.WorkingArea.Left) left = target.WorkingArea.Left;
            if (top < target.WorkingArea.Top) top = target.WorkingArea.Top;
            if (left + width > target.WorkingArea.Right) left = target.WorkingArea.Right - width;
            if (top + height > target.WorkingArea.Bottom) top = target.WorkingArea.Bottom - height;
            if (left < target.WorkingArea.Left) left = target.WorkingArea.Left;
            if (top < target.WorkingArea.Top) top = target.WorkingArea.Top;
            return new Rectangle(left, top, width, height);
        }
    }
}
