/**
 * products.js — Products page
 * List with search / category / status filters and sorting, add & edit form,
 * delete with confirmation, CSV import (with preview) and CSV export.
 * All rules live in ProductService; this file only handles the screen.
 */
const ProductsModule = (() => {
  const esc = Utils.escapeHtml;

  const state = { search: '', category: 'all', status: 'all', sort: 'name-asc' };
  let root = null;

  const SORT_OPTIONS = [
    { value: 'name-asc', label: 'Name, A to Z' },
    { value: 'price-asc', label: 'Price, low to high' },
    { value: 'price-desc', label: 'Price, high to low' },
    { value: 'stock-asc', label: 'Stock, low to high' },
    { value: 'stock-desc', label: 'Stock, high to low' },
    { value: 'newest', label: 'Newest first' },
  ];

  const STATUS_OPTIONS = [
    { value: 'all', label: 'Any stock status' },
    { value: 'ok', label: 'In stock' },
    { value: 'attention', label: 'Low or out of stock' },
    { value: 'low', label: 'Low stock' },
    { value: 'out', label: 'Out of stock' },
  ];

  /* ---------- Page ---------- */

  function render(container, params) {
    root = container;
    if (params && params.get('status')) state.status = params.get('status');

    root.innerHTML = `
      ${UI.pageHead({
        title: 'Products',
        subtitle: 'Everything you sell, with price and stock on hand.',
        actions: `
          <button class="btn" type="button" data-action="import">${UI.icon('upload')}Import CSV</button>
          <button class="btn" type="button" data-action="export">${UI.icon('download')}Export CSV</button>
          <button class="btn btn--primary" type="button" data-action="add">${UI.icon('plus')}Add product</button>`,
      })}
      <section class="panel">
        <div class="toolbar">
          <label class="search">
            ${UI.icon('search')}
            <span class="visually-hidden">Search products</span>
            <input class="input" type="search" data-search name="search" placeholder="Search by name, SKU or category" value="${esc(state.search)}" autocomplete="off">
          </label>
          <label><span class="visually-hidden">Category</span><select class="select" name="category"></select></label>
          <label><span class="visually-hidden">Stock status</span><select class="select" name="status">${UI.options(STATUS_OPTIONS, state.status)}</select></label>
          <label><span class="visually-hidden">Sort by</span><select class="select" name="sort">${UI.options(SORT_OPTIONS, state.sort)}</select></label>
          <span class="toolbar__count" data-count></span>
        </div>
        <div data-list></div>
      </section>`;

    bindEvents();
    refresh();
  }

  function bindEvents() {
    const onSearch = Utils.debounce((value) => {
      state.search = value;
      renderList();
    }, 150);

    root.addEventListener('input', (e) => {
      if (e.target.name === 'search') onSearch(e.target.value);
    });

    root.addEventListener('change', (e) => {
      if (['category', 'status', 'sort'].includes(e.target.name)) {
        state[e.target.name] = e.target.value;
        renderList();
      }
    });

    root.addEventListener('click', (e) => {
      const button = e.target.closest('[data-action]');
      if (!button) return;
      const { action, id } = button.dataset;
      if (action === 'add') openForm();
      if (action === 'edit') openForm(id);
      if (action === 'delete') confirmDelete(id);
      if (action === 'import') openImport();
      if (action === 'export') exportCsv();
      if (action === 'clear-filters') clearFilters();
    });
  }

  function refresh() {
    if (!root || !root.isConnected) return;
    renderCategoryOptions();
    renderList();
  }

  function renderCategoryOptions() {
    const select = root.querySelector('select[name="category"]');
    const categories = ProductService.getUsedCategories();
    if (state.category !== 'all' && !categories.includes(state.category)) state.category = 'all';
    select.innerHTML = UI.options(
      [{ value: 'all', label: 'All categories' }, ...categories.map((c) => ({ value: c, label: c }))],
      state.category
    );
  }

  function currentList() {
    return ProductService.query(state);
  }

  function renderList() {
    const list = currentList();
    const total = ProductService.getAll().length;
    const slot = root.querySelector('[data-list]');
    root.querySelector('[data-count]').textContent = total ? `Showing ${list.length} of ${total}` : '';

    if (!total) {
      slot.innerHTML = UI.emptyState({
        iconName: 'box',
        title: 'No products yet',
        text: 'Add your first product, or import a list from a CSV file.',
        action: `<button class="btn btn--primary" type="button" data-action="add">${UI.icon('plus')}Add product</button>`,
      });
      return;
    }

    if (!list.length) {
      slot.innerHTML = UI.emptyState({
        iconName: 'search',
        title: 'No products match these filters',
        text: 'Try a different search term or clear the filters.',
        action: '<button class="btn" type="button" data-action="clear-filters">Clear filters</button>',
      });
      return;
    }

    slot.innerHTML = `
      <div class="table-wrap">
        <table class="table table--stack">
          <thead>
            <tr>
              <th scope="col">Product</th>
              <th scope="col">SKU</th>
              <th scope="col" class="is-right">Price</th>
              <th scope="col">Stock</th>
              <th scope="col">Status</th>
              <th scope="col" class="is-actions"><span class="visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>${list.map(rowHtml).join('')}</tbody>
        </table>
      </div>`;
  }

  function rowHtml(p) {
    return `
      <tr>
        <td class="is-primary">
          <div class="cell-title">${esc(p.name)}</div>
          <div class="cell-sub">${esc(p.category)}</div>
        </td>
        <td data-label="SKU"><span class="mono">${esc(p.sku)}</span></td>
        <td data-label="Price" class="is-right num">${Utils.formatMoney(p.price)}</td>
        <td data-label="Stock">${UI.stockMeter(p)}</td>
        <td data-label="Status">${UI.stockBadge(p)}</td>
        <td class="is-actions">
          <button class="icon-btn icon-btn--sm" type="button" data-action="edit" data-id="${p.id}" aria-label="Edit ${esc(p.name)}" title="Edit">${UI.icon('edit')}</button>
          <button class="icon-btn icon-btn--sm icon-btn--danger" type="button" data-action="delete" data-id="${p.id}" aria-label="Delete ${esc(p.name)}" title="Delete">${UI.icon('trash')}</button>
        </td>
      </tr>`;
  }

  function clearFilters() {
    Object.assign(state, { search: '', category: 'all', status: 'all' });
    root.querySelector('[name="search"]').value = '';
    root.querySelector('[name="status"]').value = 'all';
    renderCategoryOptions();
    renderList();
  }

  /* ---------- Add / edit ---------- */

  function openForm(productId = null) {
    const product = productId ? ProductService.getById(productId) : null;
    if (productId && !product) {
      Toast.error('This product no longer exists.');
      return;
    }
    const isEdit = Boolean(product);
    const defaults = { name: '', sku: '', category: '', price: '', stock: '0', lowStockThreshold: AppStorage.getSettings().defaultThreshold };
    const v = product || defaults;

    const stockField = isEdit
      ? `<div class="field">
           <span class="field__label">Current stock</span>
           ${UI.stockMeter(product)}
           <span class="field__hint">Stock changes go through <button class="btn btn--ghost btn--sm" type="button" data-adjust>Adjust stock</button> so every change is in the history.</span>
         </div>`
      : UI.field({
          label: 'Opening stock',
          name: 'stock',
          control: `<input class="input" name="stock" type="number" min="0" step="1" inputmode="numeric" value="${esc(v.stock)}" required>`,
        });

    const content = `
      <form novalidate>
        <div class="form-grid">
          ${UI.field({
            label: 'Product name',
            name: 'name',
            className: 'span-2',
            control: `<input class="input" name="name" maxlength="80" value="${esc(v.name)}" placeholder="e.g. Wireless Mouse M220" required>`,
          })}
          ${UI.field({
            label: 'Category',
            name: 'category',
            control: `<input class="input" name="category" list="category-list" maxlength="40" value="${esc(v.category)}" placeholder="Pick or type a new one" required>
                      <datalist id="category-list">${ProductService.getCategories().map((c) => `<option value="${esc(c)}">`).join('')}</datalist>`,
          })}
          ${UI.field({
            label: 'SKU',
            name: 'sku',
            hint: 'Unique code. Letters, numbers and dashes.',
            control: `<div class="input-group">
                        <input class="input mono" name="sku" maxlength="20" value="${esc(v.sku)}" placeholder="ELE-1042" autocapitalize="characters" required>
                        <button class="btn" type="button" data-suggest-sku title="Suggest the next free SKU for this category">${UI.icon('wand')}<span class="visually-hidden">Suggest SKU</span></button>
                      </div>`,
          })}
          ${UI.field({
            label: 'Price',
            name: 'price',
            control: `<div class="input-prefix"><span>$</span><input class="input" name="price" type="number" min="0.01" step="0.01" inputmode="decimal" value="${esc(v.price)}" required></div>`,
          })}
          ${UI.field({
            label: 'Low-stock threshold',
            name: 'lowStockThreshold',
            hint: 'Flag the product when stock falls to this number or below.',
            control: `<input class="input" name="lowStockThreshold" type="number" min="0" step="1" inputmode="numeric" value="${esc(v.lowStockThreshold)}" required>`,
          })}
          <div class="span-2">${stockField}</div>
        </div>
        <div class="form-actions">
          <button class="btn" type="button" data-modal-close>Cancel</button>
          <button class="btn btn--primary" type="submit">${isEdit ? 'Save changes' : 'Add product'}</button>
        </div>
      </form>`;

    Modal.open({
      title: isEdit ? `Edit ${product.name}` : 'Add product',
      content,
      onMount(dialog, close) {
        const form = dialog.querySelector('form');

        dialog.querySelector('[data-suggest-sku]').addEventListener('click', () => {
          form.sku.value = ProductService.suggestSku(form.category.value);
          form.sku.focus();
        });

        const adjust = dialog.querySelector('[data-adjust]');
        if (adjust) adjust.addEventListener('click', () => InventoryModule.openAdjust(product.id));

        // Clear a field's error as soon as the user edits it.
        form.addEventListener('input', (e) => {
          const field = e.target.closest('.field');
          if (field) field.classList.remove('is-invalid');
        });

        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const values = UI.formValues(form);
          try {
            if (isEdit) {
              const { product: saved, changes } = ProductService.update(product.id, values);
              if (changes.length) Toast.success(`Saved changes to “${saved.name}”.`);
              else Toast.info('Nothing changed, so there was nothing to save.');
            } else {
              const created = ProductService.create(values);
              Toast.success(`Added “${created.name}” with ${Utils.pluralize(created.stock, 'unit')} in stock.`);
            }
            close();
          } catch (error) {
            UI.handleFormError(form, error);
          }
        });
      },
    });
  }

  /* ---------- Delete ---------- */

  async function confirmDelete(productId) {
    const product = ProductService.getById(productId);
    if (!product) return;
    const ok = await Modal.confirm({
      title: 'Delete product?',
      message: `“${product.name}” (${product.sku}) and its ${Utils.pluralize(product.stock, 'unit')} in stock will be removed. Past orders keep their copy of the product details. This can't be undone.`,
      confirmLabel: 'Delete product',
    });
    if (!ok) return;
    try {
      ProductService.remove(productId);
      Toast.success(`Deleted “${product.name}”.`);
    } catch (error) {
      Toast.fromError(error);
    }
  }

  /* ---------- CSV ---------- */

  function exportCsv() {
    const list = currentList();
    if (!list.length) {
      Toast.info('There are no products to export with the current filters.');
      return;
    }
    CsvService.exportProducts(list);
    Toast.success(`Exported ${Utils.pluralize(list.length, 'product')} to CSV.`);
  }

  function openImport() {
    Modal.open({
      title: 'Import products from CSV',
      content: `
        <p class="text-muted">Columns: <span class="mono">name, sku, category, price, stock, lowStockThreshold</span>.
        Rows with an existing SKU update that product. You'll see a preview before anything is saved.</p>
        <label class="dropzone" style="margin-top:14px" data-dropzone>
          ${UI.icon('file', 'icon--lg')}
          <strong>Choose a CSV file</strong>
          <span>or drop it here</span>
          <input type="file" accept=".csv,text/csv" class="visually-hidden" data-file>
        </label>
        <div data-preview></div>
        <div class="form-actions">
          <button class="btn btn--ghost spacer" type="button" data-template>${UI.icon('download')}Download template</button>
          <button class="btn" type="button" data-modal-close>Cancel</button>
          <button class="btn btn--primary" type="button" data-commit disabled>Import</button>
        </div>`,
      onMount(dialog, close) {
        const fileInput = dialog.querySelector('[data-file]');
        const dropzone = dialog.querySelector('[data-dropzone]');
        const preview = dialog.querySelector('[data-preview]');
        const commit = dialog.querySelector('[data-commit]');
        let prepared = null;

        dialog.querySelector('[data-template]').addEventListener('click', CsvService.productTemplate);

        async function handleFile(file) {
          if (!file) return;
          prepared = null;
          commit.disabled = true;
          if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') {
            preview.innerHTML = `<div class="notice notice--danger" style="margin-top:14px">${UI.icon('alert-circle')}“${esc(file.name)}” isn't a CSV file.</div>`;
            return;
          }
          preview.innerHTML = `<div class="notice" style="margin-top:14px"><span class="spinner"></span>Reading ${esc(file.name)}…</div>`;
          try {
            const text = await Utils.readFileAsText(file);
            prepared = CsvService.prepareProductImport(text);
            showPreview(file.name);
          } catch (error) {
            preview.innerHTML = `<div class="notice notice--danger" style="margin-top:14px">${UI.icon('alert-circle')}${esc(error.message)}</div>`;
            if (!(error instanceof ValidationError)) console.error(error);
          }
        }

        function showPreview(fileName) {
          const { createCount, updateCount, errors, valid } = prepared;
          preview.innerHTML = `
            <div class="import-summary">
              <span class="badge badge--neutral">${UI.icon('file')}${esc(fileName)}</span>
              <span class="badge badge--ok">${UI.icon('plus')}${createCount} new</span>
              <span class="badge badge--processing">${UI.icon('refresh')}${updateCount} to update</span>
              ${errors.length ? `<span class="badge badge--out">${UI.icon('alert-triangle')}${Utils.pluralize(errors.length, 'row')} skipped</span>` : ''}
            </div>
            ${errors.length ? `<ul class="import-errors">${errors.map((er) => `<li>Line ${er.line}: ${esc(er.message)}</li>`).join('')}</ul>` : ''}`;
          commit.disabled = valid.length === 0;
          commit.textContent = valid.length ? `Import ${Utils.pluralize(valid.length, 'product')}` : 'Nothing to import';
        }

        fileInput.addEventListener('change', () => handleFile(fileInput.files[0]));
        ['dragenter', 'dragover'].forEach((type) => dropzone.addEventListener(type, (e) => {
          e.preventDefault();
          dropzone.classList.add('is-dragging');
        }));
        ['dragleave', 'drop'].forEach((type) => dropzone.addEventListener(type, () => dropzone.classList.remove('is-dragging')));
        dropzone.addEventListener('drop', (e) => {
          e.preventDefault();
          handleFile(e.dataTransfer.files[0]);
        });

        commit.addEventListener('click', () => {
          if (!prepared) return;
          try {
            const { created, updated } = CsvService.commitProductImport(prepared);
            Toast.success(`Import finished: ${created} added, ${updated} updated.`);
            close();
          } catch (error) {
            Toast.fromError(error);
          }
        });
      },
    });
  }

  return { render, refresh, openForm };
})();
