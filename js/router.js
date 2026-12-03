/**
 * router.js
 * Hash-based routing: "#/orders?status=Pending" → OrdersModule.render(root, params).
 * Hash routing works on GitHub Pages and when opening index.html from disk,
 * because the browser never asks the server for these URLs.
 *
 * Every page module exposes:
 *   render(root, params)  — build the page inside a fresh element
 *   refresh()             — redraw its data after a "stockflow:change" event
 */
const Router = (() => {
  const ROUTES = {
    dashboard: { title: 'Dashboard', module: () => DashboardModule },
    products: { title: 'Products', module: () => ProductsModule },
    inventory: { title: 'Inventory', module: () => InventoryModule },
    orders: { title: 'Orders', module: () => OrdersModule },
    activity: { title: 'Activity log', module: () => ActivityModule },
    settings: { title: 'Settings', module: () => SettingsModule },
  };

  const DEFAULT_ROUTE = 'dashboard';
  const LOADING_DELAY = 140; // ms the skeleton is shown — long enough to read as a page change

  let current = null;
  let renderToken = 0;
  let refreshQueued = false;

  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [name, query = ''] = raw.split('?');
    return {
      name: ROUTES[name] ? name : DEFAULT_ROUTE,
      params: new URLSearchParams(query),
    };
  }

  function setActiveNav(name, title) {
    document.querySelectorAll('[data-route]').forEach((link) => {
      const active = link.dataset.route === name;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    document.getElementById('topbar-title').textContent = title;
    document.title = `${title} | StockFlow`;
  }

  function show() {
    const { name, params } = parseHash();
    const route = ROUTES[name];
    const view = document.getElementById('view');

    setActiveNav(name, route.title);
    current = null;
    view.innerHTML = UI.skeletonPage();
    const token = ++renderToken;

    setTimeout(() => {
      if (token !== renderToken) return; // user already navigated somewhere else
      const root = document.createElement('div');
      root.className = 'page';
      view.replaceChildren(root);

      const module = route.module();
      try {
        module.render(root, params);
        current = { name, module };
      } catch (error) {
        console.error(error);
        root.innerHTML = UI.emptyState({
          iconName: 'alert-circle',
          title: 'This page could not be shown',
          text: `${error.message} Try reloading. If it keeps happening, export a backup from Settings and reset the data.`,
        });
      }
      view.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }, LOADING_DELAY);
  }

  /** Several writes happen per action (stock + order + log), so redraw once per frame. */
  function queueRefresh() {
    if (refreshQueued) return;
    refreshQueued = true;
    requestAnimationFrame(() => {
      refreshQueued = false;
      if (current && typeof current.module.refresh === 'function') current.module.refresh();
    });
  }

  function navigate(path) {
    if (location.hash === `#/${path}`) show();
    else location.hash = `#/${path}`;
  }

  function init() {
    window.addEventListener('hashchange', show);
    window.addEventListener('stockflow:change', queueRefresh);
    if (!location.hash) history.replaceState(null, '', `#/${DEFAULT_ROUTE}`);
    show();
  }

  return { init, navigate };
})();
