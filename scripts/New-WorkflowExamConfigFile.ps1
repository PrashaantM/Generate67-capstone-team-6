[CmdletBinding()]
param(
    [ValidateSet(1, 3, 5, 10, 20, 50)][int]$QuestionCount = 3,
    [string]$OutputDirectory = 'docs/test-data/workflow-samples/generated'
)
$ErrorActionPreference = 'Stop'
$easy = [Math]::Ceiling($QuestionCount / 3)
$medium = [Math]::Floor($QuestionCount / 3)
$hard = $QuestionCount - $easy - $medium
$config = [ordered]@{
    exam_title = "Workflow Test Exam ($QuestionCount questions)"
    instructions = 'Answer every question. Select one option unless noted otherwise.'
    questions_per_exam = $QuestionCount
    shuffle_strategy = 'both'
    difficulty_distribution = [ordered]@{ easy = $easy; medium = $medium; hard = $hard }
}
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$timestamp = [DateTimeOffset]::UtcNow.ToString('yyyyMMddHHmmss')
$outputPath = Join-Path $OutputDirectory "valid-exam-config-$QuestionCount-questions-$timestamp.json"
$config | ConvertTo-Json -Depth 4 | Set-Content -Path $outputPath -Encoding UTF8
Write-Output "File: $((Resolve-Path $outputPath).Path)"
