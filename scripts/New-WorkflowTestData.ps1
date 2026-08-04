[CmdletBinding()]
param(
    [string]$OutputDirectory = 'docs/test-data/workflow-samples/generated',
    [int[]]$RosterCounts = @(1, 5, 10, 50, 100),
    [int[]]$QuestionCounts = @(5, 10, 20, 50),
    [string[]]$QuestionFormats = @('respondus', 'aiken', 'blackboard')
)

$ErrorActionPreference = 'Stop'
$scriptDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$rosterScript = Join-Path $scriptDirectory 'New-WorkflowRosterFile.ps1'
$questionScript = Join-Path $scriptDirectory 'New-WorkflowQuestionBankFile.ps1'
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null

foreach ($count in $RosterCounts) {
    & $rosterScript -Count $count -OutputDirectory $OutputDirectory
}

foreach ($count in $QuestionCounts) {
    foreach ($format in $QuestionFormats) {
        & $questionScript -Count $count -Format $format -OutputDirectory $OutputDirectory
    }
}

Write-Output "Generated workflow test data in $((Resolve-Path $OutputDirectory).Path)."
