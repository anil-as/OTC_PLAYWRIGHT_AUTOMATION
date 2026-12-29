# File role: Builds or packages an application component in desktop_build.ps1.

param([switch]$skip_archive)
$ErrorActionPreference = 'Stop'
$project_root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$cache_directory = Join-Path $project_root '.desktop_cache'
$package_path = Join-Path $cache_directory 'web_view.zip'
$sdk_directory = Join-Path $cache_directory 'web_view'
$output_directory = Join-Path $project_root 'release/desktop_app'
$package_version = '1.0.4402.50'
$package_hash = 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
$compiler_path = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
if (!(Test-Path -LiteralPath $compiler_path)) { throw 'Install .NET Framework 4.8 developer tools on the Windows build machine.' }
New-Item -ItemType Directory -Force $cache_directory, $output_directory | Out-Null
if (!(Test-Path -LiteralPath $package_path)) {
    Invoke-WebRequest -UseBasicParsing "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$package_version/microsoft.web.webview2.$package_version.nupkg" -OutFile $package_path
}
if ((Get-FileHash -LiteralPath $package_path -Algorithm SHA256).Hash -ne $package_hash) { throw 'WebView2 SDK checksum mismatch. Remove the cached package and investigate before rebuilding.' }
Expand-Archive -LiteralPath $package_path -DestinationPath $sdk_directory -Force
$core_library = Join-Path $sdk_directory 'lib/net462/Microsoft.Web.WebView2.Core.dll'
$forms_library = Join-Path $sdk_directory 'lib/net462/Microsoft.Web.WebView2.WinForms.dll'
$executable_path = Join-Path $output_directory 'otc_automation.exe'
$manifest_path = Join-Path $project_root 'desktop/config/app.manifest'
$source_path = Join-Path $project_root 'desktop/application/desktop_app.cs'
$updates_path = Join-Path $project_root 'desktop/updates/desktop_updates.cs'
$public_key_path = Join-Path $project_root 'desktop/updates/update_public_key.xml'
$icon_path = Join-Path $cache_directory 'otc_48.ico'
& (Join-Path $PSScriptRoot 'desktop_icon_build.ps1') -output_path $icon_path
& $compiler_path /nologo /target:winexe /platform:x64 /optimize+ "/out:$executable_path" "/win32manifest:$manifest_path" "/win32icon:$icon_path" /reference:System.dll /reference:System.Core.dll /reference:System.Drawing.dll /reference:System.Windows.Forms.dll /reference:System.Net.Http.dll /reference:System.Web.Extensions.dll "/reference:$core_library" "/reference:$forms_library" "/resource:$public_key_path,update_public_key" $source_path $updates_path
if ($LASTEXITCODE -ne 0) { throw 'Desktop compilation failed.' }
& $compiler_path /nologo /target:exe /platform:x64 /optimize+ /reference:System.Security.dll "/out:$(Join-Path $output_directory 'credential_vault.exe')" (Join-Path $project_root 'desktop/application/credential_vault.cs')
if ($LASTEXITCODE -ne 0) { throw 'Credential vault compilation failed.' }
Copy-Item -LiteralPath $core_library, $forms_library -Destination $output_directory -Force
Copy-Item -LiteralPath (Join-Path $sdk_directory 'runtimes/win-x64/native/WebView2Loader.dll') -Destination $output_directory -Force
Copy-Item -LiteralPath (Join-Path $sdk_directory 'LICENSE.txt') -Destination (Join-Path $output_directory 'web_view_license.txt') -Force
Copy-Item -LiteralPath (Join-Path $sdk_directory 'NOTICE.txt') -Destination (Join-Path $output_directory 'web_view_notice.txt') -Force
& (Join-Path $PSScriptRoot 'local_runtime_build.ps1') -output_directory $output_directory
Copy-Item -LiteralPath (Join-Path $project_root 'desktop/docs/quick_start.txt') -Destination $output_directory -Force
& node (Join-Path $PSScriptRoot 'build_manifest.cjs') create $project_root $output_directory
if ($LASTEXITCODE -ne 0) { throw 'Package/source identity verification failed.' }
$archive_path = Join-Path $project_root 'release/otc_automation.zip'
if (!$skip_archive) { Compress-Archive -CompressionLevel Fastest -Path (Join-Path $output_directory '*') -DestinationPath $archive_path -Force }
$total_bytes = (Get-ChildItem -LiteralPath $output_directory -File -Recurse | Measure-Object Length -Sum).Sum
Write-Output "Desktop folder: $output_directory"
Write-Output ('Uncompressed: {0:N2} MB' -f ($total_bytes / 1MB))
if (!$skip_archive) {
    Write-Output ('ZIP: {0:N2} MB' -f ((Get-Item -LiteralPath $archive_path).Length / 1MB))
}
Write-Output 'Unsigned x64 local application. Requires Windows .NET Framework 4.8 and Microsoft Evergreen WebView2 Runtime. Keep the EXE and supporting files together.'
