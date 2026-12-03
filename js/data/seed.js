/**
 * seed.js
 * Fictional demo data so the app isn't empty on first visit.
 * All names use example.com emails — no real customer data.
 *
 * Instead of hard-coding final stock numbers, we start from opening stock and
 * "replay" each order (and one cancellation) with back-dated timestamps.
 * That way products, movements, orders and the activity log always agree.
 */
const SeedData = (() => {
  // [name, sku, category, price, openingStock, lowStockThreshold]
  const PRODUCTS = [
    ['Wireless Mouse M220', 'ELE-1001', 'Electronics', 24.99, 40, 10],
    ['Mechanical Keyboard K87', 'ELE-1002', 'Electronics', 89.0, 14, 5],
    ['USB-C Hub, 7-in-1', 'ELE-1003', 'Electronics', 39.5, 9, 6],
    ['Noise-Cancelling Earbuds', 'ELE-1004', 'Electronics', 129.0, 6, 4],
    ['Laptop Sleeve 14"', 'ACC-1001', 'Accessories', 19.99, 30, 8],
    ['Aluminium Phone Stand', 'ACC-1002', 'Accessories', 14.5, 3, 5],
    ['Braided USB-C Cable 2m', 'ACC-1003', 'Accessories', 9.99, 120, 25],
    ['Ceramic Pour-Over Set', 'HOM-1001', 'Home & Kitchen', 34.0, 12, 4],
    ['Insulated Bottle 750ml', 'HOM-1002', 'Home & Kitchen', 22.0, 25, 8],
    ['Bamboo Desk Organizer', 'HOM-1003', 'Home & Kitchen', 27.5, 2, 3],
    ['A5 Dotted Notebook', 'STA-1001', 'Stationery', 8.75, 60, 15],
    ['Gel Pen Set, 12 colours', 'STA-1002', 'Stationery', 11.2, 18, 10],
    ['Merino Crew Socks', 'APP-1001', 'Apparel', 16.0, 22, 6],
    ['Canvas Tote Bag', 'APP-1002', 'Apparel', 12.0, 0, 5],
  ];

  const CUSTOMERS = [
    { name: 'Farhana Rahman', email: 'farhana.r@example.com', phone: '+880 1711 000101' },
    { name: 'Tanvir Hasan', email: 'tanvir.h@example.com', phone: '+880 1811 000202' },
    { name: 'Nusrat Jahan', email: 'nusrat.j@example.com', phone: '' },
    { name: 'Arif Chowdhury', email: 'arif.c@example.com', phone: '+880 1911 000404' },
    { name: 'Maya Lin', email: 'maya.lin@example.com', phone: '' },
    { name: 'Daniel Brooks', email: 'd.brooks@example.com', phone: '+1 555 010 0606' },
    { name: 'Sadia Islam', email: 'sadia.i@example.com', phone: '' },
    { name: 'Omar Faruk', email: 'omar.f@example.com', phone: '+880 1611 000808' },
    { name: 'Priya Nair', email: 'priya.n@example.com', phone: '' },
    { name: 'Lucas Meyer', email: 'lucas.m@example.com', phone: '+49 30 0000 1010' },
  ];

  // daysAgo, hour, customer index, [[product index, qty]...], final status
  const ORDERS = [
    [6, 10, 0, [[0, 2], [6, 3]], 'Completed'],
    [6, 15, 1, [[1, 1]], 'Completed'],
    [5, 11, 2, [[3, 2], [10, 4]], 'Completed'],
    [5, 17, 3, [[5, 2]], 'Completed'],
    [4, 9, 4, [[8, 3], [7, 1]], 'Shipped'],
    [3, 13, 5, [[2, 4]], 'Completed'],
    [3, 16, 6, [[4, 2], [0, 1]], 'Cancelled'],
    [2, 10, 7, [[11, 9]], 'Processing'],
    [2, 14, 0, [[9, 2]], 'Shipped'],
    [1, 12, 8, [[6, 6], [10, 2], [12, 2]], 'Processing'],
    [0, 9, 9, [[1, 2], [3, 1]], 'Pending'],
    [0, 11, 2, [[0, 3]], 'Pending'],
  ];

  const FLOW = ['Pending', 'Processing', 'Shipped', 'Completed'];

  function at(daysAgo, hour, minute = 0) {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    d.setHours(hour, minute, 0, 0);
    // Keep "today" timestamps in the past so nothing appears to be in the future.
    // Earlier hours stay earlier, so the order of events is preserved.
    if (d.getTime() > Date.now()) {
      const minutesAgo = Math.max(5, 150 - hour * 6 - minute / 10);
      return new Date(Date.now() - minutesAgo * 60 * 1000).toISOString();
    }
    return d.toISOString();
  }

  function addHours(iso, hours) {
    const t = new Date(iso).getTime() + hours * 60 * 60 * 1000;
    return new Date(Math.min(t, Date.now() - 60 * 1000)).toISOString();
  }

  function build() {
    const activity = [];
    const movements = [];
    const log = (type, action, description, timestamp, meta = {}) =>
      activity.push({ id: Utils.createId('ACT'), type, action, description, meta, timestamp });
    const move = (product, change, type, reason, timestamp, refId = null) => {
      const before = product.stock;
      product.stock += change;
      movements.push({
        id: Utils.createId('MOV'), productId: product.id, productName: product.name, sku: product.sku,
        type, reason, note: '', change, before, after: product.stock, refId, timestamp,
      });
    };

    // Products with opening stock, created 12 days ago.
    const products = PRODUCTS.map(([name, sku, category, price, opening, threshold], i) => {
      const createdAt = at(12, 9, i * 3);
      const product = {
        id: `PRD-DEMO${String(i + 1).padStart(2, '0')}`,
        name, sku, category, price, stock: 0, lowStockThreshold: threshold, createdAt, updatedAt: createdAt,
      };
      if (opening > 0) move(product, opening, 'initial', 'Opening stock', createdAt);
      log('product', 'created', `Added product “${name}” (${sku}) at ${Utils.formatMoney(price)} with ${Utils.pluralize(opening, 'unit')} in stock.`, createdAt, { productId: product.id });
      return product;
    });

    // Replay orders oldest → newest.
    let seq = 1000;
    const orders = ORDERS.map(([daysAgo, hour, customerIndex, lines, finalStatus]) => {
      seq += 1;
      const id = `ORD-${seq}`;
      const createdAt = at(daysAgo, hour);
      const customer = CUSTOMERS[customerIndex];
      const items = lines.map(([pi, qty]) => {
        const p = products[pi];
        return { productId: p.id, name: p.name, sku: p.sku, unitPrice: p.price, quantity: qty, lineTotal: Utils.roundMoney(p.price * qty) };
      });
      items.forEach((item, i) => move(products[lines[i][0]], -item.quantity, 'order', `Sold in ${id}`, createdAt, id));

      const order = {
        id, customer: { ...customer }, items,
        itemCount: Utils.sum(items, (i) => i.quantity),
        total: Utils.roundMoney(Utils.sum(items, (i) => i.lineTotal)),
        status: 'Pending', note: '', stockRestored: false,
        statusHistory: [{ status: 'Pending', at: createdAt }],
        createdAt, updatedAt: createdAt,
      };
      log('order', 'created', `Created order ${id} for ${customer.name}: ${Utils.pluralize(order.itemCount, 'item')}, ${Utils.formatMoney(order.total)}.`, createdAt, { orderId: id });

      // Walk the status forward until the final status.
      const steps = finalStatus === 'Cancelled' ? ['Processing'] : FLOW.slice(1, FLOW.indexOf(finalStatus) + 1);
      let when = createdAt;
      steps.forEach((status, i) => {
        when = addHours(when, 3 + i * 5);
        log('order', 'status-changed', `Changed ${id} status from ${order.status} to ${status}.`, when, { orderId: id });
        order.status = status;
        order.statusHistory.push({ status, at: when });
        order.updatedAt = when;
      });

      if (finalStatus === 'Cancelled') {
        when = addHours(when, 4);
        items.forEach((item, i) => move(products[lines[i][0]], item.quantity, 'restore', `Cancelled ${id}`, when, id));
        log('order', 'cancelled', `Cancelled ${id} (was ${order.status}) and restored ${Utils.pluralize(order.itemCount, 'unit')} to stock.`, when, { orderId: id });
        order.status = 'Cancelled';
        order.stockRestored = true;
        order.cancelledAt = when;
        order.cancelReason = 'Customer changed their mind';
        order.statusHistory.push({ status: 'Cancelled', at: when });
        order.updatedAt = when;
      }
      return order;
    });

    // One manual adjustment so the history shows every movement type.
    const bottle = products[8];
    const adjustAt = at(1, 16);
    move(bottle, -1, 'adjustment', 'Damaged or expired', adjustAt);
    movements[movements.length - 1].note = 'Dented in transit';
    log('inventory', 'adjusted', `Removed 1 from “${bottle.name}” (${bottle.stock + 1} → ${bottle.stock}). Reason: Damaged or expired — Dented in transit.`, adjustAt, { productId: bottle.id });

    const byNewest = (a, b) => new Date(b.timestamp) - new Date(a.timestamp);
    return {
      products,
      orders: orders.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
      movements: movements.sort(byNewest),
      activity: activity.sort(byNewest),
      orderSeq: seq,
    };
  }

  /** Replaces all data with fresh demo data. */
  function load() {
    const data = build();
    AppStorage.write(AppStorage.KEYS.PRODUCTS, data.products);
    AppStorage.write(AppStorage.KEYS.ORDERS, data.orders);
    AppStorage.write(AppStorage.KEYS.MOVEMENTS, data.movements);
    AppStorage.write(AppStorage.KEYS.ACTIVITY, data.activity);
    AppStorage.saveMeta({ seeded: true, orderSeq: data.orderSeq });
    ActivityService.log('system', 'demo-loaded', `Loaded demo workspace with ${data.products.length} products and ${data.orders.length} orders.`);
  }

  return { load, build };
})();
