/**
 * Inventra ERP X — Warehouse Management Module
 * Warehouses · Zones & Bins · Transfers · Stock Count
 */
class WarehouseModule {
  constructor() {}

  async render(subModule, query, container) {
    switch (subModule) {
      case 'zones':       return this.renderZones(container);
      case 'transfers':   return this.renderTransfers(container);
      case 'stock-count': return this.renderStockCount(container);
      default:            return this.renderWarehouses(container, query);
    }
  }

  _tabs(active) {
    return `<div class="tabs-pill" style="margin-bottom:20px;">
      ${[['warehouse','Warehouses'],['warehouse/zones','Zones & Bins'],['warehouse/transfers','Transfers'],['warehouse/stock-count','Stock Count']].map(([r,l]) =>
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

  // ─── WAREHOUSES ──────────────────────────────────────────────────────────────
  async renderWarehouses(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Warehouses</h1>
          <p class="page-subtitle">Manage storage facilities, zones, and stock capacity.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="addWhBtn"><i class="bi bi-plus-lg"></i> Add Warehouse</button>
        </div>
      </div>
      ${this._tabs('warehouse')}
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:20px;" id="whKpis">
        ${Array(4).fill(0).map(() => `<div class="card"><div class="card-body p-3"><div class="skeleton" style="height:50px;border-radius:8px;"></div></div></div>`).join('')}
      </div>
      <div class="card">
        <div class="card-body p-0" id="whWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    document.getElementById('addWhBtn')?.addEventListener('click', () => this.showWarehouseModal());
    await this.loadWarehouses();
  }

  async loadWarehouses() {
    try {
      const res = await window.api.get('/warehouses');
      const whs = res.data?.warehouses || [];

      const totalCap  = whs.reduce((a,w) => a+(w.totalCapacity||0), 0);
      const usedCap   = whs.reduce((a,w) => a+(w.usedCapacity||0), 0);
      const zones     = whs.reduce((a,w) => a+(w.zones?.length||0), 0);

      document.getElementById('whKpis').innerHTML = `
        ${this._kpi('Warehouses', whs.length, 'bi-building', '#6366f1')}
        ${this._kpi('Zones', zones, 'bi-grid-3x3', '#3b82f6')}
        ${this._kpi('Total Capacity', totalCap ? totalCap.toLocaleString('en-IN')+' units' : 'Unlimited', 'bi-rulers', '#f59e0b')}
        ${this._kpi('Utilization', totalCap ? Math.round(usedCap/totalCap*100)+'%' : '—', 'bi-bar-chart', '#10b981')}`;

      const wrap = document.getElementById('whWrap');
      if (!whs.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-building" style="font-size:48px;display:block;margin-bottom:16px;"></i>
          <h3 style="font-size:16px;">No warehouses yet</h3>
          <p style="font-size:13px;">Add your first warehouse to start managing stock locations.</p></div>`;
        return;
      }

