param(
    [ValidateRange(1,3600)][int]$Seconds = 120,
    [ValidateRange(0,120)][int]$DelaySeconds = 0
)
$ErrorActionPreference = 'Stop'
$recorders = @(Get-Process -Name BindforgeRecorder)
if ($recorders.Count -ne 1) { throw 'Start exactly one Recorder before measuring.' }
$proc = $recorders[0]
if (![Environment]::Is64BitProcess) { throw 'Use an x64 PowerShell.' }
if (!('BindforgeProcessSample' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class BindforgeProcessSample
{
    [StructLayout(LayoutKind.Sequential)]
    public struct Counters
    {
        public uint Size, PageFaults;
        public ulong PeakWS, WS, PeakPaged, Paged, PeakNonPaged, NonPaged;
        public ulong Pagefile, PeakPagefile, PrivateBytes, PrivateWorkingSet, SharedCommit;
    }
    [DllImport("psapi.dll", SetLastError=true)]
    static extern bool GetProcessMemoryInfo(IntPtr process, ref Counters counters, uint size);
    public static Counters Read(IntPtr process)
    {
        Counters result = new Counters();
        result.Size = (uint)Marshal.SizeOf(typeof(Counters));
        result.PrivateWorkingSet = UInt64.MaxValue;
        if (!GetProcessMemoryInfo(process,ref result,result.Size) || result.PrivateWorkingSet == UInt64.MaxValue)
            throw new InvalidOperationException("Private working set unavailable");
        return result;
    }
}
'@
}
if ($DelaySeconds) { Start-Sleep -Seconds $DelaySeconds }
$startedUtc = [DateTime]::UtcNow
$clock = [Diagnostics.Stopwatch]::StartNew()
$proc.Refresh()
$lastCpu = $proc.TotalProcessorTime.TotalMilliseconds
$lastMs = $clock.Elapsed.TotalMilliseconds
while ($clock.Elapsed.TotalSeconds -lt $Seconds) {
    Start-Sleep -Milliseconds 1000
    $proc.Refresh()
    $nowMs = $clock.Elapsed.TotalMilliseconds
    $cpu = $proc.TotalProcessorTime.TotalMilliseconds
    $memory = [BindforgeProcessSample]::Read($proc.Handle)
    [pscustomobject]@{
        sampleStartUtc = $startedUtc.AddMilliseconds($lastMs).ToString('o')
        sampleEndUtc = $startedUtc.AddMilliseconds($nowMs).ToString('o')
        elapsedMs = [math]::Round($nowMs)
        cpuMs = $cpu - $lastCpu
        intervalMs = $nowMs - $lastMs
        cpuOneCorePct = 100 * ($cpu - $lastCpu) / ($nowMs - $lastMs)
        privateWorkingSetMiB = $memory.PrivateWorkingSet / 1MB
        privateBytesMiB = $memory.PrivateBytes / 1MB
    }
    $lastMs = $nowMs
    $lastCpu = $cpu
}
