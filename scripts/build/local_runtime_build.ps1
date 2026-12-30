# File role: Builds or packages an application component in local_runtime_build.ps1.

param([Parameter(Mandatory = $true)][string]$output_directory)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$project_root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$cache_directory = Join-Path $project_root '.desktop_cache/node_24'
$runtime_path = Join-Path $cache_directory 'node.exe'
$license_path = Join-Path $cache_directory 'node_license.txt'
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
# Do not replace the packaged test files while their bundled runner is active.
$lock_path = Join-Path $project_root '.desktop_cache/package_operation.lock'
if (Test-Path -LiteralPath $lock_path) {
    $active_pid = 0
    [int]::TryParse((Get-Content -LiteralPath $lock_path -Raw).Trim(), [ref]$active_pid) | Out-Null
    $active_process = if ($active_pid -gt 0) { Get-Process -Id $active_pid -ErrorAction SilentlyContinue }
    if ($active_process) { throw "Packaged regression tests are still running (PID $active_pid). Wait for them to finish before rebuilding." }
    Remove-Item -LiteralPath $lock_path -Force
}
$lock_stream = [System.IO.File]::Open($lock_path, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::Read)
$lock_bytes = [System.Text.Encoding]::UTF8.GetBytes([string]$PID)
$lock_stream.Write($lock_bytes, 0, $lock_bytes.Length)
$lock_stream.Dispose()
# Remove stale code/dependencies only inside the verified release directory.
$release_root = [System.IO.Path]::GetFullPath((Join-Path $project_root 'release')) + [System.IO.Path]::DirectorySeparatorChar
$package_root = [System.IO.Path]::GetFullPath($output_directory)
if (!$package_root.StartsWith($release_root, [System.StringComparison]::OrdinalIgnoreCase)) { throw 'Runtime output must be inside the project release directory.' }
foreach ($name in @('src','dist','node_modules','tests','scripts')) {
    $stale_path = [System.IO.Path]::GetFullPath((Join-Path $package_root $name))
    if (!$stale_path.StartsWith($package_root + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe package cleanup path.' }
    if (Test-Path -LiteralPath $stale_path) { Remove-Item -LiteralPath $stale_path -Recurse -Force }
}
# Build from an allowlist; source credentials, real workbooks and runtime data never enter the package.
$files = @('dist/server/src/app.js','dist/server/src/server.js','dist/server/src/store.js','dist/server/src/jobs.js','dist/server/src/local_execution.js','dist/server/src/credential_vault.js','dist/server/src/workbooks.js','dist/server/src/workbook_screen.js','dist/server/src/notifications.js','dist/server/src/diagnostics.js','dist/src/utils/excel_reader.js','dist/src/config/jde.js','dist/src/config/otc/48.config.js','dist/src/workflows/otc/48/simulated_job.js','dist/src/workflows/otc/48/run_selection.js')
foreach ($file in $files) {
    $target_path = Join-Path $output_directory $file
    New-Item -ItemType Directory -Force (Split-Path $target_path -Parent) | Out-Null
    Copy-Item -LiteralPath (Join-Path $project_root $file) -Destination $target_path -Force
}
New-Item -ItemType Directory -Force (Join-Path $output_directory 'node_modules'), (Join-Path $output_directory 'runtime') | Out-Null
Copy-Item -LiteralPath (Join-Path $project_root 'node_modules/xlsx') -Destination (Join-Path $output_directory 'node_modules') -Recurse -Force
Copy-Item -LiteralPath $runtime_path -Destination (Join-Path $output_directory 'runtime/node.exe') -Force
Copy-Item -LiteralPath $license_path -Destination (Join-Path $output_directory 'node_license.txt') -Force
# Load the packaged API without starting a server, so missing compiled dependencies
# fail the build instead of surfacing as a generic desktop connection error.
& (Join-Path $output_directory 'runtime/node.exe') -e 'require(process.argv[1])' (Join-Path $output_directory 'dist/server/src/app.js')
if ($LASTEXITCODE -ne 0) { throw 'Packaged API dependency check failed.' }

# Ship executable source from an allowlist, never operational Excel files, recordings or .env files.
$source_roots = @('server/src','src/common','src/config','src/pages','src/utils','src/workflows')
foreach ($source_root in $source_roots) {
    foreach ($source_file in (Get-ChildItem -LiteralPath (Join-Path $project_root $source_root) -Filter '*.ts' -File -Recurse)) {
        $relative_path = $source_file.FullName.Substring($project_root.Length + 1)
        $target_path = Join-Path $output_directory $relative_path
        New-Item -ItemType Directory -Force (Split-Path $target_path -Parent) | Out-Null
        Copy-Item -LiteralPath $source_file.FullName -Destination $target_path -Force
    }
}
foreach ($file in @('playwright.config.ts','tsconfig.json','tests/otc/48/00_otc48_full_workflow.test.ts','scripts/runtime/local_reporter.cjs','scripts/build/build_manifest.cjs')) {
    $target_path = Join-Path $output_directory $file
    New-Item -ItemType Directory -Force (Split-Path $target_path -Parent) | Out-Null
    Copy-Item -LiteralPath (Join-Path $project_root $file) -Destination $target_path -Force
}
New-Item -ItemType Directory -Force (Join-Path $output_directory 'node_modules/@playwright') | Out-Null
Copy-Item -LiteralPath (Join-Path $project_root 'node_modules/@playwright/test') -Destination (Join-Path $output_directory 'node_modules/@playwright') -Recurse -Force
foreach ($package_name in @('playwright','playwright-core')) {
    Copy-Item -LiteralPath (Join-Path $project_root "node_modules/$package_name") -Destination (Join-Path $output_directory 'node_modules') -Recurse -Force
}
$browser_cache = Join-Path $project_root '.desktop_cache/browser_runtime'
$previous_browser_path = $env:PLAYWRIGHT_BROWSERS_PATH
try {
    $env:PLAYWRIGHT_BROWSERS_PATH = $browser_cache
    & node (Join-Path $project_root 'node_modules/playwright/cli.js') install chromium --no-shell
    if ($LASTEXITCODE -ne 0) { throw 'Chromium installation failed.' }
} finally { $env:PLAYWRIGHT_BROWSERS_PATH = $previous_browser_path }
New-Item -ItemType Directory -Force (Join-Path $output_directory 'browser_runtime') | Out-Null
Get-ChildItem -LiteralPath $browser_cache -Directory | Where-Object { $_.Name -ne '.links' } | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $output_directory 'browser_runtime') -Recurse -Force
}
Remove-Item -LiteralPath $lock_path -Force
