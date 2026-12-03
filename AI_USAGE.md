# AI Usage Report

**Assistant used:** Claude (Claude Code, an AI coding agent running in VS Code).
**How it was used:** to analyse the brief, write the use cases, plan the architecture, generate code module by module, write tests, and review the result in a real browser.
Every file was reviewed, run and tested before it was committed. The sections below show where the AI was wrong and what was changed.

---

## 1. Prompts used

### Prompt 1: kickoff (with the assessment PDF attached; grammar lightly cleaned up)

> First, analyse the documents in depth: what they want and what they need in the assessment, and which technology the task requires. Use easy-to-understand code and make the UI/UX responsive for all devices, like a human-designed UI, not an AI one. Create all the .md files they need.
> First, create the use cases to better understand the project and store them in a .md file.
> Build the project component by component and module by module; don't mix up code.
> Implement the bonus criteria, and also implement extra things for a better project.
> Make the project unique.
> There should be at least 8–10 GitHub commits.

### Prompts 2–7: the sub-tasks the work was split into

The kickoff prompt was broken into focused steps. Each step below was a separate instruction, checked before moving to the next one.

**Prompt 2: requirements and use cases**
> Read the StockFlow brief and list every requirement per module (dashboard, products, inventory, orders, activity, UI/UX), the five order business rules, the technology restrictions and the submission items. Turn them into use cases with actor, main flow, alternate flow and the rule each one enforces. Add a status-transition table for orders and a map from each use case to the file that will implement it.

**Prompt 3: architecture**
> Plan a vanilla JS structure with no build step that also works when index.html is opened from disk. Keep business rules in "service" files with no DOM code so they can be unit-tested in Node. One file per page. LocalStorage access in exactly one place.

**Prompt 4: inventory and order rules**
> Write InventoryService.applyChanges(changes, context) as the only function that changes stock. It must validate every line before writing anything, never allow negative stock, and record a movement (before, change, after, reason, reference). Then write OrderService so that creating an order deducts stock, insufficient stock rejects the whole order, cancelling restores stock exactly once even if cancel is called twice, and Completed can never go back to Pending.

**Prompt 5: tests**
> Write tests with node:test that load the real browser script files into a vm sandbox with a fake localStorage, and cover every business rule plus validation, the CSV parser, CSV import and the consistency of the demo data.

**Prompt 6: design**
> Design a UI that doesn't look AI-generated: pick a concept from the subject (a stockroom), a palette of named colours, two typefaces with clear roles, and one signature element. Desktop sidebar, tablet icon rail, mobile bottom navigation. Tables become cards on phones. Loading, empty, error and success states everywhere, and confirmation before destructive actions.

**Prompt 7: bonus and verification**
> Add smart low-stock alerts (days of stock left from recent sales, suggested reorder quantity), CSV export for every list, CSV product import with a preview step, and dark mode. Then open the app in headless Chrome, click through the main flows, take screenshots at mobile, tablet and desktop widths, and fix anything that looks or behaves wrong.

---

## 2. Examples of AI-generated code that was used

### 2.1 All-or-nothing stock changes (`js/services/inventoryService.js`)

This one function is the reason stock can never go negative and failed orders never half-apply.

```js
function applyChanges(changes, context) {
  const products = ProductService.getAll();

  // 1) Check everything first. Track a running total per product in case
  //    the same product appears in more than one line.
  const projected = new Map();
  const plan = changes.map(({ productId, delta }) => {
    const product = products.find((p) => p.id === productId);
    if (!product) throw new ValidationError('A product in this request no longer exists.');
    const available = projected.has(productId) ? projected.get(productId) : product.stock;
    const after = available + delta;
    if (after < 0) {
      throw new ValidationError(`Not enough stock for “${product.name}”: ${available} available, ${Math.abs(delta)} requested.`);
    }
    projected.set(productId, after);
    return { product, delta };
  });

  // 2) Everything is valid, so apply the changes and build the history records.
  // ...
}
```

### 2.2 Cancel exactly once (`js/services/orderService.js`)

