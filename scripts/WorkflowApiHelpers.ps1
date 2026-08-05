function Get-ExamListItems {
    param([Parameter(Mandatory = $true)]$Response)
    if ($Response -is [System.Array]) { return @($Response) }
    $properties = @($Response.PSObject.Properties.Name)
    if ($properties -contains 'items') { return @($Response.items) }
    if ($properties -contains 'data') { return @($Response.data) }
    return @($Response)
}

# Chooses which answer-option labels a synthetic student response should
# submit for a single answer-key question, for both single-response and
# multi-response questions.
#
# - Correct responses always submit exactly the question's correct labels.
# - Incorrect responses preserve the same cardinality a correct response
#   would have had: at least one wrong label is included (guaranteeing the
#   selection differs from the correct set), and any remaining positions
#   are filled with correct labels so the total selected count still
#   matches $Question.correct_labels.Count. This matters for multi-response
#   questions under partial-credit grading, where submitting a single wrong
#   label (regardless of how many labels were actually expected) no longer
#   reads as a realistic "mostly right, one wrong" wrong answer.
# - If every answer option is correct, there is no wrong label available at
#   all. A proper subset (0 to Count-1 labels, chosen at random) is
#   selected instead so the response is guaranteed to differ from the
#   correct set — otherwise the only assemblable response is the full
#   correct set, which would silently turn an intended-incorrect question
#   into a correct one and skew the row's score above the requested
#   $correctCount.
# - Throws for malformed questions (no answer options, or no correct
#   labels) instead of silently generating a blank/nonsensical response.
function Get-SimulatedAnswerLabels {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)]$Question,
        [Parameter(Mandatory = $true)][bool]$IsCorrect
    )

    $correctLabels = @($Question.correct_labels)
    $allLabels = @($Question.answer_options | ForEach-Object { $_.option_label })

    if ($allLabels.Count -eq 0) {
        throw "Question $($Question.question_number) has no answer options."
    }
    if ($correctLabels.Count -eq 0) {
        throw "Question $($Question.question_number) has no correct labels."
    }

    if ($IsCorrect) {
        return $correctLabels
    }

    if ($allLabels.Count -le $correctLabels.Count) {
        $subsetCount = Get-Random -Minimum 0 -Maximum $correctLabels.Count
        if ($subsetCount -eq 0) {
            return @()
        }
        return @($correctLabels | Get-Random -Count $subsetCount)
    }

    $wrongLabels = @($allLabels | Where-Object { $correctLabels -notcontains $_ })
    $wrongSelectionCount = [math]::Min($wrongLabels.Count, $correctLabels.Count)
    $selectedWrongLabels = @($wrongLabels | Get-Random -Count $wrongSelectionCount)

    $remainingCount = $correctLabels.Count - $wrongSelectionCount
    $selectedCorrectLabels = @()
    if ($remainingCount -gt 0) {
        $selectedCorrectLabels = @($correctLabels | Get-Random -Count $remainingCount)
    }

    return @($selectedWrongLabels + $selectedCorrectLabels)
}

# Fetches exam details for a list of listed exams (as returned by
# Get-ExamListItems), skipping and warning on any single exam whose detail
# request fails instead of aborting the whole batch. $FetchExamDetail is a
# scriptblock taking one listed-exam object and returning its full detail
# response, so this stays testable without a live API.
function Get-ExamDetailsSkippingFailures {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)][array]$ListedExams,
        [Parameter(Mandatory = $true)][scriptblock]$FetchExamDetail
    )

    $examDetails = @()
    foreach ($listedExam in $ListedExams) {
        try {
            $examDetails += (& $FetchExamDetail $listedExam)
        } catch {
            Write-Warning "Skipping exam $($listedExam.exam_id): $($_.Exception.Message)"
        }
    }
    return @($examDetails)
}
