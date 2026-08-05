BeforeAll {
    . (Join-Path $PSScriptRoot 'WorkflowApiHelpers.ps1')

    function New-TestQuestion {
        param(
            [string[]]$CorrectLabels,
            [string[]]$AllLabels,
            [int]$QuestionNumber = 1
        )
        [pscustomobject]@{
            question_number = $QuestionNumber
            correct_labels  = @($CorrectLabels)
            answer_options  = @($AllLabels | ForEach-Object {
                [pscustomobject]@{
                    option_label = $_
                    is_correct   = $CorrectLabels -contains $_
                }
            })
        }
    }
}

Describe 'Get-ExamListItems' {
    It 'returns a raw array response as-is' {
        $response = @(
            [pscustomobject]@{ exam_id = 1 },
            [pscustomobject]@{ exam_id = 2 }
        )
        $result = Get-ExamListItems -Response $response
        $result.Count | Should -Be 2
        $result[0].exam_id | Should -Be 1
    }

    It 'unwraps an object with an "items" property' {
        $response = [pscustomobject]@{
            items = @([pscustomobject]@{ exam_id = 7 })
        }
        $result = Get-ExamListItems -Response $response
        $result.Count | Should -Be 1
        $result[0].exam_id | Should -Be 7
    }

    It 'unwraps an object with a "data" property' {
        $response = [pscustomobject]@{
            data = @([pscustomobject]@{ exam_id = 9 })
        }
        $result = Get-ExamListItems -Response $response
        $result.Count | Should -Be 1
        $result[0].exam_id | Should -Be 9
    }

    It 'falls back to wrapping a plain single object' {
        $response = [pscustomobject]@{ exam_id = 3 }
        $result = Get-ExamListItems -Response $response
        $result.Count | Should -Be 1
        $result[0].exam_id | Should -Be 3
    }
}

Describe 'Get-SimulatedAnswerLabels' {
    Context 'single-answer questions' {
        It 'returns exactly the correct label when the response should be correct' {
            $question = New-TestQuestion -CorrectLabels @('B') -AllLabels @('A', 'B', 'C', 'D')
            $result = @(Get-SimulatedAnswerLabels -Question $question -IsCorrect $true)
            $result.Count | Should -Be 1
            $result[0] | Should -Be 'B'
        }

        It 'returns exactly one wrong label when the response should be incorrect' {
            $question = New-TestQuestion -CorrectLabels @('B') -AllLabels @('A', 'B', 'C', 'D')
            $result = @(Get-SimulatedAnswerLabels -Question $question -IsCorrect $false)
            $result.Count | Should -Be 1
            $result[0] | Should -Not -Be 'B'
            $result[0] | Should -BeIn @('A', 'C', 'D')
        }
    }

    Context 'multi-answer questions with plenty of wrong options' {
        It 'returns exactly the correct labels when the response should be correct' {
            $question = New-TestQuestion -CorrectLabels @('A', 'C') -AllLabels @('A', 'B', 'C', 'D', 'E')
            $result = @(Get-SimulatedAnswerLabels -Question $question -IsCorrect $true)
            $result.Count | Should -Be 2
            $result[0] | Should -Be 'A'
            $result[1] | Should -Be 'C'
        }

        It 'preserves cardinality and selects only wrong labels when enough are available' {
            $question = New-TestQuestion -CorrectLabels @('A', 'C') -AllLabels @('A', 'B', 'C', 'D', 'E')
            $result = @(Get-SimulatedAnswerLabels -Question $question -IsCorrect $false)
            $result.Count | Should -Be 2
            foreach ($label in $result) { $label | Should -BeIn @('B', 'D', 'E') }
        }
    }

    Context 'multi-answer question with only one wrong option available' {
        It 'preserves cardinality by including the one wrong label plus correct labels to fill the rest' {
            # 3 correct labels, 4 total options -> exactly 1 wrong label ("D").
            $question = New-TestQuestion -CorrectLabels @('A', 'B', 'C') -AllLabels @('A', 'B', 'C', 'D')

            1..20 | ForEach-Object {
                $result = @(Get-SimulatedAnswerLabels -Question $question -IsCorrect $false)

                # Cardinality matches what a correct answer would have used.
                $result.Count | Should -Be 3
                # The only available wrong label must be present, guaranteeing incorrectness.
                $result | Should -Contain 'D'
                # Every other selected label must be a genuine correct label.
                foreach ($label in ($result | Where-Object { $_ -ne 'D' })) {
                    $label | Should -BeIn @('A', 'B', 'C')
                }
                # The response must never equal the correct set.
                (Compare-Object -ReferenceObject @('A', 'B', 'C') -DifferenceObject $result) | Should -Not -BeNullOrEmpty
            }
        }
    }

    Context 'when every answer option is correct' {
        It 'selects a proper subset so the response never equals the full correct set' {
            $question = New-TestQuestion -CorrectLabels @('A', 'B') -AllLabels @('A', 'B')

            1..30 | ForEach-Object {
                $result = @(Get-SimulatedAnswerLabels -Question $question -IsCorrect $false)

                $result.Count | Should -BeLessThan 2
                foreach ($label in $result) { $label | Should -BeIn @('A', 'B') }
            }
        }

        It 'selects an empty response when there is only one (correct) option' {
            # With a single all-correct option there is no possible proper,
            # non-full subset other than the empty selection.
            $question = New-TestQuestion -CorrectLabels @('A') -AllLabels @('A')
            $result = @(Get-SimulatedAnswerLabels -Question $question -IsCorrect $false)
            $result.Count | Should -Be 0
        }
    }

    Context 'malformed questions' {
        It 'throws when the question has no answer options' {
            $question = New-TestQuestion -CorrectLabels @('A') -AllLabels @() -QuestionNumber 5
            { Get-SimulatedAnswerLabels -Question $question -IsCorrect $true } |
                Should -Throw '*Question 5 has no answer options*'
        }

        It 'throws when the question has no correct labels' {
            $question = New-TestQuestion -CorrectLabels @() -AllLabels @('A', 'B') -QuestionNumber 6
            { Get-SimulatedAnswerLabels -Question $question -IsCorrect $true } |
                Should -Throw '*Question 6 has no correct labels*'
        }
    }
}

