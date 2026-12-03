# StockFlow

**Smart inventory and order management for a small e-commerce business.**
Built with plain HTML5, CSS3 and vanilla JavaScript (ES6+). Data lives in LocalStorage, and there are no frameworks and no build step.

- **Live demo:** `https://<your-github-username>.github.io/StockFlow/` *(see [Deployment](#deployment))*
- **Repository:** https://github.com/Nazmus-Sadat-21/StockFlow
- **Use cases:** [docs/USE_CASES.md](docs/USE_CASES.md)
- **AI usage report:** [AI_USAGE.md](AI_USAGE.md)

![Dashboard](docs/screenshots/dashboard-light.png)

---

## Contents

1. [Quick start](#quick-start)
2. [Features](#features)
3. [Business rules](#business-rules)
4. [Project structure](#project-structure)
5. [How it works](#how-it-works)
6. [Testing](#testing)
7. [Deployment](#deployment)
8. [Screenshots](#screenshots)
9. [Design notes](#design-notes)
10. [Known limitations](#known-limitations)

---

## Quick start

No install is needed.

**Option 1: open the file**

```bash
git clone https://github.com/Nazmus-Sadat-21/StockFlow.git
cd StockFlow
# double-click index.html, or:
start index.html        # Windows
open index.html         # macOS
```

**Option 2: run a local server** (recommended, behaves exactly like the deployed site)

```bash
npm start               # serves on http://localhost:5500 (uses npx serve)
# or use the VS Code "Live Server" extension
```

On the first visit StockFlow loads a **demo stockroom** (14 products and 12 orders, all with fictional customers using example.com emails), so every screen has something to show.
You can reset or erase it in **Settings**.

**Run the tests** (Node.js 18 or newer):

```bash
npm test
```

---

## Features

### A. Dashboard
- Total products, total orders, total revenue, average order value, and the low-stock and out-of-stock counts.
- Revenue for the last 7 days (bar chart with hover details).
- "Needs restocking" list with days of stock left and a one-click **Restock** button.
- Recent orders (latest 5, click to open), top-selling products by units, and orders by status.
- **Every number is recalculated from stored data on each render.** Nothing is hard-coded.

### B. Product management
- Add, edit and delete products (delete asks for confirmation).
- Each product has a unique ID, name, SKU, category, price, stock and low-stock threshold.
- Validation with a message next to each field: SKU format, **unique SKU**, price > 0, whole-number stock and threshold.
- Search (name, SKU, category), category filter, stock-status filter, and sorting by name, **price** or **stock**.
- SKU suggestion button (next free code for the category).

### C. Inventory management
- Stock levels with a stock meter, where the tick marks the low-stock threshold.
- **Increase or decrease stock** with a reason and an optional note, plus a live "now → after" preview.
- **Configure low-stock thresholds** inline.
- Low-stock and out-of-stock items are flagged everywhere with icon + label + colour.
- **Adjustment history**: every movement (opening stock, manual, order, cancellation, CSV import) with before → after and a link to the related order.
- **Stock can never become negative.**

### D. Order management
- Create orders with several line items, live totals, and per-line stock warnings.
- Order detail view with customer details, items, total and the full **status timeline**.
- Search (order ID, customer, email, product), status filter chips with counts, and sorting.
- Update status (only allowed transitions are offered) and cancel with confirmation.
- Deep links: `#/orders?status=Pending`, `#/orders?view=ORD-1004`.

### E. Activity log
- Records product create/update/delete, stock adjustments, threshold changes, order creation, status changes, cancellations, imports and data resets.
- Each entry has a **description and a timestamp**. Entries are grouped by day and can be filtered by area or searched.
- Export to CSV, or clear the log (with confirmation).

### F. UI/UX
- Responsive layout: **sidebar** on desktop, **icon rail** on tablet and **bottom navigation** on mobile. Tables become cards on phones.
- **Loading states:** boot loader, page skeletons and "Reading file…" during CSV import.
- **Empty states** on every list, each telling you what to do next.
- **Success and error toasts**, plus error messages next to each form field.
- **Confirmation** before every destructive action.
- Keyboard friendly: focus trap in dialogs, Esc to close, and `/` to jump to search.

### Bonus features (all implemented)

| Bonus | Where |
|-------|-------|
| Smart low-stock alerts | Bell in the top bar: days of cover from 14-day sales velocity, a suggested reorder quantity, and a toast when an item drops below its threshold |
| CSV export | Products, orders, stock history, activity log |
| CSV product import | Products → Import CSV: preview of new, updated and invalid rows before saving, plus a downloadable template |
| Dark mode | Follows the OS setting on first visit, can be toggled and is remembered |

### Extras
- JSON **backup and restore**, **reset demo data**, **erase all data** (Settings).
- Default low-stock threshold setting.
- Cross-tab sync: a change in one tab refreshes the other.
- CSV-injection protection on export, and HTML escaping on all user text (XSS-safe rendering).

---

## Business rules

| # | Rule | Enforced in | Test |
|---|------|-------------|------|
| BR-1 | Creating an order reduces stock | `OrderService.create` → `InventoryService.applyChanges` | `BR-1: creating an order reduces stock` |
| BR-2 | No order without enough stock (whole order rejected, nothing changes) | `OrderService.create` checks every line first, and `applyChanges` is all-or-nothing | `BR-2: …` |
| BR-3 | Cancelling restores stock | `OrderService.cancel` | `BR-3 + BR-4: …` |
| BR-4 | Cancelling twice never restores twice | Guarded by `status === 'Cancelled'` **and** a `stockRestored` flag | `BR-3 + BR-4: …` |
| BR-5 | Completed can't go back to Pending | `TRANSITIONS` table: status only moves forward, and Completed/Cancelled are final | `BR-5: …` |
| Inv | Stock never negative | `InventoryService.applyChanges` | `stock never becomes negative` |

Status flow:

```
Pending ──► Processing ──► Shipped ──► Completed
   │             │
   └─────────────┴──► Cancelled  (stock restored once)
```

Other rules: unique SKU; product edits never change stock (stock only changes through inventory or orders, so history stays complete); a product in an open order can't be deleted; orders keep a price/name snapshot.

---

## Project structure

```
StockFlow/
├── index.html                 App shell, SVG icon sprite, script order
├── css/
│   ├── base.css               Design tokens (light + dark), reset, typography
│   ├── layout.css             Sidebar / icon rail / bottom nav, top bar, page frame
│   ├── components.css         Buttons, forms, tables, badges, stock meter, modal, toast
│   └── pages.css              Page-specific styles (dashboard, orders, activity…)
├── js/
│   ├── core/
│   │   ├── utils.js           Formatting, escaping, downloads
│   │   ├── errors.js          ValidationError
│   │   └── storage.js         The only LocalStorage access + change events
│   ├── services/              Business logic only, no DOM
│   │   ├── activityService.js
│   │   ├── productService.js
│   │   ├── inventoryService.js
│   │   ├── orderService.js
│   │   ├── analyticsService.js
│   │   └── csvService.js
│   ├── data/seed.js           Demo data (replays orders so stock is consistent)
│   ├── ui/                    Reusable UI: components, toast, modal, theme, alerts
│   ├── modules/               One file per page
│   │   ├── dashboard.js  products.js  inventory.js
│   │   └── orders.js     activity.js  settings.js
│   ├── router.js              Hash router
│   └── app.js                 Start-up
├── tests/business-rules.test.js
├── docs/
│   ├── USE_CASES.md
│   └── screenshots/
├── assets/                    Logo and favicon
├── README.md
└── AI_USAGE.md
```

---

## How it works

**Layers.** Each layer only calls the one below it:

```
modules (pages)  ──►  services (rules)  ──►  AppStorage  ──►  LocalStorage
      ▲                                           │
      └──────── "stockflow:change" event ◄────────┘
```

- **Services** hold all the rules and never touch the DOM, so they can be tested in Node.
- **AppStorage** fires a `stockflow:change` event on every write. The router redraws the current page and the alert bell updates. Pages never have to call each other to stay in sync.
- **One way to change stock.** `InventoryService.applyChanges()` checks every line, then writes. Orders, cancellations, manual adjustments and CSV imports all use it, so the history is always complete and stock can't go negative.
- **Classic scripts, not ES modules.** Plain `<script>` tags are used so the app also works when `index.html` is opened directly from disk (ES modules are blocked on `file://`). Each file exposes one object, such as `ProductService`, built with the module pattern.
- **Hash routing** (`#/orders`) works on GitHub Pages without server configuration.

LocalStorage keys: `stockflow.products`, `stockflow.orders`, `stockflow.movements`, `stockflow.activity`, `stockflow.settings`, `stockflow.meta`, `stockflow.theme`.

---

## Testing

**Automated (21 tests)**: `npm test`

The service files are loaded into a Node `vm` sandbox with a fake LocalStorage, so the tests run the **same code the browser runs**. They cover:

- product validation and unique SKU
- product edits don't change stock
- delete is blocked for products in open orders
- increasing and decreasing stock, negative stock rejected, all-or-nothing updates
- BR-1 to BR-5, and that shipped orders can't be cancelled
- activity entries are written with timestamps
- dashboard revenue excludes cancelled orders
- the CSV parser (quotes, commas, escaped quotes), and import preview/commit
- demo data is consistent (every product's stock equals the sum of its movements)

**Manual / browser** checks are listed in [AI_USAGE.md](AI_USAGE.md#4-how-the-code-was-tested). These include a click-through smoke test of the real UI in headless Chrome and screenshots at 390px, 820px and 1440px in both themes.

---

## Deployment

### GitHub Pages (recommended)
1. Push the `main` branch to GitHub.
2. Open the repository's **Settings → Pages**.
3. Under **Source** choose **Deploy from a branch**, then **main** and **/ (root)**, and click **Save**.
4. After about a minute the site is live at `https://<username>.github.io/StockFlow/`.

### Netlify / Vercel
Drag the project folder into Netlify Drop, or import the repo with no build command and `.` as the publish directory.

---

## Screenshots

| | |
|---|---|
| ![Dashboard, light](docs/screenshots/dashboard-light.png) | ![Dashboard, dark](docs/screenshots/dashboard-dark.png) |
| Dashboard | Dashboard in dark mode |
| ![Products](docs/screenshots/products.png) | ![Inventory](docs/screenshots/inventory.png) |
| Products | Inventory stock levels |
| ![Stock history](docs/screenshots/stock-history.png) | ![Orders](docs/screenshots/orders.png) |
| Adjustment history | Orders |
| ![Order detail](docs/screenshots/order-detail.png) | ![Activity log](docs/screenshots/activity-log.png) |
| Order detail with status timeline | Activity log (dark) |
| ![Settings](docs/screenshots/settings.png) | ![Mobile and tablet](docs/screenshots/responsive-mobile-tablet.png) |
| Settings | Mobile (390px) and tablet (820px) |

---

## Design notes

The visual idea is a **stockroom**: slate-ink "shelving" for the sidebar, a cool concrete-grey floor, and **amber shelf-label** buttons for the main action on each screen.
Headings and numbers use *Barlow Semi Condensed* (a signage-style face that keeps tables compact). Body text uses *Source Sans 3*.
The signature element is the **stock meter**: a bar for stock on hand with a tick at the low-stock threshold, so you can see at a glance how close each product is to running out.
Status is never shown by colour alone. Every badge has an icon and a label.

---

## Known limitations

- Single user, single browser: LocalStorage isn't shared between devices. Use **Settings → Download backup** to move data.
- LocalStorage holds about 5 MB, so history and the activity log are capped (2,000 and 1,000 entries).
- Prices are in USD, and amounts are rounded to cents at every step.
