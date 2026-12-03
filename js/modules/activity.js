/**
 * activity.js — Activity log page
 * Timeline of everything that changed, grouped by day, with type filter,
 * search, CSV export and "clear log" (with confirmation).
 */
const ActivityModule = (() => {
  const esc = Utils.escapeHtml;
  const PAGE_SIZE = 60;
  const ICONS = { product: 'box', inventory: 'layers', order: 'receipt', system: 'settings' };

  const state = { search: '', type: 'all', limit: PAGE_SIZE };
  let root = null;

  function render(container) {
    root = container;
    root.innerHTML = `
      ${UI.pageHead({
        title: 'Activity log',
        subtitle: 'Every product, stock and order change, newest first.',
        actions: `
          <button class="btn" type="button" data-action="export">${UI.icon('download')}Export CSV</button>
          <button class="btn btn--ghost btn--danger-text" type="button" data-action="clear">${UI.icon('trash')}Clear log</button>`,
      })}
      <section class="panel">
        <div class="chips" role="group" aria-label="Filter by area" data-chips></div>
        <div class="toolbar">
          <label class="search">
            ${UI.icon('search')}
            <span class="visually-hidden">Search activity</span>
            <input class="input" type="search" data-search name="search" placeholder="Search descriptions, e.g. ORD-1004 or a product name" value="${esc(state.search)}" autocomplete="off">
          </label>
          <span class="toolbar__count" data-count></span>
        </div>
        <div data-list></div>
      </section>`;

    const onSearch = Utils.debounce((value) => {
      state.search = value;
      state.limit = PAGE_SIZE;
      renderList();
    }, 150);

    root.addEventListener('input', (e) => {
      if (e.target.name === 'search') onSearch(e.target.value);
    });

    root.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-type]');
      if (chip) {
        state.type = chip.dataset.type;
        state.limit = PAGE_SIZE;
        refresh();
        return;
      }
      const button = e.target.closest('[data-action]');
      if (!button) return;
      if (button.dataset.action === 'export') exportCsv();
      if (button.dataset.action === 'clear') confirmClear();
      if (button.dataset.action === 'more') {
        state.limit += PAGE_SIZE;
        renderList();
      }
    });

    refresh();
  }

  function refresh() {
    if (!root || !root.isConnected) return;
    renderChips();
    renderList();
  }

  function renderChips() {
    const counts = ActivityService.countByType();
    const chips = [{ value: 'all', label: 'Everything' }].concat(
      Object.entries(ActivityService.TYPE_LABELS).map(([value, label]) => ({ value, label }))
    );
    root.querySelector('[data-chips]').innerHTML = chips.map(({ value, label }) => `
      <button class="chip ${state.type === value ? 'is-active' : ''}" type="button" data-type="${value}" aria-pressed="${state.type === value}">
        ${esc(label)} <span class="chip__count">${counts[value] || 0}</span>
      </button>`).join('');
  }

  function dayTitle(key) {
    const today = Utils.todayStamp();
    const yesterday = Utils.dayKey(Date.now() - 24 * 60 * 60 * 1000);
    if (key === today) return 'Today';
    if (key === yesterday) return 'Yesterday';
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  }

  function renderList() {
    const all = ActivityService.query(state);
    const list = all.slice(0, state.limit);
    const slot = root.querySelector('[data-list]');
    root.querySelector('[data-count]').textContent = all.length ? Utils.pluralize(all.length, 'entry', 'entries') : '';

    if (!all.length) {
      const hasAny = ActivityService.getAll().length > 0;
      slot.innerHTML = UI.emptyState({
        iconName: 'activity',
        title: hasAny ? 'Nothing matches' : 'No activity yet',
        text: hasAny ? 'Try another search or area.' : 'Changes to products, stock and orders will be recorded here.',
      });
      return;
    }

    // Group consecutive entries by calendar day.
    const groups = [];
    list.forEach((entry) => {
      const key = Utils.dayKey(entry.timestamp);
      const last = groups[groups.length - 1];
      if (last && last.key === key) last.items.push(entry);
      else groups.push({ key, items: [entry] });
    });

    slot.innerHTML = groups.map((g) => `
      <section class="activity-day">
        <h3 class="activity-day__title">${dayTitle(g.key)}</h3>
        ${g.items.map((entry) => `
          <article class="activity-item">
            <span class="activity-item__icon activity-item__icon--${entry.type}">${UI.icon(ICONS[entry.type] || 'circle')}</span>
            <div>
              <p>${esc(entry.description)}</p>
              <span class="activity-item__type">${esc(ActivityService.TYPE_LABELS[entry.type] || entry.type)}</span>
            </div>
            <time class="activity-item__time" datetime="${entry.timestamp}" title="${esc(Utils.formatDateTime(entry.timestamp))}">${Utils.formatTime(entry.timestamp)}</time>
          </article>`).join('')}
      </section>`).join('')
      + (all.length > list.length
        ? `<div class="load-more"><button class="btn" type="button" data-action="more">Show older entries</button></div>`
        : '');
  }

  function exportCsv() {
    const list = ActivityService.query(state);
    if (!list.length) {
      Toast.info('There is no activity to export with the current filters.');
      return;
    }
    CsvService.exportActivity(list);
    Toast.success(`Exported ${Utils.pluralize(list.length, 'entry', 'entries')} to CSV.`);
  }

  async function confirmClear() {
    const count = ActivityService.getAll().length;
    if (!count) {
      Toast.info('The log is already empty.');
      return;
    }
    const ok = await Modal.confirm({
      title: 'Clear the activity log?',
      message: `All ${Utils.pluralize(count, 'entry', 'entries')} will be deleted. Products, stock and orders are not affected. Export a CSV first if you need a record.`,
      confirmLabel: 'Clear log',
    });
    if (!ok) return;
    ActivityService.clear();
    Toast.success('Activity log cleared.');
  }

  return { render, refresh };
})();
