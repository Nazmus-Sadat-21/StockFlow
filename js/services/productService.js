/**
 * productService.js
 * Product rules: validation, unique SKU, create / update / delete, search & sort.
 *
 * Important design decision: product *stock* is never edited here directly.
 * Stock only changes through InventoryService.applyChanges(), so every change
 * has a movement record in the history.
 */
const ProductService = (() => {
  const DEFAULT_CATEGORIES = ['Electronics', 'Accessories', 'Home & Kitchen', 'Stationery', 'Apparel'];
  const SKU_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,19}$/;
  const MAX_PRICE = 1000000;

  const STATUS_LABELS = { ok: 'In stock', low: 'Low stock', out: 'Out of stock' };

  /* ---------- Read ---------- */

  function getAll() {
    return AppStorage.read(AppStorage.KEYS.PRODUCTS, []);
  }

  /** Internal: used by InventoryService and CSV import. */
  function saveAll(products) {
    AppStorage.write(AppStorage.KEYS.PRODUCTS, products);
  }

  function getById(id) {
    return getAll().find((p) => p.id === id) || null;
  }

  function normalizeSku(sku) {
    return String(sku ?? '').trim().toUpperCase();
  }

  function findBySku(sku) {
    const wanted = normalizeSku(sku);
    return getAll().find((p) => p.sku === wanted) || null;
  }

  function getCategories() {
    const all = new Set(DEFAULT_CATEGORIES);
    getAll().forEach((p) => all.add(p.category));
    return [...all].sort((a, b) => a.localeCompare(b));
  }

  /** Categories that actually have products — used for the filter dropdown. */
  function getUsedCategories() {
    return [...new Set(getAll().map((p) => p.category))].sort((a, b) => a.localeCompare(b));
  }

  /** "out" when stock is 0, "low" when at/below threshold, otherwise "ok". */
  function getStockStatus(product) {
    if (product.stock <= 0) return 'out';
    if (product.stock <= product.lowStockThreshold) return 'low';
    return 'ok';
  }

  /** Suggests the next free SKU for a category, e.g. "HOM-3004". */
  function suggestSku(category) {
    const prefix = (String(category || 'GEN').replace(/[^a-z]/gi, '').slice(0, 3) || 'GEN').toUpperCase();
    const numbers = getAll()
      .filter((p) => p.sku.startsWith(`${prefix}-`))
      .map((p) => parseInt(p.sku.split('-')[1], 10))
      .filter(Number.isFinite);
    const next = numbers.length ? Math.max(...numbers) + 1 : 1001;
    return `${prefix}-${next}`;
  }

  /* ---------- Validation ---------- */

  /**
   * Validates raw input (strings from a form or CSV) and returns a clean product object.
   * Throws ValidationError with per-field messages if anything is wrong.
   */
  function validate(input, { currentId = null } = {}) {
    const errors = {};
    const name = String(input.name ?? '').trim().replace(/\s+/g, ' ');
    const sku = normalizeSku(input.sku);
    const category = String(input.category ?? '').trim().replace(/\s+/g, ' ');
    const price = Utils.toNumber(input.price);
    const stock = Utils.toNumber(input.stock);
    const threshold = Utils.toNumber(input.lowStockThreshold);

    if (name.length < 2) errors.name = 'Name must be at least 2 characters.';
    else if (name.length > 80) errors.name = 'Name must be 80 characters or fewer.';

    if (!sku) {
      errors.sku = 'SKU is required.';
    } else if (!SKU_PATTERN.test(sku)) {
      errors.sku = 'Use 3–20 letters, numbers or dashes, e.g. ELC-1042.';
    } else {
      const duplicate = findBySku(sku);
      if (duplicate && duplicate.id !== currentId) errors.sku = `SKU is already used by “${duplicate.name}”.`;
    }

    if (!category) errors.category = 'Choose a category or type a new one.';
    else if (category.length > 40) errors.category = 'Category must be 40 characters or fewer.';

    if (!Number.isFinite(price) || price <= 0) errors.price = 'Price must be greater than 0.';
    else if (price > MAX_PRICE) errors.price = 'Price looks too high. Check for a typo.';

    if (!Number.isInteger(stock) || stock < 0) errors.stock = 'Stock must be a whole number, 0 or more.';

    if (!Number.isInteger(threshold) || threshold < 0) {
      errors.lowStockThreshold = 'Threshold must be a whole number, 0 or more.';
    }

    if (Object.keys(errors).length) {
      throw new ValidationError('Some fields need attention.', errors);
    }

    return { name, sku, category, price: Utils.roundMoney(price), stock, lowStockThreshold: threshold };
  }

  /* ---------- Write ---------- */

  /**
   * Creates a product. Opening stock is recorded as an "initial" movement
   * so the inventory history starts from the very first unit.
   */
  function create(input, { source = 'manual' } = {}) {
    const clean = validate(input);
    const now = new Date().toISOString();
    const product = {
      id: Utils.createId('PRD'),
      name: clean.name,
      sku: clean.sku,
      category: clean.category,
      price: clean.price,
      stock: 0,
      lowStockThreshold: clean.lowStockThreshold,
      createdAt: now,
      updatedAt: now,
    };

    const products = getAll();
    products.push(product);
    saveAll(products);

    if (clean.stock > 0) {
      InventoryService.applyChanges([{ productId: product.id, delta: clean.stock }], {
        type: source === 'import' ? 'import' : 'initial',
        reason: source === 'import' ? 'Imported from CSV' : 'Opening stock',
      });
    }

    ActivityService.log(
      ActivityService.TYPES.PRODUCT,
      'created',
      `Added product “${product.name}” (${product.sku}) at ${Utils.formatMoney(product.price)} with ${Utils.pluralize(clean.stock, 'unit')} in stock.`,
      { productId: product.id }
    );

    return getById(product.id);
  }

  /** Lists human-readable differences, e.g. ["price $20.00 → $25.00"]. */
  function describeChanges(before, after) {
    const changes = [];
    if (before.name !== after.name) changes.push(`name “${before.name}” → “${after.name}”`);
    if (before.sku !== after.sku) changes.push(`SKU ${before.sku} → ${after.sku}`);
    if (before.category !== after.category) changes.push(`category ${before.category} → ${after.category}`);
    if (before.price !== after.price) {
      changes.push(`price ${Utils.formatMoney(before.price)} → ${Utils.formatMoney(after.price)}`);
    }
    if (before.lowStockThreshold !== after.lowStockThreshold) {
      changes.push(`low-stock threshold ${before.lowStockThreshold} → ${after.lowStockThreshold}`);
    }
    return changes;
  }

  /**
   * Updates product details (not stock).
   * @returns {{ product: object, changes: string[] }}  changes is empty when nothing was different.
   */
  function update(id, input) {
    const products = getAll();
    const index = products.findIndex((p) => p.id === id);
    if (index === -1) throw new ValidationError('This product no longer exists.');

    const current = products[index];
    // Stock is not editable here, so validate with the current stock value.
    const clean = validate({ ...input, stock: current.stock }, { currentId: id });
    const changes = describeChanges(current, clean);
    if (!changes.length) return { product: current, changes };

    const updated = {
      ...current,
      name: clean.name,
      sku: clean.sku,
      category: clean.category,
      price: clean.price,
      lowStockThreshold: clean.lowStockThreshold,
      updatedAt: new Date().toISOString(),
    };
    products[index] = updated;
    saveAll(products);

    ActivityService.log(
      ActivityService.TYPES.PRODUCT,
      'updated',
      `Updated “${updated.name}”: ${changes.join('; ')}.`,
      { productId: id }
    );

    return { product: updated, changes };
  }

  /**
   * Deletes a product unless it belongs to an open order.
   * Orders store a snapshot of product name/price, so completed orders still display correctly.
   */
  function remove(id) {
    const product = getById(id);
    if (!product) throw new ValidationError('This product no longer exists.');

    const blocking = OrderService.getAll().filter(
      (order) => OrderService.isOpen(order) && order.items.some((item) => item.productId === id)
    );
    if (blocking.length) {
      const ids = blocking.map((o) => o.id).join(', ');
      throw new ValidationError(
        `“${product.name}” is in ${Utils.pluralize(blocking.length, 'open order')} (${ids}). Complete or cancel them before deleting.`
      );
    }

    saveAll(getAll().filter((p) => p.id !== id));
    ActivityService.log(
      ActivityService.TYPES.PRODUCT,
      'deleted',
      `Deleted product “${product.name}” (${product.sku}). ${Utils.pluralize(product.stock, 'unit')} removed from inventory.`,
      { productId: id }
    );
    return product;
  }

  /* ---------- Search / filter / sort ---------- */

  const SORTERS = {
    'name-asc': (a, b) => a.name.localeCompare(b.name),
    'price-asc': (a, b) => a.price - b.price,
    'price-desc': (a, b) => b.price - a.price,
    'stock-asc': (a, b) => a.stock - b.stock,
    'stock-desc': (a, b) => b.stock - a.stock,
    newest: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
  };

  function query({ search = '', category = 'all', status = 'all', sort = 'name-asc' } = {}) {
    const term = search.trim().toLowerCase();
    const sorter = SORTERS[sort] || SORTERS['name-asc'];

    return getAll()
      .filter((p) => {
        if (category !== 'all' && p.category !== category) return false;
        // "attention" = anything that needs restocking (low or out).
        if (status === 'attention' && getStockStatus(p) === 'ok') return false;
        if (!['all', 'attention'].includes(status) && getStockStatus(p) !== status) return false;
        if (!term) return true;
        return [p.name, p.sku, p.category].some((field) => field.toLowerCase().includes(term));
      })
      .sort(sorter);
  }

  return {
    DEFAULT_CATEGORIES,
    STATUS_LABELS,
    getAll,
    saveAll,
    getById,
    findBySku,
    normalizeSku,
    getCategories,
    getUsedCategories,
    getStockStatus,
    suggestSku,
    validate,
    create,
    update,
    remove,
    query,
  };
})();
