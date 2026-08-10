[CmdletBinding()]
param(
    [ValidateSet(5, 10, 20, 50)][int]$Count = 5,
    [ValidateSet('respondus', 'aiken', 'blackboard')][string]$Format = 'respondus',
    [string]$OutputDirectory = 'docs/test-data/workflow-samples/generated'
)
$ErrorActionPreference = 'Stop'
$topics = @('Java', 'Collections', 'Runtime', 'Algorithms', 'Databases')
$letters = @('A', 'B', 'C', 'D')
$rows = [System.Collections.Generic.List[string]]::new()
for ($index = 1; $index -le $Count; $index++) {
    $topic = $topics[($index - 1) % $topics.Count]
    $prompt = "Which option is correct for $topic question $index?"
    $options = @("$topic answer A$index", "$topic answer B$index", "$topic answer C$index", "$topic answer D$index")
    $correct = $letters[($index - 1) % $letters.Count]
    switch ($Format) {
        'respondus' { $rows.Add("MC,$topic,1,`"$prompt`",$correct,$($options -join ',')") }
        'aiken' {
            $rows.Add($prompt)
            for ($optionIndex = 0; $optionIndex -lt 4; $optionIndex++) { $rows.Add("$($letters[$optionIndex]). $($options[$optionIndex])") }
            $rows.Add("ANSWER: $correct"); $rows.Add('')
        }
        'blackboard' {
            $fields = @('MC', $prompt)
            for ($optionIndex = 0; $optionIndex -lt 4; $optionIndex++) { $fields += @($options[$optionIndex], $(if ($letters[$optionIndex] -eq $correct) { 'correct' } else { 'incorrect' })) }
            $rows.Add($fields -join "`t")
        }
    }
}
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$timestamp = [DateTimeOffset]::UtcNow.ToString('yyyyMMddHHmmss')
$extension = if ($Format -eq 'respondus') { 'csv' } else { 'txt' }
$outputPath = Join-Path $OutputDirectory "valid-question-bank-$Count-$Format-$timestamp.$extension"
$rows -join "`r`n" | Set-Content -Path $outputPath -Encoding UTF8
Write-Output "File: $((Resolve-Path $outputPath).Path)"
