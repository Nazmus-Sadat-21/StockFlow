/**
 * activityService.js
 * Append-only audit trail. Other services call ActivityService.log(...) after
 * every important change, so the log is filled in one consistent way.
 */
const ActivityService = (() => {
  const TYPES = Object.freeze({
    PRODUCT: 'product',
    INVENTORY: 'inventory',
    ORDER: 'order',
    SYSTEM: 'system',
  });

  const TYPE_LABELS = {
    product: 'Products',
    inventory: 'Inventory',
    order: 'Orders',
    system: 'System',
  };

  /** Keep the log from growing forever and filling LocalStorage. */
  const MAX_ENTRIES = 1000;

  function getAll() {
    return AppStorage.read(AppStorage.KEYS.ACTIVITY, []);
  }

  /**
   * Records one activity.
   * @param {string} type  One of TYPES
   * @param {string} action  Short machine-friendly verb, e.g. "created", "status-changed"
   * @param {string} description  Human-readable sentence shown in the log
   * @param {object} [meta]  Extra IDs for linking (productId, orderId…)
   */
  function log(type, action, description, meta = {}) {
    const entry = {
      id: Utils.createId('ACT'),
      type,
      action,
      description,
      meta,
      timestamp: new Date().toISOString(),
    };
    const entries = getAll();
    entries.unshift(entry); // newest first
    if (entries.length > MAX_ENTRIES) entries.length = MAX_ENTRIES;
    AppStorage.write(AppStorage.KEYS.ACTIVITY, entries);
    return entry;
  }

  function query({ search = '', type = 'all' } = {}) {
    const term = search.trim().toLowerCase();
    return getAll().filter((entry) => {
      if (type !== 'all' && entry.type !== type) return false;
      if (term && !entry.description.toLowerCase().includes(term)) return false;
      return true;
    });
  }

  function countByType() {
    const counts = { all: 0, product: 0, inventory: 0, order: 0, system: 0 };
    getAll().forEach((entry) => {
      counts.all += 1;
      counts[entry.type] = (counts[entry.type] || 0) + 1;
    });
    return counts;
  }

  function clear() {
    AppStorage.write(AppStorage.KEYS.ACTIVITY, []);
    log(TYPES.SYSTEM, 'log-cleared', 'Cleared the activity log.');
  }

  return { TYPES, TYPE_LABELS, getAll, log, query, countByType, clear };
})();
