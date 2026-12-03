/**
 * utils.js
 * Small, framework-free helpers shared by every layer of the app.
 * Nothing in here knows about products or orders — it only formats, converts and escapes.
 */
const Utils = (() => {
  const currencyFormatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  const numberFormatter = new Intl.NumberFormat('en-US');

  /** Creates a reasonably unique, readable ID such as "PRD-LX2K9A3F1". */
  function createId(prefix) {
    const time = Date.now().toString(36);
    const random = Math.random().toString(36).slice(2, 7);
    return `${prefix}-${time}${random}`.toUpperCase();
  }

  function formatMoney(value) {
    return currencyFormatter.format(Number(value) || 0);
  }

  function formatNumber(value) {
    return numberFormatter.format(Number(value) || 0);
  }

  function formatDate(iso) {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatTime(iso) {
    return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }

  function formatDateTime(iso) {
    return `${formatDate(iso)}, ${formatTime(iso)}`;
  }

  /** "just now", "5 min ago", "3 h ago", "2 d ago", or a date for anything older than a week. */
  function timeAgo(iso) {
    const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (seconds < 45) return 'just now';
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} h ago`;
    const days = Math.round(hours / 24);
    if (days < 7) return `${days} d ago`;
    return formatDate(iso);
  }

  /** Local calendar day key, e.g. "2026-12-04". Used to group by day. */
  function dayKey(dateLike) {
    const d = new Date(dateLike);
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${month}-${day}`;
  }

  /** Escapes user text before it is placed inside innerHTML (prevents XSS). */
  function escapeHtml(value) {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value ?? '').replace(/[&<>"']/g, (ch) => map[ch]);
  }

  function debounce(fn, wait = 200) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), wait);
    };
  }

  /**
   * Converts form input to a number. Empty strings become NaN instead of 0,
   * so "required" checks don't silently pass.
   */
  function toNumber(value) {
    if (value === '' || value === null || value === undefined) return NaN;
    return Number(value);
  }

  /** Rounds to 2 decimals to avoid floating-point noise like 0.30000000000000004. */
  function roundMoney(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  }

  function sum(list, pick) {
    return list.reduce((total, item) => total + pick(item), 0);
  }

  function pluralize(count, singular, plural = `${singular}s`) {
    return `${formatNumber(count)} ${count === 1 ? singular : plural}`;
  }

  /** Triggers a browser download for generated text content (CSV/JSON). */
  function downloadFile(filename, content, mimeType = 'text/plain') {
    const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Reads a File object as text and returns a Promise. */
  function readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('The file could not be read.'));
      reader.readAsText(file);
    });
  }

  function todayStamp() {
    return dayKey(new Date());
  }

  return {
    createId,
    formatMoney,
    formatNumber,
    formatDate,
    formatTime,
    formatDateTime,
    timeAgo,
    dayKey,
    escapeHtml,
    debounce,
    toNumber,
    roundMoney,
    sum,
    pluralize,
    downloadFile,
    readFileAsText,
    todayStamp,
  };
})();
