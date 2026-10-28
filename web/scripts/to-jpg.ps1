# Recorta al centro, redimensiona y guarda como JPG bajando la calidad hasta el peso máximo.
# Uso: powershell -File to-jpg.ps1 -Src in.png -Dest out.jpg -Width 800 -Height 800 -MaxKB 120
param(
  [Parameter(Mandatory)] [string] $Src,
  [Parameter(Mandatory)] [string] $Dest,
  [Parameter(Mandatory)] [int] $Width,
  [Parameter(Mandatory)] [int] $Height,
  [int] $MaxKB = 120
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$img = [System.Drawing.Image]::FromFile($Src)
try {
  $target = $Width / $Height
  $srcRatio = $img.Width / $img.Height
  if ($srcRatio -gt $target) {
    $cropH = $img.Height; $cropW = [int]($img.Height * $target)
  } else {
    $cropW = $img.Width; $cropH = [int]($img.Width / $target)
  }
  $cropX = [int](($img.Width - $cropW) / 2); $cropY = [int](($img.Height - $cropH) / 2)

  $bmp = New-Object System.Drawing.Bitmap $Width, $Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  # Fondo crema por si la imagen trae transparencia (JPG no la soporta).
  $g.Clear([System.Drawing.Color]::FromArgb(246, 239, 228))
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.DrawImage($img, (New-Object System.Drawing.Rectangle 0, 0, $Width, $Height), $cropX, $cropY, $cropW, $cropH, [System.Drawing.GraphicsUnit]::Pixel)
  $g.Dispose()
} finally {
  $img.Dispose()
}

$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
New-Item -ItemType Directory -Force (Split-Path $Dest) | Out-Null
try {
  foreach ($q in 88, 82, 76, 70, 64, 58, 52) {
    $params = New-Object System.Drawing.Imaging.EncoderParameters 1
    $params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]$q)
    $bmp.Save($Dest, $codec, $params)
    $kb = [math]::Round((Get-Item $Dest).Length / 1KB)
    if ($kb -le $MaxKB) { break }
  }
} finally {
  $bmp.Dispose()
}
Write-Output "$kb KB (calidad $q)"
