# Builds clean release archives in dist/ from chrome/ and firefox/.
# Usage: powershell -ExecutionPolicy Bypass -File scripts/package.ps1
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$files = @('manifest.json', 'background.js', 'content.js', 'popup.html', 'popup.js', 'styles.css', 'mp4worker.js')
$targets = @(
    @{ Folder = 'chrome'; Name = 'Chrome' },
    @{ Folder = 'firefox'; Name = 'Firefox' }
)

function Get-ManifestVersion([string]$folder) {
    $path = Join-Path $root "$folder\manifest.json"
    return (Get-Content -Raw -Path $path | ConvertFrom-Json).version
}

# Writes entries with "/" separators: Compress-Archive in Windows PowerShell 5.1
# stores "\", which other platforms do not treat as a folder separator.
function New-ZipArchive([string]$Source, [string]$Destination) {
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $base = (Resolve-Path -LiteralPath $Source).Path.TrimEnd('\') + '\'
    $stream = [System.IO.File]::Open($Destination, [System.IO.FileMode]::CreateNew)
    $archive = New-Object System.IO.Compression.ZipArchive($stream, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        $sourceFiles = Get-ChildItem -LiteralPath $Source -Recurse -File | Sort-Object FullName
        foreach ($file in $sourceFiles) {
            $entryName = $file.FullName.Substring($base.Length).Replace('\', '/')
            if ($entryName.Contains('\') -or $entryName.StartsWith('./') -or $entryName.StartsWith('/')) {
                throw "Invalid zip entry name: $entryName"
            }
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $entryName, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
        }
    }
    finally {
        $archive.Dispose()
        $stream.Dispose()
    }

    # Check the raw names in the central directory: .NET readers on Windows
    # normalize "\" to "/", which would hide the problem.
    foreach ($name in Get-RawZipEntryNames $Destination) {
        if ($name.Contains('\') -or $name.StartsWith('./')) {
            throw "Invalid zip entry name in ${Destination}: $name"
        }
    }
}

function Get-RawZipEntryNames([string]$Path) {
    $bytes = [System.IO.File]::ReadAllBytes($Path)
    $names = @()
    for ($i = 0; $i -le $bytes.Length - 46; $i++) {
        if ($bytes[$i] -eq 0x50 -and $bytes[$i + 1] -eq 0x4B -and $bytes[$i + 2] -eq 0x01 -and $bytes[$i + 3] -eq 0x02) {
            $nameLength = [BitConverter]::ToUInt16($bytes, $i + 28)
            $names += [System.Text.Encoding]::UTF8.GetString($bytes, $i + 46, $nameLength)
            $i += 45 + $nameLength
        }
    }
    if ($names.Count -eq 0) { throw "No entries found in $Path" }
    return $names
}

$chromeVersion = Get-ManifestVersion 'chrome'
$firefoxVersion = Get-ManifestVersion 'firefox'
if (-not $chromeVersion -or $chromeVersion -ne $firefoxVersion) {
    Write-Error "Manifest versions differ: chrome=$chromeVersion firefox=$firefoxVersion"
    exit 1
}
$version = $chromeVersion

$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$stagingRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("redgifs-package-" + [guid]::NewGuid().ToString('N'))

try {
    foreach ($target in $targets) {
        $source = Join-Path $root $target.Folder
        $staging = Join-Path $stagingRoot $target.Folder
        New-Item -ItemType Directory -Force -Path $staging | Out-Null

        foreach ($file in $files) {
            $from = Join-Path $source $file
            if (-not (Test-Path -LiteralPath $from -PathType Leaf)) {
                Write-Error "Missing file: $($target.Folder)/$file"
                exit 1
            }
            Copy-Item -LiteralPath $from -Destination $staging
        }
        $icons = Join-Path $source 'icons'
        if (-not (Test-Path -LiteralPath $icons -PathType Container)) {
            Write-Error "Missing folder: $($target.Folder)/icons"
            exit 1
        }
        Copy-Item -LiteralPath $icons -Destination $staging -Recurse

        $nested = Get-ChildItem -LiteralPath $staging -Recurse -File -Filter '*.zip'
        if ($nested) {
            Write-Error "Nested zip found in $($target.Folder): $($nested.Name -join ', ')"
            exit 1
        }

        $zip = Join-Path $dist ("{0}_v{1}.zip" -f $target.Name, $version)
        if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip -Force }
        New-ZipArchive -Source $staging -Destination $zip
        Write-Host "Created $zip"
    }
}
finally {
    if (Test-Path -LiteralPath $stagingRoot) { Remove-Item -LiteralPath $stagingRoot -Recurse -Force }
}
