/**
 * Inventra ERP X — Procurement Module
 * RFQ · PO Approval Matrix · Vendor Evaluation · Spend Analytics
 */
class ProcurementModule {
  constructor() {}

  async render(subModule, query, container) {
    switch(subModule) {
      case 'rfq':           return this.renderRFQ(container, query);
      case 'vendor-score':  return this.renderVendorScore(container);
      default:              return this.renderApprovalMatrix(container, query);
    }
  }

  _tabs(active) {
    return `<div class="tabs-pill" style="margin-bottom:20px;">
      ${[['procurement','PO Approval Matrix'],['procurement/rfq','RFQ Manager'],['procurement/vendor-score','Vendor Evaluation']].map(([r,l]) =>
        `<button class="tab-item${r===active?' active':''}" onclick="window.app.navigate('${r}')">${l}</button>`).join('')}
    </div>`;
  }

  _kpi(label, value, icon, color) {
    return `<div class="card"><div class="card-body" style="padding:14px;display:flex;align-items:center;gap:12px;">
      <div style="width:40px;height:40px;border-radius:10px;background:${color}20;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
        <i class="bi ${icon}" style="font-size:18px;color:${color};"></i></div>
      <div><div style="font-size:18px;font-weight:700;">${value}</div>
        <div style="font-size:11px;color:var(--color-text-muted);">${label}</div></div>
    </div></div>`;
  }

  // ─── PO APPROVAL MATRIX ──────────────────────────────────────────────────────
  async renderApprovalMatrix(container, query = {}) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Procurement</h1>
          <p class="page-subtitle">Purchase orders pending approval, send for quotes, and manage spend.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" onclick="window.app.navigate('purchase/orders',{action:'new'})">
            <i class="bi bi-cart-plus"></i> New PO
          </button>
        </div>
      </div>
      ${this._tabs('procurement')}
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:20px;" id="procKpis">
        ${Array(4).fill(0).map(() => `<div class="card"><div class="card-body p-3"><div class="skeleton" style="height:50px;border-radius:8px;"></div></div></div>`).join('')}
      </div>

