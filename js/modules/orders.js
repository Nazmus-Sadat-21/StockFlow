/**
 * orders.js — Orders page
 * List with status chips, search and sort; "New order" form with line items;
 * order detail with status timeline, status update and cancel.
 * The five order business rules are enforced in OrderService — this file
 * only offers the actions that are allowed and shows the result.
 */
const OrdersModule = (() => {
  const esc = Utils.escapeHtml;

  const state = { search: '', status: 'all', sort: 'newest' };
  let root = null;

  const SORT_OPTIONS = [
    { value: 'newest', label: 'Newest first' },
    { value: 'oldest', label: 'Oldest first' },
    { value: 'total-desc', label: 'Highest total' },
    { value: 'total-asc', label: 'Lowest total' },
  ];

  /* ---------- Page ---------- */

  function render(container, params) {
    root = container;
    const wanted = params && params.get('status');
    if (wanted && (wanted === 'all' || OrderService.STATUS_ORDER.includes(wanted))) state.status = wanted;

    root.innerHTML = `
      ${UI.pageHead({
        title: 'Orders',
        subtitle: 'Customer orders and where each one is.',
        actions: `
          <button class="btn" type="button" data-action="export">${UI.icon('download')}Export CSV</button>
          <button class="btn btn--primary" type="button" data-action="create">${UI.icon('plus')}New order</button>`,
      })}
      <section class="panel">
        <div class="chips" role="group" aria-label="Filter by status" data-chips></div>
        <div class="toolbar">
          <label class="search">
            ${UI.icon('search')}
            <span class="visually-hidden">Search orders</span>
            <input class="input" type="search" data-search name="search" placeholder="Search order ID, customer or product" value="${esc(state.search)}" autocomplete="off">
          </label>
          <label><span class="visually-hidden">Sort by</span><select class="select" name="sort">${UI.options(SORT_OPTIONS, state.sort)}</select></label>
          <span class="toolbar__count" data-count></span>
        </div>
        <div data-list></div>
      </section>`;

    bindEvents();
    refresh();

    // Deep link: #/orders?view=ORD-1004 opens that order straight away.
    const viewId = params && params.get('view');
    if (viewId) openDetail(viewId.toUpperCase());
  }

  function bindEvents() {
    const onSearch = Utils.debounce((value) => {
      state.search = value;
      renderList();
    }, 150);

    root.addEventListener('input', (e) => {
      if (e.target.name === 'search') onSearch(e.target.value);
    });

    root.addEventListener('change', (e) => {
      if (e.target.name === 'sort') {
        state.sort = e.target.value;
        renderList();
      }
    });

    root.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-status]');
      if (chip) {
        state.status = chip.dataset.status;
        refresh();
        return;
      }
      const button = e.target.closest('[data-action]');
      if (button) {
        const { action, id } = button.dataset;
        if (action === 'create') openCreate();
        if (action === 'export') exportCsv();
        if (action === 'view') openDetail(id);
        if (action === 'clear-filters') {
          state.search = '';
          state.status = 'all';
          root.querySelector('[name="search"]').value = '';
          refresh();
        }
        return;
      }
      // Clicking anywhere on a row opens the order.
      const row = e.target.closest('tr[data-order]');
      if (row) openDetail(row.dataset.order);
    });

    root.addEventListener('keydown', (e) => {
      const row = e.target.closest('tr[data-order]');
      if (row && e.key === 'Enter') openDetail(row.dataset.order);
    });
  }

  function refresh() {
    if (!root || !root.isConnected) return;
    renderChips();
    renderList();
  }

  function renderChips() {
    const counts = OrderService.countByStatus();
    const chips = [{ value: 'all', label: 'All' }].concat(OrderService.STATUS_ORDER.map((s) => ({ value: s, label: s })));
    root.querySelector('[data-chips]').innerHTML = chips.map(({ value, label }) => `
      <button class="chip ${state.status === value ? 'is-active' : ''}" type="button" data-status="${value}" aria-pressed="${state.status === value}">
        ${esc(label)} <span class="chip__count">${counts[value] || 0}</span>
      </button>`).join('');
  }

  function renderList() {
    const list = OrderService.query(state);
    const total = OrderService.getAll().length;
    const slot = root.querySelector('[data-list]');
    root.querySelector('[data-count]').textContent = total ? `Showing ${list.length} of ${total}` : '';

    if (!total) {
      slot.innerHTML = UI.emptyState({
        iconName: 'receipt',
        title: 'No orders yet',
        text: 'Create the first order. Stock is deducted as soon as it is saved.',
        action: `<button class="btn btn--primary" type="button" data-action="create">${UI.icon('plus')}New order</button>`,
      });
      return;
    }
    if (!list.length) {
      slot.innerHTML = UI.emptyState({
        iconName: 'search',
        title: 'No orders match',
        text: state.status !== 'all' ? `There are no ${state.status.toLowerCase()} orders matching this search.` : 'Try a different search term.',
        action: '<button class="btn" type="button" data-action="clear-filters">Show all orders</button>',
      });
      return;
    }

    slot.innerHTML = `
      <div class="table-wrap">
        <table class="table table--stack">
          <thead>
            <tr>
              <th scope="col">Order</th>
              <th scope="col">Customer</th>
              <th scope="col">Items</th>
              <th scope="col" class="is-right">Total</th>
              <th scope="col">Status</th>
              <th scope="col" class="is-actions"><span class="visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            ${list.map((o) => `
              <tr class="is-clickable" data-order="${esc(o.id)}" tabindex="0">
                <td class="is-primary">
                  <div class="cell-title">${esc(o.id)}</div>
                  <div class="cell-sub" title="${esc(Utils.formatDateTime(o.createdAt))}">${Utils.formatDateTime(o.createdAt)}</div>
                </td>
                <td data-label="Customer">
                  <div>${esc(o.customer.name)}</div>
                  ${o.customer.email ? `<div class="cell-sub">${esc(o.customer.email)}</div>` : ''}
                </td>
                <td data-label="Items">${itemSummary(o)}</td>
                <td data-label="Total" class="is-right num">${Utils.formatMoney(o.total)}</td>
                <td data-label="Status">${UI.orderBadge(o.status)}</td>
                <td class="is-actions">
                  <button class="btn btn--sm" type="button" data-action="view" data-id="${esc(o.id)}">View</button>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function itemSummary(order) {
    const first = order.items[0];
    const more = order.items.length - 1;
    return `${first.quantity} × ${esc(first.name)}${more > 0 ? `<span class="cell-sub"> and ${more} more</span>` : ''}`;
  }

  function exportCsv() {
    const list = OrderService.query(state);
    if (!list.length) {
      Toast.info('There are no orders to export with the current filters.');
      return;
    }
    CsvService.exportOrders(list);
    Toast.success(`Exported ${Utils.pluralize(list.length, 'order')} to CSV.`);
  }

  /* ---------- New order ---------- */

  function openCreate() {
    const products = ProductService.getAll().sort((a, b) => a.name.localeCompare(b.name));
    const sellable = products.filter((p) => p.stock > 0);

    if (!sellable.length) {
      Modal.open({
        title: 'New order',
        size: 'sm',
        content: UI.emptyState({
          iconName: 'box',
          title: products.length ? 'Nothing in stock to sell' : 'No products yet',
          text: products.length ? 'Every product is out of stock. Add stock from Inventory first.' : 'Add products before creating an order.',
          action: `<a class="btn btn--primary" href="#/${products.length ? 'inventory' : 'products'}" data-modal-close>${products.length ? 'Go to inventory' : 'Go to products'}</a>`,
          compact: true,
        }),
      });
      return;
    }

    let nextKey = 1;
    let lines = [{ key: nextKey, productId: '', quantity: 1 }];

    Modal.open({
      title: 'New order',
      size: 'lg',
      content: `
        <form novalidate>
          <div class="form-section">
            <h3>Customer</h3>
            <div class="form-grid">
              ${UI.field({ label: 'Full name', name: 'customerName', className: 'span-2', control: '<input class="input" name="customerName" maxlength="80" autocomplete="off" required>' })}
              ${UI.field({ label: 'Email (optional)', name: 'customerEmail', control: '<input class="input" name="customerEmail" type="email" autocomplete="off" placeholder="name@example.com">' })}
              ${UI.field({ label: 'Phone (optional)', name: 'customerPhone', control: '<input class="input" name="customerPhone" type="tel" autocomplete="off">' })}
            </div>
          </div>

          <div class="form-section">
            <h3>Items</h3>
            <div class="line-items__head" aria-hidden="true"><span>Product</span><span>Quantity</span><span style="text-align:right">Line total</span><span></span></div>
            <div class="line-items" data-lines></div>
            <button class="btn btn--ghost btn--sm" type="button" data-add-line style="margin-top:10px">${UI.icon('plus', 'icon--sm')}Add another product</button>
            <div class="order-total">
              <span class="text-muted" data-units></span>
              <span><span class="text-muted">Total&nbsp;</span><span class="num" data-total>$0.00</span></span>
            </div>
          </div>

          <div class="form-section">
            ${UI.field({ label: 'Note (optional)', name: 'note', control: '<textarea class="textarea" name="note" maxlength="300" placeholder="Delivery instructions, gift message…"></textarea>' })}
          </div>

          <div class="form-actions">
            <span class="text-muted text-small spacer">Stock is deducted when you create the order.</span>
            <button class="btn" type="button" data-modal-close>Cancel</button>
            <button class="btn btn--primary" type="submit">Create order</button>
          </div>
        </form>`,
      onMount(dialog, close) {
        const form = dialog.querySelector('form');
        const linesEl = dialog.querySelector('[data-lines]');

        const productById = (id) => products.find((p) => p.id === id);

        function lineHtml(line) {
          // Hide products already picked on another line, and disable sold-out ones.
          const takenElsewhere = new Set(lines.filter((l) => l.key !== line.key && l.productId).map((l) => l.productId));
          const optionsHtml = products
            .filter((p) => !takenElsewhere.has(p.id))
            .map((p) => `<option value="${p.id}" ${p.id === line.productId ? 'selected' : ''} ${p.stock === 0 ? 'disabled' : ''}>
                ${esc(p.name)} (${p.stock === 0 ? 'out of stock' : `${p.stock} in stock`})</option>`)
            .join('');
          return `
            <div class="line-item" data-key="${line.key}">
              <label class="field">
                <span class="visually-hidden">Product</span>
                <select class="select" data-field="productId">
                  <option value="">Choose a product…</option>
                  ${optionsHtml}
                </select>
              </label>
              <label class="field">
                <span class="visually-hidden">Quantity</span>
                <input class="input" type="number" min="1" step="1" inputmode="numeric" value="${line.quantity}" data-field="quantity">
              </label>
              <span class="line-item__total" data-line-total></span>
              <button class="icon-btn" type="button" data-remove-line aria-label="Remove line" title="Remove line" ${lines.length === 1 ? 'disabled' : ''}>${UI.icon('trash')}</button>
              <span class="line-item__hint" data-hint></span>
            </div>`;
        }

        function renderLines() {
          linesEl.innerHTML = lines.map(lineHtml).join('');
          updateTotals();
        }

        /** Recalculates line totals, stock hints and the order total without re-rendering inputs. */
        function updateTotals() {
          let total = 0;
          let units = 0;
          lines.forEach((line) => {
            const row = linesEl.querySelector(`[data-key="${line.key}"]`);
            const product = productById(line.productId);
            const qty = Utils.toNumber(line.quantity);
            const hint = row.querySelector('[data-hint]');
            const qtyInput = row.querySelector('[data-field="quantity"]');
            let lineTotal = 0;
            hint.classList.remove('is-error');
            qtyInput.classList.remove('is-invalid');

            if (!product) {
              hint.textContent = '';
            } else if (!Number.isInteger(qty) || qty < 1) {
              hint.textContent = 'Enter a whole number of at least 1.';
              hint.classList.add('is-error');
              qtyInput.classList.add('is-invalid');
            } else if (qty > product.stock) {
              hint.textContent = `Only ${product.stock} in stock. Lower the quantity to create this order.`;
              hint.classList.add('is-error');
              qtyInput.classList.add('is-invalid');
            } else {
              lineTotal = product.price * qty;
              hint.textContent = `${Utils.formatMoney(product.price)} each. ${product.stock - qty} left after this order.`;
            }
            if (product) qtyInput.max = product.stock;
            row.querySelector('[data-line-total]').textContent = product ? Utils.formatMoney(lineTotal) : '';
            total += lineTotal;
            if (lineTotal) units += qty;
          });
          dialog.querySelector('[data-total]').textContent = Utils.formatMoney(total);
          dialog.querySelector('[data-units]').textContent = units ? Utils.pluralize(units, 'unit') : '';
        }

        linesEl.addEventListener('change', (e) => {
          const row = e.target.closest('[data-key]');
          if (!row) return;
          const line = lines.find((l) => l.key === Number(row.dataset.key));
          if (e.target.dataset.field === 'productId') {
            line.productId = e.target.value;
            renderLines(); // refresh other dropdowns so the product can't be picked twice
            linesEl.querySelector(`[data-key="${line.key}"] [data-field="quantity"]`).focus();
          }
        });

        linesEl.addEventListener('input', (e) => {
          const row = e.target.closest('[data-key]');
          if (!row || e.target.dataset.field !== 'quantity') return;
          lines.find((l) => l.key === Number(row.dataset.key)).quantity = e.target.value;
          updateTotals();
        });

        linesEl.addEventListener('click', (e) => {
          const remove = e.target.closest('[data-remove-line]');
          if (!remove || lines.length === 1) return;
          const key = Number(remove.closest('[data-key]').dataset.key);
          lines = lines.filter((l) => l.key !== key);
          renderLines();
        });

        dialog.querySelector('[data-add-line]').addEventListener('click', () => {
          if (lines.length >= sellable.length) {
            Toast.info('Every product in stock is already on this order.');
            return;
          }
          nextKey += 1;
          lines.push({ key: nextKey, productId: '', quantity: 1 });
          renderLines();
          linesEl.querySelector(`[data-key="${nextKey}"] select`).focus();
        });

        form.addEventListener('input', (e) => {
          const field = e.target.closest('.field');
          if (field && e.target.name) field.classList.remove('is-invalid');
        });

        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const values = UI.formValues(form);
          const chosen = lines.filter((l) => l.productId);
          if (!chosen.length) {
            Toast.error('Choose at least one product for this order.');
            linesEl.querySelector('select').focus();
            return;
          }
          try {
            const order = OrderService.create({
              customer: { name: values.customerName, email: values.customerEmail, phone: values.customerPhone },
              items: chosen.map((l) => ({ productId: l.productId, quantity: l.quantity })),
              note: values.note,
            });
            Toast.success(`Order ${order.id} created for ${order.customer.name}. Stock has been deducted.`);
            close();
          } catch (error) {
            UI.handleFormError(form, error);
          }
        });

        renderLines();
      },
    });
  }

  /* ---------- Order detail ---------- */

  function openDetail(orderId) {
    const order = OrderService.getById(orderId);
    if (!order) {
      Toast.error(`Order ${orderId} no longer exists.`);
      return;
    }
    Modal.open({
      title: `Order ${order.id}`,
      size: 'lg',
      content: '<div data-detail></div>',
      onMount(dialog) {
        renderDetail(dialog, order.id);
        dialog.addEventListener('click', (e) => onDetailClick(e, dialog, order.id));
      },
    });
  }

  function renderDetail(dialog, orderId) {
    const order = OrderService.getById(orderId);
    const slot = dialog.querySelector('[data-detail]');
    const c = order.customer;
    const nextSteps = OrderService.getAllowedTransitions(order.status).filter((s) => s !== OrderService.STATUS.CANCELLED);
    const canCancel = OrderService.canTransition(order.status, OrderService.STATUS.CANCELLED);

    slot.innerHTML = `
      <div class="order-detail__head">
        ${UI.orderBadge(order.status)}
        <span class="text-muted text-small">Created ${Utils.formatDateTime(order.createdAt)}</span>
      </div>

      <div class="order-detail">
        <div>
          <dl class="kv">
            <dt>Customer</dt><dd>${esc(c.name)}</dd>
            ${c.email ? `<dt>Email</dt><dd><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></dd>` : ''}
            ${c.phone ? `<dt>Phone</dt><dd>${esc(c.phone)}</dd>` : ''}
            ${order.note ? `<dt>Note</dt><dd>${esc(order.note)}</dd>` : ''}
          </dl>

          <div class="order-items" style="margin-top:18px">
            <table class="table">
              <thead><tr><th scope="col">Product</th><th scope="col" class="is-right">Qty</th><th scope="col" class="is-right">Price</th><th scope="col" class="is-right">Total</th></tr></thead>
              <tbody>
                ${order.items.map((i) => `
                  <tr>
                    <td><div class="cell-title">${esc(i.name)}</div><div class="cell-sub mono">${esc(i.sku)}</div></td>
                    <td class="is-right num">${i.quantity}</td>
                    <td class="is-right">${Utils.formatMoney(i.unitPrice)}</td>
                    <td class="is-right num">${Utils.formatMoney(i.lineTotal)}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
          <div class="order-total">
            <span class="text-muted">${Utils.pluralize(order.itemCount, 'unit')}</span>
            <span><span class="text-muted">Total&nbsp;</span><span class="num">${Utils.formatMoney(order.total)}</span></span>
          </div>
        </div>

        <div>
          <h3 style="margin-bottom:12px">Status history</h3>
          <ol class="timeline">
            ${order.statusHistory.map((h) => `
              <li class="timeline__item">
                <div class="cell-title">${esc(h.status)}</div>
                <div class="cell-sub">${Utils.formatDateTime(h.at)}</div>
              </li>`).join('')}
          </ol>
          <div class="status-actions">${statusActions(order, nextSteps, canCancel)}</div>
        </div>
      </div>`;
  }

  function statusActions(order, nextSteps, canCancel) {
    const { STATUS } = OrderService;
    if (order.status === STATUS.COMPLETED) {
      return `<div class="notice">${UI.icon('check-circle')}<span>Completed orders are final. The status can't be changed.</span></div>`;
    }
    if (order.status === STATUS.CANCELLED) {
      return `<div class="notice">${UI.icon('info')}<span>Cancelled on ${Utils.formatDateTime(order.cancelledAt || order.updatedAt)}. Its stock was returned to inventory${order.cancelReason ? ` (${esc(order.cancelReason)})` : ''}.</span></div>`;
    }
    return `
      ${nextSteps.length ? `
        <label class="field">
          <span class="field__label">Move to</span>
          <div class="input-group">
            <select class="select" data-next-status>${nextSteps.map((s) => `<option value="${s}">${s}</option>`).join('')}</select>
            <button class="btn btn--primary" type="button" data-detail-action="status">Update</button>
          </div>
        </label>` : ''}
      ${canCancel
        ? `<button class="btn btn--danger-text btn--ghost" type="button" data-detail-action="cancel">${UI.icon('x-circle')}Cancel order and restore stock</button>`
        : `<p class="text-muted text-small">Shipped orders can't be cancelled.</p>`}`;
  }

  async function onDetailClick(e, dialog, orderId) {
    const button = e.target.closest('[data-detail-action]');
    if (!button) return;

    if (button.dataset.detailAction === 'status') {
      const next = dialog.querySelector('[data-next-status]').value;
      try {
        OrderService.updateStatus(orderId, next);
        Toast.success(`${orderId} moved to ${next}.`);
        renderDetail(dialog, orderId);
      } catch (error) {
        Toast.fromError(error);
      }
      return;
    }

    if (button.dataset.detailAction === 'cancel') {
      const order = OrderService.getById(orderId);
      const ok = await Modal.confirm({
        title: `Cancel ${orderId}?`,
        message: `${Utils.pluralize(order.itemCount, 'unit')} will go back into stock and the order will be closed. A cancelled order can't be reopened.`,
        confirmLabel: 'Cancel order',
        cancelLabel: 'Keep order',
      });
      if (ok) {
        try {
          OrderService.cancel(orderId, 'Cancelled by admin');
          Toast.success(`${orderId} cancelled. ${Utils.pluralize(order.itemCount, 'unit')} returned to stock.`);
        } catch (error) {
          Toast.fromError(error);
        }
      }
      openDetail(orderId); // the confirm dialog replaced the detail view, so show it again
    }
  }

  return { render, refresh, openCreate, openDetail };
})();
