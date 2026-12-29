# File role: Supports release publishing or signing in update_publish.ps1.

param([string]$profile = 'otc_demo', [string]$ci_run_id, [switch]$bootstrap)
$ErrorActionPreference = 'Stop'
$project_root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$bucket = 'otc-server-releases-anil-2026'
$region = 'ap-southeast-2'
$release_root = "https://$bucket.s3.$region.amazonaws.com/updates/"
$installer = Join-Path $project_root 'release/otc_setup.exe'
if (!$bootstrap) {
    if ($ci_run_id -notmatch '^\d+$') { throw 'Supply -ci_run_id with the successful GitHub Actions run. -bootstrap is only for the initial locally tested release.' }
    $run = gh api "repos/anil-as/OTC_PLAYWRIGHT_AUTOMATION/actions/runs/$ci_run_id" | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or $run.path -ne '.github/workflows/playwright.yml' -or $run.conclusion -ne 'success' -or $run.head_sha -ne (git rev-parse HEAD)) { throw 'CI must pass for the current commit.' }
    $changed = git status --porcelain --untracked-files=all -- desktop server scripts src .github package.json package-lock.json playwright.config.ts tsconfig.json tsconfig.api.json tests/regression tests/otc/48/00_otc48_full_workflow.test.ts
    if ($changed) { throw 'Commit the release code and pass CI before publishing.' }
    # Publish exactly the CI-tested bytes, never an independently rebuilt local EXE.
    $ci_directory = Join-Path $project_root ('.desktop_cache/ci_release/' + $ci_run_id + '_' + [guid]::NewGuid().ToString('N'))
    & gh run download $ci_run_id --repo anil-as/OTC_PLAYWRIGHT_AUTOMATION --name otc_automation_setup_unsigned_x64 --dir $ci_directory
    if ($LASTEXITCODE -ne 0) { throw 'Cannot download the tested CI installer; nothing was published.' }
    $installer = Join-Path $ci_directory 'otc_setup.exe'
    $release_manifest_path = Join-Path $ci_directory 'release_manifest.json'
} else {
    $release_manifest_path = Join-Path $project_root 'release/release_manifest.json'
}
$manifest = Get-Content -LiteralPath $release_manifest_path -Raw | ConvertFrom-Json
$version = $manifest.version
if ($manifest.schema -ne 1 -or $version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid release identity.' }
if (!$bootstrap -and ($manifest.dirty -or $manifest.commit -ne $run.head_sha)) { throw 'Installer must be built from the clean CI commit.' }
if ((Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant() -ne $manifest.installer_sha256 -or (Get-Item -LiteralPath $installer).Length -ne $manifest.installer_length) { throw 'CI installer hash/length mismatch; nothing was published.' }
$private_key_path = Join-Path $project_root '.desktop_cache/update_signing/private_key.xml'
$public_key_path = Join-Path $project_root 'desktop/updates/update_public_key.xml'
if (!(Test-Path -LiteralPath $private_key_path)) { throw 'Signing private key is missing. Restore its secure backup; do not generate a replacement. Nothing was published.' }
if (!(Test-Path -LiteralPath $public_key_path)) { throw 'Embedded update public key is missing. Nothing was published.' }
$signing_key = New-Object System.Security.Cryptography.RSACryptoServiceProvider
$signing_key.PersistKeyInCsp = $false
try {
    $signing_key.FromXmlString((Get-Content -LiteralPath $private_key_path -Raw))
    $embedded_public_key = [System.IO.File]::ReadAllText($public_key_path).Trim()
    $signing_public_key = $signing_key.ToXmlString($false).Trim()
    if ($signing_public_key -ne $embedded_public_key) { throw 'Signing private key does not match the embedded public key. Restore the original key pair. Nothing was published.' }
} finally { $signing_key.Dispose() }
$identity = aws sts get-caller-identity --profile $profile --region $region --output json | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $identity.Account -ne '714000190439') { throw 'Sign in to the intended AWS account first.' }
$key = "updates/releases/$version/otc_setup.exe"
$sha256 = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant()
$ErrorActionPreference = 'Continue'
$existing = aws s3api head-object --bucket $bucket --key $key --profile $profile --region $region --output json 2>&1
$object_exit = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
if ($object_exit -eq 0) {
    if (($existing | ConvertFrom-Json).Metadata.sha256 -ne $sha256) { throw 'This version already exists with different bytes. Increase the desktop/setup version before publishing.' }
} elseif (($existing | Out-String) -match '404|Not Found|NoSuchKey') {
    aws s3 cp $installer "s3://$bucket/$key" --profile $profile --region $region --content-type application/octet-stream --cache-control 'public,max-age=31536000,immutable' --metadata "sha256=$sha256" --only-show-errors
    if ($LASTEXITCODE -ne 0) { throw 'Installer upload failed. Latest release was not changed.' }
} else { throw 'Could not inspect the existing release; nothing was published.' }
$payload = @{ version=$version; url="$release_root" + "releases/$version/otc_setup.exe"; sha256=$sha256; length=(Get-Item -LiteralPath $installer).Length; commit=$manifest.commit } | ConvertTo-Json -Compress
$bytes = [System.Text.Encoding]::UTF8.GetBytes($payload)
$rsa = New-Object System.Security.Cryptography.RSACryptoServiceProvider
$rsa.PersistKeyInCsp = $false
try {
    $rsa.FromXmlString([System.IO.File]::ReadAllText((Join-Path $project_root '.desktop_cache/update_signing/private_key.xml')))
    $signature = $rsa.SignData($bytes, [System.Security.Cryptography.CryptoConfig]::MapNameToOID('SHA256'))
} finally { $rsa.Dispose() }
$envelope = @{ payload=[Convert]::ToBase64String($bytes); signature=[Convert]::ToBase64String($signature) } | ConvertTo-Json -Compress
$latest_path = Join-Path $project_root '.desktop_cache/update_signing/latest.json'
[System.IO.File]::WriteAllText($latest_path, $envelope, (New-Object System.Text.UTF8Encoding($false)))
aws s3 cp $latest_path "s3://$bucket/updates/latest.json" --profile $profile --region $region --content-type application/json --cache-control 'no-store' --only-show-errors
if ($LASTEXITCODE -ne 0) { throw 'Latest release publication failed.' }
# The common download is mutable: prevent caches retaining a previous installer at this URL.
aws s3 cp "s3://$bucket/$key" "s3://$bucket/updates/otc_setup.exe" --profile $profile --region $region --metadata-directive REPLACE --content-type application/octet-stream --content-disposition 'attachment; filename="otc_setup.exe"' --cache-control 'no-store' --metadata "sha256=$sha256,version=$version" --only-show-errors
if ($LASTEXITCODE -ne 0) { throw 'Signed update published, but the common download link could not be refreshed. Retry publishing the same release.' }
Write-Output "Published signed update $version to ${release_root}latest.json"
Write-Output "Common download: ${release_root}otc_setup.exe"
