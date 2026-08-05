[CmdletBinding()]
param(
    [int]$ExamId = 0,

    [string]$BaseUrl = "http://localhost:8000",

    [string]$Email = "instructor@example.com",

    [string]$Password = "password123",
    [string]$OutputDirectory = "docs/test-data/workflow-samples/generated",

    [ValidateRange(0, 100)][int]$MinCorrectPercent = 36,

    [ValidateRange(0, 100)][int]$MaxCorrectPercent = 96
)

$ErrorActionPreference = "Stop"
if ($MinCorrectPercent -gt $MaxCorrectPercent) {
    throw "MinCorrectPercent cannot be greater than MaxCorrectPercent."
}
$random = [System.Random]::new()
$api = $BaseUrl.TrimEnd("/") + "/api/v1"
$scriptDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path

. (Join-Path $scriptDirectory 'WorkflowApiHelpers.ps1')

function Invoke-WorkflowApi {
    param(
        [Parameter(Mandatory = $true)][string]$Uri,
        [hashtable]$Headers = @{}
    )

    try {
        return Invoke-RestMethod -Method Get -Uri $Uri -Headers $Headers
    }
    catch {
        throw "Request failed for $Uri. $($_.Exception.Message)"
    }
}

$loginBody = @{
    email    = $Email
    password = $Password
} | ConvertTo-Json

try {
    $login = Invoke-RestMethod `
        -Method Post `
        -Uri "$api/auth/login" `
        -ContentType "application/json" `
        -Body $loginBody
}
catch {
    throw "Login failed for $Email. $($_.Exception.Message)"
}

$headers = @{ Authorization = "Bearer $($login.access_token)" }

if ($ExamId -le 0) {
    $candidateResponse = Invoke-WorkflowApi `
        -Uri "$api/exams?status=completed&limit=200" `
        -Headers $headers
    $candidates = @(Get-ExamListItems $candidateResponse | Sort-Object -Property @{Expression={ if ($_.created_at) { [datetime]$_.created_at } elseif ($_.exam_id) { [int]$_.exam_id } else { [datetime]::MinValue } }} -Descending)

    foreach ($candidate in $candidates) {
        if ([int]$candidate.variant_count -lt 1) {
            continue
        }

        $candidateRosterResponse = Invoke-WorkflowApi `
            -Uri "$api/offerings/$($candidate.offering_id)/roster" `
            -Headers $headers
        $candidateRoster = @($candidateRosterResponse)
        if ($candidateRoster.Count -gt 0) {
            $ExamId = [int]$candidate.exam_id
            break
        }
    }

    if ($ExamId -le 0) {
        throw "No completed exam with generated variants and a non-empty roster was found. Supply -ExamId after completing an exam."
    }
}

$exam = Invoke-WorkflowApi -Uri "$api/exams/$ExamId" -Headers $headers
if ($exam.status -notin @("finalized", "completed", "analytics_available")) {
    throw "Exam $ExamId has status '$($exam.status)'. Results require a finalized, completed, or analytics_available exam."
}

$rosterResponse = Invoke-WorkflowApi `
    -Uri "$api/offerings/$($exam.offering_id)/roster" `
    -Headers $headers
$roster = @($rosterResponse)
if ($roster.Count -eq 0) {
    throw "Exam $ExamId has no roster students in offering $($exam.offering_id)."
}

$variantResponse = Invoke-WorkflowApi `
    -Uri "$api/exams/$ExamId/variants" `
    -Headers $headers
$variants = @($variantResponse)
if ($variants.Count -eq 0) {
    throw "Exam $ExamId has no generated variants."
}

$generatedVariants = @(
    $variants | Where-Object {
        ($_.PSObject.Properties.Name -contains "generation_id") -and
        ($null -ne $_.generation_id)
    }
)
if ($generatedVariants.Count -gt 0) {
    $latestGenerationId = ($generatedVariants | Measure-Object generation_id -Maximum).Maximum
    $variants = @($generatedVariants | Where-Object { $_.generation_id -eq $latestGenerationId })
}

$answerKeys = @{}
$expectedQuestionNumbers = $null

