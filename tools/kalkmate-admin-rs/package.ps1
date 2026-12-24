# Składa przenośną paczkę KalkMate Admin dla Windows: dist\KalkMate-Admin + zip.
# Użycie: powershell -ExecutionPolicy Bypass -File package.ps1
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

cargo build --release -p kalkmate-admin
if ($LASTEXITCODE -ne 0) { throw "cargo build nie powiódł się" }

$out = Join-Path $PSScriptRoot "dist\KalkMate-Admin"
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Path $out | Out-Null
Copy-Item "target\release\kalkmate-admin.exe" $out

# SumatraPDF — cichy druk etykiet
$sumatra = $env:SUMATRA_EXE
if (-not $sumatra) {
    $sumatra = Get-ChildItem "..\kalkmate-admin-desktop\node_modules\pdf-to-printer" -Recurse -Filter "SumatraPDF*.exe" -ErrorAction SilentlyContinue |
        Select-Object -First 1 -ExpandProperty FullName
}
if ($sumatra -and (Test-Path $sumatra)) {
    Copy-Item $sumatra (Join-Path $out "SumatraPDF.exe")
} else {
    Write-Warning "Brak SumatraPDF.exe — druk etykiet nie zadziała (ustaw SUMATRA_EXE)."
}

# Programator (PyInstaller, tools/flasher/build_exe.ps1)
$flasher = "..\flasher\dist\KalkMateFlasher"
if (Test-Path $flasher) {
    Copy-Item $flasher (Join-Path $out "flasher") -Recurse
} else {
    Write-Warning "Brak $flasher — zbuduj programator: tools\flasher\build_exe.ps1"
}

$zip = Join-Path $PSScriptRoot "dist\KalkMate-Admin.zip"
if (Test-Path $zip) { Remove-Item $zip }
Compress-Archive -Path $out -DestinationPath $zip
Write-Host "Gotowe: $zip"
