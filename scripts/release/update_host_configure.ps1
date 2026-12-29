# File role: Supports release publishing or signing in update_host_configure.ps1.

param([string]$profile = 'otc_demo')
$ErrorActionPreference = 'Stop'
$project_root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$bucket = 'otc-server-releases-anil-2026'
$region = 'ap-southeast-2'
$identity = aws sts get-caller-identity --profile $profile --region $region --output json | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $identity.Account -ne '714000190439') { throw 'Wrong AWS account or expired login.' }
$ErrorActionPreference = 'Continue'
$existing = aws s3api get-bucket-policy --bucket $bucket --profile $profile --region $region --output json 2>&1
$policy_exit = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
if ($policy_exit -eq 0) {
    $policy = ($existing | ConvertFrom-Json).Policy | ConvertFrom-Json
    $statements = @($policy.Statement | Where-Object { $_.Sid -ne 'ReadOnlyApplicationUpdates' })
} elseif (($existing | Out-String) -match 'NoSuchBucketPolicy') { $statements = @() }
else { throw 'Could not inspect existing bucket policy; no access controls were changed.' }
$statements += @{ Sid='ReadOnlyApplicationUpdates'; Effect='Allow'; Principal='*'; Action='s3:GetObject'; Resource="arn:aws:s3:::${bucket}/updates/*"; Condition=@{ Bool=@{ 'aws:SecureTransport'='true' } } }
$policy_path = Join-Path $project_root '.desktop_cache/update_signing/bucket_policy.json'
[System.IO.File]::WriteAllText($policy_path, (@{Version='2012-10-17';Statement=$statements} | ConvertTo-Json -Depth 10), (New-Object System.Text.UTF8Encoding($false)))
# Keep ACL access disabled. The policy grants only HTTPS reads of the release prefix, never listing or writes.
aws s3api put-public-access-block --bucket $bucket --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=false,RestrictPublicBuckets=false --profile $profile --region $region
if ($LASTEXITCODE -ne 0) { throw 'Could not permit the narrowly scoped update policy.' }
aws s3api put-bucket-policy --bucket $bucket --policy "file://$policy_path" --profile $profile --region $region
if ($LASTEXITCODE -ne 0) { throw 'Could not apply update download policy.' }
Write-Output 'S3 update prefix is readable over HTTPS. Other existing objects remain private.'
