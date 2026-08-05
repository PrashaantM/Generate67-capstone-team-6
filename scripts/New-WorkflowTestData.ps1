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
    [switch]$AllFinalizedExams,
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

function Get-ExamListItems {
    param([Parameter(Mandatory = $true)]$Response)
    if ($Response -is [System.Array]) { return @($Response) }
    $properties = @($Response.PSObject.Properties.Name)
    if ($properties -contains 'items') { return @($Response.items) }
    if ($properties -contains 'data') { return @($Response.data) }
    return @($Response)
}

function Get-AllExams {
    param([Parameter(Mandatory = $true)][hashtable]$Headers)
    $all = @()
    $offset = 0
    do {
        $response = Invoke-WebRequest -UseBasicParsing -Method Get `
            -Uri "$($BaseUrl.TrimEnd('/'))/api/v1/exams?limit=200&offset=$offset" -Headers $Headers
        $page = @(Get-ExamListItems ($response.Content | ConvertFrom-Json) | Where-Object { $null -ne $_ })
        $all += $page
        $offset += $page.Count
    } while ($page.Count -eq 200)
    return @($all | Sort-Object exam_id -Unique)
}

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
    $authHeaders = @{ Authorization = "Bearer $($login.access_token)" }
    $exams = @(Get-AllExams $authHeaders)
    Write-Output "Found $($exams.Count) accessible exams."
    Write-Output "Statuses: $(@($exams | ForEach-Object { $_.status } | Sort-Object -Unique) -join ', ')"
    $examDetails = @()
    foreach ($listedExam in $exams) {
        $examDetails += Invoke-RestMethod -Method Get -Uri "$($BaseUrl.TrimEnd('/'))/api/v1/exams/$($listedExam.exam_id)" -Headers $authHeaders
    }
    $exams = $examDetails
    $eligibleExams = @($exams | Where-Object { $_.status -in @('completed', 'analytics_available') })
    Write-Output "Found $($eligibleExams.Count) completed/analytics-available exams."
    foreach ($exam in $eligibleExams) {
        try {
            & $resultsScript -ExamId ([int]$exam.exam_id) -BaseUrl $BaseUrl -Email $Email -Password $Password -OutputDirectory $OutputDirectory
        } catch {
            Write-Warning "Skipping exam $($exam.exam_id) ($($exam.exam_title)): $($_.Exception.Message)"
        }
    }
}

if ($AllFinalizedExams) {
    $loginBody = @{ email = $Email; password = $Password } | ConvertTo-Json
    $login = Invoke-RestMethod -Method Post -Uri "$($BaseUrl.TrimEnd('/'))/api/v1/auth/login" -ContentType 'application/json' -Body $loginBody
    $authHeaders = @{ Authorization = "Bearer $($login.access_token)" }
    $exams = @(Get-AllExams $authHeaders)
    Write-Output "Found $($exams.Count) accessible exams."
    Write-Output "Statuses: $(@($exams | ForEach-Object { $_.status } | Sort-Object -Unique) -join ', ')"
    $eligibleExams = @($exams | Where-Object {
        $_.status -in @('finalized', 'completed', 'analytics_available') -and
        $_.status -ne 'archived'
    })
    Write-Output "Found $($eligibleExams.Count) finalized-or-later exams."
    foreach ($exam in $eligibleExams) {
        try {
            & $resultsScript -ExamId ([int]$exam.exam_id) -BaseUrl $BaseUrl -Email $Email -Password $Password -OutputDirectory $OutputDirectory
        } catch {
            Write-Warning "Skipping exam $($exam.exam_id) ($($exam.exam_title)): $($_.Exception.Message)"
        }
    }
}

Write-Output "Generated workflow test data in $((Resolve-Path $OutputDirectory).Path)."
