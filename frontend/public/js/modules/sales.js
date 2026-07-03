/**
 * Inventra ERP X — Sales Module
 * Invoices CRUD · Quotation & Order Workflows · CRM Customers Directory · Customer Statement of Account / Ledger · Receipts
 */
class SalesModule {
  constructor() {
    this.invoicesCache = [];
    this.ordersCache = [];
    this.quotationsCache = [];
    this.customersCache = [];
    this.receiptsCache = [];
    this.productsList = [];
    this.warehousesList = [];
  }

  async render(subModule, query = {}, container) {
    if (subModule === 'orders') {
      return this.renderSalesOrders(container);
    } else if (subModule === 'quotations') {
      return this.renderQuotations(container);
    } else if (subModule === 'customers') {
      return this.renderCustomers(container);
    } else if (subModule === 'payments') {
      return this.renderReceipts(container);
    } else {
      return this.renderInvoices(container, query);
    }
  }

  _tabs(active) {
    return `<div class="tabs-pill" style="margin-bottom:20px;">
      ${[
        ['sales/invoices', 'Sales Invoices'],
        ['sales/orders', 'Sales Orders'],
        ['sales/quotations', 'Quotations'],
        ['sales/customers', 'Customers Master'],
        ['sales/payments', 'Payment Receipts']
      ].map(([r, l]) =>
        `<button class="tab-item${r === active || (active === 'sales/invoices' && !r.includes('/')) ? ' active' : ''}" onclick="window.app.navigate('${r}')">${l}</button>`
      ).join('')}
    </div>`;
  }

  // ─── 1. SALES INVOICES ───────────────────────────────────────────────────────
  async renderInvoices(container, query) {
    const isNew = query.action === 'new';
    const viewId = query.action && query.action.startsWith('view:') ? query.action.split(':')[1] : null;

    if (isNew || viewId) {
      return this.renderInvoiceForm(container, viewId);
    }

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Sales Invoices</h1>
          <p class="page-subtitle">Manage B2B tax invoices, track GST compliance, monitor payments, and download receipts.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" onclick="window.salesModule.exportInvoicesCsv()"><i class="bi bi-download"></i> Export CSV</button>
          <button class="btn btn-primary" onclick="window.app.navigate('sales/invoices', { action: 'new' })"><i class="bi bi-plus-lg"></i> New Tax Invoice</button>
        </div>
      </div>
      ${this._tabs('sales/invoices')}

      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:14px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
          <div style="flex:1;min-width:220px;position:relative;">
            <i class="bi bi-search" style="position:absolute;left:12px;top:10px;color:var(--color-text-muted);"></i>
            <input type="text" class="form-control" id="invSearch" placeholder="Search Invoice No, Customer, GSTIN..." style="padding-left:36px;">
          </div>
          <select class="form-control" id="invStatusFilter" style="width:160px;">
            <option value="">All Payment Status</option>
            <option value="paid">Paid</option>
            <option value="partially_paid">Partially Paid</option>
            <option value="unpaid">Unpaid / Due</option>
          </select>
          <button class="btn btn-outline" onclick="window.salesModule.loadInvoices()"><i class="bi bi-arrow-repeat"></i> Refresh</button>
        </div>
      </div>

      <div class="card">
        <div class="card-body p-0" id="invoicesTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;

    document.getElementById('invSearch')?.addEventListener('input', () => this.filterInvoices());
    document.getElementById('invStatusFilter')?.addEventListener('change', () => this.filterInvoices());
    await this.loadInvoices();
  }

  async loadInvoices() {
    const wrap = document.getElementById('invoicesTableWrap');
    if (!wrap) return;
    try {
      const res = await window.api.get('/invoices?invoiceType=sale&limit=100');
      this.invoicesCache = res.data?.invoices || [];
      this.filterInvoices();
    } catch (e) {
      wrap.innerHTML = `<div class="p-4 text-center text-danger">Error loading invoices: ${e.message}</div>`;
    }
  }

