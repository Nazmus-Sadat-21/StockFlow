/**
 * components.js
 * Small functions that return HTML strings for pieces used on many pages:
 * icons, badges, the stock meter, empty states, skeletons and form error helpers.
 * Every piece of user data passes through Utils.escapeHtml before rendering.
 */
const UI = (() => {
  const esc = Utils.escapeHtml;

  function icon(name, extraClass = '') {
    return `<svg class="icon ${extraClass}" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>`;
  }

  /* ---------- Badges ---------- */

  const STOCK_ICONS = { ok: 'check', low: 'alert-triangle', out: 'x-circle' };

  function stockBadge(product) {
    const status = ProductService.getStockStatus(product);
    return `<span class="badge badge--${status}">${icon(STOCK_ICONS[status])}${ProductService.STATUS_LABELS[status]}</span>`;
  }

  const ORDER_ICONS = {
    Pending: 'clock',
    Processing: 'loader',
    Shipped: 'truck',
    Completed: 'check',
    Cancelled: 'x-circle',
  };

  function orderBadge(status) {
    return `<span class="badge badge--${status.toLowerCase()}">${icon(ORDER_ICONS[status] || 'circle')}${esc(status)}</span>`;
  }

  /* ---------- Stock meter ---------- */

  /**
   * Bar = stock on hand. Tick = low-stock threshold.
   * Scale is twice the threshold (or the stock, if bigger) so the tick sits mid-bar for healthy items.
   */
  function stockMeter(product, { showQty = true } = {}) {
    const status = ProductService.getStockStatus(product);
    const scale = Math.max(product.stock, product.lowStockThreshold * 2, 1);
    const fill = Math.min(100, (product.stock / scale) * 100);
    const tick = Math.min(100, (product.lowStockThreshold / scale) * 100);
    const label = `${product.stock} in stock, low-stock threshold ${product.lowStockThreshold}`;
    return `
      <div class="stock">
        ${showQty ? `<span class="stock__qty">${Utils.formatNumber(product.stock)}</span>` : ''}
        <div class="meter meter--${status}" role="img" aria-label="${esc(label)}" title="${esc(label)}">
          <span class="meter__fill" style="width:${fill}%"></span>
          ${product.lowStockThreshold > 0 ? `<span class="meter__tick" style="left:${tick}%"></span>` : ''}
        </div>
      </div>`;
  }

  /* ---------- Page pieces ---------- */

  function pageHead({ title, subtitle = '', actions = '' }) {
    return `
      <header class="page-head">
        <div class="page-head__text">
          <h1>${esc(title)}</h1>
          ${subtitle ? `<p>${subtitle}</p>` : ''}
        </div>
        ${actions ? `<div class="page-head__actions">${actions}</div>` : ''}
      </header>`;
  }

  function emptyState({ iconName = 'inbox', title, text = '', action = '', compact = false }) {
    return `
      <div class="empty ${compact ? 'empty--compact' : ''}">
        <div class="empty__icon">${icon(iconName, 'icon--lg')}</div>
        <h3>${esc(title)}</h3>
        ${text ? `<p>${esc(text)}</p>` : ''}
        ${action}
      </div>`;
  }

  /** Placeholder shown while a page renders (loading state). */
  function skeletonPage() {
    return `
      <div class="skeleton-page" aria-busy="true" aria-label="Loading">
        <span class="skeleton skeleton--title"></span>
        <span class="skeleton skeleton--block"></span>
        <span class="skeleton skeleton--tall"></span>
      </div>`;
  }

  function options(list, selected) {
    return list
      .map(({ value, label }) => `<option value="${esc(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${esc(label)}</option>`)
      .join('');
  }

  /* ---------- Form helpers ---------- */

  function clearFieldErrors(form) {
    form.querySelectorAll('.field.is-invalid').forEach((field) => field.classList.remove('is-invalid'));
  }

  /** Marks fields as invalid using `name` attributes that match the error keys. */
  function showFieldErrors(form, fields = {}) {
    clearFieldErrors(form);
    let firstInvalid = null;
    Object.entries(fields).forEach(([name, message]) => {
      const input = form.querySelector(`[name="${name}"]`);
      const field = input ? input.closest('.field') : null;
      if (!field) return;
      field.classList.add('is-invalid');
      const slot = field.querySelector('.field__error');
      if (slot) slot.textContent = message;
      if (!firstInvalid) firstInvalid = input;
    });
    if (firstInvalid) firstInvalid.focus();
  }

  /** Handles an error thrown while saving a form: inline messages + toast. */
  function handleFormError(form, error) {
    if (error instanceof ValidationError && Object.keys(error.fields).length) {
      showFieldErrors(form, error.fields);
    }
    Toast.fromError(error);
  }

  function formValues(form) {
    return Object.fromEntries(new FormData(form).entries());
  }

  /** A labelled field with an error slot. */
  function field({ label, name, control, hint = '', className = '' }) {
    return `
      <label class="field ${className}">
        <span class="field__label">${esc(label)}</span>
        ${control}
        ${hint ? `<span class="field__hint">${hint}</span>` : ''}
        <span class="field__error" data-error-for="${esc(name)}"></span>
      </label>`;
  }

  return {
    icon,
    stockBadge,
    orderBadge,
    stockMeter,
    pageHead,
    emptyState,
    skeletonPage,
    options,
    clearFieldErrors,
    showFieldErrors,
    handleFormError,
    formValues,
    field,
  };
})();
