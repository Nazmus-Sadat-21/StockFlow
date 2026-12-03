/**
 * Business-rule tests for StockFlow.
 *
 * Run with:  node --test tests/
 *
 * The app uses plain browser <script> files (no build step), so this test loads
 * the same files into a Node "vm" sandbox with a fake localStorage. That way we
 * test the real service code, not a copy of it.
 */
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const FILES = [
  'js/core/utils.js',
  'js/core/errors.js',
  'js/core/storage.js',
  'js/services/activityService.js',
  'js/services/productService.js',
  'js/services/inventoryService.js',
  'js/services/orderService.js',
  'js/services/analyticsService.js',
  'js/services/csvService.js',
  'js/data/seed.js',
];

function createLocalStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    clear: () => data.clear(),
  };
}

/** Loads all service files into a fresh sandbox and returns the globals we need. */
function loadApp() {
  const context = vm.createContext({ localStorage: createLocalStorage(), console, Intl, Date, Math });
  FILES.forEach((file) => {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), context, { filename: file });
  });
  return vm.runInContext(
    '({ ProductService, InventoryService, OrderService, ActivityService, AnalyticsService, CsvService, SeedData, ValidationError, AppStorage })',
    context
  );
}

let app;
let mouse;
let cable;

beforeEach(() => {
  app = loadApp();
  mouse = app.ProductService.create({ name: 'Test Mouse', sku: 'TST-1', category: 'Electronics', price: '20', stock: '10', lowStockThreshold: '3' });
  cable = app.ProductService.create({ name: 'Test Cable', sku: 'TST-2', category: 'Accessories', price: '5.5', stock: '4', lowStockThreshold: '2' });
});

const stockOf = (id) => app.ProductService.getById(id).stock;
const customer = { name: 'Test Customer', email: 'test@example.com' };

/* ---------- Products ---------- */

test('product validation rejects bad input with per-field messages', () => {
  assert.throws(
    () => app.ProductService.create({ name: 'x', sku: '', category: '', price: '-1', stock: '1.5', lowStockThreshold: '' }),
    (err) => err.name === 'ValidationError'
      && ['name', 'sku', 'category', 'price', 'stock', 'lowStockThreshold'].every((f) => f in err.fields)
  );
});

test('SKU must be unique (case-insensitive)', () => {
  assert.throws(
    () => app.ProductService.create({ name: 'Copy', sku: 'tst-1', category: 'Electronics', price: '1', stock: '0', lowStockThreshold: '0' }),
    (err) => /already used/.test(err.fields.sku)
  );
});

test('opening stock is recorded as an "initial" movement', () => {
  const initial = app.InventoryService.getMovements().filter((m) => m.productId === mouse.id);
  assert.equal(initial.length, 1);
  assert.equal(initial[0].type, 'initial');
  assert.equal(initial[0].after, 10);
});

test('editing a product does not change stock and logs the changed fields', () => {
  const { changes } = app.ProductService.update(mouse.id, { ...mouse, price: '25', stock: '999' });
  assert.equal(stockOf(mouse.id), 10);
  assert.equal(changes.length, 1);
  assert.match(app.ActivityService.getAll()[0].description, /price \$20\.00 → \$25\.00/);
});

test('a product in an open order cannot be deleted', () => {
  app.OrderService.create({ customer, items: [{ productId: mouse.id, quantity: 1 }] });
  assert.throws(() => app.ProductService.remove(mouse.id), /open order/);
});

/* ---------- Inventory ---------- */

test('stock can be increased and decreased with history', () => {
  app.InventoryService.adjustStock(mouse.id, { direction: 'increase', quantity: '5', reason: 'Restock from supplier' });
  app.InventoryService.adjustStock(mouse.id, { direction: 'decrease', quantity: '3', reason: 'Damaged or expired' });
  assert.equal(stockOf(mouse.id), 12);
  const [latest] = app.InventoryService.getMovements();
  assert.deepEqual([latest.before, latest.change, latest.after], [15, -3, 12]);
});

test('stock never becomes negative', () => {
  assert.throws(
    () => app.InventoryService.adjustStock(cable.id, { direction: 'decrease', quantity: '5', reason: 'Other' }),
    (err) => /at most 4/.test(err.fields.quantity)
  );
  assert.throws(() => app.InventoryService.applyChanges([{ productId: cable.id, delta: -5 }], { type: 'adjustment' }));
  assert.equal(stockOf(cable.id), 4);
});

test('applyChanges is all-or-nothing', () => {
  assert.throws(() => app.InventoryService.applyChanges(
    [{ productId: mouse.id, delta: -2 }, { productId: cable.id, delta: -99 }],
    { type: 'adjustment' }
  ));
  assert.equal(stockOf(mouse.id), 10, 'first line must not be applied when the second fails');
});

test('low-stock threshold can be configured and drives status', () => {
  assert.equal(app.ProductService.getStockStatus(app.ProductService.getById(cable.id)), 'ok');
  app.InventoryService.setThreshold(cable.id, '4');
  assert.equal(app.ProductService.getStockStatus(app.ProductService.getById(cable.id)), 'low');
  assert.throws(() => app.InventoryService.setThreshold(cable.id, '-1'));
});

/* ---------- Orders ---------- */

test('BR-1: creating an order reduces stock', () => {
  const order = app.OrderService.create({ customer, items: [{ productId: mouse.id, quantity: 3 }, { productId: cable.id, quantity: 1 }] });
  assert.equal(order.status, 'Pending');
  assert.equal(order.total, 65.5);
  assert.equal(stockOf(mouse.id), 7);
  assert.equal(stockOf(cable.id), 3);
});

