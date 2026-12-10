param(
    [ValidateSet(120,300,1800)][int]$Seconds = 120,
    [ValidateRange(60,1800)][int]$SetupTimeoutSeconds = 900
)
$ErrorActionPreference = 'Stop'
$bin = Join-Path $PSScriptRoot 'bin'
if (@(Get-Process -Name BindforgeRecorder -ErrorAction SilentlyContinue).Count -ne 1) {
    throw 'Open exactly one Recorder in the normal Windows desktop session before collecting samples.'
}
$sessions = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Bindforge\Recorder'
$directory = Join-Path $bin ('sprint01-' + (Get-Date -Format 'yyyyMMdd-HHmmssfff'))
$null = New-Item -ItemType Directory -Path $directory
$resourceCsv = Join-Path $directory 'resources.csv'
$metricsJson = Join-Path $directory 'metrics.json'
$started = [DateTime]::UtcNow
Write-Host "Sampling existing Recorder. Collection directory: $directory"

$savedSession = $null
try {
    & (Join-Path $PSScriptRoot 'measure.ps1') -Seconds ($Seconds + $SetupTimeoutSeconds) |
        ForEach-Object {
            $_ | Export-Csv -LiteralPath $resourceCsv -Append
            if (Test-Path -LiteralPath $sessions -PathType Container) {
                $savedSession = Get-ChildItem -LiteralPath $sessions -Filter '*.json' -File |
                    Where-Object LastWriteTimeUtc -ge $started |
                    Sort-Object LastWriteTimeUtc -Descending |
                    Select-Object -First 1
                if ($savedSession) { throw [OperationCanceledException]::new('Session saved') }
            }
        }
}
catch [OperationCanceledException] {
    if (!$savedSession) { throw }
}
if (!$savedSession) { throw "No saved Recorder session found. Raw samples are in $resourceCsv." }

$summaryArgs = @{ Resources = $resourceCsv; Session = $savedSession.FullName; ActiveSeconds = $Seconds }
$metrics = & (Join-Path $PSScriptRoot 'summarize-measurements.ps1') @summaryArgs
$metrics | Add-Member -NotePropertyName sessionFile -NotePropertyValue $savedSession.Name
$metrics | ConvertTo-Json | Set-Content -LiteralPath $metricsJson
$metrics
