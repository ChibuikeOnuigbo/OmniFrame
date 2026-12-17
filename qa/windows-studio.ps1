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
Write-Host 'PASS installed Studio exposed Open Project, desktop fullscreen and export controls'
# A button with aria-haspopup="menu" can expose ExpandCollapse instead
# of Invoke. Ask the installed accessibility provider which is available.
$pattern = $null
if ($button.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$pattern)) {
    $pattern.Expand()
} elseif ($button.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) {
    $pattern.Invoke()
} else {
    Add-Type -AssemblyName System.Windows.Forms
    $button.SetFocus()
    [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
}
$null = Wait-StudioControl 'Save editable project (.omni)'
Write-Host 'PASS Windows UI Automation reached Studio, native fullscreen and the export menu'
