'use strict';
// Windows registry work for the desktop app: file associations, cleanup on uninstall, and finding /
// removing the earlier browser-installed (Chrome / Edge) version. Everything runs as small PowerShell
// scripts, so the same logic serves the app (normal user), its elevated helper and the uninstaller.

const { execFile, spawn, spawnSync } = require('child_process');

const FORMATS = [
  { id: 'step', label: 'STEP', exts: ['.step', '.stp'] },
  { id: 'iges', label: 'IGES', exts: ['.iges', '.igs'] },
  { id: 'brep', label: 'BREP', exts: ['.brep', '.brp'] },
  { id: 'stl', label: 'STL', exts: ['.stl'] },
  { id: '3mf', label: '3MF', exts: ['.3mf'] },
  { id: 'obj', label: 'OBJ', exts: ['.obj'] },
  { id: 'ply', label: 'PLY', exts: ['.ply'] },
  { id: 'gltf', label: 'glTF', exts: ['.gltf', '.glb'] },
  { id: 'fbx', label: 'FBX', exts: ['.fbx'] },
];
const ALL_EXTS = FORMATS.flatMap((f) => f.exts);
const ERROR_CANCELLED = 1223; // the user said "No" in the Windows permission (UAC) window

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const list = (a) => `@(${a.map(q).join(', ')})`;
const encode = (script) => Buffer.from(script, 'utf16le').toString('base64');
const psArgs = (script) => ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encode(script)];

const PRELUDE = String.raw`
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ErrorActionPreference = 'Continue'
$cu = [Microsoft.Win32.Registry]::CurrentUser
$lm = [Microsoft.Win32.Registry]::LocalMachine
$fe = 'Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\'
$allExts = __ALL__
function Get-Val($root, $path, $name) {
  $k = $root.OpenSubKey($path); if (-not $k) { return $null }
  $v = $k.GetValue($name); $k.Close(); return $v
}
function Is-Ours($p) {
  if (-not ($p -is [string])) { return $false }
  return ($p.StartsWith('Simple3DViewer.') -and $p -ne 'Simple3DViewer.Model') -or $p -eq 'Applications\Simple 3D Viewer.exe'
}
function Get-UserChoice($e) {
  $p = Get-Val $cu ($fe + $e + '\UserChoiceLatest\ProgId') 'ProgId'
  if (-not $p) { $p = Get-Val $cu ($fe + $e + '\UserChoiceLatest') 'ProgId' }
  if (-not $p) { $p = Get-Val $cu ($fe + $e + '\UserChoice') 'ProgId' }
  return $p
}
function Remove-UserChoice($e) {
  foreach ($uc in 'UserChoice', 'UserChoiceLatest') { try { $cu.DeleteSubKeyTree($fe + $e + '\' + $uc, $false) } catch {} }
}
function Remove-Default($root, $e) {
  $k = $root.OpenSubKey('Software\Classes\' + $e, $true)
  if ($k) { try { $k.DeleteValue('', $false) } catch {}; $k.Close() }
}
function Notify-Shell {
  Add-Type -Namespace S3V -Name Shell -MemberDefinition '[DllImport("shell32.dll")] public static extern void SHChangeNotify(int e, uint f, System.IntPtr a, System.IntPtr b);'
  [S3V.Shell]::SHChangeNotify(0x08000000, 0, [System.IntPtr]::Zero, [System.IntPtr]::Zero)
}
`.replace('__ALL__', list(ALL_EXTS));

/* ---------- scripts ---------- */

/** Which extensions open with this app right now: { '.step': true, ... } */
function queryScript() {
  return PRELUDE + String.raw`
$r = @{}
foreach ($e in $allExts) {
  $p = Get-UserChoice $e
  if (-not $p) { $p = Get-Val $cu ('Software\Classes\' + $e) '' }
  if (-not $p) { $p = Get-Val $lm ('Software\Classes\' + $e) '' }
  $r[$e] = [bool](Is-Ours $p)
}
$r | ConvertTo-Json -Compress
`;
}

