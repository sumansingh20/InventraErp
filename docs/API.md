# Inventra ERP X — REST API & WebSocket Reference

This reference manual documents the complete HTTP REST API surface and real-time WebSocket events for **Inventra ERP X**.

---

## 1. Authentication & Headers

All API endpoints (except public login/register routes) require JSON Web Token (JWT) authentication and tenant scoping via request headers.

### Required HTTP Headers
| Header | Type | Required | Description |
|---|---|---|---|
| `Authorization` | String | Yes | Bearer token format: `Bearer <jwt_token>` |
| `x-company-id` | String (ObjectId) | Yes | MongoDB ID of the active tenant/company |
| `Content-Type` | String | Yes | Must be `application/json` for request bodies |

---

## 2. Standard API Response Format

All responses follow a consistent JSON schema:

```json
{
  "success": true,
  "data": {
    "items": [],
    "total": 100,
    "page": 1,
    "pages": 10
  },
  "message": "Operation completed successfully."
}
```

In case of an error (HTTP status `400`, `401`, `403`, `404`, `500`):
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Product SKU already exists in this warehouse."
  }
}
```

---

## 3. Executive Analytics Endpoints

### Get CEO Strategic Briefing
- **GET** `/api/v1/analytics/ceo`
- **Query Params**: `period` (`7d`, `30d`, `90d`, `1y`)
- **Response**: Returns company valuation estimates, aggregate revenue, operational burn rate, and cross-module AI business health alerts.

### Get CFO Financial Intelligence
- **GET** `/api/v1/analytics/cfo`
- **Query Params**: `period` (`30d`, `quarter`, `year`)
- **Response**: Returns P&L breakdown, aging accounts receivable/payable, gross margins, and net cash flow positions.

### Get Sales VP Revenue Pipeline
- **GET** `/api/v1/analytics/sales-head`
- **Query Params**: `period` (`30d`, `month`, `year`)
- **Response**: Returns total order counts, average order value (AOV), top performing products, customer conversion rates, and daily sales velocity.

### Get Inventory VP Stock Intelligence
- **GET** `/api/v1/analytics/inventory-head`
- **Response**: Returns total active SKU count, warehouse valuation, stock-out alerts, low-stock reorder thresholds, and dead/slow-moving inventory analysis.

### Get CHRO Workforce & Attendance Intelligence
- **GET** `/api/v1/analytics/hr-head`
- **Response**: Returns total headcount, active vs on-leave ratio, real-time daily attendance percentage, payroll monthly commitment, and open job requisition stats.

### Get COO Manufacturing & Plant Operations
- **GET** `/api/v1/analytics/manufacturing-head`
- **Response**: Returns total work orders, live WIP (work-in-progress), completed batches, plant efficiency percentage, scrap rate, and BOM cost variances.

---

## 4. Core Module Endpoints

### Products & Inventory
- `GET /api/v1/products` — List products with search, category filtering, and pagination.
- `POST /api/v1/products` — Create a new SKU with multi-warehouse opening stock.
- `GET /api/v1/inventory` — Query real-time stock levels across warehouses and branches.
- `POST /api/v1/inventory/transfer` — Execute stock transfer between warehouses.

### Billing & POS Invoices
- `GET /api/v1/invoices` — List invoices by branch, customer, or payment status.
- `POST /api/v1/invoices` — Generate a retail POS or wholesale invoice with automatic GST calculation.
- `GET /api/v1/invoices/:id/pdf` — Download tax-compliant PDF invoice.

### Supply Chain & Purchasing
- `GET /api/v1/suppliers` — List active vendors and credit balances.
- `POST /api/v1/purchase-orders` — Create a purchase order against supplier BOM quotes.
- `PUT /api/v1/purchase-orders/:id/receive` — Record Goods Receipt Note (GRN) and update stock.

### HRMS & Payroll
- `GET /api/v1/employees` — List staff with department and designation filters.
- `POST /api/v1/attendance/check-in` — Record employee check-in with GPS or biometric data.
- `POST /api/v1/payroll/generate` — Calculate salary slips with PF, ESI, and TDS deductions.

### Manufacturing & Work Orders
- `GET /api/v1/manufacturing/boms` — Retrieve Bills of Materials with component cost breakdowns.
- `POST /api/v1/manufacturing/work-orders` — Schedule production run for finished goods.
- `POST /api/v1/manufacturing/production-runs` — Record batch completion and scrap quantities.

---

## 5. Real-Time WebSocket Events (Socket.io)

Connect to the Socket.io server at `wss://yourdomain.com/socket.io/` by authenticating with your JWT token.

### Emitted Events (Server -> Client)
| Event Name | Payload | Description |
|---|---|---|
| `inventory:low_stock` | `{ sku, name, warehouse, currentQty }` | Triggered when stock falls below reorder threshold |
| `invoice:created` | `{ invoiceNumber, grandTotal, branch }` | Broadcast to cashiers when a new POS sale occurs |
| `automation:alert` | `{ title, severity, message, actionUrl }` | AI business insights and fraud anomaly notifications |
| `manufacturing:wo_completed`| `{ woNumber, producedQty, efficiency }` | Plant floor status updates for operations managers |
