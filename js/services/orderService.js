/**
 * orderService.js
 * Order rules from the brief:
 *   BR-1  Creating an order reduces product stock.
 *   BR-2  An order is rejected if stock is insufficient (no partial orders).
 *   BR-3  Cancelling an order restores its stock.
 *   BR-4  Cancelling twice never restores stock twice.
 *   BR-5  A Completed order can't go back to Pending.
 *
 * Status only moves forward: Pending → Processing → Shipped → Completed.
 * Pending/Processing orders may be Cancelled. Completed and Cancelled are final.
 */
const OrderService = (() => {
  const STATUS = Object.freeze({
    PENDING: 'Pending',
    PROCESSING: 'Processing',
    SHIPPED: 'Shipped',
    COMPLETED: 'Completed',
    CANCELLED: 'Cancelled',
  });

  const STATUS_ORDER = [STATUS.PENDING, STATUS.PROCESSING, STATUS.SHIPPED, STATUS.COMPLETED, STATUS.CANCELLED];

  /** Which statuses each status may move to. Anything not listed is forbidden. */
  const TRANSITIONS = Object.freeze({
    [STATUS.PENDING]: [STATUS.PROCESSING, STATUS.SHIPPED, STATUS.COMPLETED, STATUS.CANCELLED],
    [STATUS.PROCESSING]: [STATUS.SHIPPED, STATUS.COMPLETED, STATUS.CANCELLED],
    [STATUS.SHIPPED]: [STATUS.COMPLETED],
    [STATUS.COMPLETED]: [],
    [STATUS.CANCELLED]: [],
  });

  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const PHONE_PATTERN = /^\+?[\d\s()-]{6,20}$/;

  /* ---------- Read ---------- */

  function getAll() {
    return AppStorage.read(AppStorage.KEYS.ORDERS, []);
  }

  function saveAll(orders) {
    AppStorage.write(AppStorage.KEYS.ORDERS, orders);
  }

  function getById(id) {
    return getAll().find((o) => o.id === id) || null;
  }

  /** Open = still in progress, i.e. not Completed and not Cancelled. */
  function isOpen(order) {
    return order.status !== STATUS.COMPLETED && order.status !== STATUS.CANCELLED;
  }

  function canTransition(from, to) {
    return (TRANSITIONS[from] || []).includes(to);
  }

  function getAllowedTransitions(status) {
    return [...(TRANSITIONS[status] || [])];
  }

  /** Sequential, human-friendly order numbers: ORD-1001, ORD-1002… */
  function nextOrderId() {
    const meta = AppStorage.getMeta();
    const seq = (meta.orderSeq || 1000) + 1;
    AppStorage.saveMeta({ orderSeq: seq });
    return `ORD-${seq}`;
  }

  /* ---------- Validation helpers ---------- */

  function validateCustomer(customer = {}) {
    const errors = {};
    const name = String(customer.name ?? '').trim().replace(/\s+/g, ' ');
    const email = String(customer.email ?? '').trim().toLowerCase();
    const phone = String(customer.phone ?? '').trim();

    if (name.length < 2) errors.customerName = 'Customer name must be at least 2 characters.';
    else if (name.length > 80) errors.customerName = 'Customer name must be 80 characters or fewer.';
    if (email && !EMAIL_PATTERN.test(email)) errors.customerEmail = 'Enter a valid email, e.g. name@example.com.';
    if (phone && !PHONE_PATTERN.test(phone)) errors.customerPhone = 'Enter a valid phone number.';

    return { clean: { name, email, phone }, errors };
  }

  /** Merges duplicate product lines and validates quantities. */
  function normalizeItems(items = []) {
    const merged = new Map();
    items.forEach((item) => {
      if (!item || !item.productId) return;
      const quantity = Utils.toNumber(item.quantity);
      if (!Number.isInteger(quantity) || quantity <= 0) {
        throw new ValidationError('Each item needs a whole-number quantity greater than 0.');
      }
      merged.set(item.productId, (merged.get(item.productId) || 0) + quantity);
    });
    return [...merged.entries()].map(([productId, quantity]) => ({ productId, quantity }));
  }

  /* ---------- Create ---------- */

  /**
   * Creates an order and deducts stock in one step.
   * @param {{customer: {name, email, phone}, items: {productId, quantity}[], note?: string}} input
   */
  function create(input) {
    const { clean: customer, errors } = validateCustomer(input.customer);
    if (Object.keys(errors).length) throw new ValidationError('Check the customer details.', errors);

    const items = normalizeItems(input.items);
    if (!items.length) throw new ValidationError('Add at least one product to the order.');

    // BR-2: check every line before touching stock and report all shortages at once.
    const products = ProductService.getAll();
    const shortages = [];
    const lines = items.map(({ productId, quantity }) => {
      const product = products.find((p) => p.id === productId);
      if (!product) throw new ValidationError('A product in this order no longer exists.');
      if (quantity > product.stock) {
        shortages.push(`“${product.name}”: ${quantity} requested, ${product.stock} available`);
      }
      return {
        productId,
        name: product.name,
        sku: product.sku,
        unitPrice: product.price,
        quantity,
        lineTotal: Utils.roundMoney(product.price * quantity),
      };
    });

    if (shortages.length) {
      throw new ValidationError(`Not enough stock. ${shortages.join('; ')}.`);
    }

    const now = new Date().toISOString();
    const order = {
      id: nextOrderId(),
      customer,
      items: lines,
      itemCount: Utils.sum(lines, (l) => l.quantity),
      total: Utils.roundMoney(Utils.sum(lines, (l) => l.lineTotal)),
      status: STATUS.PENDING,
      note: String(input.note || '').trim().slice(0, 300),
      stockRestored: false,
      statusHistory: [{ status: STATUS.PENDING, at: now }],
      createdAt: now,
      updatedAt: now,
    };

    // BR-1: deduct stock (applyChanges re-checks and is all-or-nothing).
    InventoryService.applyChanges(
      lines.map((l) => ({ productId: l.productId, delta: -l.quantity })),
      { type: InventoryService.MOVEMENT_TYPES.ORDER, reason: `Sold in ${order.id}`, refId: order.id }
    );

    const orders = getAll();
    orders.unshift(order);
    saveAll(orders);

    ActivityService.log(
      ActivityService.TYPES.ORDER,
      'created',
      `Created order ${order.id} for ${customer.name}: ${Utils.pluralize(order.itemCount, 'item')}, ${Utils.formatMoney(order.total)}.`,
      { orderId: order.id }
    );

    return order;
  }

  /* ---------- Status changes ---------- */

  function explainBlockedTransition(order, next) {
    if (order.status === STATUS.COMPLETED) return `${order.id} is completed. Completed orders are final and can't move back to ${next}.`;
    if (order.status === STATUS.CANCELLED) return `${order.id} is cancelled. Cancelled orders can't be reopened.`;
    if (next === STATUS.CANCELLED) return `${order.id} has already shipped, so it can't be cancelled.`;
    return `${order.id} can't move from ${order.status} back to ${next}. Status only moves forward.`;
  }

  /** Moves an order to a new status. Cancelling is delegated to cancel(). */
  function updateStatus(id, nextStatus) {
    if (!STATUS_ORDER.includes(nextStatus)) throw new ValidationError(`Unknown status “${nextStatus}”.`);
    if (nextStatus === STATUS.CANCELLED) return cancel(id);

    const orders = getAll();
    const order = orders.find((o) => o.id === id);
    if (!order) throw new ValidationError('This order no longer exists.');
    if (order.status === nextStatus) throw new ValidationError(`${order.id} is already ${nextStatus}.`);
    if (!canTransition(order.status, nextStatus)) {
      throw new ValidationError(explainBlockedTransition(order, nextStatus));
    }

    const previous = order.status;
    const now = new Date().toISOString();
    order.status = nextStatus;
    order.updatedAt = now;
    order.statusHistory.push({ status: nextStatus, at: now });
    saveAll(orders);

    ActivityService.log(
      ActivityService.TYPES.ORDER,
      'status-changed',
      `Changed ${order.id} status from ${previous} to ${nextStatus}.`,
      { orderId: order.id }
    );
    return order;
  }

  /**
   * Cancels an order and restores its stock exactly once.
   * Guarded twice: by status === Cancelled AND by the stockRestored flag.
   */
  function cancel(id, reason = '') {
    const orders = getAll();
    const order = orders.find((o) => o.id === id);
    if (!order) throw new ValidationError('This order no longer exists.');

    // BR-4: never restore stock twice.
    if (order.status === STATUS.CANCELLED || order.stockRestored) {
      throw new ValidationError(`${order.id} is already cancelled. Its stock was restored the first time.`);
    }
    if (!canTransition(order.status, STATUS.CANCELLED)) {
      throw new ValidationError(explainBlockedTransition(order, STATUS.CANCELLED));
    }

    // BR-3: put the stock back. Skip products deleted since the order was placed.
    const existingIds = new Set(ProductService.getAll().map((p) => p.id));
    const restorable = order.items.filter((item) => existingIds.has(item.productId));
    const skipped = order.items.filter((item) => !existingIds.has(item.productId));

    if (restorable.length) {
      InventoryService.applyChanges(
        restorable.map((item) => ({ productId: item.productId, delta: item.quantity })),
        { type: InventoryService.MOVEMENT_TYPES.RESTORE, reason: `Cancelled ${order.id}`, refId: order.id }
      );
    }

    const now = new Date().toISOString();
    const previous = order.status;
    order.status = STATUS.CANCELLED;
    order.stockRestored = true;
    order.cancelledAt = now;
    order.cancelReason = String(reason || '').trim().slice(0, 200);
    order.updatedAt = now;
    order.statusHistory.push({ status: STATUS.CANCELLED, at: now });
    saveAll(orders);

    const restoredUnits = Utils.sum(restorable, (i) => i.quantity);
    const skippedNote = skipped.length ? ` ${skipped.length} deleted product(s) were skipped.` : '';
    ActivityService.log(
      ActivityService.TYPES.ORDER,
      'cancelled',
      `Cancelled ${order.id} (was ${previous}) and restored ${Utils.pluralize(restoredUnits, 'unit')} to stock.${skippedNote}`,
      { orderId: order.id }
    );
    return order;
  }

  /* ---------- Search / filter ---------- */

  const SORTERS = {
    newest: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    oldest: (a, b) => new Date(a.createdAt) - new Date(b.createdAt),
    'total-desc': (a, b) => b.total - a.total,
    'total-asc': (a, b) => a.total - b.total,
  };

  function query({ search = '', status = 'all', sort = 'newest' } = {}) {
    const term = search.trim().toLowerCase();
    return getAll()
      .filter((o) => {
        if (status !== 'all' && o.status !== status) return false;
        if (!term) return true;
        const haystack = [o.id, o.customer.name, o.customer.email, ...o.items.map((i) => i.name)];
        return haystack.some((field) => String(field || '').toLowerCase().includes(term));
      })
      .sort(SORTERS[sort] || SORTERS.newest);
  }

  function countByStatus() {
    const counts = { all: 0 };
    STATUS_ORDER.forEach((s) => { counts[s] = 0; });
    getAll().forEach((o) => {
      counts.all += 1;
      counts[o.status] += 1;
    });
    return counts;
  }

  return {
    STATUS,
    STATUS_ORDER,
    TRANSITIONS,
    getAll,
    getById,
    isOpen,
    canTransition,
    getAllowedTransitions,
    create,
    updateStatus,
    cancel,
    query,
    countByStatus,
  };
})();
