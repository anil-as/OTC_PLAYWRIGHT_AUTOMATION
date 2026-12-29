# File role: Installs or hosts the standalone Windows service in install_server.ps1.

# Run from an elevated PowerShell session on the Windows server.
# This installs only the loopback simulation service; no inbound firewall rules are added.
#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'
$service_name = 'otc_automation_server'
$install_directory = Join-Path $env:ProgramFiles 'otc_automation_server'
$data_directory = Join-Path $env:ProgramData 'otc_automation/server_runtime'
if (Get-Service -Name $service_name -ErrorAction SilentlyContinue) {
    throw 'Service already exists. Stop it and back up its data before a reviewed update; this installer does not overwrite an installed service.'
}
if (Test-Path -LiteralPath $install_directory) { throw 'Install directory already exists. Review its contents before installing.' }
if (Get-NetTCPConnection -LocalPort 4310 -State Listen -ErrorAction SilentlyContinue) { throw 'Port 4310 is already in use. Resolve that listener before installing.' }
if (!(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'runtime/node.exe'))) { throw 'Extract the entire server ZIP before running this script.' }
New-Item -ItemType Directory -Force $install_directory, $data_directory | Out-Null
# Locale-independent SID ACLs: Administrators/System own data; LocalService can modify it.
& icacls.exe $data_directory /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-19:(OI)(CI)M'
if ($LASTEXITCODE -ne 0) { throw 'Could not protect the data directory.' }
Copy-Item -Path (Join-Path $PSScriptRoot '*') -Destination $install_directory -Recurse
& icacls.exe $install_directory /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-19:(OI)(CI)RX'
if ($LASTEXITCODE -ne 0) { throw 'Could not protect the application directory.' }
$service_path = '"' + (Join-Path $install_directory 'otc_server_service.exe') + '"'
$registration = Invoke-CimMethod -ClassName Win32_Service -MethodName Create -Arguments @{
    Name = $service_name; DisplayName = 'OTC Automation Simulation Server'; PathName = $service_path
    ServiceType = [byte]16; ErrorControl = [byte]1; StartMode = 'Automatic'
    StartName = 'NT AUTHORITY\LocalService'
}
if ($registration.ReturnValue -ne 0) { throw "Could not register Windows service (code $($registration.ReturnValue))." }
& sc.exe config $service_name start= delayed-auto
if ($LASTEXITCODE -ne 0) { throw 'Could not configure delayed service start.' }
& sc.exe failure $service_name reset= 86400 actions= restart/10000/restart/30000/restart/60000
if ($LASTEXITCODE -ne 0) { throw 'Could not configure service recovery.' }
Start-Service -Name $service_name
$healthy = $false
for ($attempt = 0; $attempt -lt 20; $attempt++) {
    try {
        $health = Invoke-RestMethod 'http://127.0.0.1:4310/health' -TimeoutSec 2
        if ($health.status -eq 'ok' -and $health.mode -eq 'simulation') { $healthy = $true; break }
    } catch { Start-Sleep -Seconds 1 }
}
if (!$healthy) { throw "Health check failed. Inspect $data_directory\server.log and Get-Service $service_name." }
Write-Output 'Simulation service is ready at http://127.0.0.1:4310/ on this server only.'
Write-Output 'Use Systems Manager port forwarding for the private demo. Do not open port 4310 publicly.'
Write-Output "Persistent data: $data_directory"
