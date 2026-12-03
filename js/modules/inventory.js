/**
 * inventory.js — Inventory page
 * Tab 1 "Stock levels": current stock, inline threshold editing, Adjust dialog.
 * Tab 2 "Adjustment history": every stock movement with before → after.
 * Stock rules (never negative, all-or-nothing) live in InventoryService.
 */
const InventoryModule = (() => {
  const esc = Utils.escapeHtml;
  const HISTORY_PAGE = 50;

  const state = {
    tab: 'stock',
    search: '',
    status: 'all',
    historySearch: '',
    historyType: 'all',
    historyLimit: HISTORY_PAGE,
  };
  let root = null;

  const STATUS_OPTIONS = [
    { value: 'all', label: 'Any stock status' },
    { value: 'attention', label: 'Needs restocking' },
    { value: 'ok', label: 'In stock' },
    { value: 'low', label: 'Low stock' },
    { value: 'out', label: 'Out of stock' },
  ];

  /* ---------- Page ---------- */

  function render(container, params) {
    root = container;
    if (params && params.get('status')) {
      state.tab = 'stock';
      state.status = params.get('status');
    }
    if (params && params.get('tab') === 'history') state.tab = 'history';

    root.innerHTML = `
      ${UI.pageHead({
        title: 'Inventory',
        subtitle: 'Stock on hand, low-stock thresholds and every change to stock.',
      })}
      <div data-summary></div>
      <div class="tabs" role="tablist">
        <button class="tab" type="button" role="tab" data-tab="stock">Stock levels</button>
        <button class="tab" type="button" role="tab" data-tab="history">Adjustment history</button>
      </div>
      <section class="panel" data-panel></section>`;

    bindEvents();
    refresh();
  }

  function bindEvents() {
    const onSearch = Utils.debounce((name, value) => {
      if (name === 'search') state.search = value;
      else {
        state.historySearch = value;
        state.historyLimit = HISTORY_PAGE;
      }
      renderTable();
    }, 150);

    root.addEventListener('input', (e) => {
      if (e.target.name === 'search' || e.target.name === 'historySearch') onSearch(e.target.name, e.target.value);
    });

    root.addEventListener('change', (e) => {
      const { name, value } = e.target;
      if (name === 'status') { state.status = value; renderTable(); }
      if (name === 'historyType') { state.historyType = value; state.historyLimit = HISTORY_PAGE; renderTable(); }
      if (e.target.matches('[data-threshold]')) saveThreshold(e.target);
    });

    // Enter in a threshold box saves it (and keeps focus there).
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('[data-threshold]')) {
        e.preventDefault();
        e.target.blur();
      }
    });

    root.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-tab]');
      if (tab) {
        state.tab = tab.dataset.tab;
        renderPanel();
        return;
      }
      const button = e.target.closest('[data-action]');
      if (!button) return;
      const { action, id } = button.dataset;
      if (action === 'adjust') openAdjust(id);
      if (action === 'export-history') exportHistory();
      if (action === 'more') { state.historyLimit += HISTORY_PAGE; renderTable(); }
      if (action === 'open-order') OrdersModule.openDetail(id);
      if (action === 'clear-filters') clearFilters();
    });
  }

  function refresh() {
    if (!root || !root.isConnected) return;
    renderSummary();
    // Don't rebuild the toolbar while the user is typing a threshold.
    if (document.activeElement && document.activeElement.matches('[data-threshold]') && root.contains(document.activeElement)) return;
    renderPanel({ keepToolbar: true });
  }

  function renderSummary() {
    const s = InventoryService.getSummary();
    root.querySelector('[data-summary]').innerHTML = `
      <div class="strip">
        <div class="strip__cell">
          <span class="strip__label">Units on hand</span>
          <span class="strip__value">${Utils.formatNumber(s.units)}</span>
          <span class="strip__note">across ${Utils.pluralize(s.total, 'product')}</span>
        </div>
        <div class="strip__cell">
          <span class="strip__label">Stock value</span>
          <span class="strip__value">${Utils.formatMoney(s.value)}</span>
          <span class="strip__note">at selling price</span>
        </div>
        <div class="strip__cell">
          <span class="strip__label">Low stock</span>
          <span class="strip__value">${s.low}</span>
          <span class="strip__note">at or below threshold</span>
        </div>
        <div class="strip__cell ${s.out ? 'strip__cell--alert' : ''}">
          <span class="strip__label">Out of stock</span>
          <span class="strip__value">${s.out}</span>
          <span class="strip__note">${s.out ? 'orders for these are blocked' : 'nothing is sold out'}</span>
        </div>
      </div>`;
  }

  function renderPanel({ keepToolbar = false } = {}) {
    root.querySelectorAll('[data-tab]').forEach((t) => {
      const active = t.dataset.tab === state.tab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
    });

    const panel = root.querySelector('[data-panel]');
    const toolbarKind = panel.dataset.kind;
    if (!keepToolbar || toolbarKind !== state.tab) {
      panel.dataset.kind = state.tab;
      panel.innerHTML = state.tab === 'stock' ? stockToolbar() : historyToolbar();
    }
    renderTable();
  }

  function stockToolbar() {
    return `
      <div class="toolbar">
        <label class="search">
          ${UI.icon('search')}
          <span class="visually-hidden">Search stock</span>
          <input class="input" type="search" data-search name="search" placeholder="Search by name or SKU" value="${esc(state.search)}" autocomplete="off">
        </label>
        <label><span class="visually-hidden">Stock status</span><select class="select" name="status">${UI.options(STATUS_OPTIONS, state.status)}</select></label>
        <span class="toolbar__count" data-count></span>
      </div>
      <div data-table></div>`;
  }

  function historyToolbar() {
    const types = [{ value: 'all', label: 'All movement types' }].concat(
      Object.entries(InventoryService.MOVEMENT_LABELS).map(([value, label]) => ({ value, label }))
    );
    return `
      <div class="toolbar">
        <label class="search">
          ${UI.icon('search')}
          <span class="visually-hidden">Search history</span>
          <input class="input" type="search" data-search name="historySearch" placeholder="Search product, reason or order" value="${esc(state.historySearch)}" autocomplete="off">
        </label>
        <label><span class="visually-hidden">Movement type</span><select class="select" name="historyType">${UI.options(types, state.historyType)}</select></label>
        <button class="btn" type="button" data-action="export-history">${UI.icon('download')}Export CSV</button>
        <span class="toolbar__count" data-count></span>
      </div>
      <div data-table></div>`;
  }

  function renderTable() {
    if (state.tab === 'stock') renderStockTable();
    else renderHistoryTable();
  }

  /* ---------- Stock levels ---------- */

  function renderStockTable() {
    const list = ProductService.query({ search: state.search, status: state.status, sort: 'stock-asc' });
    const total = ProductService.getAll().length;
    const slot = root.querySelector('[data-table]');
    root.querySelector('[data-count]').textContent = total ? `Showing ${list.length} of ${total}` : '';

    if (!total) {
      slot.innerHTML = UI.emptyState({
        iconName: 'layers',
        title: 'Nothing on the shelves yet',
        text: 'Add products first. Their stock will show up here.',
        action: '<a class="btn btn--primary" href="#/products">Go to products</a>',
      });
      return;
    }
    if (!list.length) {
      slot.innerHTML = UI.emptyState({
        iconName: state.status === 'attention' ? 'check-circle' : 'search',
        title: state.status === 'attention' ? 'Every shelf is stocked' : 'No products match these filters',
        text: state.status === 'attention' ? 'No product is at or below its low-stock threshold.' : 'Try a different search or status.',
        action: '<button class="btn" type="button" data-action="clear-filters">Show all products</button>',
      });
      return;
    }

    slot.innerHTML = `
      <div class="table-wrap">
        <table class="table table--stack">
          <thead>
            <tr>
              <th scope="col">Product</th>
              <th scope="col">On hand</th>
              <th scope="col">Low-stock threshold</th>
              <th scope="col" class="is-right hide-tablet">Value</th>
              <th scope="col">Status</th>
              <th scope="col" class="is-actions"><span class="visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            ${list.map((p) => `
              <tr>
                <td class="is-primary">
                  <div class="cell-title">${esc(p.name)}</div>
                  <div class="cell-sub mono">${esc(p.sku)}</div>
                </td>
                <td data-label="On hand">${UI.stockMeter(p)}</td>
                <td data-label="Threshold">
                  <input class="input threshold-input" type="number" min="0" step="1" inputmode="numeric"
                    value="${p.lowStockThreshold}" data-threshold="${p.id}" aria-label="Low-stock threshold for ${esc(p.name)}">
                </td>
                <td data-label="Value" class="is-right num hide-tablet">${Utils.formatMoney(p.price * p.stock)}</td>
                <td data-label="Status">${UI.stockBadge(p)}</td>
                <td class="is-actions">
                  <button class="btn btn--sm" type="button" data-action="adjust" data-id="${p.id}">${UI.icon('sliders', 'icon--sm')}Adjust</button>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function saveThreshold(input) {
    const product = ProductService.getById(input.dataset.threshold);
    if (!product) return;
    try {
      const updated = InventoryService.setThreshold(product.id, input.value);
      if (updated.lowStockThreshold !== product.lowStockThreshold) {
        Toast.success(`Low-stock threshold for “${product.name}” is now ${updated.lowStockThreshold}.`);
      }
      input.classList.remove('is-invalid');
    } catch (error) {
      input.value = product.lowStockThreshold;
      Toast.fromError(error);
    }
    renderStockTable();
    renderSummary();
  }

  function clearFilters() {
    state.search = '';
    state.status = 'all';
    renderPanel();
  }

  /* ---------- History ---------- */

  function renderHistoryTable() {
    const all = InventoryService.queryMovements({ search: state.historySearch, type: state.historyType });
    const list = all.slice(0, state.historyLimit);
    const slot = root.querySelector('[data-table]');
    root.querySelector('[data-count]').textContent = all.length ? `${Utils.pluralize(all.length, 'movement')}` : '';

    if (!all.length) {
      const hasAny = InventoryService.getMovements().length > 0;
      slot.innerHTML = UI.emptyState({
        iconName: 'clock',
        title: hasAny ? 'No movements match' : 'No stock changes yet',
        text: hasAny ? 'Try a different search or movement type.' : 'Adjustments, orders and cancellations will be listed here.',
      });
      return;
    }

    slot.innerHTML = `
      <div class="table-wrap">
        <table class="table table--stack">
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Product</th>
              <th scope="col">Type</th>
              <th scope="col" class="is-right">Change</th>
              <th scope="col">Stock</th>
              <th scope="col">Reason</th>
            </tr>
          </thead>
          <tbody>
            ${list.map((m) => `
              <tr>
                <td data-label="When"><span title="${esc(Utils.formatDateTime(m.timestamp))}">${Utils.formatDate(m.timestamp)}<span class="cell-sub"> ${Utils.formatTime(m.timestamp)}</span></span></td>
                <td class="is-primary">
                  <div class="cell-title">${esc(m.productName)}</div>
                  <div class="cell-sub mono">${esc(m.sku)}</div>
                </td>
                <td data-label="Type"><span class="badge badge--neutral">${esc(InventoryService.MOVEMENT_LABELS[m.type] || m.type)}</span></td>
                <td data-label="Change" class="is-right num ${m.change > 0 ? 'change-pos' : 'change-neg'}">${m.change > 0 ? '+' : '−'}${Math.abs(m.change)}</td>
                <td data-label="Stock" class="num">${m.before} → ${m.after}</td>
                <td data-label="Reason">
                  ${m.refId
                    ? `<button class="btn btn--ghost btn--sm" type="button" data-action="open-order" data-id="${esc(m.refId)}">${esc(m.reason)}</button>`
                    : esc(m.reason)}
                  ${m.note ? `<div class="cell-sub">${esc(m.note)}</div>` : ''}
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
      ${all.length > list.length ? `<div class="load-more"><button class="btn" type="button" data-action="more">Show ${Math.min(HISTORY_PAGE, all.length - list.length)} more</button></div>` : ''}`;
  }

  function exportHistory() {
    const list = InventoryService.queryMovements({ search: state.historySearch, type: state.historyType });
    if (!list.length) {
      Toast.info('There is no history to export with the current filters.');
      return;
    }
    CsvService.exportMovements(list);
    Toast.success(`Exported ${Utils.pluralize(list.length, 'movement')} to CSV.`);
  }

  /* ---------- Adjust stock dialog ---------- */

  /**
   * Opens the add/remove stock dialog. Used here, from the alert bell,
   * from the dashboard "Restock" buttons and from the product form.
   */
  function openAdjust(productId, { direction = 'increase', quantity = '' } = {}) {
    const product = ProductService.getById(productId);
    if (!product) {
      Toast.error('This product no longer exists.');
      return;
    }

    const reasonOptions = (dir) => InventoryService.REASONS[dir].map((r) => `<option value="${esc(r)}">${esc(r)}</option>`).join('');

    Modal.open({
      title: 'Adjust stock',
      content: `
        <form novalidate>
          <div class="product-chip">
            <div>
              <div class="cell-title">${esc(product.name)}</div>
              <div class="cell-sub mono">${esc(product.sku)}</div>
            </div>
            ${UI.stockBadge(product)}
          </div>

          <div class="segmented" role="radiogroup" aria-label="Adjustment type">
            <input type="radio" name="direction" id="dir-in" value="increase" ${direction === 'increase' ? 'checked' : ''}>
            <label for="dir-in">${UI.icon('plus', 'icon--sm')}Add stock</label>
            <input type="radio" name="direction" id="dir-out" value="decrease" ${direction === 'decrease' ? 'checked' : ''}>
            <label for="dir-out">${UI.icon('minus', 'icon--sm')}Remove stock</label>
          </div>

          <div class="form-grid" style="margin-top:16px">
            ${UI.field({
              label: 'Quantity',
              name: 'quantity',
              control: `<input class="input" name="quantity" type="number" min="1" step="1" inputmode="numeric" value="${esc(quantity)}" required>`,
            })}
            ${UI.field({
              label: 'Reason',
              name: 'reason',
              control: `<select class="select" name="reason">${reasonOptions(direction)}</select>`,
            })}
            ${UI.field({
              label: 'Note (optional)',
              name: 'note',
              className: 'span-2',
              control: '<input class="input" name="note" maxlength="200" placeholder="e.g. Supplier invoice #4471">',
            })}
          </div>

          <div class="adjust-preview" data-preview aria-live="polite"></div>

          <div class="form-actions">
            <button class="btn" type="button" data-modal-close>Cancel</button>
            <button class="btn btn--primary" type="submit">Save adjustment</button>
          </div>
        </form>`,
      onMount(dialog, close) {
        const form = dialog.querySelector('form');
        const preview = dialog.querySelector('[data-preview]');

        const currentDirection = () => form.querySelector('[name="direction"]:checked').value;

        function updatePreview() {
          const qty = Utils.toNumber(form.quantity.value);
          const valid = Number.isInteger(qty) && qty > 0;
          const after = valid ? product.stock + (currentDirection() === 'increase' ? qty : -qty) : product.stock;
          preview.classList.toggle('is-error', after < 0);
          preview.innerHTML = `
            <div><span class="adjust-preview__num">${product.stock}</span><span class="adjust-preview__label">now</span></div>
            ${UI.icon(currentDirection() === 'increase' ? 'plus' : 'minus')}
            <div><span class="adjust-preview__num adjust-preview__num--after">${valid ? after : '…'}</span><span class="adjust-preview__label">${after < 0 ? 'not allowed' : 'after saving'}</span></div>`;
        }

        form.addEventListener('change', (e) => {
          if (e.target.name === 'direction') {
            form.reason.innerHTML = reasonOptions(currentDirection());
            UI.clearFieldErrors(form);
          }
          updatePreview();
        });
        form.addEventListener('input', (e) => {
          const field = e.target.closest('.field');
          if (field) field.classList.remove('is-invalid');
          updatePreview();
        });

        form.addEventListener('submit', (e) => {
          e.preventDefault();
          try {
            const movement = InventoryService.adjustStock(product.id, UI.formValues(form));
            Toast.success(`“${product.name}” stock is now ${movement.after} (${movement.change > 0 ? '+' : '−'}${Math.abs(movement.change)}).`);
            close();
          } catch (error) {
            UI.handleFormError(form, error);
          }
        });

        updatePreview();
        form.quantity.focus();
      },
    });
  }

  return { render, refresh, openAdjust };
})();
