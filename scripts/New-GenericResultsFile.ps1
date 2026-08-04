[CmdletBinding()]
param(
    [ValidateSet(1, 3, 5, 10, 20, 50)][int]$QuestionCount = 3,
    [ValidateSet('A', 'B')][string]$Answer = 'A',
    [string]$OutputDirectory = 'docs/test-data/workflow-samples/generated'
)
$ErrorActionPreference = 'Stop'
$headers = @('student_number', 'first_name', 'last_name', 'email', 'variant_label')
for ($question = 1; $question -le $QuestionCount; $question++) { $headers += "q$question" }
$rows = [System.Collections.Generic.List[string]]::new()
$rows.Add(($headers -join ','))
for ($student = 1; $student -le 2; $student++) {
    $values = @(
        ("9000000$student"), "Generic$student", 'Tester', "generic$student@example.edu", "$student"
    )
    for ($question = 1; $question -le $QuestionCount; $question++) { $values += $Answer }
    $rows.Add(($values -join ','))
}
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$outputPath = Join-Path $OutputDirectory "generic-results-$QuestionCount-questions-all-$Answer.csv"
$rows -join "`r`n" | Set-Content -Path $outputPath -Encoding UTF8
Write-Output "File: $((Resolve-Path $outputPath).Path)"
