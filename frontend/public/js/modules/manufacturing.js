/**
 * Inventra ERP X — Manufacturing Module
 * BOM Builder · Work Orders · Production Lifecycle · QC
 */
class ManufacturingModule {
  constructor() {}

  async render(subModule, query, container) {
    switch (subModule) {
      case 'work-orders': return this.renderWorkOrders(container, query);
      case 'bom':
      default:            return this.renderBOM(container, query);
    }
  }

  _tabs(active) {
    return `<div class="tabs-pill" style="margin-bottom:20px;">
      ${[['manufacturing/bom','Bill of Materials'],['manufacturing/work-orders','Work Orders']].map(([r,l]) =>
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

  // ─── BILL OF MATERIALS ───────────────────────────────────────────────────────
  async renderBOM(container, query = {}) {
    if (query.action === 'new') return this.renderBOMForm(container);
    if (query.action?.startsWith('view:')) return this.renderBOMDetail(container, query.action.split(':')[1]);

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Bill of Materials</h1>
          <p class="page-subtitle">Define manufacturing recipes, components, and production costs.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.app.navigate('manufacturing/bom',{action:'new'})">
            <i class="bi bi-plus-lg"></i> Create BOM
          </button>
        </div>
      </div>
      ${this._tabs('manufacturing/bom')}
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:20px;" id="mfgKpis">
        ${Array(4).fill(0).map(() => `<div class="card"><div class="card-body p-3"><div class="skeleton" style="height:50px;border-radius:8px;"></div></div></div>`).join('')}
      </div>
      <div class="card">
        <div class="card-body p-0" id="bomWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    await Promise.all([this.loadMfgKPIs(), this.loadBOMs()]);
  }

  async loadMfgKPIs() {
    try {
      const [bomRes, woRes] = await Promise.all([
        window.api.get('/manufacturing/bom?limit=100').catch(() => ({ data:{ boms:[] } })),
        window.api.get('/manufacturing/work-orders?limit=100').catch(() => ({ data:{ workOrders:[] } }))
      ]);
      const boms = bomRes.data?.boms || [];
      const wos  = woRes.data?.workOrders || [];
      const active  = wos.filter(w => !['completed','cancelled'].includes(w.status));
      const inProg  = wos.filter(w => w.status === 'in_progress');
      document.getElementById('mfgKpis').innerHTML = `
        ${this._kpi('Total BOMs', boms.length, 'bi-diagram-2', '#6366f1')}
        ${this._kpi('Work Orders', wos.length, 'bi-gear', '#3b82f6')}
        ${this._kpi('In Production', inProg.length, 'bi-gear-wide-connected', '#f59e0b')}
        ${this._kpi('Completed Today', wos.filter(w=>w.status==='completed').length, 'bi-check-circle', '#10b981')}`;
    } catch(e) {}
  }

  async loadBOMs() {
    try {
      const res  = await window.api.get('/manufacturing/bom?limit=100');
      const boms = res.data?.boms || [];
      const wrap = document.getElementById('bomWrap');
      if (!wrap) return;

      if (!boms.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-diagram-2" style="font-size:48px;display:block;margin-bottom:16px;"></i>
          <h3 style="font-size:16px;">No BOMs yet</h3>
          <p style="font-size:13px;">Define your first manufacturing recipe to start production.</p>
          <button class="btn btn-primary btn-sm" onclick="window.app.navigate('manufacturing/bom',{action:'new'})"><i class="bi bi-plus-lg"></i> Create BOM</button>
        </div>`;
        return;
      }

