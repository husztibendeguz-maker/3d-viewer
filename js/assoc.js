// "Open these file types with Simple 3D Viewer" dialog (Windows).
// Desktop app: tick the formats, Apply -> Windows asks for permission (UAC) -> done. The ticks show the
//   current state, so unticking a format and applying gives it back to its previous app.
// Web version: Windows only lets an installed program do this, so offer the desktop app (and, for the
//   browser-installed version, a manual Windows Settings guide).

import { t, onLangChange } from './i18n.js';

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

/** The Windows installer of the newest release. */
export const DESKTOP_URL = 'https://github.com/husztibendeguz-maker/3d-viewer/releases/latest/download/Simple-3D-Viewer-Setup.exe';

const desktop = window.desktop || null;

const KEY_ASKED = 'viewer.assocAsked';
const KEY_SELECTED = 'viewer.assocSelected';
const KEY_DONE = 'viewer.assocDone';

const load = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export const isWindows = () => (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent).toLowerCase().includes('win');
export const isInstalledApp = () => matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay)').matches;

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

// Windows' "administrator permission" shield, shown on buttons that bring up the UAC window
export const SHIELD = '<svg class="shield" viewBox="0 0 16 18" aria-hidden="true"><path d="M8 1 14.5 3.5v5c0 4-2.8 6.9-6.5 8.5C4.3 15.4 1.5 12.5 1.5 8.5v-5z" fill="#ffd43b" stroke="#a07800" stroke-width="1"/><path d="M8 1v16C4.3 15.4 1.5 12.5 1.5 8.5v-5z" fill="#3b82f6"/></svg>';

let dialog = null;
let step = 1;
let desktopState = null;   // { '.step': true, ... } as Windows has it now (desktop app)
let browserApps = [];      // the earlier browser-installed version, if still there
let status = null;         // { kind: 'ok' | 'warn' | 'busy', text }

function selected() {
  if (desktopState && Object.values(desktopState).some(Boolean)) {
    return new Set(FORMATS.filter((f) => f.exts.some((e) => desktopState[e])).map((f) => f.id));
  }
  return new Set(load(KEY_SELECTED, FORMATS.map((f) => f.id)));
}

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
  if (desktop && !desktopState) {
    card.innerHTML = `<h2>${t('assocTitle')}</h2><p class="muted">${t('assocLoading')}</p>`;
    return;
  }
  if (step === 1) renderPick(card); else renderGuide(card);
}

function renderPick(card) {
  const sel = selected();
  const busy = status?.kind === 'busy';
  card.innerHTML = `
    <h2>${t('assocTitle')}</h2>
    <p class="muted">${t('assocIntro')}</p>
    ${desktop && browserApps.length ? `
      <div class="assoc-note">
        <span>${t('browserAppFound')}</span>
        <button type="button" class="btn small" data-act="remove-browser">${t('browserAppRemove')}</button>
      </div>` : ''}
    <label class="assoc-all"><input type="checkbox" id="assoc-all"> <span>${t('assocAll')}</span></label>
    <div class="assoc-list">
      ${FORMATS.map((f) => `
        <label class="assoc-row">
          ${fileIcon(f.label, f.color)}
          <span class="assoc-text"><b>${f.label}</b> <span class="exts">${f.exts.join(', ')}</span><br><span class="muted">${t('fmt_' + f.id)}</span></span>
          <input type="checkbox" data-id="${f.id}" ${sel.has(f.id) ? 'checked' : ''}>
        </label>`).join('')}
    </div>
    ${desktop ? `<p class="muted small">${t('assocAdminNote')}</p>` : ''}
    ${status ? `<p class="assoc-status ${status.kind}">${status.text}</p>` : ''}
    <div class="modal-actions">
      <button type="button" class="btn" data-act="later">${status?.kind === 'ok' ? t('assocClose') : t('assocLater')}</button>
      ${desktop
        ? `<button type="button" class="btn btn-primary" data-act="apply" ${busy ? 'disabled' : ''}>${SHIELD}${t('assocApply')}</button>`
        : `<button type="button" class="btn btn-primary" data-act="next">${t('assocNext')}</button>`}
    </div>`;
  const boxes = [...card.querySelectorAll('input[data-id]')];
  const all = card.querySelector('#assoc-all');
  const primary = card.querySelector('[data-act="apply"], [data-act="next"]');
  const sync = () => {
    const n = boxes.filter((b) => b.checked).length;
    all.checked = n === boxes.length;
    all.indeterminate = n > 0 && n < boxes.length;
    // the web version needs at least one format; the desktop app may also release them all
    if (!desktop) primary.disabled = n === 0;
    save(KEY_SELECTED, boxes.filter((b) => b.checked).map((b) => b.dataset.id));
  };
  boxes.forEach((b) => b.addEventListener('change', sync));
  all.addEventListener('change', () => { boxes.forEach((b) => { b.checked = all.checked; }); sync(); });
  sync();
  card.querySelector('[data-act="later"]').addEventListener('click', close);
  if (!desktop) {
    primary.addEventListener('click', () => { step = 2; render(); });
    return;
  }
  primary.addEventListener('click', () => apply(boxes.filter((b) => b.checked).map((b) => b.dataset.id)));
  card.querySelector('[data-act="remove-browser"]')?.addEventListener('click', async () => {
    browserApps = [];
    status = { kind: 'busy', text: t('browserAppRemoving') };
    render();
    await desktop.removeBrowserApps();
    status = { kind: 'ok', text: t('browserAppRemoving') };
    if (!dialog.classList.contains('hidden')) render();
  });
}

