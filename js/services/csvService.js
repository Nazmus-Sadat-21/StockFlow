/**
 * csvService.js
 * CSV reading/writing plus the export reports and the product import.
 * Hand-written parser so we stay dependency-free; it supports quoted fields,
 * escaped quotes ("") and commas/newlines inside quotes.
 */
const CsvService = (() => {
  const PRODUCT_COLUMNS = ['name', 'sku', 'category', 'price', 'stock', 'lowStockThreshold'];

  /** Header aliases accepted on import (case/spacing/underscores ignored). */
  const HEADER_ALIASES = {
    name: 'name',
    productname: 'name',
    sku: 'sku',
    category: 'category',
    price: 'price',
    unitprice: 'price',
    stock: 'stock',
    quantity: 'stock',
    qty: 'stock',
    lowstockthreshold: 'lowStockThreshold',
    threshold: 'lowStockThreshold',
    reorderlevel: 'lowStockThreshold',
  };

  /* ---------- Low-level CSV ---------- */

  function parse(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    const input = String(text).replace(/^﻿/, ''); // strip Excel's BOM

    for (let i = 0; i < input.length; i += 1) {
      const ch = input[i];
      if (inQuotes) {
        if (ch === '"') {
          if (input[i + 1] === '"') { field += '"'; i += 1; } else { inQuotes = false; }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && input[i + 1] === '\n') i += 1;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
    if (field !== '' || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  }

  function escapeCell(value) {
    if (value === null || value === undefined) return '';
    let text = String(value);
    // Stop spreadsheet apps from running text as a formula (CSV injection).
    if (typeof value === 'string' && /^[=+\-@]/.test(text)) text = `'${text}`;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  /** @param {object[]} records  @param {{key: string, label: string}[]} columns */
  function stringify(records, columns) {
    const header = columns.map((c) => escapeCell(c.label)).join(',');
    const lines = records.map((r) => columns.map((c) => escapeCell(r[c.key])).join(','));
    return [header, ...lines].join('\r\n');
  }

  function download(name, records, columns) {
    Utils.downloadFile(`stockflow-${name}-${Utils.todayStamp()}.csv`, stringify(records, columns), 'text/csv');
  }

  /* ---------- Reports ---------- */

  function exportProducts(products = ProductService.getAll()) {
    const records = products.map((p) => ({
      ...p,
      status: ProductService.STATUS_LABELS[ProductService.getStockStatus(p)],
      stockValue: Utils.roundMoney(p.price * p.stock).toFixed(2),
      price: p.price.toFixed(2),
    }));
    download('products', records, [
      { key: 'name', label: 'name' },
      { key: 'sku', label: 'sku' },
      { key: 'category', label: 'category' },
      { key: 'price', label: 'price' },
      { key: 'stock', label: 'stock' },
      { key: 'lowStockThreshold', label: 'lowStockThreshold' },
      { key: 'status', label: 'status' },
      { key: 'stockValue', label: 'stockValue' },
      { key: 'id', label: 'id' },
    ]);
  }

  function exportOrders(orders = OrderService.getAll()) {
    const records = orders.map((o) => ({
      id: o.id,
      createdAt: Utils.formatDateTime(o.createdAt),
      customer: o.customer.name,
      email: o.customer.email,
      phone: o.customer.phone,
      items: o.items.map((i) => `${i.quantity} x ${i.name}`).join('; '),
      units: o.itemCount,
      total: o.total.toFixed(2),
      status: o.status,
    }));
    download('orders', records, [
      { key: 'id', label: 'Order' },
      { key: 'createdAt', label: 'Created' },
      { key: 'customer', label: 'Customer' },
      { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' },
      { key: 'items', label: 'Items' },
      { key: 'units', label: 'Units' },
      { key: 'total', label: 'Total' },
      { key: 'status', label: 'Status' },
    ]);
  }

  function exportMovements(movements = InventoryService.getMovements()) {
    const records = movements.map((m) => ({
      ...m,
      when: Utils.formatDateTime(m.timestamp),
      typeLabel: InventoryService.MOVEMENT_LABELS[m.type] || m.type,
    }));
    download('stock-history', records, [
      { key: 'when', label: 'Date' },
      { key: 'productName', label: 'Product' },
      { key: 'sku', label: 'SKU' },
      { key: 'typeLabel', label: 'Type' },
      { key: 'change', label: 'Change' },
      { key: 'before', label: 'Before' },
      { key: 'after', label: 'After' },
      { key: 'reason', label: 'Reason' },
      { key: 'note', label: 'Note' },
      { key: 'refId', label: 'Reference' },
    ]);
  }

  function exportActivity(entries = ActivityService.getAll()) {
    const records = entries.map((e) => ({
      when: Utils.formatDateTime(e.timestamp),
      type: ActivityService.TYPE_LABELS[e.type] || e.type,
      action: e.action,
      description: e.description,
    }));
    download('activity', records, [
      { key: 'when', label: 'Date' },
      { key: 'type', label: 'Area' },
      { key: 'action', label: 'Action' },
      { key: 'description', label: 'Description' },
    ]);
  }

  function productTemplate() {
    const sample = [
      { name: 'Desk Lamp LED', sku: 'HOM-3101', category: 'Home & Kitchen', price: '32.00', stock: 20, lowStockThreshold: 5 },
      { name: 'Sticky Notes, 6 pack', sku: 'STA-4101', category: 'Stationery', price: '4.50', stock: 80, lowStockThreshold: 20 },
    ];
    Utils.downloadFile(
      'stockflow-product-import-template.csv',
      stringify(sample, PRODUCT_COLUMNS.map((c) => ({ key: c, label: c }))),
      'text/csv'
    );
  }

  /* ---------- Product import ---------- */

  /**
   * Parses and validates a product CSV WITHOUT saving anything.
   * Returns a preview the user can confirm.
   */
  function prepareProductImport(text) {
    const rows = parse(text);
    if (rows.length < 2) {
      throw new ValidationError('The file has no product rows. Check that the first row is a header.');
    }

    const headers = rows[0].map((h) => HEADER_ALIASES[h.toLowerCase().replace(/[\s_-]/g, '')] || null);
    const missing = ['name', 'sku', 'category', 'price', 'stock'].filter((col) => !headers.includes(col));
    if (missing.length) {
      throw new ValidationError(`Missing column(s): ${missing.join(', ')}. Download the template to see the expected format.`);
    }

    const defaultThreshold = AppStorage.getSettings().defaultThreshold;
    const seenSkus = new Map();
    const valid = [];
    const errors = [];

    rows.slice(1).forEach((cells, index) => {
      const line = index + 2; // +1 for header, +1 for 1-based line numbers
      const raw = {};
      headers.forEach((key, col) => { if (key) raw[key] = (cells[col] ?? '').trim(); });
      if (raw.lowStockThreshold === undefined || raw.lowStockThreshold === '') raw.lowStockThreshold = defaultThreshold;

      const sku = ProductService.normalizeSku(raw.sku);
      if (sku && seenSkus.has(sku)) {
        errors.push({ line, message: `SKU ${sku} already appears on line ${seenSkus.get(sku)}.` });
        return;
      }
      if (sku) seenSkus.set(sku, line);

      const existing = sku ? ProductService.findBySku(sku) : null;
      try {
        const clean = ProductService.validate(raw, { currentId: existing ? existing.id : null });
        valid.push({ line, data: clean, action: existing ? 'update' : 'create', existingId: existing ? existing.id : null });
      } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        const messages = Object.values(error.fields);
        errors.push({ line, message: messages.length ? messages.join(' ') : error.message });
      }
    });

    return {
      valid,
      errors,
      createCount: valid.filter((r) => r.action === 'create').length,
      updateCount: valid.filter((r) => r.action === 'update').length,
    };
  }

  /** Saves a prepared import. Existing SKUs are updated; stock differences become "import" movements. */
  function commitProductImport(prepared) {
    let created = 0;
    let updated = 0;

    prepared.valid.forEach((row) => {
      if (row.action === 'create') {
        ProductService.create(row.data, { source: 'import' });
        created += 1;
        return;
      }
      const existing = ProductService.getById(row.existingId);
      if (!existing) return;
      const { changes } = ProductService.update(existing.id, row.data);
      const delta = row.data.stock - existing.stock;
      if (delta !== 0) {
        InventoryService.applyChanges([{ productId: existing.id, delta }], {
          type: InventoryService.MOVEMENT_TYPES.IMPORT,
          reason: 'Stock set by CSV import',
        });
      }
      if (changes.length || delta !== 0) updated += 1;
    });

    ActivityService.log(
      ActivityService.TYPES.PRODUCT,
      'imported',
      `Imported products from CSV: ${created} added, ${updated} updated${prepared.errors.length ? `, ${prepared.errors.length} row(s) skipped` : ''}.`
    );
    return { created, updated };
  }

  return {
    parse,
    stringify,
    exportProducts,
    exportOrders,
    exportMovements,
    exportActivity,
    productTemplate,
    prepareProductImport,
    commitProductImport,
  };
})();