      wrap.innerHTML = `<div style="overflow-x:auto;"><table class="data-table">
        <thead><tr><th>BOM No</th><th>Product</th><th>Lot Size</th><th>Components</th><th>Est. Cost</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${boms.map(b => `<tr>
          <td><strong>${b.bomNumber}</strong></td>
          <td>${b.product?.name||'—'}<div style="font-size:11px;color:var(--color-text-muted);">${b.product?.sku||''}</div></td>
          <td>${b.lotSize||1} <span style="font-size:11px;color:var(--color-text-muted);">${b.product?.unit?.shortName||'pcs'}</span></td>
          <td><span class="badge badge-info">${(b.components||[]).length} materials</span></td>
          <td>₹${(b.estimatedCost||0).toLocaleString('en-IN')}</td>
          <td><span class="badge badge-${b.status==='active'?'success':'secondary'}">${b.status||'active'}</span></td>
          <td><div class="table-actions">
            <button class="btn-icon sm" onclick="window.app.navigate('manufacturing/bom',{action:'view:${b._id}'})"><i class="bi bi-eye"></i></button>
            <button class="btn btn-xs btn-primary" onclick="window.manufacturingModule.createWO('${b._id}','${b.product?.name||'Product'}')">
              <i class="bi bi-gear"></i> Create WO
            </button>
          </div></td>
        </tr>`).join('')}
        </tbody></table></div>`;
    } catch(e) {
      document.getElementById('bomWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── BOM FORM ────────────────────────────────────────────────────────────────
  async renderBOMForm(container) {
    const products = await window.api.get('/products?limit=200').catch(() => ({ data:{ products:[] } }));
    const prodList = products.data?.products || [];
    let components = [{ idx: 0 }];

    const renderComponents = () => {
      document.getElementById('componentsSection').innerHTML = components.map((c, i) => `
        <div style="display:grid;grid-template-columns:3fr 1fr 1fr auto;gap:8px;align-items:end;margin-bottom:8px;">
          <div><label class="form-label" style="font-size:11px;">Raw Material *</label>
            <select class="form-control" name="comp_product_${i}" required>
              <option value="">Select product...</option>
              ${prodList.map(p => `<option value="${p._id}">${p.name} (${p.sku||p._id.slice(-4)})</option>`).join('')}
            </select>
          </div>
          <div><label class="form-label" style="font-size:11px;">Quantity *</label>
            <input class="form-control" type="number" step="0.001" name="comp_qty_${i}" min="0.001" required placeholder="1"></div>
          <div><label class="form-label" style="font-size:11px;">Unit</label>
            <input class="form-control" name="comp_unit_${i}" placeholder="pcs, kg, L"></div>
          <div style="padding-bottom:2px;">
            <button type="button" class="btn-icon sm text-danger" onclick="window.manufacturingModule._removeComp(${i})">
              <i class="bi bi-trash"></i></button>
          </div>
        </div>`).join('');
    };

    window.manufacturingModule._removeComp = (idx) => {
      components.splice(idx, 1);
      components.forEach((c,i) => c.idx = i);
      renderComponents();
    };

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('manufacturing/bom');return false;"><i class="bi bi-arrow-left"></i> Back</a>
          <h1 class="page-title" style="margin-top:12px;">Create Bill of Materials</h1>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="saveBOMBtn"><i class="bi bi-check-lg"></i> Save BOM</button>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
        <div>
          <div class="card" style="margin-bottom:16px;">
            <div class="card-header"><span class="card-title">Finished Product</span></div>
            <div class="card-body">
              <form id="bomForm">
                <div class="form-group"><label class="form-label">Finished Product *</label>
                  <select class="form-control" name="product" required>
                    <option value="">Select finished product...</option>
                    ${prodList.map(p => `<option value="${p._id}">${p.name}</option>`).join('')}
                  </select>
                </div>
                <div class="form-row">
                  <div class="form-group col-md-4"><label class="form-label">Lot Size *</label>
                    <input class="form-control" type="number" name="lotSize" value="1" min="1" required></div>
                  <div class="form-group col-md-4"><label class="form-label">Est. Labor Cost (₹)</label>
                    <input class="form-control" type="number" name="laborCost" value="0" min="0"></div>
                  <div class="form-group col-md-4"><label class="form-label">Overhead Cost (₹)</label>
                    <input class="form-control" type="number" name="overheadCost" value="0" min="0"></div>
                </div>
                <div class="form-group"><label class="form-label">Notes</label>
                  <textarea class="form-control" name="notes" rows="2" placeholder="Production instructions..."></textarea></div>
              </form>
            </div>
          </div>
          <div class="card">
            <div class="card-header">
              <span class="card-title">Raw Materials / Components</span>
              <button class="btn btn-outline btn-sm" type="button" id="addCompBtn"><i class="bi bi-plus-lg"></i> Add Material</button>
            </div>
            <div class="card-body" id="componentsSection"></div>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><span class="card-title">Production Routing</span></div>
          <div class="card-body">
            <p style="font-size:13px;color:var(--color-text-muted);">Define manufacturing stages (optional). Routing tracks work in progress through your production floor.</p>
            <div id="routingSection">
              <div style="border:1px dashed var(--color-border);border-radius:8px;padding:12px;text-align:center;font-size:13px;color:var(--color-text-muted);cursor:pointer;" onclick="window.manufacturingModule._addRoute()">
                <i class="bi bi-plus-circle"></i> Add routing stage
              </div>
            </div>
          </div>
        </div>
      </div>`;

    renderComponents();

    document.getElementById('addCompBtn')?.addEventListener('click', () => {
      components.push({ idx: components.length });
      renderComponents();
    });

    document.getElementById('saveBOMBtn')?.addEventListener('click', async () => {
      const form = document.getElementById('bomForm');
      if (!form.checkValidity()) { form.reportValidity(); return; }
      const base = Object.fromEntries(new FormData(form).entries());
      const comps = components.map((_, i) => {
        const prod = document.querySelector(`[name=comp_product_${i}]`)?.value;
        const qty  = parseFloat(document.querySelector(`[name=comp_qty_${i}]`)?.value);
        const unit = document.querySelector(`[name=comp_unit_${i}]`)?.value;
        return prod && qty ? { product: prod, quantity: qty, unit } : null;
      }).filter(Boolean);

      if (!comps.length) { window.app.showToast('Add at least one raw material', 'warning'); return; }
      base.components = comps;
      base.lotSize = parseInt(base.lotSize);
      base.laborCost = parseFloat(base.laborCost||0);
      base.overheadCost = parseFloat(base.overheadCost||0);

      try {
        await window.api.post('/manufacturing/bom', base);
        window.app.showToast('BOM created successfully', 'success');
        window.app.navigate('manufacturing/bom');
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  _addRoute() { window.app.showToast('Add routing stages in the BOM detail view', 'info'); }

  // ─── BOM DETAIL ──────────────────────────────────────────────────────────────
  async renderBOMDetail(container, bomId) {
    try {
      const res = await window.api.get(`/manufacturing/bom/${bomId}`);
      const bom = res.data?.bom || res.data;

      container.innerHTML = `
        <div class="page-header">
          <div class="page-header-left">
            <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('manufacturing/bom');return false;"><i class="bi bi-arrow-left"></i> Back</a>
            <h1 class="page-title" style="margin-top:12px;">${bom.bomNumber}</h1>
            <p class="page-subtitle">Finished Product: <strong>${bom.product?.name||'—'}</strong></p>
          </div>
          <div class="page-header-actions">
            <button class="btn btn-primary" onclick="window.manufacturingModule.createWO('${bom._id}','${bom.product?.name||'Product'}')">
              <i class="bi bi-gear"></i> Create Work Order
            </button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Components (${(bom.components||[]).length})</span></div>
              <div class="card-body p-0">
                <table class="data-table">
                  <thead><tr><th>Material</th><th>Qty Required</th><th>Unit Cost</th><th>Total Cost</th></tr></thead>
                  <tbody>${(bom.components||[]).map(c => `<tr>
                    <td><strong>${c.product?.name||c.productName||'—'}</strong><div style="font-size:11px;color:var(--color-text-muted);">${c.product?.sku||''}</div></td>
                    <td>${c.quantity} ${c.unit||''}</td>
                    <td>₹${(c.unitCost||c.product?.costPrice||0).toLocaleString('en-IN')}</td>
                    <td>₹${((c.quantity||0)*(c.unitCost||c.product?.costPrice||0)).toLocaleString('en-IN')}</td>
                  </tr>`).join('')}
                  </tbody>
                  <tfoot><tr style="border-top:2px solid var(--color-border);">
                    <td colspan="3"><strong>Total Material Cost</strong></td>
                    <td><strong>₹${(bom.components||[]).reduce((a,c) => a+(c.quantity||0)*(c.unitCost||c.product?.costPrice||0),0).toLocaleString('en-IN')}</strong></td>
                  </tr></tfoot>
                </table>
              </div>
            </div>
          </div>
          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Cost Summary</span></div>
              <div class="card-body" style="font-size:13px;">
                ${[
                  ['Lot Size', `${bom.lotSize||1} ${bom.product?.unit?.shortName||'pcs'}`],
                  ['Material Cost', '₹'+(bom.materialCost||0).toLocaleString('en-IN')],
                  ['Labor Cost', '₹'+(bom.laborCost||0).toLocaleString('en-IN')],
                  ['Overhead', '₹'+(bom.overheadCost||0).toLocaleString('en-IN')],
                  ['Total Est. Cost', '₹'+(bom.estimatedCost||0).toLocaleString('en-IN')],
                  ['Cost / Unit', '₹'+((bom.estimatedCost||0)/(bom.lotSize||1)).toLocaleString('en-IN')],
                ].map(([k,v]) => `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--color-border);">
                  <span style="color:var(--color-text-muted);">${k}</span><span style="font-weight:500;">${v}</span></div>`).join('')}
              </div>
            </div>
          </div>
        </div>`;
    } catch(e) {
      container.innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── WORK ORDERS ─────────────────────────────────────────────────────────────
  async renderWorkOrders(container, query = {}) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Work Orders</h1>
          <p class="page-subtitle">Track production runs from start to quality check.</p>
        </div>
        <div class="page-header-actions">
          <select class="form-control form-control-sm" id="woStatusFilter" style="width:150px;">
            <option value="">All Status</option>
            <option value="draft">Draft</option><option value="released">Released</option>
            <option value="in_progress">In Progress</option><option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>
      ${this._tabs('manufacturing/work-orders')}
      <div class="card">
        <div class="card-body p-0" id="woWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    document.getElementById('woStatusFilter')?.addEventListener('change', () => this.loadWorkOrders());
    await this.loadWorkOrders();
  }

  async loadWorkOrders() {
    const status = document.getElementById('woStatusFilter')?.value || '';
    try {
      const res = await window.api.get(`/manufacturing/work-orders?status=${status}&limit=100`);
      const wos = res.data?.workOrders || [];
      const wrap = document.getElementById('woWrap');
      if (!wrap) return;

      if (!wos.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-gear" style="font-size:48px;display:block;margin-bottom:16px;"></i>
          <h3 style="font-size:16px;">No work orders</h3>
          <p style="font-size:13px;">Create a BOM first and start a production run.</p></div>`;
        return;
      }

      const statusBadge = s => {
        const m = { draft:'secondary', released:'info', in_progress:'warning', completed:'success', cancelled:'danger' };
        return `<span class="badge badge-${m[s]||'secondary'}">${(s||'draft').replace(/_/g,' ')}</span>`;
      };

      wrap.innerHTML = `<div style="overflow-x:auto;"><table class="data-table">
        <thead><tr><th>WO #</th><th>Product</th><th>Qty</th><th>Stage</th><th>Started</th><th>QC</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${wos.map(w => `<tr>
          <td><strong>${w.workOrderNumber}</strong></td>
          <td>${w.product?.name||'—'}</td>
          <td>${w.quantity} ${w.product?.unit?.shortName||'pcs'}</td>
          <td style="font-size:12px;">${w.currentStage||w.routingStage||'Material Prep'}</td>
          <td style="font-size:12px;color:var(--color-text-muted);">${w.startedAt ? new Date(w.startedAt).toLocaleDateString('en-IN') : '—'}</td>
          <td><span class="badge badge-${w.qcStatus==='passed'?'success':w.qcStatus==='failed'?'danger':'secondary'}" style="font-size:10px;">${w.qcStatus||'pending'}</span></td>
          <td>${statusBadge(w.status)}</td>
          <td><div class="table-actions">
            ${w.status === 'draft' || w.status === 'released'
              ? `<button class="btn btn-xs btn-warning" onclick="window.manufacturingModule.startWO('${w._id}')"><i class="bi bi-play-fill"></i> Start</button>`
              : ''}
            ${w.status === 'in_progress'
              ? `<button class="btn btn-xs btn-success" onclick="window.manufacturingModule.completeWO('${w._id}')"><i class="bi bi-check"></i> Complete</button>`
              : ''}
            ${w.status === 'completed' && w.qcStatus === 'pending'
              ? `<button class="btn btn-xs btn-info" onclick="window.manufacturingModule.recordQC('${w._id}')"><i class="bi bi-clipboard-check"></i> QC</button>`
              : ''}
          </div></td>
        </tr>`).join('')}
        </tbody></table></div>`;
    } catch(e) {
      document.getElementById('woWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── QUICK ACTIONS ───────────────────────────────────────────────────────────
  createWO(bomId, productName) {
    const content = `
      <div class="form-group"><label class="form-label">Product</label>
        <input class="form-control" value="${productName}" readonly></div>
      <div class="form-group"><label class="form-label">Quantity to Produce *</label>
        <input class="form-control" type="number" id="woQty" min="1" value="1" required></div>
      <div class="form-group"><label class="form-label">Planned Start Date</label>
        <input class="form-control" type="date" id="woStart" value="${new Date().toISOString().split('T')[0]}"></div>
      <div class="form-group"><label class="form-label">Priority</label>
        <select class="form-control" id="woPriority">
          <option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
        </select>
      </div>`;
    window.app.showModal('Create Work Order', content, async () => {
      const qty   = parseInt(document.getElementById('woQty').value);
      const start = document.getElementById('woStart').value;
      const priority = document.getElementById('woPriority').value;
      if (!qty || qty < 1) { window.app.showToast('Enter a valid quantity', 'warning'); throw new Error(); }
      try {
        await window.api.post('/manufacturing/work-orders', { bom: bomId, quantity: qty, plannedStartDate: start, priority });
        window.app.showToast('Work order created', 'success');
        window.app.navigate('manufacturing/work-orders');
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }

  async startWO(id) {
    window.app.confirm('Release this work order to production? Stock will be reserved.', async () => {
      try {
        await window.api.post(`/manufacturing/work-orders/${id}/progress`, { action: 'start' });
        window.app.showToast('Work order started', 'success');
        this.loadWorkOrders();
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  async completeWO(id) {
    const content = `
      <div class="form-group"><label class="form-label">Actual Qty Produced *</label>
        <input class="form-control" type="number" id="actualQty" min="0" placeholder="Actual output"></div>
      <div class="form-group"><label class="form-label">Completion Note</label>
        <textarea class="form-control" id="completionNote" rows="2" placeholder="Optional notes..."></textarea></div>`;
    window.app.showModal('Complete Work Order', content, async () => {
      const qty  = parseInt(document.getElementById('actualQty').value);
      const note = document.getElementById('completionNote').value;
      try {
        await window.api.post(`/manufacturing/work-orders/${id}/progress`, { action: 'complete', actualQuantity: qty, note, complete: true });
        window.app.showToast('Work order completed! Finished goods stock updated.', 'success');
        this.loadWorkOrders();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }

  recordQC(id) {
    const content = `
      <div class="form-group"><label class="form-label">QC Result *</label>
        <select class="form-control" id="qcResult">
          <option value="passed">✅ Passed — Release to stock</option>
          <option value="failed">❌ Failed — Quarantine batch</option>
          <option value="partial">⚠️ Partial — Some units rejected</option>
        </select>
      </div>
      <div class="form-group"><label class="form-label">QC Notes</label>
        <textarea class="form-control" id="qcNotes" rows="2" placeholder="Inspection notes..."></textarea></div>`;
    window.app.showModal('Quality Control Check', content, async () => {
      const qcStatus = document.getElementById('qcResult').value;
      const qcNotes  = document.getElementById('qcNotes').value;
      try {
        await window.api.put(`/manufacturing/work-orders/${id}`, { qcStatus, qcNotes });
        window.app.showToast(`QC ${qcStatus}. Work order closed.`, 'success');
        this.loadWorkOrders();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }
}

window.ManufacturingModule = ManufacturingModule;
window.manufacturingModule = new ManufacturingModule();
