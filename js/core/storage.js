/**
 * storage.js
 * The only file that talks to LocalStorage directly.
 *
 * - All keys are prefixed with "stockflow." so we never clash with other apps on the same origin.
 * - Every write fires a "stockflow:change" event on window. Pages and the alert bell listen to it,
 *   so the UI refreshes after any data change without modules calling each other.
 */
const AppStorage = (() => {
  const PREFIX = 'stockflow.';

  const KEYS = Object.freeze({
    PRODUCTS: 'products',
    ORDERS: 'orders',
    MOVEMENTS: 'movements',
    ACTIVITY: 'activity',
    SETTINGS: 'settings',
    META: 'meta',
  });

  const DEFAULT_SETTINGS = Object.freeze({ defaultThreshold: 5 });

  function notify(key) {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('stockflow:change', { detail: { key } }));
    }
  }

  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (error) {
      console.error(`[AppStorage] Could not read "${key}"`, error);
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch (error) {
      console.error(`[AppStorage] Could not write "${key}"`, error);
      throw new Error('Could not save your changes. Browser storage may be full or disabled.');
    }
    notify(key);
  }

  function remove(key) {
    localStorage.removeItem(PREFIX + key);
    notify(key);
  }

  /** Removes every StockFlow data key (the theme preference is kept). */
  function clearAll() {
    Object.values(KEYS).forEach((key) => localStorage.removeItem(PREFIX + key));
    notify('*');
  }

  function isAvailable() {
    try {
      const testKey = `${PREFIX}__test`;
      localStorage.setItem(testKey, '1');
      localStorage.removeItem(testKey);
      return true;
    } catch {
      return false;
    }
  }

  /** Approximate size of StockFlow data in bytes (UTF-16 → 2 bytes per char). */
  function usageBytes() {
    return Object.values(KEYS).reduce((total, key) => {
      const raw = localStorage.getItem(PREFIX + key) || '';
      return total + raw.length * 2;
    }, 0);
  }

  function getSettings() {
    return { ...DEFAULT_SETTINGS, ...read(KEYS.SETTINGS, {}) };
  }

  function saveSettings(partial) {
    write(KEYS.SETTINGS, { ...getSettings(), ...partial });
  }

  function getMeta() {
    return read(KEYS.META, { seeded: false, orderSeq: 1000 });
  }

  function saveMeta(partial) {
    write(KEYS.META, { ...getMeta(), ...partial });
  }

  return {
    KEYS,
    PREFIX,
    read,
    write,
    remove,
    clearAll,
    isAvailable,
    usageBytes,
    getSettings,
    saveSettings,
    getMeta,
    saveMeta,
  };
})();
