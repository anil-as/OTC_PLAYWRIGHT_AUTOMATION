# File role: Builds or packages an application component in setup_build.ps1.

param([switch]$skip_desktop_build)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$project_root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if (!$skip_desktop_build) {
    & (Join-Path $PSScriptRoot 'desktop_build.ps1') -skip_archive
}
$application_directory = Join-Path $project_root 'release/desktop_app'
& node (Join-Path $PSScriptRoot 'build_manifest.cjs') verify $application_directory
if ($LASTEXITCODE -ne 0) { throw 'Cannot embed an inconsistent desktop package.' }
$cache_directory = Join-Path $project_root '.desktop_cache/setup'
$download_directory = Join-Path $cache_directory 'downloads'
New-Item -ItemType Directory -Force $cache_directory, $download_directory | Out-Null
$web_view_setup = Join-Path $download_directory 'web_view_setup.exe'
if (!(Test-Path -LiteralPath $web_view_setup)) {
    Invoke-WebRequest -UseBasicParsing 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $web_view_setup -TimeoutSec 180
}
$signature = Get-AuthenticodeSignature -LiteralPath $web_view_setup
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '(^|,\s*)O=Microsoft Corporation(,|$)') {
    throw 'The WebView2 bootstrapper does not have a valid Microsoft signature.'
}
Copy-Item -LiteralPath $web_view_setup -Destination (Join-Path $application_directory 'web_view_setup.exe') -Force
$components = @()
$node_path = Join-Path $project_root '.desktop_cache/node_24/node.exe'
$node_hash = '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e'
if ((Get-FileHash -LiteralPath $node_path -Algorithm SHA256).Hash.ToLowerInvariant() -ne $node_hash) { throw 'Node checksum mismatch.' }
$components += @{ name = 'Node runtime'; url = 'https://nodejs.org/dist/v24.24.0/win-x64/node.exe'; sha256 = $node_hash; length = (Get-Item -LiteralPath $node_path).Length; target = 'runtime/node.exe'; kind = 'file' }
Copy-Item -LiteralPath $node_path -Destination (Join-Path $download_directory $node_hash) -Force
$browser_plan = (& node (Join-Path $project_root 'node_modules/playwright/cli.js') install chromium --no-shell --dry-run | Out-String)
if ($LASTEXITCODE -ne 0) { throw 'Could not resolve the pinned browser downloads.' }
foreach ($block in ($browser_plan -split '\r?\n\r?\n')) {
    if ($block -notmatch 'Download url:\s*(https://\S+)') { continue }
    $download_url = $Matches[1]
    if ($block -notmatch 'Install location:\s*([^\r\n]+)') { throw 'Browser install directory missing.' }
    $component_name = Split-Path $Matches[1].Trim() -Leaf
    if ($component_name -notmatch '^(chromium|ffmpeg|winldd)-[0-9]+$') { throw 'Unexpected browser component.' }
    $download_path = Join-Path $download_directory ($component_name + '.zip')
    if (!(Test-Path -LiteralPath $download_path)) { Invoke-WebRequest -UseBasicParsing $download_url -OutFile $download_path -TimeoutSec 900 }
    $hash = (Get-FileHash -LiteralPath $download_path -Algorithm SHA256).Hash.ToLowerInvariant()
    $components += @{ name = $component_name; url = $download_url; sha256 = $hash; length = (Get-Item -LiteralPath $download_path).Length; target = "browser_runtime/$component_name"; kind = 'zip' }
    Copy-Item -LiteralPath $download_path -Destination (Join-Path $download_directory $hash) -Force
}
if ($components.Count -ne 4) { throw 'Expected Node, Chromium, FFmpeg and Winldd.' }

# Embed application files only; the large executable dependencies download during customer setup.
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$payload_path = Join-Path $cache_directory 'application_payload.zip'
if (Test-Path -LiteralPath $payload_path) { Remove-Item -LiteralPath $payload_path }
$archive = [System.IO.Compression.ZipFile]::Open($payload_path, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($file in (Get-ChildItem -LiteralPath $application_directory -File -Recurse)) {
        $relative = $file.FullName.Substring($application_directory.Length + 1).Replace('\', '/')
        if ($relative -match '^(runtime|browser_runtime)/') { continue }
        # Regression traces and screenshots live beside the built package for CI artifacts,
        # but are never part of the customer installer.
        if ($relative -match '^test_results(/|$)') { continue }
        if ($relative -match '(^|/)(\.env[^/]*|api_data|original_recordings)(/|$)|\.xlsx$') { throw "Private input found in setup payload: $relative" }
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $relative, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
} finally { $archive.Dispose() }
$manifest = @{
    version = '0.4.24'; payload_sha256 = (Get-FileHash -LiteralPath $payload_path -Algorithm SHA256).Hash.ToLowerInvariant()
    web_view_sha256 = (Get-FileHash -LiteralPath $web_view_setup -Algorithm SHA256).Hash.ToLowerInvariant(); components = $components
}
$manifest_path = Join-Path $cache_directory 'setup_manifest.json'
$manifest | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $manifest_path -Encoding UTF8
$compiler_path = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$output_path = Join-Path $project_root 'release/otc_setup.exe'
$icon_path = Join-Path $project_root '.desktop_cache/otc_48.ico'
if (!(Test-Path -LiteralPath $icon_path)) { & (Join-Path $PSScriptRoot 'desktop_icon_build.ps1') -output_path $icon_path }
& $compiler_path /nologo /target:winexe /platform:x64 /optimize+ "/out:$output_path" "/win32manifest:$(Join-Path $project_root 'desktop/config/app.manifest')" "/win32icon:$icon_path" /reference:System.dll /reference:System.Core.dll /reference:Microsoft.CSharp.dll /reference:System.Drawing.dll /reference:System.Windows.Forms.dll /reference:System.Net.Http.dll /reference:System.Web.Extensions.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll "/resource:$payload_path,application_payload" "/resource:$manifest_path,setup_manifest" (Join-Path $project_root 'desktop/setup/setup_engine.cs') (Join-Path $project_root 'desktop/setup/setup_app.cs')
if ($LASTEXITCODE -ne 0) { throw 'Setup compilation failed.' }
$build_identity = Get-Content -LiteralPath (Join-Path $application_directory 'build_manifest.json') -Raw | ConvertFrom-Json
@{ schema = 1; version = $manifest.version; commit = $build_identity.commit; dirty = $build_identity.dirty; installer_sha256 = (Get-FileHash -LiteralPath $output_path -Algorithm SHA256).Hash.ToLowerInvariant(); installer_length = (Get-Item -LiteralPath $output_path).Length } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $project_root 'release/release_manifest.json') -Encoding UTF8
Write-Output ('Setup ready: {0} ({1:N2} MB). Dependencies download during installation.' -f $output_path, ((Get-Item -LiteralPath $output_path).Length / 1MB))
