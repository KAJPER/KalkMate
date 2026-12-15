# Builds the KalkMate Admin installer from dist\KalkMate-Admin (run package.ps1 first).
# Usage: powershell -ExecutionPolicy Bypass -File installer\build_installer.ps1
# Needs NSIS 3: set MAKENSIS, or have it in PATH / Program Files / electron-builder cache.
# (ASCII-only on purpose: Windows PowerShell 5.1 reads BOM-less files as ANSI.)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$src  = Join-Path $root "dist\KalkMate-Admin"

foreach ($f in "kalkmate-admin.exe", "SumatraPDF.exe", "flasher\KalkMateFlasher.exe") {
    if (-not (Test-Path (Join-Path $src $f))) { throw "Missing $src\$f - run package.ps1 (and tools\flasher\build_exe.ps1) first" }
}

# Never ship keys: same rule as tools\flasher\build_exe.ps1.
$leak = Get-ChildItem $src -Recurse -File | Where-Object { $_.Name -match '(?i)(key|klucz).*\.(bin|pem)$|\.pem$' }
if ($leak) { throw "Possible key file in package, aborting: $($leak.FullName -join ', ')" }

$makensis = $env:MAKENSIS
if (-not $makensis) { $makensis = (Get-Command makensis -ErrorAction SilentlyContinue).Source }
if (-not $makensis) {
    $makensis = @(
        "${env:ProgramFiles(x86)}\NSIS\makensis.exe",
        "$env:ProgramFiles\NSIS\makensis.exe"
    ) + @(Get-ChildItem "$env:LOCALAPPDATA\electron-builder\Cache\nsis" -Recurse -Filter makensis.exe -ErrorAction SilentlyContinue |
          Where-Object { $_.Directory.Name -ne "Bin" } | Select-Object -ExpandProperty FullName) |
        Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
}
if (-not $makensis) { throw "makensis.exe not found (install NSIS 3 or set MAKENSIS)" }

$ver = (Select-String -Path (Join-Path $root "Cargo.toml") -Pattern '^version\s*=\s*"([^"]+)"' | Select-Object -First 1).Matches[0].Groups[1].Value
$fwFile = Join-Path $src "flasher\_internal\firmware\fw_version.txt"
$fw = if (Test-Path $fwFile) { (Get-Content $fwFile -TotalCount 1).Trim() } else { "?" }

$out = Join-Path $root "dist\KalkMate-Admin-Setup-$ver.exe"
if (Test-Path $out) { Remove-Item $out -Force }

Write-Host "NSIS:     $makensis"
Write-Host "Version:  $ver  (firmware in flasher: $fw)"
& $makensis /V2 /INPUTCHARSET UTF8 `
    "/DVERSION=$ver" "/DSRC=$src" "/DOUTFILE=$out" "/DICON=$(Join-Path $root 'assets\icon.ico')" `
    (Join-Path $PSScriptRoot "kalkmate-admin.nsi")
if ($LASTEXITCODE -ne 0) { throw "makensis failed ($LASTEXITCODE)" }

$mb = [math]::Round((Get-Item $out).Length / 1MB, 1)
Write-Host "OK: $out ($mb MB)"
