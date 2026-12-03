/**
 * alerts.js — smart low-stock alerts (bonus feature)
 *
 * - Bell in the top bar shows how many products are low or out of stock.
 * - The panel lists each one with days of stock left (from recent sales)
 *   and a suggested reorder quantity, with a one-click Restock action.
 * - When a product's stock status gets worse (ok → low, low → out) after any
 *   change, a warning toast appears right away.
 * - Also keeps the sidebar counters (low stock, open orders) up to date.
 */
const Alerts = (() => {
  const SEVERITY = { ok: 0, low: 1, out: 2 };

  let panel;
  let toggle;
  let countEl;
  let previousStatus = null; // Map productId → status, from the last check

  function init() {
    panel = document.getElementById('alerts-panel');
    toggle = document.getElementById('alerts-toggle');
    countEl = document.getElementById('alerts-count');

    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      setOpen(panel.hidden);
    });

    document.addEventListener('click', (e) => {
      if (!panel.hidden && !e.target.closest('.popover-anchor')) setOpen(false);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !panel.hidden && !Modal.isOpen()) {
        setOpen(false);
        toggle.focus();
      }
    });

    panel.addEventListener('click', (e) => {
      const restock = e.target.closest('[data-restock]');
      if (restock) {
        setOpen(false);
        InventoryModule.openAdjust(restock.dataset.restock, { direction: 'increase', quantity: restock.dataset.qty });
      }
      if (e.target.closest('a')) setOpen(false);
    });

    window.addEventListener('stockflow:change', Utils.debounce(() => refresh(), 50));
    refresh({ silent: true });
    announceOnStart();
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) renderPanel(AnalyticsService.getRestockInsights());
  }

  function renderPanel(insights) {
    if (!insights.length) {
      panel.innerHTML = `
        <div class="popover__head"><h3>Stock alerts</h3></div>
        ${UI.emptyState({ iconName: 'check-circle', title: 'Every shelf is stocked', text: 'No product is at or below its low-stock threshold.', compact: true })}`;
      return;
    }

    const rows = insights.map(({ product, status, daysLeft, suggestedQty }) => `
      <div class="restock__row">
        <div>
          <div class="cell-title">${Utils.escapeHtml(product.name)}</div>
          <div class="restock__hint">${describeCover(status, daysLeft)}</div>
        </div>
        <button class="btn btn--sm" type="button" data-restock="${product.id}" data-qty="${suggestedQty}">Restock ${suggestedQty}</button>
        ${UI.stockMeter(product)}
      </div>`).join('');

    panel.innerHTML = `
      <div class="popover__head">
        <h3>Stock alerts</h3>
        <a class="text-small" href="#/inventory?status=attention">Open inventory</a>
      </div>
      <div class="popover__body">${rows}</div>`;
  }

  /** "Out of stock", "About 3 days left at current sales", or "No sales in the last 14 days". */
  function describeCover(status, daysLeft) {
    if (status === 'out') return 'Out of stock. Orders for it are blocked.';
    if (daysLeft === null) return 'Low stock. No sales in the last 14 days.';
    if (daysLeft <= 1) return 'Low stock. Likely to run out within a day.';
    return `Low stock. About ${daysLeft} days left at the current sales pace.`;
  }

  function updateCounters(insights) {
    const count = insights.length;
    countEl.hidden = count === 0;
    countEl.textContent = count > 99 ? '99+' : String(count);
    toggle.setAttribute('aria-label', count ? `Stock alerts: ${count} products need attention` : 'Stock alerts: none');

    const navLow = document.getElementById('nav-low-count');
    navLow.hidden = count === 0;
    navLow.textContent = String(count);

    const open = OrderService.getAll().filter(OrderService.isOpen).length;
    const navOpen = document.getElementById('nav-open-count');
    navOpen.hidden = open === 0;
    navOpen.textContent = String(open);
    navOpen.title = `${open} open orders`;
  }

  /** Compares each product's status to the last check and warns when it got worse. */
  function refresh({ silent = false } = {}) {
    const insights = AnalyticsService.getRestockInsights();
    updateCounters(insights);

    const nextStatus = new Map(ProductService.getAll().map((p) => [p.id, ProductService.getStockStatus(p)]));
    if (!silent && previousStatus) {
      ProductService.getAll().forEach((p) => {
        const before = previousStatus.get(p.id);
        const now = nextStatus.get(p.id);
        if (before === undefined || SEVERITY[now] <= SEVERITY[before]) return;
        if (now === 'out') {
          Toast.warning(`“${p.name}” is now out of stock.`, { title: 'Stock alert' });
        } else {
          Toast.warning(`“${p.name}” is running low: ${p.stock} left (threshold ${p.lowStockThreshold}).`, { title: 'Stock alert' });
        }
      });
    }
    previousStatus = nextStatus;

    if (!panel.hidden) renderPanel(insights);
  }

  /** One gentle reminder per browser session if anything needs restocking. */
  function announceOnStart() {
    try {
      if (sessionStorage.getItem('stockflow.alerted')) return;
      sessionStorage.setItem('stockflow.alerted', '1');
    } catch { /* ignore */ }
    const count = AnalyticsService.getRestockInsights().length;
    if (count) {
      setTimeout(() => Toast.warning(`${Utils.pluralize(count, 'product')} at or below the low-stock threshold. Open the bell to restock.`, { title: 'Stock alert' }), 900);
    }
  }

  return { init, refresh };
})();
