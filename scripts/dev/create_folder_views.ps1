# File role: Provides a local developer convenience in create_folder_views.ps1.

$ErrorActionPreference = 'Stop'
$project_root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$folder_views = [ordered]@{
    'frontend/desktop' = 'desktop'
    'automation/windows' = 'server/windows'
    'automation/src' = 'src'
    'automation/tests' = 'tests'
    'automation/scripts' = 'scripts'
}

# Validate every destination before creating anything. Never replace an existing
# folder or redirect a junction: it may contain work owned by the developer.
foreach ($view in $folder_views.GetEnumerator()) {
    $target_path = Join-Path $project_root $view.Value
    $view_path = Join-Path $project_root $view.Key
    if (-not (Test-Path -LiteralPath $target_path -PathType Container)) {
        throw "Missing source directory: $target_path"
    }
    $parent_path = Split-Path -Parent $view_path
    $parent_item = Get-Item -LiteralPath $parent_path -Force -ErrorAction SilentlyContinue
    if ($parent_item -and ((-not $parent_item.PSIsContainer) -or ($parent_item.Attributes -band [System.IO.FileAttributes]::ReparsePoint))) {
        throw "View parent must be an ordinary directory: $parent_path"
    }
    $existing_item = Get-Item -LiteralPath $view_path -Force -ErrorAction SilentlyContinue
    if ($existing_item) {
        if ($existing_item.LinkType -ne 'Junction' -or @($existing_item.Target).Count -ne 1 -or
            [System.IO.Path]::GetFullPath([string]$existing_item.Target[0]).TrimEnd('\') -ne $target_path.TrimEnd('\')) {
            throw "Existing path is not the expected junction; leaving it untouched: $view_path"
        }
    }
}

foreach ($view in $folder_views.GetEnumerator()) {
    $view_path = Join-Path $project_root $view.Key
    if (-not (Get-Item -LiteralPath $view_path -Force -ErrorAction SilentlyContinue)) {
        $parent_path = Split-Path -Parent $view_path
        if (-not (Test-Path -LiteralPath $parent_path)) {
            New-Item -ItemType Directory -Path $parent_path | Out-Null
        }
        New-Item -ItemType Junction -Path $view_path -Target (Join-Path $project_root $view.Value) | Out-Null
    }
    Write-Output "$($view.Key) -> $($view.Value)"
}
