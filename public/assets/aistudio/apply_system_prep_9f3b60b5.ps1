param(
    [switch]$ElevatedWorker,
    [switch]$NoWait
)

$ErrorActionPreference = "Stop"
$LogFile = "F:\AnimeCreativeSuite\system_prep_status.log"

function Write-PrepLog($msg) {
    $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
    $line = "[$ts] $msg"
    Write-Host $line
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdmin -and -not $ElevatedWorker) {
    Write-PrepLog "Current session is non-elevated. Requesting Windows UAC elevation for Pagefile (32-48 GB on C:), USB Selective Suspend disablement, and Windows Defender exclusion..."
    $argList = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -ElevatedWorker"
    if ($NoWait) {
        Start-Process powershell.exe -Verb RunAs -ArgumentList $argList
        Write-PrepLog "UAC prompt launched asynchronously. Click 'Yes' on the Windows UAC dialog if flashing on the taskbar."
    } else {
        Start-Process powershell.exe -Verb RunAs -ArgumentList $argList -Wait
        Write-PrepLog "Elevated worker finished."
    }
    exit 0
}

Write-PrepLog "=== Running Elevated System Hardening for Anime Creative Suite ==="

# 1. Disable USB Selective Suspend on active Windows Power Scheme (AC & DC)
try {
    & powercfg /SETACVALUEINDEX SCHEME_CURRENT 2a737441-1930-4402-8d77-b2bebba308a3 48e6b7a6-50f5-4782-a5d4-53bb8f07e226 0
    & powercfg /SETDCVALUEINDEX SCHEME_CURRENT 2a737441-1930-4402-8d77-b2bebba308a3 48e6b7a6-50f5-4782-a5d4-53bb8f07e226 0
    & powercfg /SETACTIVE SCHEME_CURRENT
    Write-PrepLog "SUCCESS: Disabled USB Selective Suspend on active power scheme (protects F:\ SanDisk Extreme SSD during mmap streaming)."
} catch {
    Write-PrepLog "WARN: Failed to update USB Selective Suspend via powercfg: $_"
}

# 2. Configure Fixed 32 GB - 48 GB Pagefile on internal SATA SSD C:\
try {
    $cs = Get-CimInstance -ClassName Win32_ComputerSystem
    if ($cs.AutomaticManagedPagefile) {
        Set-CimInstance -InputObject $cs -Property @{ AutomaticManagedPagefile = $false }
        Write-PrepLog "Disabled AutomaticManagedPagefile."
    }
    $pf = Get-CimInstance -ClassName Win32_PageFileSetting -Filter "Name='C:\\pagefile.sys'" -ErrorAction SilentlyContinue
    if ($pf) {
        Set-CimInstance -InputObject $pf -Property @{ InitialSize = 32768; MaximumSize = 49152 }
        Write-PrepLog "SUCCESS: Updated C:\pagefile.sys to InitialSize=32768 MB, MaximumSize=49152 MB (active after next Windows restart)."
    } else {
        New-CimInstance -ClassName Win32_PageFileSetting -Property @{ Name = "C:\pagefile.sys"; InitialSize = 32768; MaximumSize = 49152 } | Out-Null
        Write-PrepLog "SUCCESS: Created C:\pagefile.sys setting with InitialSize=32768 MB, MaximumSize=49152 MB (active after next Windows restart)."
    }
} catch {
    # Fallback via direct registry PagingFiles entry
    try {
        Set-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management" -Name "PagingFiles" -Type MultiString -Value @("C:\pagefile.sys 32768 49152")
        Write-PrepLog "SUCCESS (Registry Fallback): Configured C:\pagefile.sys 32768 49152 (active after next Windows restart)."
    } catch {
        Write-PrepLog "ERROR: Could not configure C:\pagefile.sys: $_"
    }
}

# 3. Add Windows Defender Exclusion for F:\AnimeCreativeSuite and workspace creative-suite
try {
    if (Get-Command Add-MpPreference -ErrorAction SilentlyContinue) {
        Add-MpPreference -ExclusionPath "F:\AnimeCreativeSuite" -ErrorAction Stop
        Add-MpPreference -ExclusionPath "c:\Users\Kevin\Desktop\Antigravity\creative-suite" -ErrorAction Stop
        Write-PrepLog "SUCCESS: Added F:\AnimeCreativeSuite and workspace creative-suite to Windows Defender exclusions."
    } else {
        Write-PrepLog "INFO: Add-MpPreference cmdlet unavailable (managed by third-party AV)."
    }
} catch {
    Write-PrepLog "INFO: Windows Defender exclusion skipped (likely disabled while Kaspersky is primary AV): $_"
}

Write-PrepLog "REMINDER: Before Kaspersky 21.27 re-enables, add 'F:\AnimeCreativeSuite' in Kaspersky -> Settings -> Security Settings -> Threats and Exclusions -> Manage Exclusions."
Write-PrepLog "=== Elevated System Hardening Complete ==="
