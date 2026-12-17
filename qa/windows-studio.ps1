# Check live WebView2 controls on the disposable Windows runner without DevTools.
param([Parameter(Mandatory)][int]$AppProcessId, [Parameter(Mandatory)][string]$Project)
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'Requires a disposable runner' }
if ($Project -ne (Join-Path $env:RUNNER_TEMP 'OmniClock.omni') -or !(Test-Path -LiteralPath $Project -PathType Leaf)) {
    throw 'Expected the timing project created in Edge'
}
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class StudioWindows {
    [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr owner, uint command);
    [DllImport("user32.dll")] public static extern IntPtr GetLastActivePopup(IntPtr owner);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
}
'@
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
function Invoke-Button($Button) {
    $pattern = $null
    if ($Button.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) {
        $pattern.Invoke()
    } else {
        $Button.SetFocus()
        [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
    }
}
function Find-FileDialog([string]$Title) {
    # WebView2's picker can live under its owner in the accessibility
    # tree. Look up the enabled popup (GW_ENABLEDPOPUP) on Studio first.
    foreach ($handle in @([StudioWindows]::GetWindow($studio, 6), [StudioWindows]::GetLastActivePopup($studio))) {
        if ($handle -ne $studio -and [StudioWindows]::IsWindowVisible($handle)) {
            $dialog = $control::FromHandle($handle)
            if ($dialog.Current.ClassName -eq '#32770') { return $dialog }
        }
    }
    $class = [System.Windows.Automation.PropertyCondition]::new($control::ClassNameProperty, '#32770')
    $dialog = $control::FromHandle($studio).FindFirst($descendants, $class)
    if ($dialog) { return $dialog }
    foreach ($dialog in $control::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $class)) {
        if ($dialog.Current.Name -like "*$Title*") { return $dialog }
    }
}
function Submit-FileDialog($Dialog, [string]$Path) {
    Write-Host 'Studio dialog' $Dialog.Current.Name $Dialog.Current.ClassName
    $edit = [System.Windows.Automation.PropertyCondition]::new(
        $control::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
    $ok = [System.Windows.Automation.AndCondition]::new(
        [System.Windows.Automation.PropertyCondition]::new($control::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button),
        [System.Windows.Automation.PropertyCondition]::new($control::AutomationIdProperty, '1'))
    for ($i = 0; $i -lt 20; $i++) {
        $name = $Dialog.FindAll($descendants, $edit) |
            Where-Object { $_.Current.Name -like 'File name*' -or $_.Current.AutomationId -in '1148','1001' } |
            Select-Object -First 1
        $submit = $Dialog.FindFirst($descendants, $ok)
        if ($name -and $submit) {
            $name.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($Path)
            Start-Sleep -Milliseconds 250
            Invoke-Button $submit
            return
        }
        Start-Sleep -Milliseconds 250
    }
    $Dialog.FindAll($descendants, $all) | Where-Object {
        $_.Current.ControlType.ProgrammaticName -match 'Button|Edit|ComboBox'
    } | ForEach-Object { Write-Host $_.Current.ControlType.ProgrammaticName $_.Current.Name $_.Current.AutomationId }
    throw 'File dialog did not expose the file name and confirmation controls'
}
$open = Wait-StudioControl 'Open OmniFrame project'
$null = Wait-StudioControl 'Enter fullscreen'
$studio = (Get-Process -Id $AppProcessId).MainWindowHandle
Invoke-Button $open
for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    $picker = Find-FileDialog 'Open'
    if ($picker) { break }
}
if (!$picker) { throw 'Missing project file picker' }
Submit-FileDialog $picker $Project
Write-Host 'PASS Windows Open dialog accepted the project'
Start-Sleep -Seconds 4
$button = Wait-StudioControl 'More export formats'
Write-Host 'PASS installed Studio exposed Open Project, desktop fullscreen and export controls'
# A button with aria-haspopup="menu" can expose ExpandCollapse instead
# of Invoke. Ask the installed accessibility provider which is available.
$pattern = $null
if ($button.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$pattern)) {
    $pattern.Expand()
} else {
    Invoke-Button $button
}
$null = Wait-StudioControl 'Save editable project (.omni)'
Write-Host 'PASS Windows UI Automation reached Studio, native fullscreen and the export menu'
$window = $control::FromHandle((Get-Process -Id $AppProcessId).MainWindowHandle)
$menuItem = [System.Windows.Automation.PropertyCondition]::new(
    $control::ControlTypeProperty, [System.Windows.Automation.ControlType]::MenuItem)
$items = $window.FindAll($descendants, $menuItem)
$mp4 = $items | Where-Object { $_.Current.Name -like 'MP4*Fixed frame rate*24 fps*' } | Select-Object -First 1
if (!$mp4) {
    $items | ForEach-Object { Write-Host $_.Current.Name }
    throw 'Missing 24 fps MP4 export for the reopened project'
}
Invoke-Button $mp4
Write-Host 'PASS selected fixed MP4 at the project frame rate'
# Some WebView2 versions prompt for the download destination.
for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    $save = Find-FileDialog 'Save As'
    if ($save) {
        Submit-FileDialog $save (Join-Path $env:USERPROFILE 'Downloads\OmniClock.24fps.mp4')
        break
    }
    if (Test-Path (Join-Path $env:USERPROFILE 'Downloads\OmniClock.24fps.mp4')) { break }
}
