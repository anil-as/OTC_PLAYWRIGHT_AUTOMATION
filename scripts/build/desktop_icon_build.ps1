# File role: Builds or packages an application component in desktop_icon_build.ps1.

param([Parameter(Mandatory=$true)][string]$output_path)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
# Match the blue 48 mark in the desktop navigation using a crisp, small-size pixel glyph.
$bitmap = New-Object System.Drawing.Bitmap(64, 64)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$brush = [System.Drawing.Brushes]::White
try {
    $graphics.Clear([System.Drawing.Color]::FromArgb(39, 75, 128))
    $digits = @(@('10010','10010','10010','11111','00010','00010','00010'), @('11111','10001','10001','11111','10001','10001','11111'))
    for ($digit = 0; $digit -lt 2; $digit++) {
        for ($row = 0; $row -lt 7; $row++) {
            for ($column = 0; $column -lt 5; $column++) {
                if ($digits[$digit][$row][$column] -eq '1') { $graphics.FillRectangle($brush, (10 + $digit * 24 + $column * 4), (18 + $row * 4), 4, 4) }
            }
        }
    }
    # Encode a PNG-backed ICO without allocating a native HICON handle.
    $png = New-Object System.IO.MemoryStream
    try {
        $bitmap.Save($png, [System.Drawing.Imaging.ImageFormat]::Png)
        $bytes = $png.ToArray()
        $stream = [System.IO.File]::Create($output_path)
        $writer = New-Object System.IO.BinaryWriter($stream)
        try {
            $writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]1)
            $writer.Write([byte]64); $writer.Write([byte]64); $writer.Write([byte]0); $writer.Write([byte]0)
            $writer.Write([uint16]1); $writer.Write([uint16]32); $writer.Write([uint32]$bytes.Length); $writer.Write([uint32]22)
            $writer.Write($bytes)
        } finally { $writer.Dispose(); $stream.Dispose() }
    } finally { $png.Dispose() }
} finally { $graphics.Dispose(); $bitmap.Dispose() }
