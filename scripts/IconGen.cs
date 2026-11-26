using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;

internal static class IconGen
{
    private static void Main()
    {
        string root = @"C:\AI\work";
        int[] sizes = new int[] { 16, 24, 32, 48, 64, 128, 256 };
        byte[][] pngs = new byte[sizes.Length][];
        for (int i = 0; i < sizes.Length; i++)
        {
            int size = sizes[i];
            using (Bitmap bmp = new Bitmap(size, size, PixelFormat.Format32bppArgb))
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
                g.Clear(Color.Transparent);
                float radius = size * 0.22f;
                using (GraphicsPath path = RoundedRect(new RectangleF(0, 0, size, size), radius))
                using (SolidBrush brush = new SolidBrush(Color.FromArgb(63, 110, 90)))
                {
                    g.FillPath(brush, path);
                }
                string family = "Microsoft YaHei UI";
                Font font = null;
                foreach (string candidate in new string[] { "Microsoft YaHei UI", "Microsoft YaHei", "SimHei" })
                {
                    try
                    {
                        font = new Font(candidate, size * 0.62f, FontStyle.Bold, GraphicsUnit.Pixel);
                        break;
                    }
                    catch { }
                }
                if (font == null) font = new Font(FontFamily.GenericSansSerif, size * 0.62f, FontStyle.Bold, GraphicsUnit.Pixel);
                using (font)
                using (StringFormat format = new StringFormat())
                {
                    format.Alignment = StringAlignment.Center;
                    format.LineAlignment = StringAlignment.Center;
                    format.FormatFlags = StringFormatFlags.NoWrap;
                    RectangleF rect = new RectangleF(0, size * 0.015f, size, size);
                    g.DrawString("墨", font, Brushes.White, rect, format);
                }
                using (MemoryStream stream = new MemoryStream())
                {
                    bmp.Save(stream, ImageFormat.Png);
                    pngs[i] = stream.ToArray();
                }
                if (size == 256) bmp.Save(Path.Combine(root, "desktop", "moyu-256.png"), ImageFormat.Png);
            }
        }

        using (FileStream file = new FileStream(Path.Combine(root, "desktop", "moyu.ico"), FileMode.Create, FileAccess.Write))
        using (BinaryWriter writer = new BinaryWriter(file))
        {
            writer.Write((ushort)0);
            writer.Write((ushort)1);
            writer.Write((ushort)sizes.Length);
            int offset = 6 + 16 * sizes.Length;
            for (int i = 0; i < sizes.Length; i++)
            {
                int size = sizes[i];
                writer.Write((byte)(size >= 256 ? 0 : size));
                writer.Write((byte)(size >= 256 ? 0 : size));
                writer.Write((byte)0);
                writer.Write((byte)0);
                writer.Write((ushort)1);
                writer.Write((ushort)32);
                writer.Write((uint)pngs[i].Length);
                writer.Write((uint)offset);
                offset += pngs[i].Length;
            }
            foreach (byte[] png in pngs) writer.Write(png);
        }
        Console.WriteLine("icon written: " + new FileInfo(Path.Combine(root, "desktop", "moyu.ico")).Length + " bytes");
    }

    private static GraphicsPath RoundedRect(RectangleF rect, float radius)
    {
        GraphicsPath path = new GraphicsPath();
        float d = radius * 2;
        path.AddArc(rect.X, rect.Y, d, d, 180, 90);
        path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
        path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
        path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }
}
