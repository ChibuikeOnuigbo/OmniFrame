# Check live WebView2 controls on the disposable Windows runner without DevTools.
param([Parameter(Mandatory)][int]$AppProcessId)
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'Requires a disposable runner' }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$control = [System.Windows.Automation.AutomationElement]
$descendants = [System.Windows.Automation.TreeScope]::Descendants
$all = [System.Windows.Automation.Condition]::TrueCondition
function Wait-StudioControl([string]$Caption) {
    $condition = [System.Windows.Automation.PropertyCondition]::new($control::NameProperty, $Caption)
    for ($i = 0; $i -lt 40; $i++) {
        $process = Get-Process -Id $AppProcessId
        if ($process.MainWindowHandle -ne 0) {
            $window = $control::FromHandle($process.MainWindowHandle)
            $result = $window.FindFirst($descendants, $condition)
            if ($result) { return $result }
        }
        Start-Sleep -Milliseconds 500
    }
    Write-Host "Window title $($process.MainWindowTitle)"
    if ($window) {
        $window.FindAll($descendants, $all) | Select-Object -First 25 |
            ForEach-Object { Write-Host $_.Current.ControlType.ProgrammaticName $_.Current.Name }
    }
    throw "Missing Studio control $Caption"
}
$null = Wait-StudioControl 'Open OmniFrame project'
$null = Wait-StudioControl 'Enter fullscreen'
$button = Wait-StudioControl 'More export formats'
$button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
$null = Wait-StudioControl 'Save editable project (.omni)'
Write-Host 'PASS Windows UI Automation reached Studio, native fullscreen and the export menu'
