param([int]$ParentId)
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
$ErrorActionPreference = 'Stop'
$Parent = Get-Process -Id $ParentId -ErrorAction Stop
$SystemDrive = if($env:SystemDrive -match '^[A-Za-z]:$') {$env:SystemDrive} else {$null}
$DiskSpace = $null
$SpaceTime = [DateTime]::MinValue
while(!$Parent.HasExited) {
    $GPU = $null; $Disk = $null; $VRAM = $null
    try {
        $Engines = @{}
        foreach($Row in (Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Property Name,UtilizationPercentage)) {
            if($Row.Name -notmatch '^pid_\d+_(.+)$') { continue }
            $Engine = $Matches[1] -replace '#\d+$',''
            $Engines[$Engine] += [double]$Row.UtilizationPercentage
        }
        foreach($Value in $Engines.Values){ $GPU=[Math]::Min(100,[Math]::Max([double]$GPU,$Value)) }
    } catch {}
    try {
        $Disks = @(Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -Property Name,PercentIdleTime | Where-Object Name -ne '_Total')
        foreach($Device in $Disks){ $Disk=[Math]::Max([double]$Disk,[Math]::Max(0,100-[double]$Device.PercentIdleTime)) }
    } catch {}
    try {
        foreach($Adapter in (Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory -Property DedicatedUsage)) {
            $VRAM=[double]$VRAM+[double]$Adapter.DedicatedUsage
        }
    } catch {}
    if($SystemDrive -and ([DateTime]::UtcNow-$SpaceTime).TotalSeconds -ge 10){
        $SpaceTime=[DateTime]::UtcNow
        try{
            $Volume=Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$SystemDrive'" -Property Size,FreeSpace
            if($Volume.Size -gt 0){ $DiskSpace=[Math]::Round(100*(1-[double]$Volume.FreeSpace/[double]$Volume.Size)) }
        } catch { $DiskSpace=$null }
    }
    [Console]::WriteLine((@{gpu=$GPU;disk=$Disk;vram=$VRAM;diskSpace=$DiskSpace;systemDrive=$SystemDrive} | ConvertTo-Json -Compress))
    Start-Sleep -Milliseconds 1500
}
