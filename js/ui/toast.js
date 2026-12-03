/**
 * toast.js
 * Small notification messages in the corner (bottom on mobile).
 * Usage: Toast.success('Product saved.'), Toast.error('...'), Toast.warning(...), Toast.info(...)
 */
const Toast = (() => {
  const ICONS = { success: 'check-circle', error: 'alert-circle', warning: 'alert-triangle', info: 'info' };
  const MAX_VISIBLE = 4;

  function container() {
    return document.getElementById('toasts');
  }

  function dismiss(el) {
    if (!el || el.classList.contains('is-leaving')) return;
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 220);
  }

  function show(message, type = 'info', { title = '', duration } = {}) {
    const root = container();
    if (!root) return;

    const el = document.createElement('div');
    el.className = `toast toast--${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = `
      <span class="toast__icon">${UI.icon(ICONS[type] || 'info')}</span>
      <div class="toast__body">
        ${title ? `<div class="toast__title">${Utils.escapeHtml(title)}</div>` : ''}
        <div>${Utils.escapeHtml(message)}</div>
      </div>
      <button class="icon-btn icon-btn--sm" type="button" aria-label="Dismiss">${UI.icon('x', 'icon--sm')}</button>`;
    el.querySelector('button').addEventListener('click', () => dismiss(el));
    root.appendChild(el);

    // Keep the stack short.
    while (root.children.length > MAX_VISIBLE) root.firstElementChild.remove();

    // Errors stay longer because they usually need reading.
    const time = duration ?? (type === 'error' ? 7000 : 4000);
    setTimeout(() => dismiss(el), time);
    return el;
  }

  /** Shows a ValidationError as a friendly message, and anything else as an unexpected error. */
  function fromError(error) {
    if (error instanceof ValidationError) {
      show(error.message, 'error');
    } else {
      console.error(error);
      show(error.message || 'Something went wrong. Your data was not changed.', 'error', { title: 'Unexpected error' });
    }
  }

  return {
    show,
    fromError,
    success: (message, options) => show(message, 'success', options),
    error: (message, options) => show(message, 'error', options),
    warning: (message, options) => show(message, 'warning', options),
    info: (message, options) => show(message, 'info', options),
  };
})();