async function apply(ids) {
  const exts = FORMATS.filter((f) => ids.includes(f.id)).flatMap((f) => f.exts);
  status = { kind: 'busy', text: t('assocApplying') };
  render();
  let res;
  try { res = await desktop.setAssoc(exts); } catch (err) { res = { ok: false, error: err?.message || String(err) }; }
  if (res.ok) {
    desktopState = res.state || desktopState;
    status = { kind: 'ok', text: t('assocApplied') };
  } else if (res.cancelled) {
    status = { kind: 'warn', text: t('assocCancelled') };
  } else {
    status = { kind: 'warn', text: t('assocFailed', { msg: res.error || '?' }) };
  }
  if (!dialog.classList.contains('hidden')) render();
}

function renderGuide(card) {
  const sel = selected();
  const done = new Set(load(KEY_DONE, []));
  const exts = FORMATS.filter((f) => sel.has(f.id)).flatMap((f) => f.exts.map((e) => ({ e, f })));
  card.innerHTML = `
    <h2>${t('assocStep2Title')}</h2>
    <div class="assoc-chips">${FORMATS.filter((f) => sel.has(f.id)).map((f) => `<span class="chip">${fileIcon(f.label, f.color)}${f.label}</span>`).join('')}</div>
    <div class="assoc-auto">
      <p>${t('assocDesktopIntro')}</p>
      <a class="btn btn-primary" href="${DESKTOP_URL}">${t('assocDesktopBtn')}</a>
      <ol class="assoc-how">
        <li>${t('assocDesk1')}</li>
        <li>${t('assocDesk2')}</li>
        <li>${t('assocDesk3')}</li>
      </ol>
    </div>
    ${isInstalledApp() ? `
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
    </details>` : ''}
    <div class="modal-actions">
      <button type="button" class="btn" data-act="back">${t('assocBack')}</button>
      <button type="button" class="btn btn-primary" data-act="close">${t('assocClose')}</button>
    </div>`;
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

export async function openAssocDialog() {
  if (!dialog) build();
  step = 1;
  status = null;
  if (desktop) desktopState = null;
  render();
  dialog.classList.remove('hidden');
  localStorage.setItem(KEY_ASKED, '1');
  if (desktop) {
    const [state, apps] = await Promise.all([desktop.getAssoc().catch(() => ({})), desktop.findBrowserApps().catch(() => [])]);
    desktopState = state || {};
    browserApps = apps || [];
    if (!dialog.classList.contains('hidden')) render();
  }
}

function close() { dialog?.classList.add('hidden'); }

/** Ask once: on the first start of the desktop app, or of the browser-installed app on Windows. */
export function maybeAskOnFirstRun() {
  if (localStorage.getItem(KEY_ASKED)) return;
  if (desktop || (isWindows() && isInstalledApp())) setTimeout(openAssocDialog, 600);
}
