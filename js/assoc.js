// "Open these file types with Simple 3D Viewer" dialog (Windows).
// Step 1: pick formats (one tick per format + "all"). Step 2: Windows never lets an app make itself the
// default, so guide the user through Windows Settings, with a copy button for every extension.
// The installed app is already registered for all formats (manifest file_handlers), so it appears there.

import { t, getLang, onLangChange } from './i18n.js';

export const FORMATS = [
  { id: 'step', label: 'STEP', exts: ['.step', '.stp'], color: '#2f6fde' },
  { id: 'iges', label: 'IGES', exts: ['.iges', '.igs'], color: '#0f8b8d' },
  { id: 'brep', label: 'BREP', exts: ['.brep', '.brp'], color: '#7048e8' },
  { id: 'stl', label: 'STL', exts: ['.stl'], color: '#e8590c' },
  { id: '3mf', label: '3MF', exts: ['.3mf'], color: '#1c7ed6' },
  { id: 'obj', label: 'OBJ', exts: ['.obj'], color: '#2b8a3e' },
  { id: 'ply', label: 'PLY', exts: ['.ply'], color: '#c2255c' },
  { id: 'gltf', label: 'glTF', exts: ['.gltf', '.glb'], color: '#5c940d' },
  { id: 'fbx', label: 'FBX', exts: ['.fbx'], color: '#495057' },
];

const KEY_ASKED = 'viewer.assocAsked';
const KEY_SELECTED = 'viewer.assocSelected';
const KEY_DONE = 'viewer.assocDone';

const load = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export const isWindows = () => (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent).toLowerCase().includes('win');
const isInstalledApp = () => matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay)').matches;

/** A small file icon: page with a folded corner and a coloured band carrying the format name. */
export function fileIcon(label, color) {
  const fs = label.length > 3 ? 7.2 : 8.5;
  return `<svg viewBox="0 0 32 38" class="fmt-icon" aria-hidden="true">
    <path d="M4 1.5h16l8.5 8.5v25a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-31.5a2 2 0 0 1 2-2z" fill="#fff" stroke="#b7c0cc" stroke-width="1.3"/>
    <path d="M20 1.5V8a2 2 0 0 0 2 2h6.5" fill="#eef1f5" stroke="#b7c0cc" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M9 13.5l5-2.6 5 2.6v5.6l-5 2.6-5-2.6z" fill="none" stroke="${color}" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M9 13.5l5 2.6 5-2.6M14 16.1v5.6" fill="none" stroke="${color}" stroke-width="1.3" stroke-linejoin="round"/>
    <rect x="0.5" y="24" width="27" height="10.5" rx="2" fill="${color}"/>
    <text x="14" y="31.9" text-anchor="middle" font-family="system-ui,Segoe UI,Roboto,sans-serif" font-weight="700" font-size="${fs}" fill="#fff">${label}</text>
  </svg>`;
}

let dialog = null;
let step = 1;

function selected() { return new Set(load(KEY_SELECTED, FORMATS.map((f) => f.id))); }

function build() {
  dialog = document.createElement('div');
  dialog.className = 'modal hidden';
  dialog.innerHTML = '<div class="modal-card" role="dialog" aria-modal="true"></div>';
  dialog.addEventListener('pointerdown', (e) => { if (e.target === dialog) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !dialog.classList.contains('hidden')) close(); });
  document.body.appendChild(dialog);
  onLangChange(() => { if (!dialog.classList.contains('hidden')) render(); });
}

function render() {
  const card = dialog.querySelector('.modal-card');
  if (step === 1) renderPick(card); else renderGuide(card);
}

function renderPick(card) {
  const sel = selected();
  card.innerHTML = `
    <h2>${t('assocTitle')}</h2>
    <p class="muted">${t('assocIntro')}</p>
    <label class="assoc-all"><input type="checkbox" id="assoc-all"> <span>${t('assocAll')}</span></label>
    <div class="assoc-list">
      ${FORMATS.map((f) => `
        <label class="assoc-row">
          ${fileIcon(f.label, f.color)}
          <span class="assoc-text"><b>${f.label}</b> <span class="exts">${f.exts.join(', ')}</span><br><span class="muted">${t('fmt_' + f.id)}</span></span>
          <input type="checkbox" data-id="${f.id}" ${sel.has(f.id) ? 'checked' : ''}>
        </label>`).join('')}
    </div>
    <div class="modal-actions">
      <button type="button" class="btn" data-act="later">${t('assocLater')}</button>
      <button type="button" class="btn btn-primary" data-act="next">${t('assocNext')}</button>
    </div>`;
  const boxes = [...card.querySelectorAll('input[data-id]')];
  const all = card.querySelector('#assoc-all');
  const next = card.querySelector('[data-act="next"]');
  const sync = () => {
    const n = boxes.filter((b) => b.checked).length;
    all.checked = n === boxes.length;
    all.indeterminate = n > 0 && n < boxes.length;
    next.disabled = n === 0;
    save(KEY_SELECTED, boxes.filter((b) => b.checked).map((b) => b.dataset.id));
  };
  boxes.forEach((b) => b.addEventListener('change', sync));
  all.addEventListener('change', () => { boxes.forEach((b) => { b.checked = all.checked; }); sync(); });
  sync();
  card.querySelector('[data-act="later"]').addEventListener('click', close);
  next.addEventListener('click', () => { step = 2; render(); });
}