```js
// BR-4: never restore stock twice.
if (order.status === STATUS.CANCELLED || order.stockRestored) {
  throw new ValidationError(`${order.id} is already cancelled. Its stock was restored the first time.`);
}
if (!canTransition(order.status, STATUS.CANCELLED)) {
  throw new ValidationError(explainBlockedTransition(order, STATUS.CANCELLED));
}
```

### 2.3 Forward-only status table (`js/services/orderService.js`)

```js
const TRANSITIONS = Object.freeze({
  [STATUS.PENDING]: [STATUS.PROCESSING, STATUS.SHIPPED, STATUS.COMPLETED, STATUS.CANCELLED],
  [STATUS.PROCESSING]: [STATUS.SHIPPED, STATUS.COMPLETED, STATUS.CANCELLED],
  [STATUS.SHIPPED]: [STATUS.COMPLETED],
  [STATUS.COMPLETED]: [],
  [STATUS.CANCELLED]: [],
});
```

### 2.4 Testing browser scripts in Node (`tests/business-rules.test.js`)

```js
function loadApp() {
  const context = vm.createContext({ localStorage: createLocalStorage(), console, Intl, Date, Math });
  FILES.forEach((file) => {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), context, { filename: file });
  });
  return vm.runInContext('({ ProductService, InventoryService, OrderService, /* … */ })', context);
}
```

### 2.5 Smart alert (`js/services/analyticsService.js`)

```js
const dailyRate = velocity.get(p.id) || 0;              // units sold per day, last 14 days
const daysLeft = dailyRate > 0 ? Math.floor(p.stock / dailyRate) : null;
const target = Math.max(p.lowStockThreshold * 2, Math.ceil(dailyRate * 14), 1);
const suggestedQty = Math.max(target - p.stock, 1);
```

---

## 3. Modifications made to AI-generated code

| # | What the AI first produced | What was changed and why |
|---|----------------------------|--------------------------|
| 1 | The LocalStorage wrapper was named `const Storage = …` | Renamed to **`AppStorage`**. `Storage` is a built-in browser interface (`window.Storage`, the type of `localStorage`). Shadowing it is legal but confusing, and it could break any code that expects the real one. |
| 2 | Inventory history showed stock as "5 to 8" | Changed to "5 → 8", which reads faster in a dense table. |
| 3 | Dashboard panels in a 2-column grid | Added `align-items: start`. The revenue chart was stretching to the height of the restock list and leaving a large empty area (seen in the first screenshot). |
| 4 | Toasts in the top-right corner | Moved to the **bottom-right** (and above the bottom nav on mobile). The startup stock alert covered the bell and the "New order" button. |
| 5 | The inventory table showed 6 columns at every width | Added a `hide-tablet` class for the Value column and a minimum width for the product column. At 820px the product names wrapped onto 3 lines and the Adjust button was cut off. |
| 6 | `Modal.close()` only faded out the old dialog | The old dialog now **drops its `id="modal-title"`** while fading. For 180 ms two elements shared the id, so the new dialog's `aria-labelledby` could point at the old title. The UI smoke test caught this. |
| 7 | The demo seed clamped "future" timestamps to the same minute | Timestamps are now **staggered** by hour, so today's two demo orders keep their order (ORD-1012 after ORD-1011). |
| 8 | Products and inventory had only `ok / low / out` filters | Added an **`attention`** filter (low + out) so the "Review" link and the alert bell open a list of exactly what needs restocking. |
| 9 | `npm test` used `node --test tests/` | Changed to the explicit file path. Node 24 treats a directory argument as a module path and fails with `MODULE_NOT_FOUND`. |

---

## 4. How the code was tested

### 4.1 Automated unit tests: `npm test` (21 passing)

