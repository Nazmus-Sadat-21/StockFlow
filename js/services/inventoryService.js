/**
 * inventoryService.js
 * The ONLY place where product stock numbers change.
 *
 * applyChanges() is all-or-nothing: it checks every line first and only then
 * writes. If any line would push stock below zero, nothing is changed.
 * Orders, manual adjustments, cancellations and CSV imports all go through it.
 */
const InventoryService = (() => {
  const MOVEMENT_TYPES = Object.freeze({
    INITIAL: 'initial',
    ADJUSTMENT: 'adjustment',
    ORDER: 'order',
    RESTORE: 'restore',
    IMPORT: 'import',
  });

  const MOVEMENT_LABELS = {
    initial: 'Opening stock',
    adjustment: 'Manual adjustment',
    order: 'Order',
    restore: 'Order cancelled',
    import: 'CSV import',
  };

  const REASONS = {
    increase: ['Restock from supplier', 'Customer return', 'Stock count correction', 'Other'],
    decrease: ['Damaged or expired', 'Lost or stolen', 'Stock count correction', 'Internal use', 'Other'],
  };

  const MAX_HISTORY = 2000;

  function getMovements() {
    return AppStorage.read(AppStorage.KEYS.MOVEMENTS, []);
  }

  /**
   * Applies one or more stock changes atomically.
   * @param {{productId: string, delta: number}[]} changes  delta > 0 adds stock, delta < 0 removes it
   * @param {{type: string, reason?: string, note?: string, refId?: string}} context
   * @returns {object[]} the movement records that were created
   */
  function applyChanges(changes, context) {
    if (!Array.isArray(changes) || changes.length === 0) {
      throw new ValidationError('No stock changes to apply.');
    }

    const products = ProductService.getAll();

    // 1) Check everything first. Track a running total per product in case
    //    the same product appears in more than one line.
    const projected = new Map();
    const plan = changes.map(({ productId, delta }) => {
      const product = products.find((p) => p.id === productId);
      if (!product) throw new ValidationError('A product in this request no longer exists.');
      if (!Number.isInteger(delta) || delta === 0) {
        throw new ValidationError('Quantity must be a whole number other than 0.');
      }

      const available = projected.has(productId) ? projected.get(productId) : product.stock;
      const after = available + delta;
      if (after < 0) {
        throw new ValidationError(
          `Not enough stock for “${product.name}”: ${available} available, ${Math.abs(delta)} requested.`
        );
      }
      projected.set(productId, after);
      return { product, delta };
    });

    // 2) Everything is valid, so apply the changes and build the history records.
    const now = new Date().toISOString();
    const movements = plan.map(({ product, delta }) => {
      const before = product.stock;
      product.stock = before + delta;
      product.updatedAt = now;
      return {
        id: Utils.createId('MOV'),
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        type: context.type,
        reason: context.reason || MOVEMENT_LABELS[context.type] || 'Stock change',
        note: context.note || '',
        change: delta,
        before,
        after: product.stock,
        refId: context.refId || null,
        timestamp: now,
      };
    });

    ProductService.saveAll(products);

    const history = getMovements();
    history.unshift(...movements);
    if (history.length > MAX_HISTORY) history.length = MAX_HISTORY;
    AppStorage.write(AppStorage.KEYS.MOVEMENTS, history);

    return movements;
  }

  /**
   * Manual stock adjustment from the Inventory page.
   * @param {string} productId
   * @param {{direction: 'increase'|'decrease', quantity: string|number, reason: string, note?: string}} input
   */
  function adjustStock(productId, input) {
    const product = ProductService.getById(productId);
    if (!product) throw new ValidationError('This product no longer exists.');

    const errors = {};
    const direction = input.direction;
    const quantity = Utils.toNumber(input.quantity);
    const reason = String(input.reason || '').trim();
    const note = String(input.note || '').trim().slice(0, 200);

    if (direction !== 'increase' && direction !== 'decrease') {
      errors.direction = 'Choose add or remove.';
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      errors.quantity = 'Enter a whole number greater than 0.';
    } else if (direction === 'decrease' && quantity > product.stock) {
      errors.quantity = product.stock === 0
        ? 'This product is out of stock, so there is nothing to remove.'
        : `Only ${product.stock} in stock. You can remove at most ${product.stock}.`;
    } else if (quantity > 100000) {
      errors.quantity = 'That quantity looks too large. Check for a typo.';
    }
    if (!reason) errors.reason = 'Pick a reason.';

    if (Object.keys(errors).length) throw new ValidationError('Some fields need attention.', errors);

    const delta = direction === 'increase' ? quantity : -quantity;
    const [movement] = applyChanges([{ productId, delta }], {
      type: MOVEMENT_TYPES.ADJUSTMENT,
      reason,
      note,
    });

    const verb = direction === 'increase' ? `Added ${quantity} to` : `Removed ${quantity} from`;
    ActivityService.log(
      ActivityService.TYPES.INVENTORY,
      'adjusted',
      `${verb} “${product.name}” (${movement.before} → ${movement.after}). Reason: ${reason}${note ? ` — ${note}` : ''}.`,
      { productId }
    );
    return movement;
  }

  /** Changes the low-stock threshold for one product. */
  function setThreshold(productId, value) {
    const threshold = Utils.toNumber(value);
    if (!Number.isInteger(threshold) || threshold < 0) {
      throw new ValidationError('Threshold must be a whole number, 0 or more.');
    }

    const products = ProductService.getAll();
    const product = products.find((p) => p.id === productId);
    if (!product) throw new ValidationError('This product no longer exists.');
    if (product.lowStockThreshold === threshold) return product;

    const previous = product.lowStockThreshold;
    product.lowStockThreshold = threshold;
    product.updatedAt = new Date().toISOString();
    ProductService.saveAll(products);

    ActivityService.log(
      ActivityService.TYPES.INVENTORY,
      'threshold-changed',
      `Changed low-stock threshold for “${product.name}” from ${previous} to ${threshold}.`,
      { productId }
    );
    return product;
  }

  function getSummary() {
    const products = ProductService.getAll();
    const summary = { units: 0, value: 0, ok: 0, low: 0, out: 0, total: products.length };
    products.forEach((p) => {
      summary.units += p.stock;
      summary.value += p.stock * p.price;
      summary[ProductService.getStockStatus(p)] += 1;
    });
    summary.value = Utils.roundMoney(summary.value);
    return summary;
  }

  function queryMovements({ search = '', type = 'all' } = {}) {
    const term = search.trim().toLowerCase();
    return getMovements().filter((m) => {
      if (type !== 'all' && m.type !== type) return false;
      if (!term) return true;
      return [m.productName, m.sku, m.reason, m.refId || '', m.note || '']
        .some((field) => field.toLowerCase().includes(term));
    });
  }

  return {
    MOVEMENT_TYPES,
    MOVEMENT_LABELS,
    REASONS,
    getMovements,
    applyChanges,
    adjustStock,
    setThreshold,
    getSummary,
    queryMovements,
  };
})();