/**
 * Windows helper script (a .cmd that runs PowerShell), the same thing an installer such as Bambu Studio's does:
 * finds the ProgId Chrome / Edge registered for the installed app, makes it the default for the chosen
 * extensions (HKCU\Software\Classes\.ext), clears the previous per-user choice and tells Explorer.
 * Only the current user's settings are touched; no administrator rights are needed.
 */
export function buildAssocScript(exts, lang = 'hu') {
  const hu = lang === 'hu';
  const msg = {
    title: hu ? 'Simple 3D Viewer - fajltarsitas beallitasa' : 'Simple 3D Viewer - file association setup',
    searching: hu ? 'A telepitett alkalmazas keresese...' : 'Looking for the installed app...',
    notFound: hu ? 'Nem talalhato a telepitett Simple 3D Viewer. Telepitsd a bongeszobol, inditsd el egyszer, majd futtasd ujra ezt a fajlt.'
      : 'The installed Simple 3D Viewer was not found. Install it from the browser, start it once, then run this file again.',
    found: hu ? 'Megtalalva:' : 'Found:',
    notCleared: hu ? 'a korabbi alapertelmezett nem torolheto' : 'the previous default could not be cleared',
    done: hu ? 'Kesz! Ezek a fajlok mostantol dupla kattintasra a Simple 3D Viewerben nyilnak meg.' : 'Done! These files now open in Simple 3D Viewer on double-click.',
  };
  const q = (x) => `'${String(x).replace(/'/g, "''")}'`;
  const lines = [
    '<# : batch part (Windows runs this as a .cmd file, PowerShell runs the rest)',
    '@echo off',
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "iex ((Get-Content -LiteralPath \'%~f0\' -Encoding UTF8) -join [Environment]::NewLine)"',
    'echo.',
    'pause',
    'exit /b',
    ': end of batch part #>',
    `$exts = @(${exts.map(q).join(', ')})`,
    `Write-Host ${q(msg.title)} -ForegroundColor Cyan`,
    `Write-Host ${q(msg.searching)}`,
    '$cu = [Microsoft.Win32.Registry]::CurrentUser',
    "$classes = $cu.OpenSubKey('Software\\Classes')",
    '$found = @()',
    'foreach ($n in $classes.GetSubKeyNames()) {',
    "  if ($n.StartsWith('.') -or -not $n.Contains('.')) { continue }",
    '  $k = $classes.OpenSubKey($n + \'\\Application\')',
    '  if ($k) {',
    "    $an = [string]$k.GetValue('ApplicationName'); $k.Close()",
    "    if ($an -match 'Simple 3D Viewer|3D N.zeget') { $found += $n }",
    '  }',
    '}',
    `if (-not $found) { Write-Host ${q(msg.notFound)} -ForegroundColor Yellow; return }`,
    `Write-Host (${q(msg.found)} + ' ' + ($found -join ', '))`,
    "$dry = $env:S3V_DRYRUN -eq '1'",
    'foreach ($e in $exts) {',
    '  # prefer the registration the browser itself listed for this extension',
    '  $progId = $found[0]',
    "  $lk = $cu.OpenSubKey('Software\\Classes\\' + $e + '\\OpenWithProgids')",
    '  if ($lk) { foreach ($v in $lk.GetValueNames()) { if ($found -contains $v) { $progId = $v } }; $lk.Close() }',
    '  if ($dry) { Write-Host "  [dry run] $e -> $progId"; continue }',
    "  $ck = $cu.CreateSubKey('Software\\Classes\\' + $e)",
    "  $ck.SetValue('', $progId)",
    "  $ow = $ck.CreateSubKey('OpenWithProgids'); $ow.SetValue($progId, [byte[]]@(), 'None'); $ow.Close(); $ck.Close()",
    "  foreach ($uc in 'UserChoice', 'UserChoiceLatest') {",
    "    $path = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\' + $e + '\\' + $uc",
    `    try { $cu.DeleteSubKeyTree($path, $false) } catch { Write-Host ("  " + $e + ": " + ${q(msg.notCleared)}) -ForegroundColor Yellow }`,
    '  }',
    '  Write-Host "  OK  $e" -ForegroundColor Green',
    '}',
    "Add-Type -Namespace S3V -Name Shell -MemberDefinition '[DllImport(\"shell32.dll\")] public static extern void SHChangeNotify(int e, uint f, System.IntPtr a, System.IntPtr b);'",
    '[S3V.Shell]::SHChangeNotify(0x08000000, 0, [System.IntPtr]::Zero, [System.IntPtr]::Zero)',
    `if (-not $dry) { Write-Host ${q(msg.done)} -ForegroundColor Green }`,
  ];
  return lines.join('\r\n') + '\r\n';
}

