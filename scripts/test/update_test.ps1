# File role: Checks packaged or release behavior in update_test.ps1.

param([switch]$aws)
$ErrorActionPreference = 'Stop'
$project_root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$output_directory = Join-Path $project_root 'test_results/update_verification'
New-Item -ItemType Directory -Force -Path $output_directory | Out-Null
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$executable = Join-Path $output_directory 'update_verify_test.exe'
& $compiler /nologo /target:exe /reference:System.dll /reference:System.Core.dll /reference:System.Net.Http.dll /reference:System.Web.Extensions.dll "/out:$executable" "/resource:$(Join-Path $project_root 'desktop/updates/update_public_key.xml'),update_public_key" (Join-Path $project_root 'desktop/updates/desktop_updates.cs') (Join-Path $project_root 'scripts/test/update_verify_test.cs')
if ($LASTEXITCODE -ne 0) { throw 'Update verification test compilation failed.' }
if ($aws) { & $executable --aws } else { & $executable }
if ($LASTEXITCODE -ne 0) { throw 'Update verification checks failed.' }
