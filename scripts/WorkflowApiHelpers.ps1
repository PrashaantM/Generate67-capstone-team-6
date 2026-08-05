function Get-ExamListItems {
    param([Parameter(Mandatory = $true)]$Response)
    if ($Response -is [System.Array]) { return @($Response) }
    $properties = @($Response.PSObject.Properties.Name)
    if ($properties -contains 'items') { return @($Response.items) }
    if ($properties -contains 'data') { return @($Response.data) }
    return @($Response)
}