function downloadScript(exts) {
  const blob = new Blob([buildAssocScript(exts, getLang())], { type: 'application/octet-stream' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'Simple-3D-Viewer-fajltarsitas.cmd';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function renderGuide(card) {
  const sel = selected();
  const done = new Set(load(KEY_DONE, []));
  const exts = FORMATS.filter((f) => sel.has(f.id)).flatMap((f) => f.exts.map((e) => ({ e, f })));
  card.innerHTML = `
    <h2>${t('assocStep2Title')}</h2>
    <div class="assoc-chips">${FORMATS.filter((f) => sel.has(f.id)).map((f) => `<span class="chip">${fileIcon(f.label, f.color)}${f.label}</span>`).join('')}</div>
    <div class="assoc-auto">
      <p>${t('assocAutoIntro')}</p>
      <button type="button" class="btn btn-primary" data-act="download">${t('assocAutoBtn')}</button>
      <ol class="assoc-how">
        <li>${t('assocAuto1')}</li>
        <li>${t('assocAuto2')}</li>
        <li>${t('assocAuto3')}</li>
      </ol>
      <p class="muted small">${t('assocAutoNote')}</p>
    </div>
    <details class="assoc-manual">
      <summary>${t('assocManual')}</summary>
      <p class="muted">${t('assocWhy')}</p>
      <ol class="assoc-how">
        <li>${t('assocHow1')}</li>
        <li>${t('assocHow2')}</li>
        <li>${t('assocHow3')}</li>
      </ol>
      <a class="btn assoc-settings" href="ms-settings:defaultapps">${t('assocOpenSettings')}</a>
      <div class="assoc-list">
        ${exts.map(({ e, f }) => `
          <div class="assoc-row ${done.has(e) ? 'done' : ''}" data-ext="${e}">
            ${fileIcon(f.label, f.color)}
            <code class="ext">${e}</code>
            <button type="button" class="btn small" data-act="copy">${t('assocCopy')}</button>
            <label class="done-tick"><input type="checkbox" ${done.has(e) ? 'checked' : ''}> ${t('assocDone')}</label>
          </div>`).join('')}
      </div>
      <p class="muted small">${t('assocAlt')}</p>
    </details>
    <div class="modal-actions">
      <button type="button" class="btn" data-act="back">${t('assocBack')}</button>
      <button type="button" class="btn btn-primary" data-act="close">${t('assocClose')}</button>
    </div>`;
  card.querySelector('[data-act="download"]').addEventListener('click', () => downloadScript(exts.map((x) => x.e)));
  card.querySelectorAll('.assoc-row').forEach((row) => {
    const ext = row.dataset.ext;
    const copyBtn = row.querySelector('[data-act="copy"]');
    copyBtn.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(ext); } catch { /* clipboard blocked: the user can still type it */ }
      copyBtn.textContent = t('assocCopied');
      setTimeout(() => { copyBtn.textContent = t('assocCopy'); }, 1500);
    });
    row.querySelector('.done-tick input').addEventListener('change', (ev) => {
      const d = new Set(load(KEY_DONE, []));
      if (ev.target.checked) d.add(ext); else d.delete(ext);
      save(KEY_DONE, [...d]);
      row.classList.toggle('done', ev.target.checked);
    });
  });
  card.querySelector('[data-act="back"]').addEventListener('click', () => { step = 1; render(); });
  card.querySelector('[data-act="close"]').addEventListener('click', close);
}

export function openAssocDialog() {
  if (!dialog) build();
  step = 1;
  render();
  dialog.classList.remove('hidden');
  localStorage.setItem(KEY_ASKED, '1');
}

function close() { dialog?.classList.add('hidden'); }

/** Ask once, on the first start of the installed app on Windows. */
export function maybeAskOnFirstRun() {
  if (!isWindows() || !isInstalledApp() || localStorage.getItem(KEY_ASKED)) return;
  setTimeout(openAssocDialog, 600);
}
