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
    [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr dialog, int id);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern IntPtr FindWindowEx(IntPtr parent, IntPtr previous, string cls, string name);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern IntPtr SendMessage(IntPtr window, uint msg, IntPtr wp, string lp);
    [DllImport("user32.dll")]
    static extern bool PostMessage(IntPtr window, uint msg, IntPtr wp, IntPtr lp);

    // The system picker uses classic Win32 controls below its UIA file list.
    public static bool Submit(IntPtr picker, string path) {
        IntPtr file = GetDlgItem(picker, 1148); // cmb13, file name
        IntPtr ok = GetDlgItem(picker, 1);
        if (file == IntPtr.Zero || ok == IntPtr.Zero) return false;
        IntPtr combo = FindWindowEx(file, IntPtr.Zero, "ComboBox", null);
        if (combo != IntPtr.Zero) file = combo;
        IntPtr edit = FindWindowEx(file, IntPtr.Zero, "Edit", null);
        if (edit != IntPtr.Zero) file = edit;
        if (SendMessage(file, 0x000C, IntPtr.Zero, path) == IntPtr.Zero) return false; // WM_SETTEXT
        return PostMessage(picker, 0x0111, new IntPtr(1), ok); // WM_COMMAND, IDOK
    }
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
    $handle = [IntPtr]$Dialog.Current.NativeWindowHandle
    for ($i = 0; $i -lt 10; $i++) {
        Start-Sleep -Milliseconds 250
        if ([StudioWindows]::Submit($handle, $Path)) {
            Write-Host 'Sent the file name to the native picker'
            for ($wait = 0; $wait -lt 20; $wait++) {
                Start-Sleep -Milliseconds 200
                if (![StudioWindows]::IsWindowVisible($handle)) { return }
            }
            break
        }
    }
    $edit = [System.Windows.Automation.PropertyCondition]::new(
        $control::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
    $ok = [System.Windows.Automation.AndCondition]::new(
        [System.Windows.Automation.PropertyCondition]::new($control::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button),
        [System.Windows.Automation.PropertyCondition]::new($control::AutomationIdProperty, '1'))
    for ($i = 0; $i -lt 5; $i++) {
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
    # Alt+N targets the file name on the English runner.
    Write-Host 'Trying file name keyboard shortcut'
    $Dialog.SetFocus()
    [System.Windows.Forms.SendKeys]::SendWait('%n')
    [System.Windows.Forms.SendKeys]::SendWait('^a')
    [System.Windows.Forms.SendKeys]::SendWait($Path)
    [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
    Start-Sleep -Seconds 2
    if ([StudioWindows]::IsWindowVisible($handle)) { throw 'File picker did not accept the path' }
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
$mp4 = $items | Where-Object { $_.Current.Name -like 'MP4*Fixed frame rate*' } | Select-Object -First 1
if (!$mp4) {
    $window.FindAll($descendants, $all) | Where-Object {
        $_.Current.Name -match 'export|fixed|mp4|project|failed|open'
    } | ForEach-Object { Write-Host $_.Current.ControlType.ProgrammaticName $_.Current.Name }
    throw 'Missing 24 fps MP4 export for the reopened project'
}
Write-Host 'Export' $mp4.Current.Name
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