foreach ($variant in $variants) {
    $answerKey = Invoke-WorkflowApi `
        -Uri "$api/exams/$ExamId/variants/$($variant.variant_id)/answer-key" `
        -Headers $headers

    if (-not $answerKey.is_valid) {
        throw "Variant $($variant.variant_id) has an invalid answer key."
    }

    $questionNumbers = @(
        $answerKey.questions |
            Sort-Object question_number |
            ForEach-Object { [int]$_.question_number }
    )
    if ($questionNumbers.Count -eq 0) {
        throw "Variant $($variant.variant_id) has no questions."
    }

    if ($null -eq $expectedQuestionNumbers) {
        $expectedQuestionNumbers = $questionNumbers
    }
    elseif (($questionNumbers -join ",") -ne ($expectedQuestionNumbers -join ",")) {
        throw "Generated variants do not contain the same question-number set."
    }

    $answerKeys[[int]$variant.variant_id] = $answerKey
}

$rows = @()
for ($index = 0; $index -lt $roster.Count; $index++) {
    $student = $roster[$index]
    $variant = $variants[$index % $variants.Count]
    $answerKey = $answerKeys[[int]$variant.variant_id]
    $answersByQuestion = @{}
    $questionCount = @($answerKey.questions).Count
    $minCorrect = [math]::Ceiling($questionCount * $MinCorrectPercent / 100)
    $maxCorrect = [math]::Floor($questionCount * $MaxCorrectPercent / 100)
    if ($minCorrect -gt $maxCorrect) {
        throw "Exam $ExamId cannot produce a score between $MinCorrectPercent% and $MaxCorrectPercent% with $questionCount questions."
    }
    $correctCount = $random.Next($minCorrect, $maxCorrect + 1)
    if ($correctCount -gt 0) {
        $correctIndexes = @(0..($questionCount - 1) | Get-Random -Count $correctCount)
        $correctIndexes = @($correctIndexes | ForEach-Object { [int]$_ })
    } else {
        $correctIndexes = @()
    }
    $questionIndex = 0

    foreach ($question in $answerKey.questions) {
        $correctLabels = @($question.correct_labels)
        $allLabels = @($question.answer_options | ForEach-Object { $_.option_label })
        $isCorrect = $correctIndexes -contains $questionIndex
        if ($isCorrect -or $allLabels.Count -le $correctLabels.Count) {
            $selectedLabels = $correctLabels
        } else {
            $wrongLabels = @($allLabels | Where-Object { $correctLabels -notcontains $_ })
            # Select as many wrong labels as a correct submission would have
            # selected, so a multi-response question's "incorrect" answer has
            # the same cardinality as a genuinely wrong submission instead of
            # always a single label.
            $wrongSelectionCount = [math]::Min($correctLabels.Count, $wrongLabels.Count)
            $selectedLabels = @($wrongLabels | Get-Random -Count $wrongSelectionCount)
        }
        $answersByQuestion[[int]$question.question_number] = $selectedLabels -join " "
        $questionIndex++
    }

    $row = [ordered]@{
        student_number = $student.student_number
        first_name     = $student.first_name
        last_name      = $student.last_name
        email          = $student.email
        variant_label  = $variant.variant_label
        variant_id     = $variant.variant_id
        generation_id  = if ($variant.PSObject.Properties.Name -contains "generation_id") {
            $variant.generation_id
        } else {
            $null
        }
    }

    foreach ($questionNumber in $expectedQuestionNumbers) {
        $row["q$questionNumber"] = $answersByQuestion[$questionNumber]
    }

    $rows += [pscustomobject]$row
}

New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$timestamp = [DateTimeOffset]::UtcNow.ToString("yyyyMMddHHmmssfff")
$safeExamTitle = (($exam.exam_title -replace '[^A-Za-z0-9]+', '-').Trim('-'))
if ([string]::IsNullOrWhiteSpace($safeExamTitle)) { $safeExamTitle = 'exam' }
$baseName = "valid-results-exam-$ExamId-$safeExamTitle-$timestamp.csv"
$outputPath = Join-Path $OutputDirectory $baseName
$suffix = 1
while (Test-Path -LiteralPath $outputPath) {
    $outputPath = Join-Path $OutputDirectory ("valid-results-exam-$ExamId-$safeExamTitle-$timestamp-$suffix.csv")
    $suffix++
}
$rows | Export-Csv -Path $outputPath -NoClobber -ErrorAction Stop -NoTypeInformation -Encoding UTF8

Write-Output "Exam: $ExamId ($($exam.exam_title))"
Write-Output "Offering: $($exam.offering_id)"
Write-Output "Students: $($rows.Count)"
Write-Output "Variants used: $(@($variants).Count)"
Write-Output "File: $((Resolve-Path $outputPath).Path)"
