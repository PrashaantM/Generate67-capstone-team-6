[CmdletBinding()]
param(
    [ValidateRange(1, 100)]
    [int]$Count = 3,

    [string]$OutputDirectory = "docs/test-data/workflow-samples/generated"
)

$ErrorActionPreference = "Stop"
$runId = [DateTimeOffset]::UtcNow.ToString("yyyyMMddHHmmss")
$random = [System.Random]::new()
$usedNumbers = @{}
$rows = @()

for ($index = 1; $index -le $Count; $index++) {
    do {
        $studentNumber = $random.Next(10000000, 100000000).ToString()
    } while ($usedNumbers.ContainsKey($studentNumber))

    $usedNumbers[$studentNumber] = $true
    $rows += [pscustomobject][ordered]@{
        student_number = $studentNumber
        first_name     = "Workflow$index"
        last_name      = "Tester"
        email          = "workflow.$runId.$index@example.edu"
    }
}

New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$outputPath = Join-Path $OutputDirectory "valid-roster-$Count-students-$runId.csv"
$rows | Export-Csv -Path $outputPath -NoTypeInformation -Encoding UTF8

Write-Output (Resolve-Path $outputPath).Path
