# StockFlow — Use Cases

This document describes **who** uses StockFlow, **what** they need to do, and the **rules** the
system must enforce. It was written before any code, and every module in `js/` maps back to one
of the use cases below.

---

## 1. Actors

| Actor | Description |
|-------|-------------|
| **Admin** | The only human user. An internal staff member who manages products, stock and customer orders. There is no login: the app runs in one browser and stores its data in LocalStorage. |
| **System** | StockFlow itself. It enforces business rules, recalculates statistics, records stock movements and writes the activity log automatically. |

---

## 2. Core data

| Entity | Key fields |
|--------|-----------|
| **Product** | `id` (unique), `name`, `sku` (unique, upper-case), `category`, `price`, `stock`, `lowStockThreshold`, `createdAt`, `updatedAt` |
| **Stock movement** | `id`, `productId`, `productName`, `sku`, `type` (`initial`, `adjustment`, `order`, `restore`, `import`), `change` (+/-), `before`, `after`, `reason`, `note`, `refId`, `timestamp` |
| **Order** | `id` (`ORD-1001`…), `customer {name, email, phone}`, `items[] {productId, name, sku, unitPrice, quantity, lineTotal}`, `total`, `status`, `stockRestored`, `statusHistory[]`, `createdAt`, `updatedAt` |
| **Activity** | `id`, `type` (`product`, `inventory`, `order`, `system`), `action`, `description`, `timestamp` |

**Stock status** (calculated, never stored):

| Status | Rule |
|--------|------|
| Out of stock | `stock === 0` |
| Low stock | `0 < stock <= lowStockThreshold` |
| In stock | `stock > lowStockThreshold` |

---

## 3. Use cases

### Module A — Dashboard

#### UC-A1 · View business overview
- **Actor:** Admin
- **Main flow:**
  1. Admin opens the app (the dashboard is the default page).
  2. System calculates the following from stored data **at render time**: total products, total orders, total revenue, average order value, and the low-stock and out-of-stock counts.
  3. System shows recent orders (latest 5), top-selling products (by units, cancelled orders excluded), revenue for the last 7 days, and a breakdown of orders by status.
- **Rules:**
  - Revenue = sum of `total` for every order that is **not Cancelled**.
  - Nothing on the dashboard is hard-coded. Every number is derived from products and orders.
- **Alternate flow:** if there are no orders yet, each panel shows an empty state with a "Create order" action.

#### UC-A2 · Act on low stock from the dashboard
- Admin sees the "Needs restocking" panel, which lists each product at or below its threshold along with how many days of stock are left at the current sales pace.
- Admin clicks **Restock**. The stock adjustment dialog (UC-C2) opens with a suggested quantity already filled in.

---

### Module B — Product Management

#### UC-B1 · Add a product
- **Main flow:**
  1. Admin clicks **Add product** and fills in name, SKU, category, price, opening stock and low-stock threshold.
  2. System validates the input (see rules).
  3. System creates the product with a unique ID and records an `initial` stock movement if the opening stock is greater than 0.
  4. System logs "Added product …" to the activity log and shows a success message.
- **Validation rules:**
  - Name: 2–80 characters.
  - SKU: required, 3–20 characters (letters, numbers or dashes), stored upper-case, **unique** across all products.
  - Category: required (pick an existing one or type a new one).
  - Price: a number greater than 0.
  - Opening stock and threshold: whole numbers, 0 or more.
- **Alternate flow:** if any input is invalid, nothing is saved. Each invalid field shows its own message.

#### UC-B2 · Edit a product
- Admin edits name, SKU, category, price or threshold.
- **Stock is not editable here.** Stock can only change through inventory adjustments or orders, so every change has a history entry. The form shows current stock read-only with a link to adjust it.
- System logs exactly which fields changed (for example "price $20.00 → $25.00").
- If nothing changed, the system says so and does not write a log entry.

#### UC-B3 · Delete a product
- Admin clicks delete and the system asks for **confirmation**.
- **Rule:** a product that is part of an **open order** (Pending, Processing or Shipped) cannot be deleted. The system names the blocking orders.
- Orders keep a snapshot of product name, SKU and price, so past orders still display correctly after a product is deleted.

#### UC-B4 · Search, filter and sort products
- Search by name, SKU or category (case-insensitive, updates as you type).
- Filter by category and by stock status.
- Sort by name, price (low→high, high→low), stock (low→high, high→low) or newest.

#### UC-B5 · Import products from CSV *(bonus)*
- Admin uploads a CSV with the columns `name, sku, category, price, stock, lowStockThreshold`.
- System parses it and shows a **preview**: rows that will be added, rows that will update an existing SKU, and rows with errors (with line numbers).
- Admin confirms and the valid rows are imported. Stock differences on updated rows are recorded as `import` movements.

#### UC-B6 · Export products to CSV *(bonus)*
- Downloads the current (filtered) product list as a CSV file.

---

### Module C — Inventory Management

#### UC-C1 · View current stock
- Admin sees every product with its stock meter, threshold, status and stock value.
- A summary shows units on hand, total stock value, and the low-stock and out-of-stock counts.
- Admin can filter by status and search by name or SKU.

#### UC-C2 · Increase or decrease stock
- **Main flow:**
  1. Admin chooses **Adjust**, picks *Add stock* or *Remove stock*, then enters quantity, reason and an optional note.
  2. System shows a live preview: `current → new`.
  3. On save, the system updates stock, records a movement (before, after, reason) and logs the activity.