/**
 * Machine-wide registration (needs administrator rights): one ProgId per format, the app's
 * Capabilities (so it is listed in Settings -> Default apps and in "Open with"), and, when `selected`
 * is given, the default handler of each extension (selected ones set, deselected ones released).
 */
function machineScript({ exe, command, selected }) {
  const formats = FORMATS.map((f) => `@{ id = ${q(f.id)}; label = ${q(f.label)}; exts = ${list(f.exts)} }`).join(",\n  ");
  return PRELUDE + String.raw`
$exe = __EXE__
$command = __COMMAND__
$touchDefaults = __TOUCH__
$sel = __SEL__
$icon = $exe + ',0'
$formats = @(
  __FORMATS__
)
$capPath = 'Software\Simple3DViewer\Capabilities'
$cap = $lm.CreateSubKey($capPath)
$cap.SetValue('ApplicationName', 'Simple 3D Viewer')
$cap.SetValue('ApplicationDescription', 'STEP, STL and other 3D files')
$cap.SetValue('ApplicationIcon', $icon)
$fa = $cap.CreateSubKey('FileAssociations')
$k = $lm.CreateSubKey('Software\RegisteredApplications'); $k.SetValue('Simple 3D Viewer', $capPath); $k.Close()

$ak = $lm.CreateSubKey('Software\Classes\Applications\' + (Split-Path $exe -Leaf))
$ak.SetValue('FriendlyAppName', 'Simple 3D Viewer')
$k = $ak.CreateSubKey('DefaultIcon'); $k.SetValue('', $icon); $k.Close()
$k = $ak.CreateSubKey('shell\open\command'); $k.SetValue('', $command); $k.Close()
$st = $ak.CreateSubKey('SupportedTypes')

foreach ($f in $formats) {
  $progId = 'Simple3DViewer.' + $f.id
  $pk = $lm.CreateSubKey('Software\Classes\' + $progId)
  $pk.SetValue('', $f.label + ' 3D model')
  $k = $pk.CreateSubKey('DefaultIcon'); $k.SetValue('', $icon); $k.Close()
  $k = $pk.CreateSubKey('shell\open\command'); $k.SetValue('', $command); $k.Close()
  $pk.Close()
  foreach ($e in $f.exts) {
    $fa.SetValue($e, $progId)
    $st.SetValue($e, '')
    $ek = $lm.CreateSubKey('Software\Classes\' + $e)
    $ow = $ek.CreateSubKey('OpenWithProgids'); $ow.SetValue($progId, [byte[]]@(), 'None'); $ow.Close()
    if ($touchDefaults) {
      if ($sel -contains $e) { $ek.SetValue('', $progId) }
      elseif ([string]$ek.GetValue('') -eq $progId) { try { $ek.DeleteValue('', $false) } catch {} }
    }
    $ek.Close()
  }
}
$fa.Close(); $cap.Close(); $st.Close(); $ak.Close()
Notify-Shell
exit 0
`
    .replace('__EXE__', q(exe))
    .replace('__COMMAND__', q(command))
    .replace('__TOUCH__', selected ? '$true' : '$false')
    .replace('__SEL__', list(selected || []))
    .replace('__FORMATS__', formats);
}

/**
 * The current user's part: the per-user choices that would override the machine-wide default.
 * Selected extensions: drop other apps' per-user choice; deselected: drop ours.
 */
function userScript(selected) {
  return PRELUDE + String.raw`
$sel = __SEL__
foreach ($e in $allExts) {
  $p = Get-UserChoice $e
  $cls = Get-Val $cu ('Software\Classes\' + $e) ''
  if ($sel -contains $e) {
    if ($p -and -not (Is-Ours $p)) { Remove-UserChoice $e }
    if ($cls -and -not (Is-Ours $cls)) { Remove-Default $cu $e }
  } else {
    if (Is-Ours $p) { Remove-UserChoice $e }
    if (Is-Ours $cls) { Remove-Default $cu $e }
  }
  if ($cls -eq 'Simple3DViewer.Model') { Remove-Default $cu $e }
}
# leftover of the old setup file made for the browser version
try { $cu.DeleteSubKeyTree('Software\Classes\Simple3DViewer.Model', $false) } catch {}
Notify-Shell
exit 0
`.replace('__SEL__', list(selected));
}