      wrap.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px;padding:16px;">
          ${whs.map(w => {
            const pct = w.totalCapacity ? Math.min(100, Math.round((w.usedCapacity||0)/w.totalCapacity*100)) : 0;
            return `<div style="border:1px solid var(--color-border);border-radius:12px;padding:16px;background:var(--color-surface-raised);">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px;">
                <div>
                  <div style="font-weight:700;font-size:15px;">${w.name}</div>
                  <div style="font-size:12px;color:var(--color-primary);font-family:monospace;">${w.code||'—'}</div>
                </div>
                <div class="table-actions">
                  <button class="btn-icon sm" onclick="window.warehouseModule.showWarehouseModal('${w._id}')"><i class="bi bi-pencil"></i></button>
                </div>
              </div>
              ${w.address ? `<div style="font-size:12px;color:var(--color-text-muted);margin-bottom:8px;"><i class="bi bi-geo-alt"></i> ${w.address}</div>` : ''}
              <div style="display:flex;gap:12px;font-size:12px;margin-bottom:10px;">
                <span style="color:var(--color-text-muted);"><i class="bi bi-grid-3x3"></i> ${w.zones?.length||0} zones</span>
                ${w.branch?.name ? `<span style="color:var(--color-text-muted);"><i class="bi bi-building"></i> ${w.branch.name}</span>` : ''}
              </div>
              ${w.totalCapacity ? `<div>
                <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px;">
                  <span style="color:var(--color-text-muted);">Capacity</span>
                  <span>${pct}% used</span>
                </div>
                <div style="height:6px;border-radius:6px;background:var(--color-surface-overlay);">
                  <div style="height:6px;border-radius:6px;background:${pct>85?'#ef4444':pct>60?'#f59e0b':'#10b981'};width:${pct}%;transition:width 0.5s;"></div>
                </div>
              </div>` : ''}
            </div>`;
          }).join('')}
        </div>`;
    } catch(e) {
      document.getElementById('whWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  showWarehouseModal(id = null) {
    const content = `
      <form id="whForm">
        <div class="form-row">
          <div class="form-group col-md-7"><label class="form-label">Warehouse Name *</label>
            <input class="form-control" name="name" required placeholder="e.g. Delhi Central Warehouse"></div>
          <div class="form-group col-md-5"><label class="form-label">Code *</label>
            <input class="form-control" name="code" required placeholder="DEL-CW" style="text-transform:uppercase;"></div>
        </div>
        <div class="form-group"><label class="form-label">Address</label>
          <textarea class="form-control" name="address" rows="2" placeholder="Warehouse address..."></textarea></div>
        <div class="form-row">
          <div class="form-group col-md-6"><label class="form-label">Total Capacity (units)</label>
            <input class="form-control" type="number" name="totalCapacity" min="0" placeholder="Leave blank for unlimited"></div>
          <div class="form-group col-md-6"><label class="form-label">Contact Phone</label>
            <input class="form-control" name="phone" placeholder="+91 XXXXX XXXXX"></div>
        </div>
      </form>`;
    window.app.showModal(id ? 'Edit Warehouse' : 'Add Warehouse', content, async () => {
      const form = document.getElementById('whForm');
      if (!form.checkValidity()) { form.reportValidity(); throw new Error(); }
      const data = Object.fromEntries(new FormData(form).entries());
      if (data.totalCapacity) data.totalCapacity = parseInt(data.totalCapacity);
      else delete data.totalCapacity;
      try {
        if (id) await window.api.put(`/warehouses/${id}`, data);
        else await window.api.post('/warehouses', data);
        window.app.showToast(id ? 'Warehouse updated' : 'Warehouse created', 'success');
        this.loadWarehouses();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }

  // ─── ZONES & BINS ─────────────────────────────────────────────────────────────
  async renderZones(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Zones & Bins</h1>
          <p class="page-subtitle">Manage storage zones, bin locations, and pick paths.</p>
        </div>
        <div class="page-header-actions">
          <select class="form-control form-control-sm" id="whSelectZones" style="width:200px;">
            <option value="">Select Warehouse</option>
          </select>
        </div>
      </div>
      ${this._tabs('warehouse/zones')}
      <div class="card">
        <div class="card-body p-0" id="zonesWrap">
          <div style="padding:60px;text-align:center;color:var(--color-text-muted);">
            <i class="bi bi-grid-3x3" style="font-size:48px;display:block;margin-bottom:16px;"></i>
            <p>Select a warehouse to view its zones and bin layout.</p>
          </div>
        </div>
      </div>`;

