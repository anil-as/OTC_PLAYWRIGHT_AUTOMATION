param([string]$profile = 'otc_demo', [string]$ci_run_id, [switch]$bootstrap)
$ErrorActionPreference = 'Stop'
$project_root = Split-Path $PSScriptRoot -Parent
$bucket = 'otc-server-releases-anil-2026'
$region = 'ap-southeast-2'
$release_root = "https://$bucket.s3.$region.amazonaws.com/updates/"
$installer = Join-Path $project_root 'release/otc_setup.exe'
$manifest = Get-Content -LiteralPath (Join-Path $project_root '.desktop_cache/setup/setup_manifest.json') -Raw | ConvertFrom-Json
$version = $manifest.version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid release version.' }
if (!$bootstrap) {
    if ($ci_run_id -notmatch '^\d+$') { throw 'Supply -ci_run_id with the successful GitHub Actions run. -bootstrap is only for the initial locally tested release.' }
    $run = gh api "repos/anil-as/OTC_PLAYWRIGHT_AUTOMATION/actions/runs/$ci_run_id" | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or $run.path -ne '.github/workflows/playwright.yml' -or $run.conclusion -ne 'success' -or $run.head_sha -ne (git rev-parse HEAD)) { throw 'CI must pass for the current commit.' }
    $changed = git diff --name-only HEAD -- desktop scripts src .github package.json package-lock.json playwright.config.ts
    if ($changed) { throw 'Commit the release code and pass CI before publishing.' }
}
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
$payload = @{ version=$version; url="$release_root" + "releases/$version/otc_setup.exe"; sha256=$sha256; length=(Get-Item -LiteralPath $installer).Length; notes='Live run activity log and AWS update support.' } | ConvertTo-Json -Compress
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
