// Desktop app (Windows installer) only: files opened by double-click, the app menu, updates,
// uninstalling from inside the app and removing the earlier browser-installed version.

import { t, onLangChange } from './i18n.js';
import { openAssocDialog, SHIELD } from './assoc.js';

const $ = (id) => document.getElementById(id);

export function initDesktop({ openFile, toast, toggleMenu, closeMenus }) {
  const d = window.desktop;
  document.documentElement.classList.add('is-desktop');
  for (const id of ['btn-install', 'btn-desktop', 'btn-assoc']) $(id)?.classList.add('hidden');

  /* ---- files opened with the app (double-click, "Open with", drag onto the icon) ---- */
  const openPath = async (p) => {
    try {
      const { name, data } = await d.readFile(p);
      await openFile(new File([data], name));
    } catch (err) {
      console.error(err);
      toast(String(err?.message || err));
    }
  };
  d.onOpenFile(openPath);
  d.ready().then((paths) => { if (paths.length) openPath(paths[paths.length - 1]); });

  /* ---- app menu ---- */
  const btn = $('btn-app');
  const menu = $('app-menu');
  const removeBrowserItem = menu.querySelector('[data-act="remove-browser"]');
  let version = '';
  btn.classList.remove('hidden');
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMenu(menu, e.currentTarget);
    // shown only while the browser version is still installed
    d.findBrowserApps().then((apps) => removeBrowserItem.classList.toggle('hidden', !apps.length)).catch(() => {});
  });
  menu.addEventListener('click', (e) => {
    e.stopPropagation();
    const item = e.target.closest('[data-act]');
    if (!item) return;
    closeMenus();
    if (item.dataset.act === 'assoc') openAssocDialog();
    if (item.dataset.act === 'update') manualCheck();
    if (item.dataset.act === 'remove-browser') d.removeBrowserApps().then(() => toast(t('browserAppRemoving'), 'info'));
    if (item.dataset.act === 'uninstall') openUninstallDialog();
  });
  const renderVersion = () => { $('app-version').textContent = version ? t('menuVersion', { v: version }) : ''; };
  d.info().then((i) => { version = i.version; renderVersion(); });
  onLangChange(renderVersion);

  /* ---- updates: the user decides when to download and install ---- */
  const banner = $('update-banner');
  let upd = null;      // last state from the app
  let manual = false;  // the user asked: also report "no update" and errors
  const renderBanner = () => {
    banner.classList.toggle('hidden', !upd || !['available', 'progress', 'downloaded'].includes(upd.state));
    if (!upd) return;
    if (upd.state === 'available') banner.textContent = t('updAvailable', { v: upd.version });
    if (upd.state === 'progress') banner.textContent = t('updDownloading', { p: upd.percent });
    if (upd.state === 'downloaded') banner.innerHTML = `${SHIELD}${t('updDownloaded')}`;
    banner.disabled = upd.state === 'progress';
  };
  banner.addEventListener('click', () => {
    if (upd?.state === 'available') { upd = { state: 'progress', percent: 0 }; renderBanner(); d.downloadUpdate(); }
    else if (upd?.state === 'downloaded') d.installUpdate();
  });
  d.onUpdate((s) => {
    if (s.state === 'none') { if (manual) toast(t('updNone', { v: version }), 'info'); manual = false; return; }
    if (s.state === 'error') {
      if (manual || upd?.state === 'progress') toast(t('updError', { msg: s.message }));
      manual = false;
      if (upd?.state === 'progress') upd = null;
      renderBanner();
      return;
    }
    manual = false;
    upd = s;
    renderBanner();
  });
  onLangChange(renderBanner);
  async function manualCheck() {
    manual = true;
    toast(t('updChecking'), 'info');
    if (!(await d.checkUpdate())) { manual = false; toast(t('updNone', { v: version }), 'info'); }
  }

  /* ---- uninstall from inside the app ---- */
  let modal = null;
  async function openUninstallDialog() {
    const apps = await d.findBrowserApps().catch(() => []);
    modal?.remove();
    modal = document.createElement('div');
    modal.className = 'modal';
    modal.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <h2>${t('uninstallTitle')}</h2>
        <p class="muted">${t('uninstallText')}</p>
        ${apps.length ? `<label class="assoc-all"><input type="checkbox" id="uninstall-browser" checked> <span>${t('uninstallBrowser')}</span></label>` : ''}
        <p class="assoc-status warn hidden" id="uninstall-error"></p>
        <div class="modal-actions">
          <button type="button" class="btn" data-act="cancel">${t('uninstallCancel')}</button>
          <button type="button" class="btn btn-danger" data-act="go">${SHIELD}${t('uninstallBtn')}</button>
        </div>
      </div>`;
    document.body.append(modal);
    const closeModal = () => { modal?.remove(); modal = null; };
    modal.addEventListener('pointerdown', (e) => { if (e.target === modal) closeModal(); });
    modal.querySelector('[data-act="cancel"]').addEventListener('click', closeModal);
    const go = modal.querySelector('[data-act="go"]');
    go.addEventListener('click', async () => {
      go.disabled = true;
      const res = await d.uninstall(!!modal.querySelector('#uninstall-browser')?.checked);
      if (!res.ok && modal) {
        const el = modal.querySelector('#uninstall-error');
        el.textContent = t('uninstallFailed', { msg: res.error });
        el.classList.remove('hidden');
        go.disabled = false;
      }
    });
  }
}
