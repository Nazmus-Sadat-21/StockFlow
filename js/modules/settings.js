/**
 * settings.js — Settings page
 * Theme, default low-stock threshold, JSON backup / restore,
 * reset to demo data and erase everything (each with confirmation).
 */
const SettingsModule = (() => {
  const BACKUP_VERSION = 1;
  let root = null;

  function render(container) {
    root = container;
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    refresh();
  }

  function refresh() {
    if (!root || !root.isConnected) return;
    const settings = AppStorage.getSettings();
    const kb = (AppStorage.usageBytes() / 1024).toFixed(1);
    const theme = Theme.current();

    root.innerHTML = `
      ${UI.pageHead({ title: 'Settings', subtitle: 'Appearance, defaults and your data.' })}
      <div class="settings">
        <section class="panel">
          <div class="panel__head"><h2>Appearance</h2></div>
          <div class="setting-row">
            <div class="setting-row__text">
              <h3>Theme</h3>
              <p>Dark mode is easier on the eyes in a dim stockroom.</p>
            </div>
            <div class="segmented" role="radiogroup" aria-label="Theme" style="min-width:220px">
              <input type="radio" name="theme" id="theme-light" value="light" ${theme === 'light' ? 'checked' : ''}>
              <label for="theme-light">${UI.icon('sun', 'icon--sm')}Light</label>
              <input type="radio" name="theme" id="theme-dark" value="dark" ${theme === 'dark' ? 'checked' : ''}>
              <label for="theme-dark">${UI.icon('moon', 'icon--sm')}Dark</label>
            </div>
          </div>
        </section>

        <section class="panel">
          <div class="panel__head"><h2>Inventory defaults</h2></div>
          <form class="setting-row" data-defaults novalidate>
            <div class="setting-row__text">
              <h3>Default low-stock threshold</h3>
              <p>Pre-filled when you add a product or import a CSV without a threshold column.</p>
            </div>
            <div class="setting-row__control">
              <label class="field">
                <span class="visually-hidden">Default threshold</span>
                <input class="input threshold-input" name="defaultThreshold" type="number" min="0" step="1" value="${settings.defaultThreshold}">
              </label>
              <button class="btn" type="submit">Save</button>
            </div>
          </form>
        </section>

        <section class="panel">
          <div class="panel__head">
            <h2>Backup</h2>
            <span class="text-muted text-small">Using about ${kb} KB of browser storage</span>
          </div>
          <div class="setting-row">
            <div class="setting-row__text">
              <h3>Export a backup</h3>
              <p>Downloads products, orders, stock history and the activity log as one JSON file.</p>
            </div>
            <div class="setting-row__control">
              <button class="btn" type="button" data-action="backup">${UI.icon('download')}Download backup</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-row__text">
              <h3>Restore from a backup</h3>
              <p>Replaces everything in this browser with the contents of a StockFlow backup file.</p>
            </div>
            <div class="setting-row__control">
              <label class="btn">${UI.icon('upload')}Choose backup file<input type="file" accept=".json,application/json" class="visually-hidden" data-restore></label>
            </div>
          </div>
        </section>

        <section class="panel">
          <div class="panel__head"><h2>Start over</h2></div>
          <div class="setting-row">
            <div class="setting-row__text">
              <h3>Reset to demo data</h3>
              <p>Replaces your data with the sample stockroom: 14 products and 12 orders.</p>
            </div>
            <div class="setting-row__control">
              <button class="btn" type="button" data-action="reset">${UI.icon('refresh')}Reset demo data</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-row__text">
              <h3>Erase everything</h3>
              <p>Deletes all products, orders, history and the log, so you can start with an empty stockroom.</p>
            </div>
            <div class="setting-row__control">
              <button class="btn btn--ghost btn--danger-text" type="button" data-action="erase">${UI.icon('trash')}Erase all data</button>
            </div>
          </div>
        </section>
      </div>`;

    root.querySelector('[data-defaults]').addEventListener('submit', saveDefaults);
  }

  function saveDefaults(e) {
    e.preventDefault();
    const value = Utils.toNumber(e.target.defaultThreshold.value);
    if (!Number.isInteger(value) || value < 0) {
      Toast.error('The default threshold must be a whole number, 0 or more.');
      return;
    }
    AppStorage.saveSettings({ defaultThreshold: value });
    Toast.success(`New products will start with a low-stock threshold of ${value}.`);
  }

  function onChange(e) {
    if (e.target.name === 'theme') Theme.set(e.target.value);
    if (e.target.matches('[data-restore]')) {
      restoreBackup(e.target.files[0]);
      e.target.value = ''; // allow choosing the same file again
    }
  }

  async function onClick(e) {
    const button = e.target.closest('[data-action]');
    if (!button) return;
    const { action } = button.dataset;

    if (action === 'backup') downloadBackup();

    if (action === 'reset') {
      const ok = await Modal.confirm({
        title: 'Reset to demo data?',
        message: 'All current products, orders, stock history and activity will be replaced with the sample data. Download a backup first if you want to keep them.',
        confirmLabel: 'Reset data',
      });
      if (!ok) return;
      AppStorage.clearAll();
      SeedData.load();
      Toast.success('Demo data loaded.');
    }

    if (action === 'erase') {
      const ok = await Modal.confirm({
        title: 'Erase all data?',
        message: 'Every product, order, stock movement and log entry in this browser will be deleted. This can\'t be undone.',
        confirmLabel: 'Erase everything',
      });
      if (!ok) return;
      AppStorage.clearAll();
      AppStorage.saveMeta({ seeded: true, orderSeq: 1000 }); // stay empty on reload
      ActivityService.log(ActivityService.TYPES.SYSTEM, 'erased', 'Erased all data and started an empty stockroom.');
      Toast.success('All data erased.');
    }
  }

  function downloadBackup() {
    const { KEYS } = AppStorage;
    const backup = {
      app: 'stockflow',
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      data: {
        products: AppStorage.read(KEYS.PRODUCTS, []),
        orders: AppStorage.read(KEYS.ORDERS, []),
        movements: AppStorage.read(KEYS.MOVEMENTS, []),
        activity: AppStorage.read(KEYS.ACTIVITY, []),
        settings: AppStorage.getSettings(),
        meta: AppStorage.getMeta(),
      },
    };
    Utils.downloadFile(`stockflow-backup-${Utils.todayStamp()}.json`, JSON.stringify(backup, null, 2), 'application/json');
    Toast.success('Backup downloaded.');
  }

  async function restoreBackup(file) {
    if (!file) return;
    let backup;
    try {
      backup = JSON.parse(await Utils.readFileAsText(file));
    } catch {
      Toast.error(`“${file.name}” isn't valid JSON.`);
      return;
    }

    const data = backup && backup.data;
    const looksValid = backup && backup.app === 'stockflow' && data
      && ['products', 'orders', 'movements', 'activity'].every((k) => Array.isArray(data[k]));
    if (!looksValid) {
      Toast.error('This file is not a StockFlow backup.');
      return;
    }

    const ok = await Modal.confirm({
      title: 'Restore this backup?',
      message: `Your current data will be replaced with ${Utils.pluralize(data.products.length, 'product')} and ${Utils.pluralize(data.orders.length, 'order')} from ${Utils.formatDateTime(backup.exportedAt)}.`,
      confirmLabel: 'Replace my data',
    });
    if (!ok) return;

    const { KEYS } = AppStorage;
    AppStorage.write(KEYS.PRODUCTS, data.products);
    AppStorage.write(KEYS.ORDERS, data.orders);
    AppStorage.write(KEYS.MOVEMENTS, data.movements);
    AppStorage.write(KEYS.ACTIVITY, data.activity);
    AppStorage.write(KEYS.SETTINGS, data.settings || {});
    AppStorage.write(KEYS.META, { seeded: true, orderSeq: 1000, ...(data.meta || {}) });
    ActivityService.log(ActivityService.TYPES.SYSTEM, 'restored', `Restored a backup from ${Utils.formatDateTime(backup.exportedAt)}.`);
    Toast.success('Backup restored.');
  }

  return { render, refresh };
})();