/** Everything the app ever registered, machine-wide and for the current user (run by the uninstaller). */
function unregisterScript(exe) {
  return userScript([]).replace(/exit 0\s*$/, '') + String.raw`
$progIds = @(__PROGIDS__)
foreach ($root in @($lm, $cu)) {
  foreach ($progId in $progIds) { try { $root.DeleteSubKeyTree('Software\Classes\' + $progId, $false) } catch {} }
  foreach ($e in $allExts) {
    if (Is-Ours (Get-Val $root ('Software\Classes\' + $e) '')) { Remove-Default $root $e }
    $ow = $root.OpenSubKey('Software\Classes\' + $e + '\OpenWithProgids', $true)
    if ($ow) { foreach ($progId in $progIds) { try { $ow.DeleteValue($progId, $false) } catch {} }; $ow.Close() }
  }
  try { $root.DeleteSubKeyTree('Software\Classes\Applications\' + (Split-Path __EXE__ -Leaf), $false) } catch {}
  try { $root.DeleteSubKeyTree('Software\Simple3DViewer', $false) } catch {}
  $k = $root.OpenSubKey('Software\RegisteredApplications', $true)
  if ($k) { try { $k.DeleteValue('Simple 3D Viewer', $false) } catch {}; $k.Close() }
}
Notify-Shell
exit 0
`
    .replace('__PROGIDS__', FORMATS.map((f) => q('Simple3DViewer.' + f.id)).join(', '))
    .replace('__EXE__', q(exe));
}

/** Uninstall entries Chrome / Edge made for the browser-installed version (a PWA). */
function browserAppsScript() {
  return PRELUDE + String.raw`
$out = @()
$k = $cu.OpenSubKey('Software\Microsoft\Windows\CurrentVersion\Uninstall')
if ($k) {
  foreach ($n in $k.GetSubKeyNames()) {
    $s = $k.OpenSubKey($n); if (-not $s) { continue }
    $dn = [string]$s.GetValue('DisplayName'); $us = [string]$s.GetValue('UninstallString'); $s.Close()
    if ($dn -match 'Simple 3D Viewer|3D N.zeget' -and $us -match '--uninstall-app-id') { $out += [pscustomobject]@{ name = $dn; command = $us } }
  }
  $k.Close()
}
ConvertTo-Json -InputObject @($out) -Compress
`;
}

/** Before the browser version goes: release the defaults that point to it (they would dangle). */
function browserCleanupScript() {
  return PRELUDE + String.raw`
$theirs = @('Simple3DViewer.Model')
$classes = $cu.OpenSubKey('Software\Classes')
foreach ($n in $classes.GetSubKeyNames()) {
  if ($n.StartsWith('.')) { continue }
  $an = Get-Val $cu ('Software\Classes\' + $n + '\Application') 'ApplicationName'
  if ($an -match 'Simple 3D Viewer|3D N.zeget' -and -not $n.StartsWith('Simple3DViewer.')) { $theirs += $n }
}
$classes.Close()
foreach ($e in $allExts) {
  if ($theirs -contains (Get-Val $cu ('Software\Classes\' + $e) '')) { Remove-Default $cu $e }
  if ($theirs -contains (Get-UserChoice $e)) { Remove-UserChoice $e }
}
try { $cu.DeleteSubKeyTree('Software\Classes\Simple3DViewer.Model', $false) } catch {}
Notify-Shell
exit 0
`;
}

/**
 * Self-repair, run at every start and after the browser version is gone: for our extensions, drop the
 * current user's default / choice / "Open with" entries that point to a registration that no longer
 * exists (Chrome leaves such entries behind when its app is uninstalled, and they hide our default).
 */
