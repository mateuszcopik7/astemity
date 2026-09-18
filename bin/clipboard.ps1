# PowerShell: odczyt schowka Windows dla wklejania.
#   powershell -NoProfile -ExecutionPolicy Bypass -STA -File clipboard.ps1 <folder_na_obrazy>
# Wypisuje JSON: {files:[...]} | {files:[png]} (zapisany obraz) | {files:[]}
# Ten sam kontrakt co bin/clipboard.js (JXA) na macOS.
param([string]$Dir)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Emit($obj) {
  Write-Output ($obj | ConvertTo-Json -Compress -Depth 4)
  exit 0
}

try {
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing

  # Pliki skopiowane w Eksploratorze.
  $drop = [System.Windows.Forms.Clipboard]::GetFileDropList()
  if ($drop -and $drop.Count -gt 0) {
    $files = @()
    foreach ($f in $drop) { $files += ($f -replace '\\', '/') }
    Emit @{ files = $files; source = 'finder' }
  }

  # Obraz (zrzut ekranu, "kopiuj obraz" z przegladarki).
  $img = [System.Windows.Forms.Clipboard]::GetImage()
  if (-not $img) { Emit @{ files = @() } }

  if (-not (Test-Path -LiteralPath $Dir)) {
    New-Item -ItemType Directory -Path $Dir -Force | Out-Null
  }

  $name = 'Wklejka ' + (Get-Date -Format 'yyyy-MM-dd HH.mm.ss')
  $path = Join-Path $Dir ($name + '.png')
  $n = 2
  while (Test-Path -LiteralPath $path) {
    $path = Join-Path $Dir ($name + ' (' + $n + ').png')
    $n++
  }

  $img.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $img.Dispose()
  Emit @{ files = @($path -replace '\\', '/'); source = 'image' }
}
catch {
  Emit @{ error = ('Schowek Windows: ' + $_.Exception.Message) }
}