    try {
      const res = await window.api.get('/warehouses');
      const whs = res.data?.warehouses || [];
      const sel = document.getElementById('whSelectZones');
      whs.forEach(w => sel.innerHTML += `<option value="${w._id}">${w.name}</option>`);
      sel.addEventListener('change', () => this._loadZones(sel.value));
    } catch(e) {}
  }

  async _loadZones(whId) {
    if (!whId) return;
    const wrap = document.getElementById('zonesWrap');
    wrap.innerHTML = `<div class="loading-state"><div class="spinner"></div></div>`;
    try {
      const res = await window.api.get(`/warehouses/${whId}`);
      const wh  = res.data?.warehouse || res.data;
      const zones = wh.zones || [];

      if (!zones.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-grid-3x3" style="font-size:48px;display:block;margin-bottom:16px;"></i>
          <h3 style="font-size:16px;">No zones configured</h3>
          <p style="font-size:13px;">Configure zones via the warehouse settings in Administration.</p></div>`;
        return;
      }

      wrap.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px;padding:16px;">
          ${zones.map(z => `
            <div style="border:1px solid var(--color-border);border-radius:10px;padding:14px;background:var(--color-surface-raised);">
              <div style="font-weight:600;margin-bottom:6px;">${z.name||z.code}</div>
              <div style="font-size:12px;color:var(--color-text-muted);">${z.type||'Storage'}</div>
              <div style="margin-top:8px;font-size:12px;"><i class="bi bi-grid"></i> ${z.bins?.length||0} bins</div>
            </div>`).join('')}
        </div>`;
    } catch(e) {
      wrap.innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── TRANSFERS ─────────────────────────────────────────────────────────────────
  async renderTransfers(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Stock Transfers</h1>
          <p class="page-subtitle">Move inventory between warehouses and branches.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="newTransferBtn"><i class="bi bi-arrow-left-right"></i> New Transfer</button>
        </div>
      </div>
      ${this._tabs('warehouse/transfers')}
      <div style="display:grid;grid-template-columns:1fr 2fr;gap:20px;">
        <div class="card" id="transferFormCard">
          <div class="card-header"><span class="card-title">New Transfer</span></div>
          <div class="card-body">
            <form id="transferForm">
              <div class="form-group"><label class="form-label">Product *</label>
                <select class="form-control" id="tfProduct" required><option value="">Select...</option></select></div>
              <div class="form-group"><label class="form-label">From Warehouse *</label>
                <select class="form-control" id="tfSource" required><option value="">Select...</option></select></div>
              <div class="form-group"><label class="form-label">To Warehouse *</label>
                <select class="form-control" id="tfTarget" required><option value="">Select...</option></select></div>
              <div class="form-group"><label class="form-label">Quantity *</label>
                <input class="form-control" type="number" id="tfQty" min="1" value="1" required></div>
              <div class="form-group"><label class="form-label">Reason / Notes</label>
                <textarea class="form-control" id="tfNote" rows="2" placeholder="Why are you transferring?"></textarea></div>
              <button type="submit" class="btn btn-primary" style="width:100%;">
                <i class="bi bi-arrow-left-right"></i> Initiate Transfer
              </button>
            </form>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><span class="card-title">Transfer Log</span></div>
          <div class="card-body p-0" id="transferLogWrap">
            <div class="loading-state"><div class="spinner"></div></div>
          </div>
        </div>
      </div>`;

    // Load selects
    try {
      const [prods, whs] = await Promise.all([
        window.api.get('/products?limit=200'),
        window.api.get('/warehouses')
      ]);
      (prods.data?.products||[]).forEach(p => {
        document.getElementById('tfProduct').innerHTML += `<option value="${p._id}">${p.name} (${p.sku||p._id.slice(-4)})</option>`;
      });
      (whs.data?.warehouses||[]).forEach(w => {
        document.getElementById('tfSource').innerHTML += `<option value="${w._id}">${w.name}</option>`;
        document.getElementById('tfTarget').innerHTML += `<option value="${w._id}">${w.name}</option>`;
      });
    } catch(e) {}

    await this._loadTransferLog();

    document.getElementById('transferForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const src = document.getElementById('tfSource').value;
      const tgt = document.getElementById('tfTarget').value;
      if (src === tgt) { window.app.showToast('Source and target must be different', 'warning'); return; }
      const payload = {
        productId: document.getElementById('tfProduct').value,
        sourceWarehouseId: src,
        targetWarehouseId: tgt,
        quantity: parseInt(document.getElementById('tfQty').value),
        notes: document.getElementById('tfNote').value
      };
      try {
        await window.api.post('/inventory/transfer', payload);
        window.app.showToast('Transfer completed', 'success');
        document.getElementById('transferForm').reset();
        this._loadTransferLog();
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  async _loadTransferLog() {
    try {
      const res  = await window.api.get('/inventory/movements?type=transfer&limit=50');
      const mvts = res.data?.movements || [];
      const wrap = document.getElementById('transferLogWrap');
      if (!wrap) return;

      wrap.innerHTML = mvts.length
        ? `<div style="overflow-x:auto;"><table class="data-table">
          <thead><tr><th>Date</th><th>Product</th><th>From</th><th>To</th><th>Qty</th><th>By</th></tr></thead>
          <tbody>${mvts.map(m => `<tr>
            <td style="font-size:12px;">${new Date(m.createdAt).toLocaleDateString('en-IN')}</td>
            <td>${m.product?.name||'—'}</td>
            <td>${m.warehouse?.name||m.fromWarehouse?.name||'—'}</td>
            <td>${m.toWarehouse?.name||m.reference||'—'}</td>
            <td><strong>${Math.abs(m.quantity)}</strong></td>
            <td style="font-size:12px;color:var(--color-text-muted);">${m.createdBy?.name||'System'}</td>
          </tr>`).join('')}</tbody></table></div>`
        : `<div style="padding:40px;text-align:center;color:var(--color-text-muted);">No transfer history yet.</div>`;
    } catch(e) {}
  }

  // ─── STOCK COUNT ──────────────────────────────────────────────────────────────
  async renderStockCount(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Physical Stock Count</h1>
          <p class="page-subtitle">Conduct physical inventory audits and reconcile discrepancies.</p>
        </div>
        <div class="page-header-actions">
          <select class="form-control form-control-sm" id="scWarehouse" style="width:200px;"><option value="">Select Warehouse</option></select>
          <button class="btn btn-primary" id="startCountBtn"><i class="bi bi-clipboard-check"></i> Start Count</button>
        </div>
      </div>
      ${this._tabs('warehouse/stock-count')}
      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="font-size:13px;color:var(--color-text-muted);">
          <i class="bi bi-info-circle"></i>
          Physical stock counts compare your recorded book stock with actual counted quantities.
          Any discrepancies will be flagged for adjustment approval.
        </div>
      </div>
      <div class="card">
        <div class="card-body p-0" id="stockCountWrap">
          <div style="padding:60px;text-align:center;color:var(--color-text-muted);">
            <i class="bi bi-clipboard-check" style="font-size:48px;display:block;margin-bottom:16px;"></i>
            <p>Select a warehouse and click "Start Count" to begin.</p>
          </div>
        </div>
      </div>`;

    try {
      const res = await window.api.get('/warehouses');
      (res.data?.warehouses||[]).forEach(w => {
        document.getElementById('scWarehouse').innerHTML += `<option value="${w._id}">${w.name}</option>`;
      });
    } catch(e) {}

    document.getElementById('startCountBtn')?.addEventListener('click', () => {
      const whId = document.getElementById('scWarehouse').value;
      if (!whId) { window.app.showToast('Select a warehouse first', 'warning'); return; }
      this._loadStockCount(whId);
    });
  }

  async _loadStockCount(whId) {
    const wrap = document.getElementById('stockCountWrap');
    wrap.innerHTML = `<div class="loading-state"><div class="spinner"></div></div>`;
    try {
      const res  = await window.api.get(`/products?limit=200&warehouse=${whId}`);
      const prods = res.data?.products || [];
      if (!prods.length) {
        wrap.innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-text-muted);">No products in this warehouse.</div>`;
        return;
      }

      let countData = prods.map(p => ({ id: p._id, name: p.name, sku: p.sku, bookStock: p.currentStock||0, counted: null }));

      const render = () => {
        wrap.innerHTML = `
          <div style="overflow-x:auto;">
            <table class="data-table" id="countTable">
              <thead><tr><th>SKU</th><th>Product</th><th>Book Stock</th><th>Counted Qty</th><th>Variance</th></tr></thead>
              <tbody>${countData.map((p, i) => {
                const v = p.counted !== null ? p.counted - p.bookStock : null;
                return `<tr>
                  <td><code style="font-size:11px;">${p.sku||'—'}</code></td>
                  <td><strong>${p.name}</strong></td>
                  <td style="text-align:center;">${p.bookStock}</td>
                  <td>
                    <input type="number" class="form-control form-control-sm" style="width:90px;text-align:center;"
                      value="${p.counted !== null ? p.counted : ''}" placeholder="Enter"
                      onchange="window.warehouseModule._updateCount(${i}, this.value)">
                  </td>
                  <td style="text-align:center;font-weight:600;color:${v===null?'inherit':v===0?'#10b981':v>0?'#3b82f6':'#ef4444'};">
                    ${v === null ? '—' : (v > 0 ? '+' : '') + v}
                  </td>
                </tr>`;
              }).join('')}</tbody>
            </table>
          </div>
          <div style="padding:16px;border-top:1px solid var(--color-border);display:flex;gap:12px;">
            <button class="btn btn-primary" onclick="window.warehouseModule._submitCount('${whId}')">
              <i class="bi bi-check-lg"></i> Submit Count & Adjust Stock
            </button>
            <span style="font-size:13px;color:var(--color-text-muted);align-self:center;">
              ${countData.filter(p=>p.counted!==null).length}/${countData.length} products counted
            </span>
          </div>`;
      };

      window.warehouseModule._updateCount = (idx, val) => {
        countData[idx].counted = val === '' ? null : parseInt(val);
        // re-render variance column only (update in place)
        const v = countData[idx].counted !== null ? countData[idx].counted - countData[idx].bookStock : null;
        const rows = document.querySelectorAll('#countTable tbody tr');
        if (rows[idx]) {
          const td = rows[idx].querySelectorAll('td')[4];
          if (td) {
            td.textContent = v === null ? '—' : (v > 0 ? '+' : '') + v;
            td.style.color = v === null ? 'inherit' : v === 0 ? '#10b981' : v > 0 ? '#3b82f6' : '#ef4444';
          }
        }
      };

      window.warehouseModule._submitCount = async (whId) => {
        const adjustments = countData.filter(p => p.counted !== null && p.counted !== p.bookStock).map(p => ({
          productId: p.id, adjustment: p.counted - p.bookStock, reason: 'Physical stock count'
        }));
        if (!adjustments.length) { window.app.showToast('No discrepancies to adjust', 'info'); return; }
        window.app.confirm(`Apply ${adjustments.length} stock adjustment(s)?`, async () => {
          try {
            await window.api.post('/inventory/stock-adjustment', { adjustments, warehouseId: whId, note: 'Physical stock count' });
            window.app.showToast(`${adjustments.length} adjustments applied`, 'success');
          } catch(e) { window.app.showToast(e.message, 'danger'); }
        });
      };

      render();
    } catch(e) {
      wrap.innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }
}

window.WarehouseModule = WarehouseModule;
window.warehouseModule = new WarehouseModule();