function healScript() {
  return PRELUDE + String.raw`
function Test-ProgId($p) {
  if (-not $p) { return $true }
  return [bool]($cu.OpenSubKey('Software\Classes\' + $p)) -or [bool]($lm.OpenSubKey('Software\Classes\' + $p))
}
$changed = $false
foreach ($e in $allExts) {
  $cls = Get-Val $cu ('Software\Classes\' + $e) ''
  if ($cls -and -not (Test-ProgId $cls)) { Remove-Default $cu $e; $changed = $true }
  $uc = Get-UserChoice $e
  if ($uc -and -not (Test-ProgId $uc)) { Remove-UserChoice $e; $changed = $true }
  $ow = $cu.OpenSubKey('Software\Classes\' + $e + '\OpenWithProgids', $true)
  if ($ow) {
    foreach ($v in $ow.GetValueNames()) { if ($v -and -not (Test-ProgId $v)) { try { $ow.DeleteValue($v, $false); $changed = $true } catch {} } }
    $ow.Close()
  }
}
if ($changed) { Notify-Shell }
exit 0
`;
}

/* ---------- runners ---------- */

function runPs(script) {
  return new Promise((resolve) => {
    execFile('powershell.exe', psArgs(script), { windowsHide: true, maxBuffer: 4 << 20 }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: String(stdout).trim(), stderr: String(stderr).trim() });
    });
  });
}

function runPsSync(script) {
  const r = spawnSync('powershell.exe', psArgs(script), { windowsHide: true, timeout: 60000 });
  return r.status ?? 1;
}

/**
 * Starts `exe args` with administrator rights; Windows shows its permission (UAC) window.
 * Resolves to the helper's exit code, or ERROR_CANCELLED if the user said no.
 */
function runElevated(exe, args) {
  const script = String.raw`
try {
  $p = Start-Process -FilePath __EXE__ -ArgumentList __ARGS__ -Verb RunAs -Wait -PassThru -WindowStyle Hidden
  exit $p.ExitCode
} catch { exit __CANCELLED__ }
`
    .replace('__EXE__', q(exe))
    .replace('__ARGS__', list(args.map((a) => (/\s/.test(a) ? `"${a}"` : a))))
    .replace('__CANCELLED__', String(ERROR_CANCELLED));
  return runPs(script).then((r) => r.code);
}

async function queryAssociations() {
  const r = await runPs(queryScript());
  try { return JSON.parse(r.stdout); } catch { return {}; }
}

async function findBrowserApps() {
  const r = await runPs(browserAppsScript());
  try { return JSON.parse(r.stdout) || []; } catch { return []; }
}

const heal = () => runPs(healScript());

/** Runs Chrome's / Edge's own uninstall command; the browser asks for confirmation itself. */
async function removeBrowserApps(apps) {
  await runPs(browserCleanupScript());
  if (apps.length) watchBrowserRemoval();
  for (const a of apps) {
    if (!/--uninstall-app-id=/.test(String(a.command))) continue;
    // the stored command line already carries its own quoting: let cmd.exe run it as it is
    const child = spawn(String(a.command), { shell: true, detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
  }
}

/** Once the browser has really removed its app (the user confirms in its window), repair what it left. */
let watching = null;
function watchBrowserRemoval() {
  if (watching) return;
  const started = Date.now();
  watching = setInterval(async () => {
    const left = await findBrowserApps();
    if (!left.length || Date.now() - started > 10 * 60 * 1000) {
      clearInterval(watching);
      watching = null;
      await heal();
    }
  }, 4000);
}

module.exports = {
  FORMATS, ALL_EXTS, ERROR_CANCELLED,
  queryScript, machineScript, userScript, unregisterScript, browserAppsScript, browserCleanupScript, healScript,
  runPs, runPsSync, runElevated,
  queryAssociations, findBrowserApps, removeBrowserApps, heal,
};
