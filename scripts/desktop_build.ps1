$ErrorActionPreference = 'Stop'
$project_root = Split-Path $PSScriptRoot -Parent
$cache_directory = Join-Path $project_root '.desktop_cache'
$package_path = Join-Path $cache_directory 'web_view.zip'
$sdk_directory = Join-Path $cache_directory 'web_view'
$output_directory = Join-Path $project_root 'release/desktop_demo'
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
$executable_path = Join-Path $output_directory 'otc_automation_demo.exe'
$manifest_path = Join-Path $project_root 'desktop\app.manifest'
$source_path = Join-Path $project_root 'desktop\desktop_app.cs'
& $compiler_path /nologo /target:winexe /platform:x64 /optimize+ "/out:$executable_path" "/win32manifest:$manifest_path" /reference:System.dll /reference:System.Core.dll /reference:System.Drawing.dll /reference:System.Windows.Forms.dll /reference:System.Net.Http.dll /reference:System.Web.Extensions.dll "/reference:$core_library" "/reference:$forms_library" $source_path
if ($LASTEXITCODE -ne 0) { throw 'Desktop compilation failed.' }
Copy-Item -LiteralPath $core_library, $forms_library -Destination $output_directory -Force
Copy-Item -LiteralPath (Join-Path $sdk_directory 'runtimes/win-x64/native/WebView2Loader.dll') -Destination $output_directory -Force
Copy-Item -LiteralPath (Join-Path $project_root 'desktop/desktop_settings.json') -Destination $output_directory -Force
Copy-Item -LiteralPath (Join-Path $sdk_directory 'LICENSE.txt') -Destination (Join-Path $output_directory 'web_view_license.txt') -Force
Copy-Item -LiteralPath (Join-Path $sdk_directory 'NOTICE.txt') -Destination (Join-Path $output_directory 'web_view_notice.txt') -Force
$archive_path = Join-Path $project_root 'release/otc_automation_demo.zip'
Compress-Archive -Path (Join-Path $output_directory '*') -DestinationPath $archive_path -Force
$total_bytes = (Get-ChildItem -LiteralPath $output_directory -File | Measure-Object Length -Sum).Sum
Write-Output "Desktop folder: $output_directory"
Write-Output ('Uncompressed: {0:N2} MB; ZIP: {1:N2} MB' -f ($total_bytes / 1MB), ((Get-Item -LiteralPath $archive_path).Length / 1MB))
Write-Output 'Unsigned x64 demo. Requires Windows .NET Framework 4.8 and Microsoft Evergreen WebView2 Runtime. Keep the EXE and supporting files together.'