```
✔ product validation rejects bad input with per-field messages
✔ SKU must be unique (case-insensitive)
✔ opening stock is recorded as an "initial" movement
✔ editing a product does not change stock and logs the changed fields
✔ a product in an open order cannot be deleted
✔ stock can be increased and decreased with history
✔ stock never becomes negative
✔ applyChanges is all-or-nothing
✔ low-stock threshold can be configured and drives status
✔ BR-1: creating an order reduces stock
✔ BR-2: order is rejected when stock is insufficient, and nothing changes
✔ duplicate lines for the same product are merged before the stock check
✔ BR-3 + BR-4: cancelling restores stock exactly once
✔ BR-5: a completed order cannot move back to Pending
✔ shipped orders cannot be cancelled and status never moves backwards
✔ customer details are validated
✔ every important action writes an activity entry with a timestamp
✔ dashboard revenue excludes cancelled orders and top sellers are by units
✔ CSV parser handles quotes, commas and escaped quotes
✔ CSV import previews creates, updates and errors before saving
✔ demo data is internally consistent (stock = sum of movements)
ℹ tests 21  pass 21  fail 0
```

### 4.2 UI smoke test in a real browser (26 checks passing)

A small harness page loaded `index.html` in an iframe in headless Chrome and drove the real UI: typing into forms, clicking buttons and answering confirm dialogs. It then checked both the screen and the stored data:

- create an order through the form → live total `$49.98`, stock 35 → 33 (BR-1)
- order 9999 units → inline warning, error toast, order count unchanged (BR-2)
- move to Processing → cancel → confirm → stock back to 35 (BR-3), and the cancel button is gone; a second cancel is rejected (BR-4)
- open a Completed order → no status controls, and the dialog says completed orders are final (BR-5)
- submit an invalid product → errors next to name, SKU (duplicate), category and price; then create it with the suggested SKU
- search filters the list; deleting a product in an open order is blocked
- remove 10 from a product with 4 → preview flags it as not allowed, field error shown, stock unchanged; add 6 → 10
- inline threshold edit saves; history tab lists movements; the activity log shows every action
- dashboard numbers render; the theme toggles; the alert bell lists the low-stock items

### 4.3 Visual checks
- Screenshots at **1440px**, **820px (tablet)** and **390px (mobile)**, in **light and dark** mode (see `docs/screenshots/`).
- Checked by eye for overflow, overlapping elements and readability. Fixes 3, 4 and 5 in the table above came from this step.
- Every JS file passed `node --check` (syntax) before committing.

---

## 5. An incorrect AI suggestion and how it was handled

### Example A: naming the storage module `Storage`
The first version of `js/core/storage.js` declared `const Storage = (() => { … })();`.
**Problem:** browsers already have a global `Storage` interface (the class behind `localStorage` and `sessionStorage`). A top-level `const` silently shadows it for every script on the page. That is confusing for anyone reading the code, and it breaks checks like `localStorage instanceof Storage`.
**Fix:** renamed it to `AppStorage` everywhere and re-ran the tests.

### Example B: a failing test that was actually a wrong test
The CSV parser test first failed with:

```
AssertionError: Values have same structure but are not reference-equal:
  [ 'Lamp, "Pro"', 'LMP-1' ]
```

The values were identical, so "fixing" the parser would have been the wrong response.
**Investigation:** the array was created inside the `vm` sandbox, so it has the sandbox's `Array.prototype`. `assert.deepStrictEqual` compares prototypes too, so arrays from two different realms are never strictly equal.
**Fix:** the test copies the array into the test's own realm first (`[...rows[1]]`). The parser was correct and was left unchanged.

### Example C: duplicate dialog ids (caught by testing, not by reading)
The smoke test step "confirm dialog shown" failed even though clicking "Cancel order" in the dialog worked. The test read `#modal-title` and got the **old** dialog's title, which was still fading out. This was a real accessibility bug, fixed as described in modification #6.

---

## 6. What I made sure I understand

- Why `applyChanges` validates first and writes second, and why a running total is needed when the same product appears twice.
- Why cancel is guarded by both `status` and `stockRestored`.
- How the `stockflow:change` event keeps every page in sync without pages calling each other.
- Why the app uses classic `<script>` tags instead of ES modules (`file://` support), and why hash routing is used (GitHub Pages).
- How the tests load browser code into Node with `vm`.