Describe 'Get-ExamDetailsSkippingFailures' {
    It 'returns details for every exam when all requests succeed' {
        $listed = @(
            [pscustomobject]@{ exam_id = 1 },
            [pscustomobject]@{ exam_id = 2 }
        )
        $fetch = { param($listedExam) [pscustomobject]@{ exam_id = $listedExam.exam_id; status = 'completed' } }

        $result = @(Get-ExamDetailsSkippingFailures -ListedExams $listed -FetchExamDetail $fetch)

        $result.Count | Should -Be 2
        $result[0].exam_id | Should -Be 1
        $result[1].exam_id | Should -Be 2
    }

    It 'skips an exam whose detail request fails and still returns the rest, with a warning' {
        $listed = @(
            [pscustomobject]@{ exam_id = 1 },
            [pscustomobject]@{ exam_id = 2 },
            [pscustomobject]@{ exam_id = 3 }
        )
        $fetch = {
            param($listedExam)
            if ($listedExam.exam_id -eq 2) { throw '404 Not Found' }
            [pscustomobject]@{ exam_id = $listedExam.exam_id; status = 'completed' }
        }

        $warnings = $null
        $result = @(Get-ExamDetailsSkippingFailures -ListedExams $listed -FetchExamDetail $fetch -WarningVariable warnings -WarningAction SilentlyContinue)

        $result.Count | Should -Be 2
        $result[0].exam_id | Should -Be 1
        $result[1].exam_id | Should -Be 3
        $warnings.Count | Should -Be 1
        $warnings[0] | Should -Match 'Skipping exam 2'
    }

    It 'returns an empty result, without throwing, when every request fails' {
        $listed = @([pscustomobject]@{ exam_id = 1 })
        $fetch = { param($listedExam) throw 'boom' }

        $result = @(Get-ExamDetailsSkippingFailures -ListedExams $listed -FetchExamDetail $fetch -WarningAction SilentlyContinue)

        $result.Count | Should -Be 0
    }
}