      <!-- Approval Tiers -->
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <span class="card-title">Approval Tiers</span>
          <span style="font-size:12px;color:var(--color-text-muted);">Auto-applied based on PO value</span>
        </div>
        <div class="card-body p-0">
          <table class="data-table">
            <thead><tr><th>Tier</th><th>Value Range</th><th>Required Approvers</th><th>Auto-Approve Below</th></tr></thead>
            <tbody>
              <tr><td><strong>Tier 1 — Staff</strong></td><td>Up to ₹10,000</td><td>Purchase Manager</td><td>₹2,500</td></tr>
              <tr><td><strong>Tier 2 — Manager</strong></td><td>₹10,001 – ₹1,00,000</td><td>Purchase Manager + Finance Head</td><td>—</td></tr>
              <tr><td><strong>Tier 3 — Director</strong></td><td>₹1,00,001 – ₹10,00,000</td><td>Purchase + Finance + Director</td><td>—</td></tr>
              <tr><td><strong>Tier 4 — C-Suite</strong></td><td>Above ₹10,00,000</td><td>Full Board Approval</td><td>—</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Pending Approvals -->
      <div class="card">
        <div class="card-header">
          <span class="card-title">Pending Approval Queue</span>
          <select class="form-control form-control-sm" id="poApprovalFilter" style="width:140px;">
            <option value="sent_for_approval">Pending</option>
            <option value="">All</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
        <div class="card-body p-0" id="approvalQueueWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    document.getElementById('poApprovalFilter')?.addEventListener('change', () => this.loadApprovalQueue());
    await Promise.all([this.loadProcKPIs(), this.loadApprovalQueue()]);
  }

  async loadProcKPIs() {
    try {
      const res = await window.api.get('/purchase/orders?limit=200');
      const pos = res.data?.orders || [];
      const pending = pos.filter(p => p.status === 'sent_for_approval');
      const approved = pos.filter(p => p.status === 'approved');
      const totalSpend = pos.filter(p => ['approved','received'].includes(p.status)).reduce((s,p) => s+(p.totalAmount||0), 0);

      document.getElementById('procKpis').innerHTML = `
        ${this._kpi('Pending Approval', pending.length, 'bi-hourglass-split', '#f59e0b')}
        ${this._kpi('Approved This Month', approved.length, 'bi-check-circle', '#10b981')}
        ${this._kpi('Total Orders', pos.length, 'bi-cart', '#6366f1')}
        ${this._kpi('Total Spend', '₹'+totalSpend.toLocaleString('en-IN'), 'bi-currency-rupee', '#3b82f6')}`;
    } catch(e) {}
  }

  async loadApprovalQueue() {
    const status = document.getElementById('poApprovalFilter')?.value ?? 'sent_for_approval';
    try {
      const res  = await window.api.get(`/purchase/orders?status=${status}&limit=100`);
      const pos  = res.data?.orders || [];
      const wrap = document.getElementById('approvalQueueWrap');
      if (!wrap) return;

      if (!pos.length) {
        wrap.innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-text-muted);">
          ${status==='sent_for_approval' ? '✅ No orders awaiting approval.' : 'No orders found.'}</div>`;
        return;
      }

      const statusBadge = s => {
        const m = { draft:'secondary', sent_for_approval:'warning', approved:'success', rejected:'danger', received:'info', cancelled:'danger' };
        return `<span class="badge badge-${m[s]||'secondary'}">${(s||'draft').replace(/_/g,' ')}</span>`;
      };

      wrap.innerHTML = `<div style="overflow-x:auto;"><table class="data-table">
        <thead><tr><th>PO #</th><th>Supplier</th><th>Amount</th><th>Tier</th><th>Requested By</th><th>Date</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${pos.map(p => {
          const tier = p.totalAmount > 1000000 ? 4 : p.totalAmount > 100000 ? 3 : p.totalAmount > 10000 ? 2 : 1;
          return `<tr>
            <td><strong>${p.orderNumber}</strong></td>
            <td>${p.supplier?.name||'—'}</td>
            <td style="font-weight:600;">₹${(p.totalAmount||0).toLocaleString('en-IN')}</td>
            <td><span class="badge badge-${tier===4?'danger':tier===3?'warning':'info'}" style="font-size:10px;">Tier ${tier}</span></td>
            <td style="font-size:12px;">${p.createdBy?.name||'—'}</td>
            <td style="font-size:12px;color:var(--color-text-muted);">${new Date(p.createdAt).toLocaleDateString('en-IN')}</td>
            <td>${statusBadge(p.status)}</td>
            <td><div class="table-actions">
              ${p.status === 'sent_for_approval' ? `
                <button class="btn btn-xs btn-success" onclick="window.procurementModule.approvePO('${p._id}','${p.orderNumber}')">
                  <i class="bi bi-check-lg"></i> Approve
                </button>
                <button class="btn btn-xs btn-outline text-danger" onclick="window.procurementModule.rejectPO('${p._id}','${p.orderNumber}')">
                  <i class="bi bi-x-lg"></i> Reject
                </button>` : ''}
              <a href="#" onclick="window.app.navigate('purchase/orders',{action:'view:${p._id}'});return false;" class="btn-icon sm"><i class="bi bi-eye"></i></a>
            </div></td>
          </tr>`;
        }).join('')}
        </tbody></table></div>`;
    } catch(e) {
      document.getElementById('approvalQueueWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── RFQ MANAGER ─────────────────────────────────────────────────────────────
  async renderRFQ(container, query = {}) {
    if (query.action === 'new') return this.renderRFQForm(container);

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Request for Quotation</h1>
          <p class="page-subtitle">Send RFQs to multiple vendors and compare responses.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.app.navigate('procurement/rfq',{action:'new'})">
            <i class="bi bi-envelope-plus"></i> New RFQ
          </button>
        </div>
      </div>
      ${this._tabs('procurement/rfq')}
      <div class="card">
        <div class="card-body p-0" id="rfqWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    try {
      // RFQs are purchase orders in draft/rfq_sent status
      const res = await window.api.get('/purchase/orders?status=draft&limit=100');
      const rfqs = res.data?.orders || [];

      document.getElementById('rfqWrap').innerHTML = rfqs.length
        ? `<div style="overflow-x:auto;"><table class="data-table">
          <thead><tr><th>RFQ #</th><th>Items</th><th>Vendors Contacted</th><th>Best Quote</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${rfqs.map(r => `<tr>
            <td><strong>${r.orderNumber}</strong></td>
            <td>${(r.items||[]).length} items</td>
            <td>${r.supplier?.name||'Pending'}</td>
            <td>${r.totalAmount ? `₹${r.totalAmount.toLocaleString('en-IN')}` : '—'}</td>
            <td><span class="badge badge-warning">Draft</span></td>
            <td><div class="table-actions">
              <button class="btn btn-xs btn-primary" onclick="window.procurementModule.sendRFQ('${r._id}')">
                <i class="bi bi-send"></i> Send
              </button>
              <button class="btn btn-xs btn-success" onclick="window.procurementModule.convertToPO('${r._id}')">
                <i class="bi bi-arrow-right"></i> Convert to PO
              </button>
            </div></td>
          </tr>`).join('')}
          </tbody></table></div>`
        : `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-envelope-open" style="font-size:48px;display:block;margin-bottom:16px;"></i>
          <h3 style="font-size:16px;">No RFQs pending</h3>
          <p style="font-size:13px;">Create an RFQ to get vendor quotes before raising a PO.</p>
          <button class="btn btn-primary btn-sm" onclick="window.app.navigate('procurement/rfq',{action:'new'})">New RFQ</button>
        </div>`;
    } catch(e) {
      document.getElementById('rfqWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  async renderRFQForm(container) {
    const [suppRes, prodRes] = await Promise.all([
      window.api.get('/purchase/suppliers?limit=200').catch(() => ({ data:{ suppliers:[] } })),
      window.api.get('/products?limit=200').catch(() => ({ data:{ products:[] } }))
    ]);
    const suppliers = suppRes.data?.suppliers || [];
    const products  = prodRes.data?.products  || [];
    let lineItems = [{}];

    const renderLines = () => {
      document.getElementById('rfqLines').innerHTML = lineItems.map((_, i) => `
        <div style="display:grid;grid-template-columns:3fr 1fr 1fr auto;gap:8px;align-items:end;margin-bottom:8px;">
          <div><label class="form-label" style="font-size:11px;">Product *</label>
            <select class="form-control" name="rfq_prod_${i}" required>
              <option value="">Select product...</option>
              ${products.map(p => `<option value="${p._id}">${p.name} (${p.sku||p._id.slice(-4)})</option>`).join('')}
            </select>
          </div>
          <div><label class="form-label" style="font-size:11px;">Qty *</label>
            <input class="form-control" type="number" name="rfq_qty_${i}" min="1" required placeholder="1"></div>
          <div><label class="form-label" style="font-size:11px;">Target Price</label>
            <input class="form-control" type="number" name="rfq_price_${i}" min="0" placeholder="Optional"></div>
          <div style="padding-bottom:2px;">
            <button type="button" class="btn-icon sm text-danger" onclick="window.procurementModule._removeRFQLine(${i})">
              <i class="bi bi-trash"></i></button>
          </div>
        </div>`).join('');
    };

    window.procurementModule._removeRFQLine = (i) => {
      lineItems.splice(i, 1);
      renderLines();
    };

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('procurement/rfq');return false;"><i class="bi bi-arrow-left"></i> Back</a>
          <h1 class="page-title" style="margin-top:12px;">New Request for Quotation</h1>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="saveRFQBtn"><i class="bi bi-envelope-plus"></i> Create RFQ</button>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
        <div>
          <div class="card" style="margin-bottom:16px;">
            <div class="card-header">
              <span class="card-title">Items Required</span>
              <button class="btn btn-outline btn-sm" id="addRFQLineBtn"><i class="bi bi-plus-lg"></i> Add Item</button>
            </div>
            <div class="card-body" id="rfqLines"></div>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><span class="card-title">RFQ Details</span></div>
          <div class="card-body">
            <form id="rfqForm">
              <div class="form-group"><label class="form-label">Primary Supplier</label>
                <select class="form-control" name="supplier">
                  <option value="">Select...</option>
                  ${suppliers.map(s => `<option value="${s._id}">${s.name}</option>`).join('')}
                </select>
              </div>
              <div class="form-group"><label class="form-label">RFQ Deadline</label>
                <input class="form-control" type="date" name="rfqDeadline"></div>
              <div class="form-group"><label class="form-label">Delivery Required By</label>
                <input class="form-control" type="date" name="deliveryDate"></div>
              <div class="form-group"><label class="form-label">Notes to Vendor</label>
                <textarea class="form-control" name="notes" rows="3" placeholder="Specifications, terms, conditions..."></textarea></div>
            </form>
          </div>
        </div>
      </div>`;

    renderLines();
    document.getElementById('addRFQLineBtn')?.addEventListener('click', () => { lineItems.push({}); renderLines(); });
    document.getElementById('saveRFQBtn')?.addEventListener('click', async () => {
      const formData = Object.fromEntries(new FormData(document.getElementById('rfqForm')).entries());
      const items = lineItems.map((_, i) => {
        const prod = document.querySelector(`[name=rfq_prod_${i}]`)?.value;
        const qty  = parseInt(document.querySelector(`[name=rfq_qty_${i}]`)?.value);
        const targetPrice = parseFloat(document.querySelector(`[name=rfq_price_${i}]`)?.value||0);
        return prod && qty ? { product: prod, quantity: qty, targetPrice } : null;
      }).filter(Boolean);

      if (!items.length) { window.app.showToast('Add at least one item', 'warning'); return; }
      try {
        await window.api.post('/purchase/orders', { ...formData, items, status: 'draft' });
        window.app.showToast('RFQ created', 'success');
        window.app.navigate('procurement/rfq');
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  // ─── VENDOR SCORING ──────────────────────────────────────────────────────────
  async renderVendorScore(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Vendor Evaluation</h1>
          <p class="page-subtitle">Score suppliers based on quality, delivery, pricing, and responsiveness.</p>
        </div>
      </div>
      ${this._tabs('procurement/vendor-score')}
      <div class="card">
        <div class="card-body p-0" id="vendorScoreWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    try {
      const res       = await window.api.get('/purchase/suppliers?limit=100');
      const suppliers = res.data?.suppliers || [];

      if (!suppliers.length) {
        document.getElementById('vendorScoreWrap').innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No suppliers found. Add suppliers first.</div>`;
        return;
      }

      // Build score rows using available supplier data
      document.getElementById('vendorScoreWrap').innerHTML = `
        <div style="overflow-x:auto;"><table class="data-table">
          <thead>
            <tr>
              <th>Supplier</th>
              <th>Quality Score</th>
              <th>Delivery Score</th>
              <th>Price Score</th>
              <th>Response Score</th>
              <th style="font-weight:700;">Overall</th>
              <th>Rating</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${suppliers.map(s => {
              const q = s.qualityScore||0, d = s.deliveryScore||0, p = s.priceScore||0, r = s.responseScore||0;
              const overall = q||d||p||r ? Math.round((q+d+p+r)/(Number(!!q)+Number(!!d)+Number(!!p)+Number(!!r))) : null;
              const overallColor = overall >= 80 ? '#10b981' : overall >= 60 ? '#f59e0b' : '#ef4444';

              return `<tr>
                <td>
                  <div style="font-weight:600;">${s.name}</div>
                  <div style="font-size:11px;color:var(--color-text-muted);">${s.email||''}</div>
                </td>
                ${[q,d,p,r].map(score => `<td>
                  <div style="display:flex;align-items:center;gap:6px;">
                    <div style="flex:1;height:4px;border-radius:4px;background:var(--color-surface-overlay);">
                      <div style="height:4px;border-radius:4px;background:${score>=80?'#10b981':score>=50?'#f59e0b':'#6366f1'};width:${score||0}%;"></div>
                    </div>
                    <span style="font-size:12px;min-width:28px;">${score||'—'}</span>
                  </div>
                </td>`).join('')}
                <td style="font-weight:700;font-size:16px;color:${overallColor};">
                  ${overall ? overall+'%' : '—'}
                </td>
                <td>${overall >= 80 ? '⭐⭐⭐⭐⭐' : overall >= 60 ? '⭐⭐⭐⭐' : overall >= 40 ? '⭐⭐⭐' : overall >= 20 ? '⭐⭐' : overall ? '⭐' : '—'}</td>
                <td><button class="btn btn-xs btn-outline" onclick="window.procurementModule.scoreVendor('${s._id}','${s.name}',${q},${d},${p},${r})">
                  <i class="bi bi-pencil"></i> Score
                </button></td>
              </tr>`;
            }).join('')}
          </tbody>
        </table></div>`;
    } catch(e) {
      document.getElementById('vendorScoreWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── QUICK ACTIONS ───────────────────────────────────────────────────────────
  approvePO(id, number) {
    const content = `
      <p style="font-size:14px;">Approve Purchase Order <strong>${number}</strong>?</p>
      <div class="form-group"><label class="form-label">Approval Note</label>
        <textarea class="form-control" id="approveNote" rows="2" placeholder="Optional comments..."></textarea></div>`;
    window.app.showModal(`Approve ${number}`, content, async () => {
      try {
        await window.api.post(`/purchase/orders/${id}/approve`, { note: document.getElementById('approveNote').value });
        window.app.showToast(`PO ${number} approved`, 'success');
        this.loadApprovalQueue();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    }, 'Approve');
  }

  rejectPO(id, number) {
    const content = `
      <p style="font-size:14px;">Reject Purchase Order <strong>${number}</strong>?</p>
      <div class="form-group"><label class="form-label">Reason for Rejection *</label>
        <textarea class="form-control" id="rejectReason" rows="3" required placeholder="State the reason clearly..."></textarea></div>`;
    window.app.showModal(`Reject ${number}`, content, async () => {
      const reason = document.getElementById('rejectReason').value;
      if (!reason) { window.app.showToast('Rejection reason is required', 'warning'); throw new Error(); }
      try {
        await window.api.post(`/purchase/orders/${id}/reject`, { reason });
        window.app.showToast(`PO ${number} rejected`, 'warning');
        this.loadApprovalQueue();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    }, 'Reject');
  }

  sendRFQ(id) {
    window.app.confirm('Send this RFQ to the selected supplier via email?', async () => {
      try {
        await window.api.post(`/purchase/orders/${id}/send-rfq`, {});
        window.app.showToast('RFQ sent to supplier', 'success');
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    }, 'primary');
  }

  convertToPO(id) {
    window.app.confirm('Convert this RFQ into a Purchase Order?', async () => {
      try {
        await window.api.put(`/purchase/orders/${id}`, { status: 'sent_for_approval' });
        window.app.showToast('Converted to PO and sent for approval', 'success');
        window.app.navigate('procurement');
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  scoreVendor(id, name, q, d, p, r) {
    const sliderInput = (label, key, val) => `
      <div class="form-group">
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
          <label class="form-label" style="margin:0;">${label}</label>
          <span id="${key}Val" style="font-weight:600;color:var(--color-primary);">${val}%</span>
        </div>
        <input type="range" min="0" max="100" value="${val}" id="${key}"
          style="width:100%;accent-color:var(--color-primary);"
          oninput="document.getElementById('${key}Val').textContent=this.value+'%'">
      </div>`;

    const content = `
      <p style="font-size:13px;color:var(--color-text-muted);">Score <strong>${name}</strong> across 4 dimensions (0–100):</p>
      ${sliderInput('Quality (Product Quality & Defect Rate)', 'sc_quality', q)}
      ${sliderInput('Delivery (On-time Delivery Rate)', 'sc_delivery', d)}
      ${sliderInput('Pricing (Competitiveness)', 'sc_price', p)}
      ${sliderInput('Responsiveness (Communication)', 'sc_response', r)}`;

    window.app.showModal(`Score "${name}"`, content, async () => {
      const data = {
        qualityScore:   parseInt(document.getElementById('sc_quality').value),
        deliveryScore:  parseInt(document.getElementById('sc_delivery').value),
        priceScore:     parseInt(document.getElementById('sc_price').value),
        responseScore:  parseInt(document.getElementById('sc_response').value),
      };
      try {
        await window.api.put(`/purchase/suppliers/${id}`, data);
        window.app.showToast('Vendor scores updated', 'success');
        this.renderVendorScore(document.getElementById('pageContent'));
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    }, 'Save Scores');
  }
}

window.ProcurementModule = ProcurementModule;
window.procurementModule = new ProcurementModule();