- **Rules:**
  - Quantity must be a whole number greater than 0.
  - A reason is required.
  - **Stock must never become negative.** Removing more than is available is rejected, and stock stays unchanged.

#### UC-C3 · Configure low-stock threshold
- Admin changes the threshold inline in the stock table.
- Must be a whole number ≥ 0. The change is logged.

#### UC-C4 · View stock adjustment history
- A chronological list of every movement: time, product, type, change (+/-), before → after, reason, reference (for example the order ID).
- Filter by movement type, search by product, export to CSV.

#### UC-C5 · Smart low-stock alerts *(bonus)*
- A bell in the top bar shows how many products are low or out of stock.
- Opening it lists each product with days of cover (based on the last 14 days of sales) and a suggested reorder quantity.
- When an order or adjustment pushes a product **below** its threshold, the system shows a warning toast immediately.

---

### Module D — Order Management

#### UC-D1 · Create a customer order
- **Main flow:**
  1. Admin clicks **New order** and enters the customer's name (required), email and phone (optional, validated if present).
  2. Admin adds one or more line items (product + quantity). The form shows available stock and a live total.
  3. System validates and then **checks stock for every line before changing anything**.
  4. System creates the order (status **Pending**), **deducts stock** for each item, records `order` movements and logs the activity.
- **Business rules:**
  - **BR-1:** Creating an order automatically reduces product stock.
  - **BR-2:** If any line has insufficient stock, the **whole order is rejected** and no stock changes (all-or-nothing).
  - The same product added twice is merged into one line.
  - Prices are captured at order time (a snapshot), so later price edits do not change existing orders.

#### UC-D2 · View order details
- Customer info, line items, total, current status, full status timeline and allowed next actions.

#### UC-D3 · Search and filter orders
- Search by order ID, customer name or email, or product name.
- Filter by status (with counts per status) and sort by newest, oldest or highest total.

#### UC-D4 · Update order status
- Allowed transitions (status only moves forward):

| From \ To | Processing | Shipped | Completed | Cancelled |
|-----------|:---------:|:-------:|:---------:|:---------:|
| **Pending** | ✔ | ✔ | ✔ | ✔ |
| **Processing** | — | ✔ | ✔ | ✔ |
| **Shipped** | — | — | ✔ | ✖ |
| **Completed** | ✖ | ✖ | ✖ | ✖ |
| **Cancelled** | ✖ | ✖ | ✖ | ✖ |

- **BR-5:** A Completed order can never move back to Pending (or to any other status). Completed and Cancelled are final.
- Every change is appended to `statusHistory` and logged.

#### UC-D5 · Cancel an order
- Admin clicks **Cancel order** and the system asks for **confirmation**.
- **BR-3:** Cancelling restores the stock of every item and records `restore` movements.
- **BR-4:** Cancelling an order that is already cancelled is rejected, so stock is **never restored twice**. This is guarded by both the `Cancelled` status and a `stockRestored` flag.
- Shipped orders cannot be cancelled (the goods have already left).

#### UC-D6 · Export orders to CSV *(bonus)*

---

### Module E — Activity Log

#### UC-E1 · View activity
- Every important action is recorded with a **description and timestamp**:
  - product created, updated or deleted
  - inventory adjustment and threshold change
  - order created, status changed or cancelled
  - CSV import and data reset
- Entries are grouped by day (Today, Yesterday, date) and can be filtered by type or searched.

#### UC-E2 · Export or clear the log
- Export to CSV. Clearing the log needs confirmation.

---

### Module F — UI/UX

| Requirement | How it is met |
|-------------|---------------|
| Responsive | Full sidebar on desktop (≥1100px), icon rail on tablet (720–1099px), bottom navigation on mobile (<720px). Tables turn into stacked cards on small screens. |
| Loading states | Boot loader on first load and a skeleton placeholder while a page renders. The import preview shows "Reading file…". |
| Empty states | Every list has an empty state that explains what to do next. |
| Error and success messages | Toast notifications plus messages next to the fields in forms. |
| Destructive confirmation | Delete product, cancel order, clear log, reset or erase data. |
| Dark mode *(bonus)* | Follows the system preference on first visit, can be toggled, and the choice is remembered. |

---

### Module G — Settings & data *(extra)*

- **UC-G1:** Export a full JSON backup and restore it later.
- **UC-G2:** Reset to demo data or erase everything (with confirmation).
- **UC-G3:** Set the default low-stock threshold used for new products.

---

## 4. Use case → code map

| Use cases | Business logic | UI |
|-----------|----------------|----|
| A1–A2 | `js/services/analyticsService.js` | `js/modules/dashboard.js` |
| B1–B6 | `js/services/productService.js`, `js/services/csvService.js` | `js/modules/products.js` |
| C1–C5 | `js/services/inventoryService.js` | `js/modules/inventory.js`, `js/ui/alerts.js` |
| D1–D6 | `js/services/orderService.js` | `js/modules/orders.js` |
| E1–E2 | `js/services/activityService.js` | `js/modules/activity.js` |
| G1–G3 | `js/core/storage.js`, `js/data/seed.js` | `js/modules/settings.js` |

Business rules BR-1 to BR-5 and "stock never negative" are covered by automated tests in
`tests/business-rules.test.js`.