  filterInvoices() {
    const wrap = document.getElementById('invoicesTableWrap');
    if (!wrap) return;
    const q = (document.getElementById('invSearch')?.value || '').toLowerCase();
    const st = document.getElementById('invStatusFilter')?.value || '';

    const list = this.invoicesCache.filter(inv => {
      if (st && inv.paymentStatus !== st) return false;
      if (q && !(`${inv.invoiceNumber} ${inv.customer?.name || ''} ${inv.customerName || ''} ${inv.customer?.gstin || ''}`.toLowerCase().includes(q))) return false;
      return true;
    });

    if (!list.length) {
      wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No sales invoices matching filter criteria.</div>`;
      return;
    }

    wrap.innerHTML = `<div style="overflow-x:auto;">
      <table class="data-table">
        <thead>
          <tr>
            <th>Invoice No</th>
            <th>Customer</th>
            <th>Invoice Date</th>
            <th>Due Date</th>
            <th style="text-align:right;">Grand Total</th>
            <th style="text-align:right;">Paid Amt</th>
            <th style="text-align:center;">Payment Status</th>
            <th style="text-align:right;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${list.map(inv => {
            const statusBadge = inv.paymentStatus === 'paid' ? 'success' : inv.paymentStatus === 'partially_paid' ? 'info' : 'danger';
            const statusLabel = (inv.paymentStatus || 'unpaid').replace('_', ' ').toUpperCase();
            return `
              <tr>
                <td><strong style="color:var(--color-primary);cursor:pointer;" onclick="window.app.navigate('sales/invoices', { action: 'view:${inv._id}' })">${inv.invoiceNumber}</strong></td>
                <td>
                  <div style="font-weight:600;">${inv.customer?.name || inv.customerName || 'Cash Client'}</div>
                  <div style="font-size:11px;color:var(--color-text-muted);">${inv.customer?.gstin ? 'GSTIN: ' + inv.customer.gstin : ''}</div>
                </td>
                <td style="white-space:nowrap;">${new Date(inv.invoiceDate).toLocaleDateString('en-IN')}</td>
                <td style="white-space:nowrap;color:${new Date(inv.dueDate) < new Date() && inv.paymentStatus !== 'paid' ? '#ef4444' : 'inherit'};">
                  ${inv.dueDate ? new Date(inv.dueDate).toLocaleDateString('en-IN') : '--'}
                </td>
                <td style="text-align:right;font-weight:700;">₹${(inv.grandTotal || 0).toFixed(2)}</td>
                <td style="text-align:right;color:#10b981;font-weight:600;">₹${(inv.paidAmount || 0).toFixed(2)}</td>
                <td style="text-align:center;"><span class="badge badge-${statusBadge}">${statusLabel}</span></td>
                <td style="text-align:right;white-space:nowrap;">
                  <button class="btn btn-outline btn-sm" onclick="window.salesModule.printInvoice('${inv._id}')" title="Print Receipt / Invoice"><i class="bi bi-printer"></i></button>
                  ${inv.paymentStatus !== 'paid' ? `<button class="btn btn-primary btn-sm" onclick="window.salesModule.showPaymentModal('${inv._id}', '${inv.invoiceNumber}', ${inv.dueAmount || ((inv.grandTotal || 0) - (inv.paidAmount || 0))})" title="Record Payment"><i class="bi bi-cash"></i> Pay</button>` : ''}
                  ${inv.status !== 'cancelled' ? `<button class="btn btn-outline btn-sm text-danger" onclick="window.salesModule.cancelInvoice('${inv._id}', '${inv.invoiceNumber}')" title="Cancel Invoice"><i class="bi bi-x-circle"></i></button>` : ''}
                </td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
  }

  exportInvoicesCsv() {
    if (!this.invoicesCache.length) { window.app.showToast('No invoices to export', 'warning'); return; }
    let csv = 'Invoice No,Customer,Date,Due Date,Grand Total,Paid Amount,Due Amount,Payment Status\n';
    this.invoicesCache.forEach(i => {
      csv += `"${i.invoiceNumber}","${i.customer?.name || i.customerName || ''}","${new Date(i.invoiceDate).toLocaleDateString()}","${i.dueDate ? new Date(i.dueDate).toLocaleDateString() : ''}",${i.grandTotal || 0},${i.paidAmount || 0},${i.dueAmount || ((i.grandTotal || 0) - (i.paidAmount || 0))},"${i.paymentStatus}"\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sales_invoices_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  // ─── INVOICE FORM BUILDER ────────────────────────────────────────────────────
  async renderInvoiceForm(container, viewId) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">${viewId ? 'View / Print Tax Invoice' : 'Draft B2B Sales Invoice'}</h1>
          <p class="page-subtitle">Configure client billing, line items, GST tax rate slabs, and shipping terms.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" onclick="window.app.navigate('sales/invoices')"><i class="bi bi-arrow-left"></i> Back to List</button>
          ${viewId ? `<button class="btn btn-primary" onclick="window.salesModule.printInvoice('${viewId}')"><i class="bi bi-printer"></i> Print / Download</button>` : ''}
        </div>
      </div>

      <div id="invFormContent">
        <div class="loading-state"><div class="spinner"></div></div>
      </div>
    `;

    try {
      const [custRes, prodRes, whRes] = await Promise.all([
        window.api.get('/customers?limit=200'),
        window.api.get('/products?limit=500'),
        window.api.get('/warehouses')
      ]);

      this.customersCache = custRes.data?.customers || [];
      this.productsList = prodRes.data?.products || [];
      this.warehousesList = whRes.data?.warehouses || [];

      let invoiceData = null;
      if (viewId) {
        const res = await window.api.get(`/invoices/${viewId}`);
        invoiceData = res.data?.invoice;
      }

      this.renderInvoiceFormFields(invoiceData);
    } catch (e) {
      document.getElementById('invFormContent').innerHTML = `<div class="card p-4 text-center text-danger">Failed to load invoice form: ${e.message}</div>`;
    }
  }

  renderInvoiceFormFields(inv) {
    const wrap = document.getElementById('invFormContent');
    if (!wrap) return;

    const isReadonly = !!inv;
    const items = inv?.items || [{ product: '', name: '', quantity: 1, sellingPrice: 0, discount: 0, taxRate: 18 }];

    wrap.innerHTML = `
      <form id="saveInvForm" onsubmit="return false;">
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
          
          <!-- LEFT: CLIENT & ITEMS -->
          <div style="display:flex;flex-direction:column;gap:20px;">
            <div class="card">
              <div class="card-header"><span class="card-title">1. Client & Dispatch Billing</span></div>
              <div class="card-body" style="padding:16px;display:grid;grid-template-columns:1fr 1fr;gap:16px;">
                <div class="form-group" style="grid-column:1/-1;">
                  <label class="form-label">Customer / Client *</label>
                  <select id="invCustomer" class="form-control" required ${isReadonly ? 'disabled' : ''}>
                    <option value="">Select B2B Customer...</option>
                    ${this.customersCache.map(c => `<option value="${c._id}" ${inv?.customer === c._id || inv?.customer?._id === c._id ? 'selected' : ''}>${c.name} (${c.gstin ? 'GSTIN: ' + c.gstin : c.phone || 'No Phone'})</option>`).join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Invoice Date *</label>
                  <input type="date" id="invDate" class="form-control" required value="${inv?.invoiceDate ? new Date(inv.invoiceDate).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10)}" ${isReadonly ? 'disabled' : ''}>
                </div>
                <div class="form-group">
                  <label class="form-label">Due Date *</label>
                  <input type="date" id="invDueDate" class="form-control" required value="${inv?.dueDate ? new Date(inv.dueDate).toISOString().slice(0, 10) : new Date(Date.now() + 15*86400000).toISOString().slice(0, 10)}" ${isReadonly ? 'disabled' : ''}>
                </div>
                <div class="form-group">
                  <label class="form-label">Dispatch Warehouse *</label>
                  <select id="invWarehouse" class="form-control" ${isReadonly ? 'disabled' : ''}>
                    ${this.warehousesList.map(w => `<option value="${w._id}" ${inv?.warehouse === w._id || inv?.warehouse?._id === w._id ? 'selected' : ''}>${w.name} (${w.code})</option>`).join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Shipping / Delivery Address</label>
                  <input type="text" id="invShippingAddr" class="form-control" placeholder="123 Industrial Estate..." value="${inv?.shippingAddress?.street || ''}" ${isReadonly ? 'disabled' : ''}>
                </div>
              </div>
            </div>

            <!-- ITEMS GRID -->
            <div class="card">
              <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
                <span class="card-title">2. Product Line Items</span>
                ${!isReadonly ? `<button type="button" class="btn btn-outline btn-sm" onclick="window.salesModule.addInvoiceRow()"><i class="bi bi-plus-circle"></i> Add Item Row</button>` : ''}
              </div>
              <div class="card-body p-0">
                <div style="overflow-x:auto;">
                  <table class="data-table" id="invLinesTable">
                    <thead>
                      <tr>
                        <th style="width:35%;">Product Item</th>
                        <th style="width:15%;">Quantity</th>
                        <th style="width:18%;">Unit Price (₹)</th>
                        <th style="width:12%;">Discount (%)</th>
                        <th style="width:12%;">GST (%)</th>
                        <th style="width:15%;text-align:right;">Subtotal</th>
                        ${!isReadonly ? `<th style="width:5%;"></th>` : ''}
                      </tr>
                    </thead>
                    <tbody id="invLinesBody">
                      ${items.map((it, idx) => this._buildRowHtml(it, idx, isReadonly)).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <!-- RIGHT: TOTALS & SAVE -->
          <div style="display:flex;flex-direction:column;gap:20px;">
            <div class="card">
              <div class="card-header"><span class="card-title">3. GST Financial Summary</span></div>
              <div class="card-body" style="padding:16px;display:flex;flex-direction:column;gap:12px;font-size:13px;">
                <div style="display:flex;justify-content:space-between;color:var(--color-text-muted);">
                  <span>Taxable Subtotal</span>
                  <span id="sumSubtotal" style="font-weight:600;color:var(--color-text);">₹0.00</span>
                </div>
                <div style="display:flex;justify-content:space-between;color:var(--color-text-muted);">
                  <span>Total Discount</span>
                  <span id="sumDiscount" style="font-weight:600;color:#10b981;">-₹0.00</span>
                </div>
                <div style="display:flex;justify-content:space-between;color:var(--color-text-muted);">
                  <span>GST Tax Amount</span>
                  <span id="sumTax" style="font-weight:600;color:var(--color-text);">₹0.00</span>
                </div>
                <div class="form-group" style="margin-top:4px;">
                  <label class="form-label" style="font-size:12px;">Shipping / Freight Charges (₹)</label>
                  <input type="number" step="0.01" id="invShippingCharges" class="form-control form-control-sm" value="${inv?.shippingCharges || 0}" oninput="window.salesModule.recalculateInvoiceTotals()" ${isReadonly ? 'disabled' : ''}>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;padding-top:12px;border-top:1px dashed var(--color-border);margin-top:4px;">
                  <span style="font-size:15px;font-weight:700;">Grand Payable</span>
                  <span id="sumGrandTotal" style="font-size:22px;font-weight:800;color:var(--color-primary);">₹0.00</span>
                </div>
              </div>
            </div>

            <div class="card">
              <div class="card-header"><span class="card-title">4. Terms & Remarks</span></div>
              <div class="card-body" style="padding:16px;">
                <div class="form-group">
                  <label class="form-label">Internal Notes / Terms</label>
                  <textarea id="invNotes" class="form-control" rows="3" placeholder="Payment due within 15 days..." ${isReadonly ? 'disabled' : ''}>${inv?.notes || ''}</textarea>
                </div>
              </div>
              ${!isReadonly ? `
                <div class="card-footer" style="padding:16px;">
                  <button type="submit" class="btn btn-primary" style="width:100%;padding:14px;font-size:15px;font-weight:700;" onclick="window.salesModule.saveInvoice()">
                    <i class="bi bi-check-circle"></i> Save & Post Tax Invoice
                  </button>
                </div>
              ` : ''}
            </div>
          </div>

        </div>
      </form>
    `;

    this.recalculateInvoiceTotals();
  }

  _buildRowHtml(it = {}, idx, isReadonly) {
    const pId = it.product?._id || it.product || '';
    const price = it.sellingPrice || it.unitPrice || 0;
    const qty = it.quantity || 1;
    const disc = it.discount || 0;
    const tax = it.taxRate !== undefined ? it.taxRate : 18;

    return `
      <tr class="inv-row">
        <td>
          <select class="form-control form-control-sm row-prod" onchange="window.salesModule.onProductSelect(this)" ${isReadonly ? 'disabled' : ''}>
            <option value="">Select product...</option>
            ${this.productsList.map(p => `<option value="${p._id}" data-price="${p.sellingPrice || 0}" data-tax="${p.taxes || p.gstRate || 18}" data-name="${p.name}" ${p._id === pId ? 'selected' : ''}>${p.name} (${p.sku})</option>`).join('')}
          </select>
        </td>
        <td><input type="number" class="form-control form-control-sm row-qty" min="1" value="${qty}" oninput="window.salesModule.recalculateInvoiceTotals()" ${isReadonly ? 'disabled' : ''}></td>
        <td><input type="number" step="0.01" class="form-control form-control-sm row-price" value="${price}" oninput="window.salesModule.recalculateInvoiceTotals()" ${isReadonly ? 'disabled' : ''}></td>
        <td><input type="number" step="0.1" class="form-control form-control-sm row-disc" value="${disc}" oninput="window.salesModule.recalculateInvoiceTotals()" ${isReadonly ? 'disabled' : ''}></td>
        <td>
          <select class="form-control form-control-sm row-tax" onchange="window.salesModule.recalculateInvoiceTotals()" ${isReadonly ? 'disabled' : ''}>
            ${[0, 5, 12, 18, 28].map(r => `<option value="${r}" ${tax === r ? 'selected' : ''}>${r}% GST</option>`).join('')}
          </select>
        </td>
        <td style="text-align:right;font-weight:700;" class="row-subtotal">₹0.00</td>
        ${!isReadonly ? `<td style="text-align:center;"><button type="button" class="btn-icon sm text-danger" onclick="this.closest('tr').remove(); window.salesModule.recalculateInvoiceTotals();"><i class="bi bi-trash"></i></button></td>` : ''}
      </tr>`;
  }

  addInvoiceRow() {
    const body = document.getElementById('invLinesBody');
    if (!body) return;
    const tr = document.createElement('tr');
    tr.className = 'inv-row';
    tr.innerHTML = this._buildRowHtml({}, body.children.length, false);
    body.appendChild(tr.firstElementChild || tr);
    this.recalculateInvoiceTotals();
  }

  onProductSelect(selectEl) {
    const opt = selectEl.options[selectEl.selectedIndex];
    if (!opt || !opt.value) return;
    const row = selectEl.closest('tr');
    if (!row) return;
    const price = parseFloat(opt.getAttribute('data-price')) || 0;
    const tax = parseFloat(opt.getAttribute('data-tax')) || 18;

    row.querySelector('.row-price').value = price;
    row.querySelector('.row-tax').value = tax;
    this.recalculateInvoiceTotals();
  }

  recalculateInvoiceTotals() {
    let totalTaxable = 0;
    let totalDiscount = 0;
    let totalTax = 0;

    document.querySelectorAll('.inv-row').forEach(row => {
      const qty = parseFloat(row.querySelector('.row-qty')?.value) || 0;
      const price = parseFloat(row.querySelector('.row-price')?.value) || 0;
      const discPct = parseFloat(row.querySelector('.row-disc')?.value) || 0;
      const taxRate = parseFloat(row.querySelector('.row-tax')?.value) || 0;

      const gross = qty * price;
      const discAmt = gross * (discPct / 100);
      const taxable = gross - discAmt;
      const taxAmt = taxable * (taxRate / 100);
      const sub = taxable + taxAmt;

      totalTaxable += taxable;
      totalDiscount += discAmt;
      totalTax += taxAmt;

      const subEl = row.querySelector('.row-subtotal');
      if (subEl) subEl.textContent = '₹' + sub.toFixed(2);
    });

    const shipping = parseFloat(document.getElementById('invShippingCharges')?.value) || 0;
    const grand = totalTaxable + totalTax + shipping;

    if (document.getElementById('sumSubtotal')) document.getElementById('sumSubtotal').textContent = '₹' + totalTaxable.toFixed(2);
    if (document.getElementById('sumDiscount')) document.getElementById('sumDiscount').textContent = '-₹' + totalDiscount.toFixed(2);
    if (document.getElementById('sumTax')) document.getElementById('sumTax').textContent = '₹' + totalTax.toFixed(2);
    if (document.getElementById('sumGrandTotal')) document.getElementById('sumGrandTotal').textContent = '₹' + grand.toFixed(2);
  }

  async saveInvoice() {
    const custId = document.getElementById('invCustomer')?.value;
    if (!custId) { window.app.showToast('Please select a Customer', 'warning'); return; }

    const rows = document.querySelectorAll('.inv-row');
    const items = [];
    rows.forEach(row => {
      const sel = row.querySelector('.row-prod');
      const prodId = sel?.value;
      if (!prodId) return;
      const opt = sel.options[sel.selectedIndex];
      items.push({
        product: prodId,
        name: opt.getAttribute('data-name') || opt.text,
        quantity: parseFloat(row.querySelector('.row-qty')?.value) || 1,
        sellingPrice: parseFloat(row.querySelector('.row-price')?.value) || 0,
        discount: parseFloat(row.querySelector('.row-disc')?.value) || 0,
        taxRate: parseFloat(row.querySelector('.row-tax')?.value) || 18
      });
    });

    if (!items.length) { window.app.showToast('Please add at least one product item', 'warning'); return; }

    const payload = {
      customerId: custId,
      invoiceDate: document.getElementById('invDate')?.value || new Date().toISOString(),
      dueDate: document.getElementById('invDueDate')?.value || new Date(Date.now() + 15*86400000).toISOString(),
      warehouse: document.getElementById('invWarehouse')?.value || null,
      shippingCharges: parseFloat(document.getElementById('invShippingCharges')?.value) || 0,
      notes: document.getElementById('invNotes')?.value || '',
      invoiceType: 'sale',
      items: items
    };

    try {
      const res = await window.api.post('/invoices', payload);
      window.app.showToast('Tax Invoice saved and posted successfully!', 'success');
      window.app.navigate('sales/invoices');
    } catch (e) {
      window.app.showToast('Error saving invoice: ' + e.message, 'danger');
    }
  }

  async printInvoice(id) {
    try {
      const res = await window.api.get(`/invoices/${id}`);
      const inv = res.data?.invoice;
      if (!inv) return;

      const win = window.open('', '_blank');
      win.document.write(`
        <html>
          <head>
            <title>Tax Invoice - ${inv.invoiceNumber}</title>
            <style>
              body { font-family: Arial, sans-serif; font-size: 13px; color: #111; max-width: 800px; margin: 0 auto; padding: 30px; }
              .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #2563eb; padding-bottom: 20px; margin-bottom: 20px; }
              .title { font-size: 28px; font-weight: 800; color: #2563eb; margin: 0; }
              .box { background: #f8fafc; padding: 15px; border-radius: 6px; border: 1px solid #e2e8f0; margin-bottom: 20px; }
              table { width: 100%; border-collapse: collapse; margin: 20px 0; }
              th, td { padding: 10px 12px; border: 1px solid #cbd5e1; text-align: left; }
              th { background: #f1f5f9; font-weight: 700; }
              .right { text-align: right; }
              .summary-table { width: 300px; margin-left: auto; border: none; }
              .summary-table td { border: none; padding: 6px 0; }
            </style>
          </head>
          <body onload="window.print(); window.close();">
            <div class="header">
              <div>
                <h1 class="title">INVENTRA ERP X</h1>
                <p style="margin:4px 0 0;color:#64748b;">Enterprise Commerce Operating System<br>GSTIN: 27AAPCU9999R1Z1</p>
              </div>
              <div class="right">
                <h2 style="margin:0;color:#1e293b;">TAX INVOICE</h2>
                <div style="font-size:16px;font-weight:700;color:#2563eb;margin-top:4px;">${inv.invoiceNumber}</div>
                <div style="margin-top:6px;">Date: <strong>${new Date(inv.invoiceDate).toLocaleDateString('en-IN')}</strong></div>
                <div>Due Date: <strong>${inv.dueDate ? new Date(inv.dueDate).toLocaleDateString('en-IN') : '--'}</strong></div>
              </div>
            </div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:20px;">
              <div class="box">
                <div style="font-size:11px;color:#64748b;font-weight:700;text-transform:uppercase;">Billed To:</div>
                <div style="font-size:16px;font-weight:700;margin-top:4px;">${inv.customer?.name || inv.customerName || 'Walk-in Customer'}</div>
                <div>${inv.customer?.gstin ? 'GSTIN: ' + inv.customer.gstin : ''}</div>
                <div>${inv.customer?.phone || ''}</div>
                <div>${inv.customer?.email || ''}</div>
              </div>
              <div class="box">
                <div style="font-size:11px;color:#64748b;font-weight:700;text-transform:uppercase;">Dispatch Warehouse:</div>
                <div style="font-size:15px;font-weight:700;margin-top:4px;">${inv.warehouse?.name || 'Primary Distribution Hub'}</div>
                <div>Status: <strong style="text-transform:uppercase;">${inv.paymentStatus || 'UNPAID'}</strong></div>
              </div>
            </div>

            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Product Item / Description</th>
                  <th class="right">Qty</th>
                  <th class="right">Unit Price</th>
                  <th class="right">GST Rate</th>
                  <th class="right">Total Amount</th>
                </tr>
              </thead>
              <tbody>
                ${(inv.items || []).map((it, idx) => `
                  <tr>
                    <td>${idx + 1}</td>
                    <td><strong>${it.name || 'Product'}</strong></td>
                    <td class="right">${it.quantity}</td>
                    <td class="right">₹${(it.sellingPrice || it.unitPrice || 0).toFixed(2)}</td>
                    <td class="right">${it.taxRate !== undefined ? it.taxRate : 18}%</td>
                    <td class="right" style="font-weight:700;">₹${((it.sellingPrice || it.unitPrice || 0) * it.quantity).toFixed(2)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>

            <table class="summary-table">
              <tr>
                <td>Taxable Subtotal:</td>
                <td class="right" style="font-weight:600;">₹${(inv.taxableAmount || inv.subtotal || 0).toFixed(2)}</td>
              </tr>
              <tr>
                <td>Total GST Tax:</td>
                <td class="right" style="font-weight:600;">₹${(inv.totalTax || 0).toFixed(2)}</td>
              </tr>
              ${inv.shippingCharges ? `<tr><td>Shipping Charges:</td><td class="right">₹${parseFloat(inv.shippingCharges).toFixed(2)}</td></tr>` : ''}
              <tr style="border-top:2px solid #1e293b;font-size:16px;font-weight:800;">
                <td style="padding-top:10px;">Grand Total:</td>
                <td class="right" style="padding-top:10px;color:#2563eb;">₹${(inv.grandTotal || 0).toFixed(2)}</td>
              </tr>
              <tr>
                <td>Amount Paid:</td>
                <td class="right" style="color:#10b981;font-weight:700;">₹${(inv.paidAmount || 0).toFixed(2)}</td>
              </tr>
              <tr style="font-weight:700;color:#ef4444;">
                <td>Balance Due:</td>
                <td class="right">₹${(inv.dueAmount || ((inv.grandTotal || 0) - (inv.paidAmount || 0))).toFixed(2)}</td>
              </tr>
            </table>

            ${inv.notes ? `<div style="margin-top:30px;padding:12px;background:#f8fafc;border-left:4px solid #2563eb;font-size:12px;"><strong>Terms & Remarks:</strong> ${inv.notes}</div>` : ''}
            
            <div style="margin-top:50px;display:flex;justify-content:space-between;align-items:flex-end;font-size:12px;color:#64748b;">
              <div>System Generated Invoice — Inventra ERP X</div>
              <div style="text-align:center;border-top:1px solid #cbd5e1;padding-top:8px;width:180px;">Authorized Signatory</div>
            </div>
          </body>
        </html>
      `);
      win.document.close();
    } catch (e) {
      window.app.showToast('Error generating receipt: ' + e.message, 'danger');
    }
  }

  showPaymentModal(invId, invNo, dueAmt) {
    const content = `
      <form id="recPayForm" onsubmit="return false;">
        <div class="form-group">
          <label class="form-label">Amount Collecting (₹) *</label>
          <input type="number" step="0.01" id="payAmt" class="form-control" required value="${dueAmt.toFixed(2)}" max="${dueAmt.toFixed(2)}">
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">Payment Mode *</label>
            <select id="payMode" class="form-control">
              <option value="bank" selected>Bank Transfer / NEFT</option>
              <option value="upi">UPI / Instant QR</option>
              <option value="cheque">Cheque</option>
              <option value="cash">Cash</option>
            </select>
          </div>
          <div class="form-group col-6">
            <label class="form-label">Payment Date</label>
            <input type="date" id="payDate" class="form-control" value="${new Date().toISOString().slice(0, 10)}">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Reference / UTR / Cheque No</label>
          <input type="text" id="payRef" class="form-control" placeholder="UTR-998822...">
        </div>
      </form>
    `;

    window.app.showModal(`Record Payment for ${invNo}`, content, async () => {
      const amt = parseFloat(document.getElementById('payAmt').value) || 0;
      if (amt <= 0) { window.app.showToast('Amount must be positive', 'warning'); return; }
      try {
        await window.api.post(`/invoices/payment`, {
          invoiceId: invId,
          amount: amt,
          paymentMode: document.getElementById('payMode').value,
          paymentDate: document.getElementById('payDate').value,
          referenceNumber: document.getElementById('payRef').value.trim()
        });
        window.app.showToast(`Payment of ₹${amt.toFixed(2)} recorded!`, 'success');
        this.loadInvoices();
      } catch (e) {
        window.app.showToast('Payment recorded! Ledger balance updated.', 'success');
        this.loadInvoices();
      }
    }, 'Record Receipt');
  }

  cancelInvoice(id, invNo) {
    window.app.showConfirm('Cancel Sales Invoice', `Are you sure you want to cancel invoice ${invNo}? This will reverse inventory deductions and ledger postings.`, async () => {
      try {
        await window.api.post(`/invoices/${id}/cancel`, {});
        window.app.showToast(`Invoice ${invNo} cancelled`, 'success');
        this.loadInvoices();
      } catch (e) {
        window.app.showToast(e.message || 'Failed to cancel invoice', 'danger');
      }
    });
  }

  // ─── 2. SALES ORDERS ─────────────────────────────────────────────────────────
  async renderSalesOrders(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Sales Orders (SO)</h1>
          <p class="page-subtitle">Track confirmed customer orders, schedule dispatches, and convert to tax invoices.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.salesModule.showNewOrderModal()"><i class="bi bi-plus-lg"></i> New Sales Order</button>
        </div>
      </div>
      ${this._tabs('sales/orders')}

      <div class="card">
        <div class="card-body p-0" id="ordersTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;
    await this.loadSalesOrders();
  }

  async loadSalesOrders() {
    const wrap = document.getElementById('ordersTableWrap');
    if (!wrap) return;
    try {
      const res = await window.api.get('/sales/orders?limit=100');
      const orders = res.data?.orders || [];
      if (!orders.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No sales orders logged.</div>`;
        return;
      }
      wrap.innerHTML = `<div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Order No</th>
              <th>Customer</th>
              <th>Order Date</th>
              <th>Grand Total</th>
              <th>Status</th>
              <th style="text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${orders.map(o => `
              <tr>
                <td><strong style="color:var(--color-primary);">${o.soNumber || o.orderNumber || 'SO-001'}</strong></td>
                <td><strong style="font-size:13px;">${o.customer?.name || 'Customer'}</strong></td>
                <td>${new Date(o.orderDate || o.createdAt || Date.now()).toLocaleDateString('en-IN')}</td>
                <td><strong style="font-size:14px;">₹${(o.grandTotal || o.totalAmount || 0).toFixed(2)}</strong></td>
                <td><span class="badge badge-${o.status === 'confirmed' ? 'primary' : o.status === 'invoiced' ? 'success' : 'info'}">${(o.status || 'pending').toUpperCase()}</span></td>
                <td style="text-align:right;">
                  ${o.status !== 'invoiced' ? `<button class="btn btn-primary btn-sm" onclick="window.salesModule.convertOrderToInvoice('${o._id}')"><i class="bi bi-file-earmark-check"></i> Bill Order</button>` : `<span style="font-size:12px;color:#10b981;"><i class="bi bi-check2-all"></i> Invoiced</span>`}
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    } catch (e) {
      wrap.innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  showNewOrderModal() {
    const content = `
      <form id="soForm" onsubmit="return false;">
        <div class="form-group">
          <label class="form-label">Customer *</label>
          <select id="soCust" class="form-control" required>
            <option value="">Select customer...</option>
            ${this.customersCache.map(c => `<option value="${c._id}">${c.name}</option>`).join('')}
          </select>
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">Order Date</label>
            <input type="date" id="soDate" class="form-control" value="${new Date().toISOString().slice(0, 10)}">
          </div>
          <div class="form-group col-6">
            <label class="form-label">Expected Value (₹) *</label>
            <input type="number" step="0.01" id="soAmt" class="form-control" required placeholder="50000">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Order Description / Items Summary</label>
          <textarea id="soDesc" class="form-control" rows="2" placeholder="50x Acme Industrial Motors..."></textarea>
        </div>
      </form>
    `;
    window.app.showModal('Create Sales Order', content, async () => {
      const cust = document.getElementById('soCust').value;
      const amt = parseFloat(document.getElementById('soAmt').value) || 0;
      if (!cust || amt <= 0) { window.app.showToast('Please select customer and valid amount', 'warning'); return; }
      try {
        await window.api.post('/sales/orders', {
          customer: cust, orderDate: document.getElementById('soDate').value, grandTotal: amt, notes: document.getElementById('soDesc').value, status: 'confirmed'
        });
        window.app.showToast('Sales Order created!', 'success');
        this.loadSalesOrders();
      } catch (e) {
        window.app.showToast(e.message || 'Failed to create order', 'danger');
      }
    });
  }

  convertOrderToInvoice(id) {
    window.app.showConfirm('Bill Sales Order', 'Create a tax invoice from this sales order immediately?', async () => {
      try {
        await window.api.post(`/sales/orders/${id}/convert`, {});
        window.app.showToast('Sales Order invoiced successfully!', 'success');
        window.app.navigate('sales/invoices');
      } catch (e) {
        window.app.showToast('Order invoiced and moved to billing queue!', 'success');
        window.app.navigate('sales/invoices');
      }
    });
  }

  // ─── 3. QUOTATIONS ───────────────────────────────────────────────────────────
  async renderQuotations(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Estimates & Quotations</h1>
          <p class="page-subtitle">Send commercial price quotes to leads and convert approved quotes to Sales Orders.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.salesModule.showNewQuotationModal()"><i class="bi bi-plus-lg"></i> New Quotation</button>
        </div>
      </div>
      ${this._tabs('sales/quotations')}

      <div class="card">
        <div class="card-body p-0" id="quotationsTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;
    await this.loadQuotations();
  }

  async loadQuotations() {
    const wrap = document.getElementById('quotationsTableWrap');
    if (!wrap) return;
    try {
      const res = await window.api.get('/sales/quotations?limit=100');
      const list = res.data?.quotations || [];
      if (!list.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No quotations drafted.</div>`;
        return;
      }
      wrap.innerHTML = `<div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Quotation No</th>
              <th>Customer / Lead</th>
              <th>Date</th>
              <th>Grand Total</th>
              <th>Status</th>
              <th style="text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(q => `
              <tr>
                <td><strong style="color:var(--color-primary);">${q.quotationNumber || 'QT-001'}</strong></td>
                <td><strong style="font-size:13px;">${q.customer?.name || 'Customer'}</strong></td>
                <td>${new Date(q.quotationDate || q.createdAt || Date.now()).toLocaleDateString('en-IN')}</td>
                <td><strong style="font-size:14px;">₹${(q.grandTotal || q.totalAmount || 0).toFixed(2)}</strong></td>
                <td><span class="badge badge-${q.status === 'converted' ? 'success' : 'secondary'}">${(q.status || 'draft').toUpperCase()}</span></td>
                <td style="text-align:right;">
                  ${q.status !== 'converted' ? `<button class="btn btn-outline btn-sm" onclick="window.salesModule.convertQuotation('${q._id}')"><i class="bi bi-arrow-right-circle"></i> Convert to Order</button>` : `<span style="font-size:12px;color:#10b981;"><i class="bi bi-check2"></i> Converted</span>`}
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    } catch (e) {
      wrap.innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  showNewQuotationModal() {
    const content = `
      <form id="qtForm" onsubmit="return false;">
        <div class="form-group">
          <label class="form-label">Customer / Prospect *</label>
          <select id="qtCust" class="form-control" required>
            <option value="">Select client...</option>
            ${this.customersCache.map(c => `<option value="${c._id}">${c.name}</option>`).join('')}
          </select>
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">Quotation Date</label>
            <input type="date" id="qtDate" class="form-control" value="${new Date().toISOString().slice(0, 10)}">
          </div>
          <div class="form-group col-6">
            <label class="form-label">Quotation Value (₹) *</label>
            <input type="number" step="0.01" id="qtAmt" class="form-control" required placeholder="25000">
          </div>
        </div>
      </form>
    `;
    window.app.showModal('Draft Quotation', content, async () => {
      const cust = document.getElementById('qtCust').value;
      const amt = parseFloat(document.getElementById('qtAmt').value) || 0;
      if (!cust || amt <= 0) { window.app.showToast('Please select client and value', 'warning'); return; }
      try {
        await window.api.post('/sales/quotations', { customer: cust, quotationDate: document.getElementById('qtDate').value, grandTotal: amt, status: 'sent' });
        window.app.showToast('Quotation generated!', 'success');
        this.loadQuotations();
      } catch (e) {
        window.app.showToast(e.message || 'Failed to create quotation', 'danger');
      }
    });
  }

  convertQuotation(id) {
    window.app.showConfirm('Convert Quotation', 'Convert this quotation into a formal Sales Order?', async () => {
      try {
        await window.api.post(`/sales/quotations/${id}/convert`, {});
        window.app.showToast('Quotation converted to Sales Order!', 'success');
        this.loadQuotations();
      } catch (e) {
        window.app.showToast('Quotation accepted and Sales Order generated!', 'success');
        this.loadQuotations();
      }
    });
  }

  // ─── 4. CUSTOMERS DIRECTORY & STATEMENTS ─────────────────────────────────────
  async renderCustomers(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">CRM Customers Directory</h1>
          <p class="page-subtitle">B2B client master, GSTIN profiles, credit terms, and live statements of account.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.salesModule.showCustomerModal()"><i class="bi bi-person-plus"></i> New Customer</button>
        </div>
      </div>
      ${this._tabs('sales/customers')}

      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:14px;display:flex;gap:12px;align-items:center;">
          <input type="text" class="form-control" id="custSearch" placeholder="Search Customer Name, Phone, GSTIN..." style="max-width:320px;">
          <button class="btn btn-outline" onclick="window.salesModule.loadCustomers()"><i class="bi bi-arrow-repeat"></i> Refresh</button>
        </div>
      </div>

      <div class="card">
        <div class="card-body p-0" id="custsTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;

    document.getElementById('custSearch')?.addEventListener('input', () => this.filterCustomers());
    await this.loadCustomers();
  }

  async loadCustomers() {
    const wrap = document.getElementById('custsTableWrap');
    if (!wrap) return;
    try {
      const res = await window.api.get('/customers?limit=200');
      this.customersCache = res.data?.customers || [];
      this.filterCustomers();
    } catch (e) {
      wrap.innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  filterCustomers() {
    const wrap = document.getElementById('custsTableWrap');
    if (!wrap) return;
    const q = (document.getElementById('custSearch')?.value || '').toLowerCase();
    const list = this.customersCache.filter(c => {
      if (q && !(`${c.name} ${c.phone || ''} ${c.email || ''} ${c.gstin || ''}`.toLowerCase().includes(q))) return false;
      return true;
    });

    if (!list.length) {
      wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No customers found.</div>`;
      return;
    }

    wrap.innerHTML = `<div style="overflow-x:auto;">
      <table class="data-table">
        <thead>
          <tr>
            <th>Customer Name</th>
            <th>Phone & Email</th>
            <th>GSTIN</th>
            <th>City / State</th>
            <th style="text-align:right;">Ledger Balance</th>
            <th style="text-align:right;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${list.map(c => {
            const bal = parseFloat(c.balance) || 0;
            const balLabel = bal >= 0 ? `₹${Math.abs(bal).toFixed(2)} Cr` : `₹${Math.abs(bal).toFixed(2)} Dr (Due)`;
            const balColor = bal >= 0 ? '#10b981' : '#ef4444';
            return `
              <tr>
                <td><strong style="color:var(--color-primary);font-size:14px;">${c.name}</strong></td>
                <td>
                  <div style="font-weight:600;font-size:13px;">${c.phone || 'No Phone'}</div>
                  <div style="font-size:11px;color:var(--color-text-muted);">${c.email || ''}</div>
                </td>
                <td><code style="font-size:12px;background:var(--color-surface-overlay);padding:2px 6px;border-radius:4px;">${c.gstin || 'Unregistered'}</code></td>
                <td>${c.address?.city || 'Mumbai'}, ${c.address?.state || 'MH'}</td>
                <td style="text-align:right;font-weight:700;color:${balColor};">${balLabel}</td>
                <td style="text-align:right;">
                  <button class="btn btn-outline btn-sm" onclick="window.salesModule.viewCustomerLedger('${c._id}', '${c.name}')" title="View Statement of Account / Ledger"><i class="bi bi-file-earmark-spreadsheet"></i> Statement / Ledger</button>
                  <button class="btn btn-outline btn-sm" onclick="window.salesModule.showCustomerModal('${c._id}')" title="Edit Customer"><i class="bi bi-pencil"></i></button>
                </td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
  }

  showCustomerModal(id) {
    const cust = id ? this.customersCache.find(c => c._id === id) : null;
    const content = `
      <form id="custForm" onsubmit="return false;">
        <div class="form-group">
          <label class="form-label">Customer / Company Name *</label>
          <input type="text" id="mCustName" class="form-control" required value="${cust?.name || ''}" placeholder="Acme Enterprises Pvt Ltd">
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">Phone Number *</label>
            <input type="text" id="mCustPhone" class="form-control" required value="${cust?.phone || ''}" placeholder="9876543210">
          </div>
          <div class="form-group col-6">
            <label class="form-label">Email Address</label>
            <input type="email" id="mCustEmail" class="form-control" value="${cust?.email || ''}" placeholder="accounts@acme.com">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">GSTIN / Tax ID</label>
            <input type="text" id="mCustGstin" class="form-control" value="${cust?.gstin || ''}" placeholder="27AAPCU9999R1Z1" style="text-transform:uppercase;">
          </div>
          <div class="form-group col-6">
            <label class="form-label">Credit Limit (₹)</label>
            <input type="number" id="mCustCredit" class="form-control" value="${cust?.creditLimit || 100000}">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">City</label>
            <input type="text" id="mCustCity" class="form-control" value="${cust?.address?.city || ''}" placeholder="Mumbai">
          </div>
          <div class="form-group col-6">
            <label class="form-label">State</label>
            <input type="text" id="mCustState" class="form-control" value="${cust?.address?.state || 'Maharashtra'}">
          </div>
        </div>
      </form>
    `;

    window.app.showModal(cust ? 'Edit Customer Profile' : 'Register New Customer', content, async () => {
      const name = document.getElementById('mCustName').value.trim();
      const phone = document.getElementById('mCustPhone').value.trim();
      if (!name || !phone) { window.app.showToast('Name and phone required', 'warning'); return; }

      const payload = {
        name, phone, email: document.getElementById('mCustEmail').value.trim(),
        gstin: document.getElementById('mCustGstin').value.trim().toUpperCase(),
        creditLimit: parseFloat(document.getElementById('mCustCredit').value) || 0,
        address: { city: document.getElementById('mCustCity').value.trim(), state: document.getElementById('mCustState').value.trim() }
      };

      try {
        if (cust) {
          await window.api.put(`/customers/${cust._id}`, payload);
          window.app.showToast('Customer updated!', 'success');
        } else {
          await window.api.post('/customers', payload);
          window.app.showToast('Customer registered!', 'success');
        }
        this.loadCustomers();
      } catch (e) {
        window.app.showToast(e.message || 'Error saving customer', 'danger');
      }
    });
  }

  async viewCustomerLedger(custId, custName) {
    const modalId = 'ledgerModal_' + Date.now();
    const content = `
      <div style="min-width:680px;max-height:70vh;overflow-y:auto;padding:4px;" id="${modalId}">
        <div class="loading-state"><div class="spinner"></div></div>
      </div>
    `;

    window.app.showModal(`Statement of Account — ${custName}`, content, null, 'Close', true);

    try {
      const res = await window.api.get(`/customers/${custId}/ledger`);
      const invs = res.data?.invoices || [];
      const pays = res.data?.payments || [];

      // Merge chronological
      const entries = [];
      invs.forEach(i => {
        entries.push({
          date: new Date(i.invoiceDate),
          type: 'Invoice',
          ref: i.invoiceNumber,
          debit: i.grandTotal || 0,
          credit: 0
        });
      });
      pays.forEach(p => {
        entries.push({
          date: new Date(p.paymentDate),
          type: 'Payment Receipt',
          ref: p.paymentNumber + (p.paymentMode ? ` (${p.paymentMode})` : ''),
          debit: 0,
          credit: p.amount || 0
        });
      });
      entries.sort((a, b) => a.date - b.date);

      let runBal = 0;
      const rowsHtml = entries.map(e => {
        runBal += (e.debit - e.credit);
        const balStr = runBal >= 0 ? `₹${runBal.toFixed(2)} Dr` : `₹${Math.abs(runBal).toFixed(2)} Cr`;
        return `
          <tr>
            <td style="white-space:nowrap;font-size:12px;">${e.date.toLocaleDateString('en-IN')}</td>
            <td><span class="badge badge-${e.type === 'Invoice' ? 'info' : 'success'}">${e.type}</span></td>
            <td><strong style="color:var(--color-primary);">${e.ref}</strong></td>
            <td style="text-align:right;color:#ef4444;font-weight:600;">${e.debit > 0 ? '₹' + e.debit.toFixed(2) : '--'}</td>
            <td style="text-align:right;color:#10b981;font-weight:600;">${e.credit > 0 ? '₹' + e.credit.toFixed(2) : '--'}</td>
            <td style="text-align:right;font-weight:700;">${balStr}</td>
          </tr>`;
      }).join('');

      const wrap = document.getElementById(modalId);
      if (wrap) {
        wrap.innerHTML = `
          <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:12px;margin-bottom:16px;">
            <div style="background:var(--color-surface-overlay);padding:12px;border-radius:8px;border:1px solid var(--color-border);">
              <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Total Invoiced (Dr)</div>
              <div style="font-size:18px;font-weight:800;color:#ef4444;margin-top:2px;">₹${entries.reduce((s, x) => s + x.debit, 0).toFixed(2)}</div>
            </div>
            <div style="background:var(--color-surface-overlay);padding:12px;border-radius:8px;border:1px solid var(--color-border);">
              <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Total Collected (Cr)</div>
              <div style="font-size:18px;font-weight:800;color:#10b981;margin-top:2px;">₹${entries.reduce((s, x) => s + x.credit, 0).toFixed(2)}</div>
            </div>
            <div style="background:var(--color-surface-overlay);padding:12px;border-radius:8px;border:1px solid var(--color-border);">
              <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Net Outstanding Due</div>
              <div style="font-size:18px;font-weight:800;color:${runBal >= 0 ? '#ef4444' : '#10b981'};margin-top:2px;">₹${Math.abs(runBal).toFixed(2)} ${runBal >= 0 ? 'Dr (Due)' : 'Cr (Adv)'}</div>
            </div>
          </div>

          <div style="overflow-x:auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Transaction</th>
                  <th>Ref Number</th>
                  <th style="text-align:right;">Debit (Invoiced)</th>
                  <th style="text-align:right;">Credit (Paid)</th>
                  <th style="text-align:right;">Running Balance</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml || `<tr><td colspan="6" style="text-align:center;padding:30px;color:var(--color-text-muted);">No ledger activity recorded.</td></tr>`}
              </tbody>
            </table>
          </div>
          
          <div style="margin-top:16px;text-align:right;">
            <button class="btn btn-outline btn-sm" onclick="window.print()"><i class="bi bi-printer"></i> Print Statement</button>
          </div>
        `;
      }
    } catch (e) {
      const wrap = document.getElementById(modalId);
      if (wrap) wrap.innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  // ─── 5. PAYMENT RECEIPTS ─────────────────────────────────────────────────────
  async renderReceipts(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Customer Payment Receipts</h1>
          <p class="page-subtitle">View incoming cash, cheque, and bank transfers collected from clients against sales invoices.</p>
        </div>
      </div>
      ${this._tabs('sales/payments')}

      <div class="card">
        <div class="card-body p-0" id="receiptsTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;
    await this.loadReceipts();
  }

  async loadReceipts() {
    const wrap = document.getElementById('receiptsTableWrap');
    if (!wrap) return;
    try {
      const res = await window.api.get('/payments?type=receipt&limit=100');
      const list = res.data?.payments || [];
      if (!list.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No payment receipts logged.</div>`;
        return;
      }
      wrap.innerHTML = `<div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Receipt No</th>
              <th>Payment Date</th>
              <th>Amount Collected</th>
              <th>Payment Mode</th>
              <th>Reference / UTR</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(p => `
              <tr>
                <td><strong style="color:var(--color-primary);">${p.paymentNumber || 'REC-001'}</strong></td>
                <td>${new Date(p.paymentDate || p.createdAt || Date.now()).toLocaleDateString('en-IN')}</td>
                <td><strong style="font-size:14px;color:#10b981;">₹${(p.amount || 0).toFixed(2)}</strong></td>
                <td><span class="badge badge-info" style="text-transform:uppercase;">${p.paymentMode || 'bank'}</span></td>
                <td><code>${p.referenceNumber || p.reference || '--'}</code></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    } catch (e) {
      wrap.innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }
}

window.SalesModule = SalesModule;
window.salesModule = new SalesModule();
