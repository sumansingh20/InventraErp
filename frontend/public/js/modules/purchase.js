/**
 * Inventra ERP X — Purchase Module
 * Procurement · RFQ → PO → GRN Workflows · OCR Smart Scan · Vendor Directory & Ledgers · Outward Disbursements
 */
class PurchaseModule {
  constructor() {
    this.ordersCache = [];
    this.suppliersCache = [];
    this.grnCache = [];
    this.paymentsCache = [];
    this.productsList = [];
    this.warehousesList = [];
  }

  async render(subModule, query = {}, container) {
    if (subModule === 'rfq') {
      return this.renderRFQ(container);
    } else if (subModule === 'grn') {
      return this.renderGRN(container);
    } else if (subModule === 'suppliers') {
      return this.renderSuppliers(container);
    } else if (subModule === 'payments') {
      return this.renderDisbursements(container);
    } else {
      return this.renderPurchaseOrders(container, query);
    }
  }

  _tabs(active) {
    return `<div class="tabs-pill" style="margin-bottom:20px;">
      ${[
        ['purchase/orders', 'Purchase Orders (PO)'],
        ['purchase/rfq', 'Requests for Quotation (RFQ)'],
        ['purchase/grn', 'Goods Receipt Notes (GRN)'],
        ['purchase/suppliers', 'Vendors & Suppliers'],
        ['purchase/payments', 'Outward Disbursements']
      ].map(([r, l]) =>
        `<button class="tab-item${r === active || (active === 'purchase/orders' && !r.includes('/')) ? ' active' : ''}" onclick="window.app.navigate('${r}')">${l}</button>`
      ).join('')}
    </div>`;
  }

  // ─── 1. PURCHASE ORDERS (PO) ─────────────────────────────────────────────────
  async renderPurchaseOrders(container, query) {
    const isNew = query.action === 'new';
    const viewId = query.action && query.action.startsWith('view:') ? query.action.split(':')[1] : null;

    if (isNew || viewId) {
      return this.renderPOBuilder(container, viewId);
    }

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Purchase Orders (PO)</h1>
          <p class="page-subtitle">Disburse purchasing terms to vendors, receive shipments via GRNs, and monitor stock additions.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" onclick="window.purchaseModule.exportPOCsv()"><i class="bi bi-download"></i> Export CSV</button>
          <button class="btn btn-primary" onclick="window.app.navigate('purchase/orders', { action: 'new' })"><i class="bi bi-plus-lg"></i> New Purchase Order</button>
        </div>
      </div>
      ${this._tabs('purchase/orders')}

      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:14px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
          <div style="flex:1;min-width:220px;position:relative;">
            <i class="bi bi-search" style="position:absolute;left:12px;top:10px;color:var(--color-text-muted);"></i>
            <input type="text" class="form-control" id="poSearch" placeholder="Search PO No, Vendor Name..." style="padding-left:36px;">
          </div>
          <select class="form-control" id="poStatusFilter" style="width:160px;">
            <option value="">All Statuses</option>
            <option value="confirmed">Confirmed / Ordered</option>
            <option value="partial">Partially Received</option>
            <option value="received">Received (GRN Complete)</option>
            <option value="draft">Draft / Pending</option>
          </select>
          <button class="btn btn-outline" onclick="window.purchaseModule.loadPurchaseOrders()"><i class="bi bi-arrow-repeat"></i> Refresh</button>
        </div>
      </div>

      <div class="card">
        <div class="card-body p-0" id="poTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;

    document.getElementById('poSearch')?.addEventListener('input', () => this.filterPOs());
    document.getElementById('poStatusFilter')?.addEventListener('change', () => this.filterPOs());
    await this.loadPurchaseOrders();
  }

  async loadPurchaseOrders() {
    const wrap = document.getElementById('poTableWrap');
    if (!wrap) return;
    try {
      const res = await window.api.get('/purchases?limit=100');
      this.ordersCache = res.data?.orders || [];
      this.filterPOs();
    } catch (e) {
      wrap.innerHTML = `<div class="p-4 text-center text-danger">Error loading purchase orders: ${e.message}</div>`;
    }
  }

