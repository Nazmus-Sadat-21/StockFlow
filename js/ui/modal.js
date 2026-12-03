/**
 * modal.js
 * One dialog at a time. Closes on Esc, backdrop click or a [data-modal-close] button.
 * Keeps keyboard focus inside the dialog and returns it to the trigger on close.
 *
 *   const { el, close } = Modal.open({ title, content, size, onMount })
 *   const ok = await Modal.confirm({ title, message, confirmLabel, tone })
 */
const Modal = (() => {
  let active = null;

  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function close() {
    if (!active) return;
    const { overlay, returnFocus, onClose } = active;
    active = null;
    overlay.classList.remove('is-open');
    // The old dialog stays in the DOM while it fades out; drop its id so a new
    // dialog's aria-labelledby="modal-title" never points at the wrong heading.
    const heading = overlay.querySelector('#modal-title');
    if (heading) heading.removeAttribute('id');
    overlay.removeAttribute('role');
    document.body.classList.remove('no-scroll');
    setTimeout(() => overlay.remove(), 180);
    if (onClose) onClose();
    if (returnFocus && document.contains(returnFocus)) returnFocus.focus();
  }

  function open({ title, content, size = 'md', onMount, onClose }) {
    if (active) close();

    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal modal--${size}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <header class="modal__header">
          <h2 id="modal-title">${Utils.escapeHtml(title)}</h2>
          <button class="icon-btn" type="button" data-modal-close aria-label="Close">${UI.icon('x')}</button>
        </header>
        <div class="modal__body">${content}</div>
      </div>`;

    // mousedown (not click) so dragging a text selection out of an input doesn't close the dialog.
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
    overlay.addEventListener('click', (e) => { if (e.target.closest('[data-modal-close]')) close(); });

    document.body.appendChild(overlay);
    document.body.classList.add('no-scroll');
    requestAnimationFrame(() => overlay.classList.add('is-open'));

    const dialog = overlay.querySelector('.modal');
    active = { overlay, dialog, returnFocus: document.activeElement, onClose };

    if (onMount) onMount(dialog, close);

    // Focus the first form field, or the dialog's first button.
    const first = dialog.querySelector('.modal__body input:not([type="hidden"]):not([type="radio"]), .modal__body select, .modal__body textarea')
      || dialog.querySelector('.modal__body button')
      || dialog.querySelector(FOCUSABLE);
    if (first) first.focus();

    return { el: dialog, close };
  }

  function onKeydown(e) {
    if (!active) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key === 'Tab') {
      const items = [...active.dialog.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  document.addEventListener('keydown', onKeydown);

  /** Promise-based confirmation for destructive actions. Resolves true/false. */
  function confirm({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Keep it', tone = 'danger' }) {
    return new Promise((resolve) => {
      let answered = false;
      const answer = (value) => {
        if (answered) return;
        answered = true;
        resolve(value);
      };

      open({
        title,
        size: 'sm',
        content: `
          <p class="confirm__message">${Utils.escapeHtml(message)}</p>
          <div class="form-actions">
            <button class="btn" type="button" data-answer="no">${Utils.escapeHtml(cancelLabel)}</button>
            <button class="btn ${tone === 'danger' ? 'btn--danger' : 'btn--primary'}" type="button" data-answer="yes">${Utils.escapeHtml(confirmLabel)}</button>
          </div>`,
        onMount(dialog, closeModal) {
          dialog.addEventListener('click', (e) => {
            const button = e.target.closest('[data-answer]');
            if (!button) return;
            answer(button.dataset.answer === 'yes');
            closeModal();
          });
          // Safer default: focus "Keep it", not the destructive button.
          setTimeout(() => dialog.querySelector('[data-answer="no"]').focus(), 0);
        },
        onClose: () => answer(false),
      });
    });
  }

  return { open, close, confirm, isOpen: () => Boolean(active) };
})();
