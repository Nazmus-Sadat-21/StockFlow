/**
 * theme.js
 * Light/dark mode. First visit follows the operating system setting;
 * after the user toggles, their choice is saved in LocalStorage.
 * (index.html also sets the theme in <head> before CSS loads, to avoid a flash.)
 */
const Theme = (() => {
  const KEY = 'stockflow.theme';

  function current() {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function apply(theme) {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0f151d' : '#1d2836');

    // Keep the Settings page radios in sync with the top-bar toggle.
    document.querySelectorAll('input[name="theme"]').forEach((radio) => { radio.checked = radio.value === theme; });

    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      const next = theme === 'dark' ? 'light' : 'dark';
      btn.setAttribute('aria-label', `Switch to ${next} mode`);
      btn.setAttribute('title', `Switch to ${next} mode`);
      btn.innerHTML = UI.icon(theme === 'dark' ? 'sun' : 'moon');
    });
  }

  function init() {
    let saved = null;
    try { saved = localStorage.getItem(KEY); } catch { /* storage blocked */ }
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    apply(saved || (prefersDark ? 'dark' : 'light'));
  }

  function set(theme) {
    try { localStorage.setItem(KEY, theme); } catch { /* ignore */ }
    apply(theme);
  }

  function toggle() {
    set(current() === 'dark' ? 'light' : 'dark');
  }

  return { init, toggle, set, current };
})();