test('BR-2: order is rejected when stock is insufficient, and nothing changes', () => {
  const ordersBefore = app.OrderService.getAll().length;
  assert.throws(
    () => app.OrderService.create({ customer, items: [{ productId: mouse.id, quantity: 2 }, { productId: cable.id, quantity: 5 }] }),
    /Not enough stock/
  );
  assert.equal(stockOf(mouse.id), 10);
  assert.equal(stockOf(cable.id), 4);
  assert.equal(app.OrderService.getAll().length, ordersBefore);
});

test('duplicate lines for the same product are merged before the stock check', () => {
  assert.throws(() => app.OrderService.create({
    customer,
    items: [{ productId: cable.id, quantity: 3 }, { productId: cable.id, quantity: 2 }],
  }), /Not enough stock/);
});

test('BR-3 + BR-4: cancelling restores stock exactly once', () => {
  const order = app.OrderService.create({ customer, items: [{ productId: mouse.id, quantity: 4 }] });
  assert.equal(stockOf(mouse.id), 6);

  app.OrderService.cancel(order.id);
  assert.equal(stockOf(mouse.id), 10);

  assert.throws(() => app.OrderService.cancel(order.id), /already cancelled/);
  assert.throws(() => app.OrderService.updateStatus(order.id, 'Cancelled'), /already cancelled/);
  assert.equal(stockOf(mouse.id), 10, 'stock must not be restored a second time');
});

test('BR-5: a completed order cannot move back to Pending', () => {
  const order = app.OrderService.create({ customer, items: [{ productId: mouse.id, quantity: 1 }] });
  app.OrderService.updateStatus(order.id, 'Processing');
  app.OrderService.updateStatus(order.id, 'Completed');
  assert.throws(() => app.OrderService.updateStatus(order.id, 'Pending'), /final/);
  assert.throws(() => app.OrderService.cancel(order.id));
  assert.equal(app.OrderService.getById(order.id).status, 'Completed');
});

test('shipped orders cannot be cancelled and status never moves backwards', () => {
  const order = app.OrderService.create({ customer, items: [{ productId: mouse.id, quantity: 1 }] });
  app.OrderService.updateStatus(order.id, 'Shipped');
  assert.throws(() => app.OrderService.updateStatus(order.id, 'Processing'), /forward/);
  assert.throws(() => app.OrderService.cancel(order.id), /shipped/);
});

test('customer details are validated', () => {
  assert.throws(
    () => app.OrderService.create({ customer: { name: 'A', email: 'nope' }, items: [{ productId: mouse.id, quantity: 1 }] }),
    (err) => 'customerName' in err.fields && 'customerEmail' in err.fields
  );
});

test('every important action writes an activity entry with a timestamp', () => {
  const order = app.OrderService.create({ customer, items: [{ productId: mouse.id, quantity: 1 }] });
  app.OrderService.updateStatus(order.id, 'Processing');
  app.OrderService.cancel(order.id);
  const actions = app.ActivityService.getAll().map((e) => `${e.type}:${e.action}`);
  ['product:created', 'order:created', 'order:status-changed', 'order:cancelled'].forEach((a) => assert.ok(actions.includes(a), a));
  app.ActivityService.getAll().forEach((e) => assert.ok(!Number.isNaN(Date.parse(e.timestamp))));
});

/* ---------- Analytics ---------- */

test('dashboard revenue excludes cancelled orders and top sellers are by units', () => {
  const a = app.OrderService.create({ customer, items: [{ productId: mouse.id, quantity: 2 }] }); // 40
  app.OrderService.create({ customer, items: [{ productId: cable.id, quantity: 3 }] }); // 16.5
  app.OrderService.cancel(a.id);
  const stats = app.AnalyticsService.getDashboard();
  assert.equal(stats.totalOrders, 2);
  assert.equal(stats.revenue, 16.5);
  assert.equal(stats.topSelling[0].productId, cable.id);
});

/* ---------- CSV ---------- */

test('CSV parser handles quotes, commas and escaped quotes', () => {
  const rows = app.CsvService.parse('name,sku\r\n"Lamp, ""Pro""",LMP-1\n');
  assert.deepEqual([...rows[1]], ['Lamp, "Pro"', 'LMP-1']);
});

test('CSV import previews creates, updates and errors before saving', () => {
  const csv = [
    'name,sku,category,price,stock,lowStockThreshold',
    'Desk Lamp,LMP-100,Home,30,5,2',
    'Test Mouse,TST-1,Electronics,22,15,3',
    'Bad Row,BAD,Home,-4,1,1',
    'Dupe,LMP-100,Home,1,1,1',
  ].join('\n');
  const preview = app.CsvService.prepareProductImport(csv);
  assert.equal(preview.createCount, 1);
  assert.equal(preview.updateCount, 1);
  assert.equal(preview.errors.length, 2);
  assert.equal(app.ProductService.findBySku('LMP-100'), null, 'preview must not save');

  app.CsvService.commitProductImport(preview);
  assert.equal(app.ProductService.findBySku('LMP-100').stock, 5);
  assert.equal(stockOf(mouse.id), 15);
  assert.equal(app.InventoryService.getMovements()[0].type, 'import');
});

/* ---------- Seed ---------- */

test('demo data is internally consistent (stock = sum of movements)', () => {
  app.SeedData.load();
  const movements = app.InventoryService.getMovements();
  app.ProductService.getAll().forEach((p) => {
    const total = movements.filter((m) => m.productId === p.id).reduce((s, m) => s + m.change, 0);
    assert.equal(p.stock, total, p.name);
    assert.ok(p.stock >= 0);
  });
  const cancelled = app.OrderService.getAll().filter((o) => o.status === 'Cancelled');
  assert.ok(cancelled.every((o) => o.stockRestored));
});
