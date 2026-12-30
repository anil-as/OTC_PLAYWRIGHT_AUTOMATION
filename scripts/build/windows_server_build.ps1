# File role: Builds or packages an application component in windows_server_build.ps1.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$project_root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$cache_directory = Join-Path $project_root '.desktop_cache/node_24'
$runtime_path = Join-Path $cache_directory 'node.exe'
$license_path = Join-Path $cache_directory 'node_license.txt'
$output_directory = Join-Path $project_root 'release/windows_server'
$runtime_version = 'v24.24.0'
$runtime_hash = '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e'
New-Item -ItemType Directory -Force $cache_directory, $output_directory | Out-Null
if (!(Test-Path -LiteralPath $runtime_path)) {
    Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$runtime_version/win-x64/node.exe" -OutFile $runtime_path -TimeoutSec 600
}
if ((Get-FileHash -LiteralPath $runtime_path -Algorithm SHA256).Hash -ne $runtime_hash) { throw 'Node runtime checksum mismatch.' }
if (!(Test-Path -LiteralPath $license_path)) {
    Invoke-WebRequest -UseBasicParsing "https://raw.githubusercontent.com/nodejs/node/$runtime_version/LICENSE" -OutFile $license_path -TimeoutSec 60
}
& npm.cmd run api_build
if ($LASTEXITCODE -ne 0) { throw 'API build failed.' }
# Build from an allowlist; source credentials, real workbooks and runtime data never enter the package.
$files = @('dist/server/src/app.js','dist/server/src/server.js','dist/server/src/store.js','dist/server/src/jobs.js','dist/server/src/local_execution.js','dist/server/src/credential_vault.js','dist/server/src/workbooks.js','dist/server/src/workbook_screen.js','dist/server/src/notifications.js','dist/server/src/diagnostics.js','dist/src/utils/excel_reader.js','dist/src/config/otc/48.config.js','dist/src/workflows/otc/48/simulated_job.js','dist/src/workflows/otc/48/run_selection.js')
foreach ($file in $files) {
    $target_path = Join-Path $output_directory $file
    New-Item -ItemType Directory -Force (Split-Path $target_path -Parent) | Out-Null
    Copy-Item -LiteralPath (Join-Path $project_root $file) -Destination $target_path -Force
}
New-Item -ItemType Directory -Force (Join-Path $output_directory 'node_modules'), (Join-Path $output_directory 'runtime') | Out-Null
Copy-Item -LiteralPath (Join-Path $project_root 'node_modules/xlsx') -Destination (Join-Path $output_directory 'node_modules') -Recurse -Force
Copy-Item -LiteralPath $runtime_path -Destination (Join-Path $output_directory 'runtime/node.exe') -Force
Copy-Item -LiteralPath $license_path -Destination (Join-Path $output_directory 'node_license.txt') -Force
# Validate imports from the packaged directory, not the development dist tree.
& (Join-Path $output_directory 'runtime/node.exe') -e 'require(process.argv[1])' (Join-Path $output_directory 'dist/server/src/app.js')
if ($LASTEXITCODE -ne 0) { throw 'Packaged API dependency check failed.' }
Copy-Item -LiteralPath (Join-Path $project_root 'server/windows/install_server.ps1') -Destination $output_directory -Force
Copy-Item -LiteralPath (Join-Path $project_root 'server/windows/quick_start.txt') -Destination $output_directory -Force
$compiler_path = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$source_path = Join-Path $project_root 'server\windows\windows_service.cs'
$service_path = Join-Path $output_directory 'otc_server_service.exe'
& $compiler_path /nologo /target:exe /platform:x64 /optimize+ /reference:System.ServiceProcess.dll "/out:$service_path" $source_path
if ($LASTEXITCODE -ne 0) { throw 'Service compilation failed.' }
Compress-Archive -Path (Join-Path $output_directory '*') -DestinationPath (Join-Path $project_root 'release/otc_windows_server.zip') -Force
Write-Output 'Ready: release/otc_windows_server.zip (Windows x64 simulation backend, Node runtime included).'
