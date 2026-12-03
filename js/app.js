/**
 * app.js — start-up
 * 1. Check LocalStorage works
 * 2. Load demo data on the very first visit
 * 3. Wire up the shell (theme, quick order, keyboard shortcut, cross-tab sync)
 * 4. Start alerts and the router
 */
(() => {
  function hideBootLoader() {
    const boot = document.getElementById('boot');
    boot.classList.add('is-hidden');
    setTimeout(() => boot.remove(), 300);
  }

  function showStorageError() {
    document.getElementById('view').innerHTML = UI.emptyState({
      iconName: 'database',
      title: 'Browser storage is turned off',
      text: 'StockFlow saves everything in LocalStorage. Allow site data for this page (or leave private browsing) and reload.',
    });
  }

  function bindShell() {
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => btn.addEventListener('click', Theme.toggle));

    document.querySelector('[data-action="quick-order"]').addEventListener('click', () => OrdersModule.openCreate());

    // Press "/" to jump to the search box of the current page.
    document.addEventListener('keydown', (e) => {
      if (e.key !== '/' || Modal.isOpen()) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if (['input', 'textarea', 'select'].includes(tag)) return;
      const search = document.querySelector('#view [data-search]');
      if (search) {
        e.preventDefault();
        search.focus();
      }
    });

    // Another tab changed our data → refresh this tab too.
    window.addEventListener('storage', (e) => {
      if (e.key && e.key.startsWith(AppStorage.PREFIX)) {
        window.dispatchEvent(new CustomEvent('stockflow:change', { detail: { key: e.key, external: true } }));
      }
    });
  }

  function start() {
    Theme.init();

    if (!AppStorage.isAvailable()) {
      showStorageError();
      hideBootLoader();
      return;
    }

    try {
      if (!AppStorage.getMeta().seeded) SeedData.load();
    } catch (error) {
      console.error('Could not load demo data', error);
    }

    bindShell();
    Alerts.init();
    Router.init();
    setTimeout(hideBootLoader, 250);
  }

  document.addEventListener('DOMContentLoaded', start);
})();
