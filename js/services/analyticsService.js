/**
 * analyticsService.js
 * Read-only calculations for the dashboard and low-stock alerts.
 * Everything is computed from products + orders every time it is called —
 * no cached or hard-coded statistics.
 */
const AnalyticsService = (() => {
  const VELOCITY_WINDOW_DAYS = 14;

  /** Orders that count as sales (everything except Cancelled). */
  function getSalesOrders(orders = OrderService.getAll()) {
    return orders.filter((o) => o.status !== OrderService.STATUS.CANCELLED);
  }

  function getTopSelling(limit = 5, orders = OrderService.getAll()) {
    const totals = new Map();
    getSalesOrders(orders).forEach((order) => {
      order.items.forEach((item) => {
        const row = totals.get(item.productId) || { productId: item.productId, name: item.name, sku: item.sku, units: 0, revenue: 0 };
        row.units += item.quantity;
        row.revenue = Utils.roundMoney(row.revenue + item.lineTotal);
        totals.set(item.productId, row);
      });
    });
    return [...totals.values()]
      .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
      .slice(0, limit);
  }

  /** Revenue and order count for each of the last `days` calendar days (oldest first). */
  function getDailyRevenue(days = 7, orders = OrderService.getAll()) {
    const buckets = [];
    const index = new Map();
    for (let i = days - 1; i >= 0; i -= 1) {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - i);
      const bucket = { key: Utils.dayKey(date), date: date.toISOString(), revenue: 0, orders: 0 };
      buckets.push(bucket);
      index.set(bucket.key, bucket);
    }
    getSalesOrders(orders).forEach((order) => {
      const bucket = index.get(Utils.dayKey(order.createdAt));
      if (bucket) {
        bucket.revenue = Utils.roundMoney(bucket.revenue + order.total);
        bucket.orders += 1;
      }
    });
    return buckets;
  }

  /** Units sold per product in the last N days → used to estimate days of stock left. */
  function getSalesVelocity(windowDays = VELOCITY_WINDOW_DAYS, orders = OrderService.getAll()) {
    const since = Date.now() - windowDays * 24 * 60 * 60 * 1000;
    const units = new Map();
    getSalesOrders(orders)
      .filter((o) => new Date(o.createdAt).getTime() >= since)
      .forEach((o) => o.items.forEach((i) => units.set(i.productId, (units.get(i.productId) || 0) + i.quantity)));

    const perDay = new Map();
    units.forEach((total, productId) => perDay.set(productId, total / windowDays));
    return perDay;
  }

  /**
   * Smart low-stock insights: every low/out product, how many days of stock
   * are left at the current sales pace, and how much to reorder.
   * Reorder target = enough for 14 days of sales, and at least twice the threshold.
   */
  function getRestockInsights() {
    const velocity = getSalesVelocity();
    return ProductService.getAll()
      .filter((p) => ProductService.getStockStatus(p) !== 'ok')
      .map((p) => {
        const dailyRate = velocity.get(p.id) || 0;
        const daysLeft = dailyRate > 0 ? Math.floor(p.stock / dailyRate) : null;
        const target = Math.max(p.lowStockThreshold * 2, Math.ceil(dailyRate * VELOCITY_WINDOW_DAYS), 1);
        return {
          product: p,
          status: ProductService.getStockStatus(p),
          dailyRate,
          daysLeft,
          suggestedQty: Math.max(target - p.stock, 1),
        };
      })
      .sort((a, b) => {
        // Out of stock first, then the product closest to running out.
        if (a.status !== b.status) return a.status === 'out' ? -1 : 1;
        const ratioA = a.product.stock / Math.max(a.product.lowStockThreshold, 1);
        const ratioB = b.product.stock / Math.max(b.product.lowStockThreshold, 1);
        return ratioA - ratioB;
      });
  }

  function getDashboard() {
    const products = ProductService.getAll();
    const orders = OrderService.getAll();
    const sales = getSalesOrders(orders);
    const completed = orders.filter((o) => o.status === OrderService.STATUS.COMPLETED);

    const revenue = Utils.roundMoney(Utils.sum(sales, (o) => o.total));
    const lowStock = products.filter((p) => ProductService.getStockStatus(p) === 'low');
    const outOfStock = products.filter((p) => ProductService.getStockStatus(p) === 'out');

    const statusCounts = {};
    OrderService.STATUS_ORDER.forEach((s) => { statusCounts[s] = 0; });
    orders.forEach((o) => { statusCounts[o.status] += 1; });

    return {
      totalProducts: products.length,
      totalUnits: Utils.sum(products, (p) => p.stock),
      totalOrders: orders.length,
      openOrders: orders.filter(OrderService.isOpen).length,
      revenue,
      completedRevenue: Utils.roundMoney(Utils.sum(completed, (o) => o.total)),
      averageOrderValue: sales.length ? Utils.roundMoney(revenue / sales.length) : 0,
      lowStockCount: lowStock.length,
      outOfStockCount: outOfStock.length,
      recentOrders: [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5),
      topSelling: getTopSelling(5, orders),
      dailyRevenue: getDailyRevenue(7, orders),
      statusCounts,
      restock: getRestockInsights(),
    };
  }

  return { getDashboard, getTopSelling, getDailyRevenue, getRestockInsights, getSalesOrders };
})();
