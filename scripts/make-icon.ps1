Add-Type -AssemblyName System.Drawing
$size = 256
$bmp = New-Object System.Drawing.Bitmap -ArgumentList @($size,$size)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::Transparent)
$brush = New-Object System.Drawing.SolidBrush -ArgumentList @([System.Drawing.Color]::FromArgb(63,110,90))
$g.FillRectangle($brush,0,0,$size,$size)
$font = New-Object System.Drawing.Font -ArgumentList @('Arial',132,[System.Drawing.FontStyle]::Bold,[System.Drawing.GraphicsUnit]::Pixel)
$fmt = New-Object System.Drawing.StringFormat
$fmt.Alignment = [System.Drawing.StringAlignment]::Center
$fmt.LineAlignment = [System.Drawing.StringAlignment]::Center
$rect = New-Object System.Drawing.RectangleF -ArgumentList @(0,0,$size,$size)
$g.DrawString('M',$font,[System.Drawing.Brushes]::White,$rect,$fmt)
$bmp.Save('C:\AI\work\desktop\moyu-256.png',[System.Drawing.Imaging.ImageFormat]::Png)
$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms,[System.Drawing.Imaging.ImageFormat]::Png)
$data = $ms.ToArray()
$out = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter -ArgumentList @($out)
$bw.Write([UInt16]0)
$bw.Write([UInt16]1)
$bw.Write([UInt16]1)
$bw.Write([Byte]0)
$bw.Write([Byte]0)
$bw.Write([Byte]0)
$bw.Write([Byte]0)
$bw.Write([UInt16]1)
$bw.Write([UInt16]32)
$bw.Write([UInt32]$data.Length)
$bw.Write([UInt32]22)
$bw.Write($data)
$bw.Flush()
[System.IO.File]::WriteAllBytes('C:\AI\work\desktop\moyu.ico', $out.ToArray())
$bw.Dispose()
$out.Dispose()
$ms.Dispose()
$g.Dispose()
$bmp.Dispose()
$font.Dispose()
$brush.Dispose()
$fmt.Dispose()
Get-Item 'C:\AI\work\desktop\moyu.ico' | Select-Object Length
