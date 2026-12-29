# File role: Supports release publishing or signing in update_key_create.ps1.

$ErrorActionPreference = 'Stop'
$project_root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$key_directory = Join-Path $project_root '.desktop_cache/update_signing'
$private_path = Join-Path $key_directory 'private_key.xml'
$public_path = Join-Path $project_root 'desktop/updates/update_public_key.xml'
if (Test-Path -LiteralPath $public_path) {
    if (!(Test-Path -LiteralPath $private_path)) { throw 'Signing key is missing. Restore its secure backup; do not generate a replacement for installed applications.' }
    Write-Output 'Existing update signing key retained.'
} else {
New-Item -ItemType Directory -Force -Path $key_directory | Out-Null
$rsa = New-Object System.Security.Cryptography.RSACryptoServiceProvider(3072)
$rsa.PersistKeyInCsp = $false
try {
    [System.IO.File]::WriteAllText($private_path, $rsa.ToXmlString($true))
    [System.IO.File]::WriteAllText($public_path, $rsa.ToXmlString($false))
} finally { $rsa.Dispose() }
}
$acl = Get-Acl -LiteralPath $private_path
$acl.SetAccessRuleProtection($true, $false)
$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$acl.SetAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($identity, 'FullControl', 'Allow')))
Set-Acl -LiteralPath $private_path -AclObject $acl
Write-Output 'Created update signing key. Keep a secure backup of .desktop_cache/update_signing/private_key.xml; never publish it.'