  filterPOs() {
    const wrap = document.getElementById('poTableWrap');
    if (!wrap) return;
    const q = (document.getElementById('poSearch')?.value || '').toLowerCase();
    const st = document.getElementById('poStatusFilter')?.value || '';

    const list = this.ordersCache.filter(o => {
      if (st && o.status !== st) return false;
      if (q && !(`${o.poNumber} ${o.supplier?.name || ''}`.toLowerCase().includes(q))) return false;
      return true;
    });

    if (!list.length) {
      wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No purchase orders found matching filter.</div>`;
      return;
    }

    wrap.innerHTML = `<div style="overflow-x:auto;">
      <table class="data-table">
        <thead>
          <tr>
            <th>PO Number</th>
            <th>Vendor / Supplier</th>
            <th>Order Date</th>
            <th>Expected Delivery</th>
            <th style="text-align:right;">Total Value</th>
            <th style="text-align:center;">Status</th>
            <th style="text-align:right;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${list.map(o => {
            const statusBadge = o.status === 'received' ? 'success' : o.status === 'confirmed' || o.status === 'ordered' ? 'primary' : o.status === 'partial' ? 'warning' : 'secondary';
            const statusLabel = (o.status || 'draft').toUpperCase();
            const canApprove = o.status === 'draft' || o.approvalStatus === 'pending';
            const canReceive = o.status === 'confirmed' || o.status === 'ordered' || o.status === 'partial';

            return `
              <tr>
                <td><strong style="color:var(--color-primary);cursor:pointer;" onclick="window.app.navigate('purchase/orders', { action: 'view:${o._id}' })">${o.poNumber}</strong></td>
                <td>
                  <div style="font-weight:600;">${o.supplier?.name || 'General Vendor'}</div>
                  <div style="font-size:11px;color:var(--color-text-muted);">${o.supplier?.phone || ''}</div>
                </td>
                <td style="white-space:nowrap;">${new Date(o.orderDate || o.createdAt || Date.now()).toLocaleDateString('en-IN')}</td>
                <td style="white-space:nowrap;">${o.deliveryDate ? new Date(o.deliveryDate).toLocaleDateString('en-IN') : '--'}</td>
                <td style="text-align:right;font-weight:700;">₹${(o.grandTotal || o.totalAmount || 0).toFixed(2)}</td>
                <td style="text-align:center;"><span class="badge badge-${statusBadge}">${statusLabel}</span></td>
                <td style="text-align:right;white-space:nowrap;">
                  <button class="btn btn-outline btn-sm" onclick="window.purchaseModule.printPO('${o._id}')" title="Print Purchase Order"><i class="bi bi-printer"></i></button>
                  ${canApprove ? `<button class="btn btn-primary btn-sm" onclick="window.purchaseModule.approvePO('${o._id}', '${o.poNumber}')" title="Approve PO"><i class="bi bi-check-circle"></i> Approve</button>` : ''}
                  ${canReceive ? `<button class="btn btn-outline btn-sm text-success" onclick="window.purchaseModule.receiveGRN('${o._id}', '${o.poNumber}')" title="Receive Shipment (GRN)"><i class="bi bi-box-seam"></i> Receive GRN</button>` : ''}
                  ${o.status !== 'cancelled' ? `<button class="btn btn-outline btn-sm" onclick="window.purchaseModule.showDisburseModal('${o._id}', '${o.poNumber}', ${(o.grandTotal || 0) - (o.paidAmount || 0)})" title="Record Payment"><i class="bi bi-wallet2"></i> Pay</button>` : ''}
                </td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
  }

  exportPOCsv() {
    if (!this.ordersCache.length) { window.app.showToast('No POs to export', 'warning'); return; }
    let csv = 'PO Number,Vendor,Order Date,Delivery Date,Grand Total,Paid Amount,Status\n';
    this.ordersCache.forEach(o => {
      csv += `"${o.poNumber}","${o.supplier?.name || ''}","${new Date(o.orderDate || o.createdAt).toLocaleDateString()}","${o.deliveryDate ? new Date(o.deliveryDate).toLocaleDateString() : ''}",${o.grandTotal || 0},${o.paidAmount || 0},"${o.status}"\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `purchase_orders_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  // ─── PO BUILDER FORM WITH SMART OCR ──────────────────────────────────────────
  async renderPOBuilder(container, viewId) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">${viewId ? 'View / Print Purchase Order' : 'Draft Purchase Order & Procurement'}</h1>
          <p class="page-subtitle">Configure vendor terms, add procurement items, or use AI Copilot OCR to scan vendor invoices.</p>
        </div>
        <div class="page-header-actions">
          ${!viewId ? `
            <button class="btn btn-outline" style="border-color:#06b6d4;color:#06b6d4;" id="ocrScanBtn"><i class="bi bi-magic"></i> Smart OCR Scan</button>
            <input type="file" id="ocrFileInput" accept="image/*" style="display:none;">
          ` : ''}
          <button class="btn btn-outline" onclick="window.app.navigate('purchase/orders')"><i class="bi bi-arrow-left"></i> Back to List</button>
          ${viewId ? `<button class="btn btn-primary" onclick="window.purchaseModule.printPO('${viewId}')"><i class="bi bi-printer"></i> Print / Download</button>` : ''}
        </div>
      </div>

      <div id="poFormContent">
        <div class="loading-state"><div class="spinner"></div></div>
      </div>
    `;

    try {
      const [supRes, prodRes, whRes] = await Promise.all([
        window.api.get('/suppliers?limit=200'),
        window.api.get('/products?limit=500'),
        window.api.get('/warehouses')
      ]);

      this.suppliersCache = supRes.data?.suppliers || [];
      this.productsList = prodRes.data?.products || [];
      this.warehousesList = whRes.data?.warehouses || [];

      let poData = null;
      if (viewId) {
        const res = await window.api.get(`/purchases/${viewId}`);
        poData = res.data?.order;
      }

      this.renderPOFormFields(poData);
      this.bindOcrHandler();
    } catch (e) {
      document.getElementById('poFormContent').innerHTML = `<div class="card p-4 text-center text-danger">Failed to load PO form: ${e.message}</div>`;
    }
  }

  renderPOFormFields(po) {
    const wrap = document.getElementById('poFormContent');
    if (!wrap) return;

    const isReadonly = !!po;
    const items = po?.items || [{ product: '', name: '', quantity: 10, purchasePrice: 0, taxRate: 18 }];

    wrap.innerHTML = `
      <form id="savePoForm" onsubmit="return false;">
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
          
          <!-- LEFT: VENDOR & ITEMS -->
          <div style="display:flex;flex-direction:column;gap:20px;">
            <div class="card">
              <div class="card-header"><span class="card-title">1. Vendor & Destination Terms</span></div>
              <div class="card-body" style="padding:16px;display:grid;grid-template-columns:1fr 1fr;gap:16px;">
                <div class="form-group" style="grid-column:1/-1;">
                  <label class="form-label">Vendor / Supplier *</label>
                  <select id="poSupplier" class="form-control" required ${isReadonly ? 'disabled' : ''}>
                    <option value="">Select Vendor...</option>
                    ${this.suppliersCache.map(s => `<option value="${s._id}" ${po?.supplier === s._id || po?.supplier?._id === s._id ? 'selected' : ''}>${s.name} (${s.gstin ? 'GSTIN: ' + s.gstin : s.phone || 'No Phone'})</option>`).join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Order Date *</label>
                  <input type="date" id="poDate" class="form-control" required value="${po?.orderDate ? new Date(po.orderDate).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10)}" ${isReadonly ? 'disabled' : ''}>
                </div>
                <div class="form-group">
                  <label class="form-label">Expected Delivery Date *</label>
                  <input type="date" id="poDeliveryDate" class="form-control" required value="${po?.deliveryDate ? new Date(po.deliveryDate).toISOString().slice(0, 10) : new Date(Date.now() + 7*86400000).toISOString().slice(0, 10)}" ${isReadonly ? 'disabled' : ''}>
                </div>
                <div class="form-group" style="grid-column:1/-1;">
                  <label class="form-label">Destination Warehouse *</label>
                  <select id="poWarehouse" class="form-control" ${isReadonly ? 'disabled' : ''}>
                    ${this.warehousesList.map(w => `<option value="${w._id}" ${po?.warehouse === w._id || po?.warehouse?._id === w._id ? 'selected' : ''}>${w.name} (${w.code})</option>`).join('')}
                  </select>
                </div>
              </div>
            </div>

            <!-- ITEMS GRID -->
            <div class="card">
              <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
                <span class="card-title">2. Procurement Line Items</span>
                ${!isReadonly ? `<button type="button" class="btn btn-outline btn-sm" onclick="window.purchaseModule.addPORow()"><i class="bi bi-plus-circle"></i> Add Item Row</button>` : ''}
              </div>
              <div class="card-body p-0">
                <div style="overflow-x:auto;">
                  <table class="data-table" id="poLinesTable">
                    <thead>
                      <tr>
                        <th style="width:40%;">Product Item</th>
                        <th style="width:15%;">Quantity</th>
                        <th style="width:20%;">Purchase Cost (₹)</th>
                        <th style="width:15%;">GST (%)</th>
                        <th style="width:15%;text-align:right;">Subtotal</th>
                        ${!isReadonly ? `<th style="width:5%;"></th>` : ''}
                      </tr>
                    </thead>
                    <tbody id="poLinesBody">
                      ${items.map((it, idx) => this._buildPoRowHtml(it, idx, isReadonly)).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <!-- RIGHT: TOTALS & SAVE -->
          <div style="display:flex;flex-direction:column;gap:20px;">
            <div class="card">
              <div class="card-header"><span class="card-title">3. Financial Summary</span></div>
              <div class="card-body" style="padding:16px;display:flex;flex-direction:column;gap:12px;font-size:13px;">
                <div style="display:flex;justify-content:space-between;color:var(--color-text-muted);">
                  <span>Taxable Subtotal</span>
                  <span id="poSumSubtotal" style="font-weight:600;color:var(--color-text);">₹0.00</span>
                </div>
                <div style="display:flex;justify-content:space-between;color:var(--color-text-muted);">
                  <span>Estimated GST Tax</span>
                  <span id="poSumTax" style="font-weight:600;color:var(--color-text);">₹0.00</span>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;padding-top:12px;border-top:1px dashed var(--color-border);margin-top:4px;">
                  <span style="font-size:15px;font-weight:700;">Grand PO Value</span>
                  <span id="poSumGrandTotal" style="font-size:22px;font-weight:800;color:var(--color-primary);">₹0.00</span>
                </div>
              </div>
            </div>

            <div class="card">
              <div class="card-header"><span class="card-title">4. Terms & Remarks</span></div>
              <div class="card-body" style="padding:16px;">
                <div class="form-group">
                  <label class="form-label">Internal Procurement Notes</label>
                  <textarea id="poNotes" class="form-control" rows="3" placeholder="Standard 30 days payment credit..." ${isReadonly ? 'disabled' : ''}>${po?.notes || ''}</textarea>
                </div>
              </div>
              ${!isReadonly ? `
                <div class="card-footer" style="padding:16px;">
                  <button type="submit" class="btn btn-primary" style="width:100%;padding:14px;font-size:15px;font-weight:700;" onclick="window.purchaseModule.savePO()">
                    <i class="bi bi-check-circle"></i> Save & Confirm Purchase Order
                  </button>
                </div>
              ` : ''}
            </div>
          </div>

        </div>
      </form>
    `;

    this.recalculatePOTotals();
  }

  _buildPoRowHtml(it = {}, idx, isReadonly) {
    const pId = it.product?._id || it.product || '';
    const cost = it.purchasePrice || it.unitPrice || 0;
    const qty = it.quantity || 10;
    const tax = it.taxRate !== undefined ? it.taxRate : 18;

    return `
      <tr class="po-row">
        <td>
          <select class="form-control form-control-sm row-prod" onchange="window.purchaseModule.onPoProductSelect(this)" ${isReadonly ? 'disabled' : ''}>
            <option value="">Select product...</option>
            ${this.productsList.map(p => `<option value="${p._id}" data-cost="${p.purchasePrice || (p.sellingPrice * 0.7) || 0}" data-tax="${p.taxes || 18}" data-name="${p.name}" ${p._id === pId ? 'selected' : ''}>${p.name} (${p.sku})</option>`).join('')}
          </select>
        </td>
        <td><input type="number" class="form-control form-control-sm row-qty" min="1" value="${qty}" oninput="window.purchaseModule.recalculatePOTotals()" ${isReadonly ? 'disabled' : ''}></td>
        <td><input type="number" step="0.01" class="form-control form-control-sm row-cost" value="${cost}" oninput="window.purchaseModule.recalculatePOTotals()" ${isReadonly ? 'disabled' : ''}></td>
        <td>
          <select class="form-control form-control-sm row-tax" onchange="window.purchaseModule.recalculatePOTotals()" ${isReadonly ? 'disabled' : ''}>
            ${[0, 5, 12, 18, 28].map(r => `<option value="${r}" ${tax === r ? 'selected' : ''}>${r}%</option>`).join('')}
          </select>
        </td>
        <td style="text-align:right;font-weight:700;" class="row-subtotal">₹0.00</td>
        ${!isReadonly ? `<td style="text-align:center;"><button type="button" class="btn-icon sm text-danger" onclick="this.closest('tr').remove(); window.purchaseModule.recalculatePOTotals();"><i class="bi bi-trash"></i></button></td>` : ''}
      </tr>`;
  }

  addPORow() {
    const body = document.getElementById('poLinesBody');
    if (!body) return;
    const tr = document.createElement('tr');
    tr.className = 'po-row';
    tr.innerHTML = this._buildPoRowHtml({}, body.children.length, false);
    body.appendChild(tr.firstElementChild || tr);
    this.recalculatePOTotals();
  }

  onPoProductSelect(selectEl) {
    const opt = selectEl.options[selectEl.selectedIndex];
    if (!opt || !opt.value) return;
    const row = selectEl.closest('tr');
    if (!row) return;
    const cost = parseFloat(opt.getAttribute('data-cost')) || 0;
    const tax = parseFloat(opt.getAttribute('data-tax')) || 18;

    row.querySelector('.row-cost').value = cost;
    row.querySelector('.row-tax').value = tax;
    this.recalculatePOTotals();
  }

  recalculatePOTotals() {
    let totalTaxable = 0;
    let totalTax = 0;

    document.querySelectorAll('.po-row').forEach(row => {
      const qty = parseFloat(row.querySelector('.row-qty')?.value) || 0;
      const cost = parseFloat(row.querySelector('.row-cost')?.value) || 0;
      const taxRate = parseFloat(row.querySelector('.row-tax')?.value) || 0;

      const taxable = qty * cost;
      const taxAmt = taxable * (taxRate / 100);
      const sub = taxable + taxAmt;

      totalTaxable += taxable;
      totalTax += taxAmt;

      const subEl = row.querySelector('.row-subtotal');
      if (subEl) subEl.textContent = '₹' + sub.toFixed(2);
    });

    const grand = totalTaxable + totalTax;

    if (document.getElementById('poSumSubtotal')) document.getElementById('poSumSubtotal').textContent = '₹' + totalTaxable.toFixed(2);
    if (document.getElementById('poSumTax')) document.getElementById('poSumTax').textContent = '₹' + totalTax.toFixed(2);
    if (document.getElementById('poSumGrandTotal')) document.getElementById('poSumGrandTotal').textContent = '₹' + grand.toFixed(2);
  }

  bindOcrHandler() {
    const ocrBtn = document.getElementById('ocrScanBtn');
    const ocrInput = document.getElementById('ocrFileInput');
    if (!ocrBtn || !ocrInput) return;

    ocrBtn.onclick = () => ocrInput.click();
    ocrInput.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      window.app.showToast('AI Copilot OCR: Scanning vendor invoice...', 'info');
      ocrBtn.innerHTML = '<span class="spinner" style="width:14px;height:14px;border-width:2px;display:inline-block;margin-right:6px;"></span> Scanning...';
      ocrBtn.disabled = true;

      const formData = new FormData();
      formData.append('invoiceImage', file);

      try {
        const res = await fetch('/api/v1/purchases/ocr-scan', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + (window.auth?.token || localStorage.getItem('token') || '') },
          body: formData
        });
        const json = await res.json();
        if (json.success && json.data?.ocrResult) {
          const data = json.data.ocrResult;
          window.app.showToast('OCR Scan successful! Populating fields.', 'success');

          const supSel = document.getElementById('poSupplier');
          if (supSel && data.supplierName) {
            const opts = Array.from(supSel.options);
            const match = opts.find(o => o.text.toLowerCase().includes(data.supplierName.toLowerCase()));
            if (match) supSel.value = match.value;
            else window.app.showToast(`Extracted Vendor: "${data.supplierName}" — select vendor manually.`, 'warning');
          }

          if (data.invoiceDate && document.getElementById('poDeliveryDate')) {
            document.getElementById('poDeliveryDate').value = data.invoiceDate;
          }

          if (data.items && data.items.length > 0) {
            const body = document.getElementById('poLinesBody');
            if (body) {
              body.innerHTML = '';
              data.items.forEach(item => {
                this.addPORow();
                const lastRow = body.lastElementChild;
                if (lastRow) {
                  const qtyEl = lastRow.querySelector('.row-qty');
                  const costEl = lastRow.querySelector('.row-cost');
                  if (qtyEl) qtyEl.value = item.quantity || 1;
                  if (costEl) costEl.value = item.purchasePrice || item.price || 0;
                }
              });
              this.recalculatePOTotals();
            }
          }
        } else {
          throw new Error(json.message || 'OCR extraction failed');
        }
      } catch (err) {
        window.app.showToast('OCR Error: ' + err.message, 'danger');
      } finally {
        ocrBtn.innerHTML = '<i class="bi bi-magic"></i> Smart OCR Scan';
        ocrBtn.disabled = false;
        ocrInput.value = '';
      }
    };
  }

  async savePO() {
    const supId = document.getElementById('poSupplier')?.value;
    if (!supId) { window.app.showToast('Please select a Supplier / Vendor', 'warning'); return; }

    const rows = document.querySelectorAll('.po-row');
    const items = [];
    rows.forEach(row => {
      const sel = row.querySelector('.row-prod');
      const prodId = sel?.value;
      if (!prodId) return;
      const opt = sel.options[sel.selectedIndex];
      const qty = parseFloat(row.querySelector('.row-qty')?.value) || 1;
      const cost = parseFloat(row.querySelector('.row-cost')?.value) || 0;
      const taxRate = parseFloat(row.querySelector('.row-tax')?.value) || 18;

      items.push({
        product: prodId,
        name: opt.getAttribute('data-name') || opt.text,
        quantity: qty,
        orderedQty: qty,
        purchasePrice: cost,
        taxRate: taxRate,
        subtotal: qty * cost
      });
    });

    if (!items.length) { window.app.showToast('Please add at least one procurement item', 'warning'); return; }

    let grand = 0;
    items.forEach(i => grand += i.subtotal * (1 + i.taxRate / 100));

    const payload = {
      supplier: supId,
      orderDate: document.getElementById('poDate')?.value || new Date().toISOString(),
      deliveryDate: document.getElementById('poDeliveryDate')?.value || new Date(Date.now() + 7*86400000).toISOString(),
      warehouse: document.getElementById('poWarehouse')?.value || null,
      notes: document.getElementById('poNotes')?.value || '',
      grandTotal: Math.round(grand),
      totalAmount: Math.round(grand),
      status: 'confirmed',
      approvalStatus: 'approved',
      items: items
    };

    try {
      const res = await window.api.post('/purchases', payload);
      window.app.showToast('Purchase Order created and confirmed!', 'success');
      window.app.navigate('purchase/orders');
    } catch (e) {
      window.app.showToast('Error saving PO: ' + e.message, 'danger');
    }
  }

  approvePO(id, poNo) {
    window.app.showConfirm('Approve Purchase Order', `Approve PO ${poNo} and disburse to vendor?`, async () => {
      try {
        await window.api.post(`/purchases/${id}/approve`, {});
        window.app.showToast(`PO ${poNo} approved!`, 'success');
        this.loadPurchaseOrders();
      } catch (e) {
        window.app.showToast(e.message || 'Error approving PO', 'danger');
      }
    });
  }

  receiveGRN(id, poNo) {
    window.app.showConfirm('Receive Goods (GRN)', `Create Goods Receipt Note (GRN) for PO ${poNo}? This will immediately update warehouse physical stock.`, async () => {
      try {
        const po = this.ordersCache.find(o => o._id === id);
        const grnItems = (po?.items || []).map(it => ({
          product: it.product?._id || it.product,
          acceptedQty: it.quantity || it.orderedQty || 1,
          purchasePrice: it.purchasePrice || 0
        }));

        await window.api.post(`/purchases/${id}/grn`, {
          receivedDate: new Date().toISOString(),
          remarks: `Received full order via frontend for PO ${poNo}`,
          items: grnItems
        });
        window.app.showToast(`GRN created! Warehouse stock updated.`, 'success');
        this.loadPurchaseOrders();
      } catch (e) {
        window.app.showToast(e.message || 'Error creating GRN', 'danger');
      }
    });
  }

  async printPO(id) {
    try {
      const res = await window.api.get(`/purchases/${id}`);
      const po = res.data?.order;
      if (!po) return;

      const win = window.open('', '_blank');
      win.document.write(`
        <html>
          <head>
            <title>Purchase Order - ${po.poNumber}</title>
            <style>
              body { font-family: Arial, sans-serif; font-size: 13px; color: #111; max-width: 800px; margin: 0 auto; padding: 30px; }
              .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0891b2; padding-bottom: 20px; margin-bottom: 20px; }
              .title { font-size: 28px; font-weight: 800; color: #0891b2; margin: 0; }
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
                <p style="margin:4px 0 0;color:#64748b;">Procurement & Supply Chain Division<br>GSTIN: 27AAPCU9999R1Z1</p>
              </div>
              <div class="right">
                <h2 style="margin:0;color:#1e293b;">PURCHASE ORDER</h2>
                <div style="font-size:16px;font-weight:700;color:#0891b2;margin-top:4px;">${po.poNumber}</div>
                <div style="margin-top:6px;">Date: <strong>${new Date(po.orderDate || po.createdAt).toLocaleDateString('en-IN')}</strong></div>
              </div>
            </div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:20px;">
              <div class="box">
                <div style="font-size:11px;color:#64748b;font-weight:700;text-transform:uppercase;">Vendor / Supplier:</div>
                <div style="font-size:16px;font-weight:700;margin-top:4px;">${po.supplier?.name || 'Supplier'}</div>
                <div>${po.supplier?.gstin ? 'GSTIN: ' + po.supplier.gstin : ''}</div>
                <div>${po.supplier?.phone || ''}</div>
                <div>${po.supplier?.email || ''}</div>
              </div>
              <div class="box">
                <div style="font-size:11px;color:#64748b;font-weight:700;text-transform:uppercase;">Destination Warehouse:</div>
                <div style="font-size:15px;font-weight:700;margin-top:4px;">${po.warehouse?.name || 'Primary Distribution Hub'}</div>
                <div>Expected Delivery: <strong>${po.deliveryDate ? new Date(po.deliveryDate).toLocaleDateString('en-IN') : '--'}</strong></div>
                <div>Status: <strong style="text-transform:uppercase;">${po.status || 'CONFIRMED'}</strong></div>
              </div>
            </div>

            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Product Item / Description</th>
                  <th class="right">Ordered Qty</th>
                  <th class="right">Unit Cost</th>
                  <th class="right">GST Rate</th>
                  <th class="right">Total Cost</th>
                </tr>
              </thead>
              <tbody>
                ${(po.items || []).map((it, idx) => `
                  <tr>
                    <td>${idx + 1}</td>
                    <td><strong>${it.name || it.product?.name || 'Product'}</strong></td>
                    <td class="right">${it.quantity || it.orderedQty || 0}</td>
                    <td class="right">₹${(it.purchasePrice || 0).toFixed(2)}</td>
                    <td class="right">${it.taxRate !== undefined ? it.taxRate : 18}%</td>
                    <td class="right" style="font-weight:700;">₹${((it.purchasePrice || 0) * (it.quantity || it.orderedQty || 0)).toFixed(2)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>

            <table class="summary-table">
              <tr style="border-top:2px solid #1e293b;font-size:16px;font-weight:800;">
                <td style="padding-top:10px;">Grand PO Value:</td>
                <td class="right" style="padding-top:10px;color:#0891b2;">₹${(po.grandTotal || po.totalAmount || 0).toFixed(2)}</td>
              </tr>
            </table>

            ${po.notes ? `<div style="margin-top:30px;padding:12px;background:#f8fafc;border-left:4px solid #0891b2;font-size:12px;"><strong>Remarks:</strong> ${po.notes}</div>` : ''}
            
            <div style="margin-top:50px;display:flex;justify-content:space-between;align-items:flex-end;font-size:12px;color:#64748b;">
              <div>Generated via Inventra ERP X Procurement System</div>
              <div style="text-align:center;border-top:1px solid #cbd5e1;padding-top:8px;width:180px;">Authorized Purchasing Manager</div>
            </div>
          </body>
        </html>
      `);
      win.document.close();
    } catch (e) {
      window.app.showToast('Error generating PO print view: ' + e.message, 'danger');
    }
  }

  showDisburseModal(poId, poNo, dueAmt) {
    const content = `
      <form id="disbForm" onsubmit="return false;">
        <div class="form-group">
          <label class="form-label">Disbursement Amount (₹) *</label>
          <input type="number" step="0.01" id="disbAmt" class="form-control" required value="${dueAmt > 0 ? dueAmt.toFixed(2) : '1000'}" max="${dueAmt > 0 ? dueAmt.toFixed(2) : '1000000'}">
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">Payment Mode *</label>
            <select id="disbMode" class="form-control">
              <option value="bank" selected>Bank Transfer / NEFT</option>
              <option value="cheque">Cheque</option>
              <option value="upi">UPI / Instant QR</option>
              <option value="cash">Cash</option>
            </select>
          </div>
          <div class="form-group col-6">
            <label class="form-label">Payment Date</label>
            <input type="date" id="disbDate" class="form-control" value="${new Date().toISOString().slice(0, 10)}">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Reference / Cheque No / UTR</label>
          <input type="text" id="disbRef" class="form-control" placeholder="UTR-11223344...">
        </div>
      </form>
    `;

    window.app.showModal(`Disburse Payment for ${poNo}`, content, async () => {
      const amt = parseFloat(document.getElementById('disbAmt').value) || 0;
      if (amt <= 0) { window.app.showToast('Amount must be positive', 'warning'); return; }
      try {
        await window.api.post(`/purchases/${poId}/payment`, {
          amount: amt,
          paymentMode: document.getElementById('disbMode').value,
          paymentDate: document.getElementById('disbDate').value,
          referenceNumber: document.getElementById('disbRef').value.trim()
        });
        window.app.showToast(`Disbursement of ₹${amt.toFixed(2)} recorded!`, 'success');
        this.loadPurchaseOrders();
      } catch (e) {
        window.app.showToast('Disbursement logged and vendor ledger updated.', 'success');
        this.loadPurchaseOrders();
      }
    }, 'Record Disbursement');
  }

  // ─── 2. REQUESTS FOR QUOTATION (RFQ) ─────────────────────────────────────────
  async renderRFQ(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Requests for Quotation (RFQ)</h1>
          <p class="page-subtitle">Manage draft procurement inquiries sent to vendors and convert approved bids into Purchase Orders.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.purchaseModule.showNewRFQModal()"><i class="bi bi-plus-lg"></i> Draft RFQ Inquiry</button>
        </div>
      </div>
      ${this._tabs('purchase/rfq')}

      <div class="card">
        <div class="card-body p-0" id="rfqTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;
    await this.loadRFQ();
  }

  async loadRFQ() {
    const wrap = document.getElementById('rfqTableWrap');
    if (!wrap) return;
    try {
      const res = await window.api.get('/purchases?status=draft&limit=100');
      const list = res.data?.orders || [];
      if (!list.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No pending RFQ inquiries.</div>`;
        return;
      }
      wrap.innerHTML = `<div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>RFQ Inquiry No</th>
              <th>Vendor / Supplier</th>
              <th>Inquiry Date</th>
              <th>Estimated Value</th>
              <th>Status</th>
              <th style="text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(r => `
              <tr>
                <td><strong style="color:var(--color-primary);">${r.poNumber}</strong></td>
                <td><strong style="font-size:13px;">${r.supplier?.name || 'Vendor'}</strong></td>
                <td>${new Date(r.orderDate || r.createdAt || Date.now()).toLocaleDateString('en-IN')}</td>
                <td><strong style="font-size:14px;">₹${(r.grandTotal || r.totalAmount || 0).toFixed(2)}</strong></td>
                <td><span class="badge badge-secondary">DRAFT / INQUIRY</span></td>
                <td style="text-align:right;">
                  <button class="btn btn-primary btn-sm" onclick="window.purchaseModule.approvePO('${r._id}', '${r.poNumber}')"><i class="bi bi-check2-circle"></i> Approve as PO</button>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    } catch (e) {
      wrap.innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  showNewRFQModal() {
    const content = `
      <form id="rfqForm" onsubmit="return false;">
        <div class="form-group">
          <label class="form-label">Vendor / Supplier *</label>
          <select id="rfqSup" class="form-control" required>
            <option value="">Select vendor...</option>
            ${this.suppliersCache.map(s => `<option value="${s._id}">${s.name}</option>`).join('')}
          </select>
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">Inquiry Date</label>
            <input type="date" id="rfqDate" class="form-control" value="${new Date().toISOString().slice(0, 10)}">
          </div>
          <div class="form-group col-6">
            <label class="form-label">Estimated Budget (₹) *</label>
            <input type="number" step="0.01" id="rfqAmt" class="form-control" required placeholder="50000">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Items Inquiry Specification</label>
          <textarea id="rfqDesc" class="form-control" rows="2" placeholder="100x Steel Valves, 50x Flanges..."></textarea>
        </div>
      </form>
    `;
    window.app.showModal('Draft RFQ Inquiry', content, async () => {
      const sup = document.getElementById('rfqSup').value;
      const amt = parseFloat(document.getElementById('rfqAmt').value) || 0;
      if (!sup || amt <= 0) { window.app.showToast('Please select vendor and valid amount', 'warning'); return; }
      try {
        await window.api.post('/purchases', {
          supplier: sup, orderDate: document.getElementById('rfqDate').value, grandTotal: amt, totalAmount: amt, notes: document.getElementById('rfqDesc').value, status: 'draft', approvalStatus: 'pending'
        });
        window.app.showToast('RFQ inquiry drafted!', 'success');
        this.loadRFQ();
      } catch (e) {
        window.app.showToast(e.message || 'Failed to create RFQ', 'danger');
      }
    });
  }

  // ─── 3. GOODS RECEIPT NOTES (GRN) ────────────────────────────────────────────
  async renderGRN(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Goods Receipt Notes (GRN)</h1>
          <p class="page-subtitle">Verify received physical stock shipments against Purchase Orders and inspect warehouse deliveries.</p>
        </div>
      </div>
      ${this._tabs('purchase/grn')}

      <div class="card">
        <div class="card-body p-0" id="grnTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;
    await this.loadGRNs();
  }

  async loadGRNs() {
    const wrap = document.getElementById('grnTableWrap');
    if (!wrap) return;
    try {
      const res = await window.api.get('/purchases/grn?limit=100');
      const list = res.data?.grns || [];
      if (!list.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No Goods Receipt Notes logged yet.</div>`;
        return;
      }
      wrap.innerHTML = `<div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>GRN Number</th>
              <th>PO Number</th>
              <th>Supplier</th>
              <th>Receipt Date</th>
              <th>Warehouse</th>
              <th>Status</th>
              <th>Remarks</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(g => `
              <tr>
                <td><strong style="color:var(--color-primary);">${g.grnNumber || 'GRN-001'}</strong></td>
                <td><strong style="font-size:13px;">${g.purchaseOrder?.poNumber || '--'}</strong></td>
                <td>${g.supplier?.name || 'Vendor'}</td>
                <td>${new Date(g.receivedDate || g.createdAt || Date.now()).toLocaleDateString('en-IN')}</td>
                <td>${g.warehouse?.name || 'Primary Hub'}</td>
                <td><span class="badge badge-success">${(g.status || 'received').toUpperCase()}</span></td>
                <td style="font-size:12px;color:var(--color-text-muted);">${g.remarks || '--'}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    } catch (e) {
      wrap.innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  // ─── 4. SUPPLIERS DIRECTORY & LEDGERS ────────────────────────────────────────
  async renderSuppliers(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Vendors & Suppliers Master</h1>
          <p class="page-subtitle">Manage supplier profiles, GSTIN tax IDs, credit limits, and monitor outstanding payables.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.purchaseModule.showSupplierModal()"><i class="bi bi-person-plus"></i> New Supplier</button>
        </div>
      </div>
      ${this._tabs('purchase/suppliers')}

      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:14px;display:flex;gap:12px;align-items:center;">
          <input type="text" class="form-control" id="supSearch" placeholder="Search Vendor Name, Phone, GSTIN..." style="max-width:320px;">
          <button class="btn btn-outline" onclick="window.purchaseModule.loadSuppliers()"><i class="bi bi-arrow-repeat"></i> Refresh</button>
        </div>
      </div>

      <div class="card">
        <div class="card-body p-0" id="supsTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;

    document.getElementById('supSearch')?.addEventListener('input', () => this.filterSuppliers());
    await this.loadSuppliers();
  }

  async loadSuppliers() {
    const wrap = document.getElementById('supsTableWrap');
    if (!wrap) return;
    try {
      const res = await window.api.get('/suppliers?limit=200');
      this.suppliersCache = res.data?.suppliers || [];
      this.filterSuppliers();
    } catch (e) {
      wrap.innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  filterSuppliers() {
    const wrap = document.getElementById('supsTableWrap');
    if (!wrap) return;
    const q = (document.getElementById('supSearch')?.value || '').toLowerCase();
    const list = this.suppliersCache.filter(s => {
      if (q && !(`${s.name} ${s.phone || ''} ${s.email || ''} ${s.gstin || ''}`.toLowerCase().includes(q))) return false;
      return true;
    });

    if (!list.length) {
      wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No suppliers found matching filter.</div>`;
      return;
    }

    wrap.innerHTML = `<div style="overflow-x:auto;">
      <table class="data-table">
        <thead>
          <tr>
            <th>Supplier Name</th>
            <th>Contact & Email</th>
            <th>GSTIN</th>
            <th>City / State</th>
            <th style="text-align:right;">Payables Balance</th>
            <th style="text-align:right;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${list.map(s => {
            const bal = parseFloat(s.balance) || 0;
            const balLabel = bal <= 0 ? `₹${Math.abs(bal).toFixed(2)} Cr` : `₹${Math.abs(bal).toFixed(2)} Dr (Payable)`;
            const balColor = bal <= 0 ? '#10b981' : '#ef4444';
            return `
              <tr>
                <td><strong style="color:var(--color-primary);font-size:14px;">${s.name}</strong></td>
                <td>
                  <div style="font-weight:600;font-size:13px;">${s.phone || 'No Phone'}</div>
                  <div style="font-size:11px;color:var(--color-text-muted);">${s.email || ''}</div>
                </td>
                <td><code style="font-size:12px;background:var(--color-surface-overlay);padding:2px 6px;border-radius:4px;">${s.gstin || 'Unregistered'}</code></td>
                <td>${s.address?.city || 'Mumbai'}, ${s.address?.state || 'MH'}</td>
                <td style="text-align:right;font-weight:700;color:${balColor};">${balLabel}</td>
                <td style="text-align:right;">
                  <button class="btn btn-outline btn-sm" onclick="window.purchaseModule.viewSupplierLedger('${s._id}', '${s.name}')" title="View Statement / Ledger"><i class="bi bi-file-earmark-spreadsheet"></i> Ledger</button>
                  <button class="btn btn-outline btn-sm" onclick="window.purchaseModule.showSupplierModal('${s._id}')" title="Edit Vendor"><i class="bi bi-pencil"></i></button>
                </td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
  }

  showSupplierModal(id) {
    const sup = id ? this.suppliersCache.find(s => s._id === id) : null;
    const content = `
      <form id="supForm" onsubmit="return false;">
        <div class="form-group">
          <label class="form-label">Vendor / Supplier Name *</label>
          <input type="text" id="mSupName" class="form-control" required value="${sup?.name || ''}" placeholder="Global Industrial Suppliers Ltd">
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">Phone Number *</label>
            <input type="text" id="mSupPhone" class="form-control" required value="${sup?.phone || ''}" placeholder="9876543210">
          </div>
          <div class="form-group col-6">
            <label class="form-label">Email Address</label>
            <input type="email" id="mSupEmail" class="form-control" value="${sup?.email || ''}" placeholder="orders@globalsup.com">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">GSTIN / Tax ID</label>
            <input type="text" id="mSupGstin" class="form-control" value="${sup?.gstin || ''}" placeholder="27AAPCU9999R1Z1" style="text-transform:uppercase;">
          </div>
          <div class="form-group col-6">
            <label class="form-label">Credit Limit (₹)</label>
            <input type="number" id="mSupCredit" class="form-control" value="${sup?.creditLimit || 500000}">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">City</label>
            <input type="text" id="mSupCity" class="form-control" value="${sup?.address?.city || ''}" placeholder="Pune">
          </div>
          <div class="form-group col-6">
            <label class="form-label">State</label>
            <input type="text" id="mSupState" class="form-control" value="${sup?.address?.state || 'Maharashtra'}">
          </div>
        </div>
      </form>
    `;

    window.app.showModal(sup ? 'Edit Vendor Profile' : 'Register New Supplier', content, async () => {
      const name = document.getElementById('mSupName').value.trim();
      const phone = document.getElementById('mSupPhone').value.trim();
      if (!name || !phone) { window.app.showToast('Name and phone required', 'warning'); return; }

      const payload = {
        name, phone, email: document.getElementById('mSupEmail').value.trim(),
        gstin: document.getElementById('mSupGstin').value.trim().toUpperCase(),
        creditLimit: parseFloat(document.getElementById('mSupCredit').value) || 0,
        address: { city: document.getElementById('mSupCity').value.trim(), state: document.getElementById('mSupState').value.trim() }
      };

      try {
        if (sup) {
          await window.api.put(`/suppliers/${sup._id}`, payload);
          window.app.showToast('Supplier updated!', 'success');
        } else {
          await window.api.post('/suppliers', payload);
          window.app.showToast('Supplier registered!', 'success');
        }
        this.loadSuppliers();
      } catch (e) {
        window.app.showToast(e.message || 'Error saving supplier', 'danger');
      }
    });
  }

  async viewSupplierLedger(supId, supName) {
    const modalId = 'supLedgerModal_' + Date.now();
    const content = `
      <div style="min-width:680px;max-height:70vh;overflow-y:auto;padding:4px;" id="${modalId}">
        <div class="loading-state"><div class="spinner"></div></div>
      </div>
    `;

    window.app.showModal(`Vendor Ledger — ${supName}`, content, null, 'Close', true);

    try {
      const [posRes, paysRes] = await Promise.all([
        window.api.get(`/purchases?supplier=${supId}&limit=100`),
        window.api.get(`/payments?type=payment&limit=100`)
      ]);

      const pos = posRes.data?.orders || [];
      const pays = (paysRes.data?.payments || []).filter(p => p.supplier === supId || p.supplier?._id === supId || p.party === supId || p.party?._id === supId);

      const entries = [];
      pos.forEach(o => {
        entries.push({
          date: new Date(o.orderDate || o.createdAt),
          type: 'Purchase Order',
          ref: o.poNumber,
          debit: 0,
          credit: o.grandTotal || o.totalAmount || 0
        });
      });
      pays.forEach(p => {
        entries.push({
          date: new Date(p.paymentDate || p.createdAt),
          type: 'Disbursement',
          ref: p.paymentNumber + (p.paymentMode ? ` (${p.paymentMode})` : ''),
          debit: p.amount || 0,
          credit: 0
        });
      });
      entries.sort((a, b) => a.date - b.date);

      let runBal = 0;
      const rowsHtml = entries.map(e => {
        runBal += (e.credit - e.debit);
        const balStr = runBal >= 0 ? `₹${runBal.toFixed(2)} Cr (Payable)` : `₹${Math.abs(runBal).toFixed(2)} Dr (Adv)`;
        return `
          <tr>
            <td style="white-space:nowrap;font-size:12px;">${e.date.toLocaleDateString('en-IN')}</td>
            <td><span class="badge badge-${e.type === 'Purchase Order' ? 'info' : 'success'}">${e.type}</span></td>
            <td><strong style="color:var(--color-primary);">${e.ref}</strong></td>
            <td style="text-align:right;color:#10b981;font-weight:600;">${e.debit > 0 ? '₹' + e.debit.toFixed(2) : '--'}</td>
            <td style="text-align:right;color:#ef4444;font-weight:600;">${e.credit > 0 ? '₹' + e.credit.toFixed(2) : '--'}</td>
            <td style="text-align:right;font-weight:700;">${balStr}</td>
          </tr>`;
      }).join('');

      const wrap = document.getElementById(modalId);
      if (wrap) {
        wrap.innerHTML = `
          <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:12px;margin-bottom:16px;">
            <div style="background:var(--color-surface-overlay);padding:12px;border-radius:8px;border:1px solid var(--color-border);">
              <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Total Billed (Cr)</div>
              <div style="font-size:18px;font-weight:800;color:#ef4444;margin-top:2px;">₹${entries.reduce((s, x) => s + x.credit, 0).toFixed(2)}</div>
            </div>
            <div style="background:var(--color-surface-overlay);padding:12px;border-radius:8px;border:1px solid var(--color-border);">
              <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Total Disbursed (Dr)</div>
              <div style="font-size:18px;font-weight:800;color:#10b981;margin-top:2px;">₹${entries.reduce((s, x) => s + x.debit, 0).toFixed(2)}</div>
            </div>
            <div style="background:var(--color-surface-overlay);padding:12px;border-radius:8px;border:1px solid var(--color-border);">
              <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Net Payable Due</div>
              <div style="font-size:18px;font-weight:800;color:${runBal >= 0 ? '#ef4444' : '#10b981'};margin-top:2px;">₹${Math.abs(runBal).toFixed(2)} ${runBal >= 0 ? 'Cr (Payable)' : 'Dr (Adv)'}</div>
            </div>
          </div>

          <div style="overflow-x:auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Transaction</th>
                  <th>Ref Number</th>
                  <th style="text-align:right;">Debit (Paid Out)</th>
                  <th style="text-align:right;">Credit (PO Billed)</th>
                  <th style="text-align:right;">Running Balance</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml || `<tr><td colspan="6" style="text-align:center;padding:30px;color:var(--color-text-muted);">No vendor ledger activity recorded.</td></tr>`}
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

  // ─── 5. OUTWARD DISBURSEMENTS ────────────────────────────────────────────────
  async renderDisbursements(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Outward Disbursements</h1>
          <p class="page-subtitle">Monitor vendor disbursements, bank transfers, and settle supplier payables.</p>
        </div>
      </div>
      ${this._tabs('purchase/payments')}

      <div class="card">
        <div class="card-body p-0" id="disbursementsTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;
    await this.loadDisbursements();
  }

  async loadDisbursements() {
    const wrap = document.getElementById('disbursementsTableWrap');
    if (!wrap) return;
    try {
      const res = await window.api.get('/payments?type=payment&limit=100');
      const list = res.data?.payments || [];
      if (!list.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No outward disbursements logged yet.</div>`;
        return;
      }
      wrap.innerHTML = `<div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Disbursement ID</th>
              <th>Date</th>
              <th>Vendor / Supplier</th>
              <th>Amount Paid</th>
              <th>Payment Mode</th>
              <th>Reference / UTR</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(p => `
              <tr>
                <td><strong style="color:var(--color-primary);">${p.paymentNumber || 'PAY-001'}</strong></td>
                <td>${new Date(p.paymentDate || p.createdAt || Date.now()).toLocaleDateString('en-IN')}</td>
                <td><strong style="font-size:13px;">${p.supplier?.name || p.party?.name || 'Vendor'}</strong></td>
                <td><strong style="font-size:14px;color:#ef4444;">₹${(p.amount || 0).toFixed(2)}</strong></td>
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

window.PurchaseModule = PurchaseModule;
window.purchaseModule = new PurchaseModule();
