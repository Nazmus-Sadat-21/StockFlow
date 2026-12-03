/**
 * dashboard.js — Dashboard page
 * Every number comes from AnalyticsService.getDashboard(), which recalculates
 * from products and orders on each render. Nothing is stored or hard-coded.
 */
const DashboardModule = (() => {
  const esc = Utils.escapeHtml;
  let root = null;

  function greeting() {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }

  function render(container) {
    root = container;
    root.addEventListener('click', onClick);
    refresh();
  }

  function refresh() {
    if (!root || !root.isConnected) return;
    const s = AnalyticsService.getDashboard();
    const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

    root.innerHTML = `
      <div class="dash-greeting">
        ${UI.pageHead({
          title: greeting(),
          subtitle: `Here is the stockroom on ${today}.`,
          actions: `
            <button class="btn" type="button" data-action="add-product">${UI.icon('box')}Add product</button>
            <button class="btn btn--primary" type="button" data-action="new-order">${UI.icon('plus')}New order</button>`,
        })}
      </div>
      ${kpiStrip(s)}
      <div class="dash-grid">
        ${revenuePanel(s.dailyRevenue)}
        ${restockPanel(s.restock)}
        ${recentOrdersPanel(s.recentOrders)}
        ${topSellersPanel(s.topSelling)}
      </div>
      ${statusPanel(s.statusCounts, s.totalOrders)}`;
  }

  /* ---------- Sections ---------- */

  function kpiStrip(s) {
    const attention = s.lowStockCount + s.outOfStockCount;
    return `
      <div class="strip">
        <div class="strip__cell">
          <span class="strip__label">Products</span>
          <span class="strip__value">${Utils.formatNumber(s.totalProducts)}</span>
          <span class="strip__note">${Utils.pluralize(s.totalUnits, 'unit')} on hand</span>
        </div>
        <div class="strip__cell">
          <span class="strip__label">Orders</span>
          <span class="strip__value">${Utils.formatNumber(s.totalOrders)}</span>
          <span class="strip__note">${s.openOrders} still open</span>
        </div>
        <div class="strip__cell">
          <span class="strip__label">Revenue</span>
          <span class="strip__value">${Utils.formatMoney(s.revenue)}</span>
          <span class="strip__note">${s.averageOrderValue ? `${Utils.formatMoney(s.averageOrderValue)} per order, cancelled excluded` : 'No sales yet'}</span>
        </div>
        <div class="strip__cell ${attention ? 'strip__cell--alert' : ''}">
          <span class="strip__label">Low-stock products</span>
          <span class="strip__value">${attention}</span>
          <span class="strip__note">${attention
            ? `${s.lowStockCount} low, ${s.outOfStockCount} out. <a href="#/inventory?status=attention">Review</a>`
            : 'All shelves above threshold'}</span>
        </div>
      </div>`;
  }

  function revenuePanel(days) {
    const max = Math.max(...days.map((d) => d.revenue), 0);
    const weekTotal = Utils.sum(days, (d) => d.revenue);
    const todayKey = Utils.todayStamp();
    const peakIndex = max > 0 ? days.findIndex((d) => d.revenue === max) : -1;

    const cols = days.map((d, i) => {
      const isToday = d.key === todayKey;
      const height = max > 0 ? Math.max((d.revenue / max) * 100, d.revenue > 0 ? 3 : 0) : 0;
      const day = new Date(d.date);
      const fullDate = day.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
      // Label only the peak and today, so the numbers don't crowd the bars.
      const showValue = d.revenue > 0 && (i === peakIndex || isToday);
      return `
        <button class="bars__col ${isToday ? 'is-today' : ''} ${d.revenue === 0 ? 'is-zero' : ''}" type="button"
          aria-label="${esc(fullDate)}: ${Utils.formatMoney(d.revenue)} from ${Utils.pluralize(d.orders, 'order')}">
          <span class="bars__bar" style="height:${height}%"></span>
          ${showValue ? `<span class="bars__value" style="bottom:${height}%">${Utils.formatMoney(d.revenue)}</span>` : ''}
          <span class="bars__tip">${esc(fullDate)}<br><strong>${Utils.formatMoney(d.revenue)}</strong>, ${Utils.pluralize(d.orders, 'order')}</span>
        </button>`;
    }).join('');

    const axis = days.map((d) => {
      const isToday = d.key === todayKey;
      const label = isToday ? 'Today' : new Date(d.date).toLocaleDateString('en-US', { weekday: 'short' });
      return `<span class="${isToday ? 'is-today' : ''}">${label}</span>`;
    }).join('');

    return `
      <section class="panel">
        <div class="panel__head">
          <div>
            <h2>Revenue, last 7 days</h2>
            <p>Orders that weren't cancelled, by the day they were placed</p>
          </div>
          <div class="chart-total"><span class="num">${Utils.formatMoney(weekTotal)}</span></div>
        </div>
        <div class="panel__body">
          <div class="bars">${cols}</div>
          <div class="bars-axis" aria-hidden="true">${axis}</div>
        </div>
      </section>`;
  }

  function restockPanel(insights) {
    const top = insights.slice(0, 5);
    const body = top.length
      ? top.map(({ product, status, daysLeft, suggestedQty }) => `
          <div class="restock__row">
            <div>
              <div class="cell-title">${esc(product.name)}</div>
              <div class="restock__hint">${status === 'out'
                ? 'Out of stock'
                : daysLeft === null ? 'Low, no recent sales' : `About ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`}</div>
            </div>
            <button class="btn btn--sm" type="button" data-action="restock" data-id="${product.id}" data-qty="${suggestedQty}">Restock ${suggestedQty}</button>
            ${UI.stockMeter(product)}
          </div>`).join('')
      : UI.emptyState({ iconName: 'check-circle', title: 'Every shelf is stocked', text: 'No product is at or below its low-stock threshold.', compact: true });

    return `
      <section class="panel">
        <div class="panel__head">
          <div>
            <h2>Needs restocking</h2>
            <p>Tick on the bar marks the low-stock threshold</p>
          </div>
        </div>
        ${body}
        ${insights.length > top.length ? `<div class="panel__foot"><a href="#/inventory?status=attention">See all ${insights.length}</a></div>` : ''}
      </section>`;
  }

  function recentOrdersPanel(orders) {
    const body = orders.length
      ? `<div class="table-wrap">
          <table class="table table--stack">
            <thead><tr><th scope="col">Order</th><th scope="col">Customer</th><th scope="col" class="is-right">Total</th><th scope="col">Status</th></tr></thead>
            <tbody>
              ${orders.map((o) => `
                <tr class="is-clickable" data-order="${esc(o.id)}" tabindex="0">
                  <td class="is-primary"><div class="cell-title">${esc(o.id)}</div><div class="cell-sub">${Utils.timeAgo(o.createdAt)}</div></td>
                  <td data-label="Customer">${esc(o.customer.name)}</td>
                  <td data-label="Total" class="is-right num">${Utils.formatMoney(o.total)}</td>
                  <td data-label="Status">${UI.orderBadge(o.status)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`
      : UI.emptyState({
          iconName: 'receipt',
          title: 'No orders yet',
          text: 'New orders will appear here.',
          action: '<button class="btn btn--primary" type="button" data-action="new-order">Create order</button>',
          compact: true,
        });

    return `
      <section class="panel">
        <div class="panel__head">
          <h2>Recent orders</h2>
          <a class="text-small" href="#/orders">All orders</a>
        </div>
        ${body}
      </section>`;
  }

  function topSellersPanel(items) {
    const max = Math.max(...items.map((i) => i.units), 1);
    const body = items.length
      ? `<ol class="rank">
          ${items.map((i) => `
            <li class="rank__item">
              <span class="rank__name">${esc(i.name)}</span>
              <span class="rank__value">${Utils.pluralize(i.units, 'unit')}</span>
              <span class="rank__bar" aria-hidden="true"><span style="width:${(i.units / max) * 100}%"></span></span>
              <span class="rank__meta">${Utils.formatMoney(i.revenue)} in sales</span>
            </li>`).join('')}
        </ol>`
      : UI.emptyState({ iconName: 'cart', title: 'No sales yet', text: 'Best sellers show up after the first order.', compact: true });

    return `
      <section class="panel">
        <div class="panel__head">
          <div>
            <h2>Top-selling products</h2>
            <p>By units sold, cancelled orders excluded</p>
          </div>
        </div>
        ${body}
      </section>`;
  }

  function statusPanel(counts, total) {
    return `
      <section class="panel" style="margin-top:20px">
        <div class="panel__head">
          <h2>Orders by status</h2>
          <span class="text-muted text-small">${Utils.pluralize(total, 'order')}</span>
        </div>
        <div class="status-list">
          ${OrderService.STATUS_ORDER.map((status) => `
            <a class="status-list__item" href="#/orders?status=${status}">
              <span class="status-list__count">${counts[status]}</span>
              ${UI.orderBadge(status)}
            </a>`).join('')}
        </div>
      </section>`;
  }

  /* ---------- Events ---------- */

  function onClick(e) {
    const button = e.target.closest('[data-action]');
    if (button) {
      const { action, id, qty } = button.dataset;
      if (action === 'new-order') OrdersModule.openCreate();
      if (action === 'add-product') ProductsModule.openForm();
      if (action === 'restock') InventoryModule.openAdjust(id, { direction: 'increase', quantity: qty });
      return;
    }
    const row = e.target.closest('tr[data-order]');
    if (row) OrdersModule.openDetail(row.dataset.order);
  }

  return { render, refresh };
})();
