[CmdletBinding()]
param(
    [string]$OutputDirectory = 'docs/test-data/workflow-samples/generated',
    [int[]]$RosterCounts = @(1, 5, 10, 50, 100),
    [int[]]$QuestionCounts = @(5, 10, 20, 50),
    [int[]]$ExamConfigCounts = @(1, 3, 5, 10, 20, 50),
    [string[]]$QuestionFormats = @('respondus', 'aiken', 'blackboard'),
    [int[]]$ExamIds = @(),
    [switch]$AutoSelectCompletedExam,
    [switch]$AllCompletedExams,
    [string]$Email = 'instructor@example.com',
    [string]$Password = 'password123',
    [string]$BaseUrl = 'http://localhost:8000'
)

$ErrorActionPreference = 'Stop'
$scriptDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$rosterScript = Join-Path $scriptDirectory 'New-WorkflowRosterFile.ps1'
$questionScript = Join-Path $scriptDirectory 'New-WorkflowQuestionBankFile.ps1'
$resultsScript = Join-Path $scriptDirectory 'New-WorkflowResultsFile.ps1'
$configScript = Join-Path $scriptDirectory 'New-WorkflowExamConfigFile.ps1'
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null

foreach ($count in $RosterCounts) {
    & $rosterScript -Count $count -OutputDirectory $OutputDirectory
}

foreach ($count in $QuestionCounts) {
    foreach ($format in $QuestionFormats) {
        & $questionScript -Count $count -Format $format -OutputDirectory $OutputDirectory
    }
}

foreach ($count in $ExamConfigCounts) {
    & $configScript -QuestionCount $count -OutputDirectory $OutputDirectory
}


foreach ($examId in $ExamIds) {
    & $resultsScript `
        -ExamId $examId `
        -BaseUrl $BaseUrl `
        -Email $Email `
        -Password $Password `
        -OutputDirectory $OutputDirectory
}

if ($AutoSelectCompletedExam) {
    & $resultsScript `
        -ExamId 0 `
        -BaseUrl $BaseUrl `
        -Email $Email `
        -Password $Password `
        -OutputDirectory $OutputDirectory
}

if ($AllCompletedExams) {
    $loginBody = @{ email = $Email; password = $Password } | ConvertTo-Json
    $login = Invoke-RestMethod -Method Post -Uri "$($BaseUrl.TrimEnd('/'))/api/v1/auth/login" -ContentType 'application/json' -Body $loginBody
    $headers = @{ Authorization = "Bearer $($login.access_token)" }
    $exams = @(Invoke-RestMethod -Method Get -Uri "$($BaseUrl.TrimEnd('/'))/api/v1/exams?limit=200" -Headers $headers)
    foreach ($exam in $exams | Where-Object { $_.status -in @('completed', 'analytics_available') }) {
        & $resultsScript -ExamId ([int]$exam.exam_id) -BaseUrl $BaseUrl -Email $Email -Password $Password -OutputDirectory $OutputDirectory
    }
}

Write-Output "Generated workflow test data in $((Resolve-Path $OutputDirectory).Path)."
