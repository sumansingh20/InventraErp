/**
 * Inventra ERP X — Fixed Asset Management Module
 * Asset Register · Lifecycle · Depreciation Schedule · Assignments
 */
class AssetsModule {
  constructor() {}

  async render(subModule, query, container) {
    switch(subModule) {
      case 'depreciation': return this.renderDepreciation(container);
      case 'assignments':  return this.renderAssignments(container);
      default:             return this.renderAssetRegister(container, query);
    }
  }

  _tabs(active) {
    return `<div class="tabs-pill" style="margin-bottom:20px;">
      ${[['assets','Asset Register'],['assets/depreciation','Depreciation'],['assets/assignments','Assignments']].map(([r,l]) =>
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

  _statusBadge(s) {
    const m = { active:'success', idle:'warning', under_maintenance:'info', scrapped:'danger', sold:'secondary', disposed:'secondary' };
    return `<span class="badge badge-${m[s]||'secondary'}">${(s||'active').replace(/_/g,' ')}</span>`;
  }

  // ─── ASSET REGISTER ──────────────────────────────────────────────────────────
  async renderAssetRegister(container, query = {}) {
    if (query.action === 'new') return this.renderAssetForm(container);
    if (query.action?.startsWith('view:')) return this.renderAssetDetail(container, query.action.split(':')[1]);

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Fixed Assets</h1>
          <p class="page-subtitle">Track, value, and manage your company's capital assets.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.app.navigate('assets',{action:'new'})">
            <i class="bi bi-plus-lg"></i> Add Asset
          </button>
        </div>
      </div>
      ${this._tabs('assets')}
      <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:16px;margin-bottom:20px;" id="assetKpis">
        ${Array(5).fill(0).map(() => `<div class="card"><div class="card-body p-3"><div class="skeleton" style="height:50px;border-radius:8px;"></div></div></div>`).join('')}
      </div>
      <div class="card" style="margin-bottom:12px;">
        <div class="card-body" style="padding:10px 16px;display:flex;gap:12px;flex-wrap:wrap;align-items:center;">
          <select class="form-control form-control-sm" id="assetStatusFilter" style="width:150px;">
            <option value="">All Status</option>
            <option value="active">Active</option><option value="idle">Idle</option>
            <option value="under_maintenance">Maintenance</option><option value="scrapped">Scrapped</option>
          </select>
          <select class="form-control form-control-sm" id="assetCategoryFilter" style="width:160px;">
            <option value="">All Categories</option>
            <option value="machinery">Machinery</option><option value="vehicle">Vehicle</option>
            <option value="furniture">Furniture</option><option value="it_equipment">IT Equipment</option>
            <option value="building">Building</option><option value="land">Land</option>
          </select>
          <input type="text" class="form-control form-control-sm" id="assetSearch" placeholder="Search assets..." style="width:200px;">
        </div>
      </div>
      <div class="card">
        <div class="card-body p-0" id="assetsWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    ['assetStatusFilter','assetCategoryFilter'].forEach(id =>
      document.getElementById(id)?.addEventListener('change', () => this.loadAssets()));
    document.getElementById('assetSearch')?.addEventListener('input',
      this._debounce(() => this.loadAssets(), 400));
    await Promise.all([this.loadAssetKPIs(), this.loadAssets()]);
  }

  async loadAssetKPIs() {
    try {
      const res    = await window.api.get('/assets?limit=500');
      const assets = res.data?.assets || [];
      const active = assets.filter(a => a.status === 'active');
      const totalCost = assets.reduce((s,a) => s+(a.purchaseCost||0), 0);
      const netBook   = assets.reduce((s,a) => s+(a.currentBookValue||a.purchaseCost||0), 0);

      document.getElementById('assetKpis').innerHTML = `
        ${this._kpi('Total Assets', assets.length, 'bi-building-gear', '#6366f1')}
        ${this._kpi('Active', active.length, 'bi-check-circle', '#10b981')}
        ${this._kpi('In Maintenance', assets.filter(a=>a.status==='under_maintenance').length, 'bi-wrench', '#f59e0b')}
        ${this._kpi('Total Cost', '₹'+totalCost.toLocaleString('en-IN'), 'bi-currency-rupee', '#3b82f6')}
        ${this._kpi('Net Book Value', '₹'+netBook.toLocaleString('en-IN'), 'bi-graph-down', '#8b5cf6')}`;
    } catch(e) {}
  }

  async loadAssets() {
    const status   = document.getElementById('assetStatusFilter')?.value || '';
    const category = document.getElementById('assetCategoryFilter')?.value || '';
    const search   = document.getElementById('assetSearch')?.value || '';
    try {
      const res    = await window.api.get(`/assets?status=${status}&category=${category}&search=${encodeURIComponent(search)}&limit=100`);
      const assets = res.data?.assets || [];
      const wrap   = document.getElementById('assetsWrap');
      if (!wrap) return;

      if (!assets.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-building-gear" style="font-size:48px;display:block;margin-bottom:16px;"></i>
          <h3 style="font-size:16px;">No assets found</h3>
          <p style="font-size:13px;">Add your first capital asset to start tracking.</p></div>`;
        return;
      }

      wrap.innerHTML = `<div style="overflow-x:auto;"><table class="data-table">
        <thead><tr><th>Asset No</th><th>Name</th><th>Category</th><th>Purchase Cost</th><th>Book Value</th><th>Location</th><th>Assigned To</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${assets.map(a => `<tr>
          <td><code style="font-size:11px;">${a.assetNumber||'—'}</code></td>
          <td>
            <div style="font-weight:600;">${a.name}</div>
            ${a.brand ? `<div style="font-size:11px;color:var(--color-text-muted);">${a.brand} ${a.model||''}</div>` : ''}
          </td>
          <td><span class="badge badge-info" style="font-size:10px;">${(a.category||'—').replace(/_/g,' ')}</span></td>
          <td>₹${(a.purchaseCost||0).toLocaleString('en-IN')}</td>
          <td style="color:${(a.currentBookValue||a.purchaseCost||0) < (a.purchaseCost||1)*0.3 ? '#ef4444' : '#10b981'};font-weight:600;">
            ₹${(a.currentBookValue||a.purchaseCost||0).toLocaleString('en-IN')}</td>
          <td style="font-size:12px;">${a.location||a.warehouse?.name||'—'}</td>
          <td style="font-size:12px;">${a.assignedTo?.name||'<span style="color:var(--color-text-muted);">Unassigned</span>'}</td>
          <td>${this._statusBadge(a.status)}</td>
          <td><div class="table-actions">
            <button class="btn-icon sm" onclick="window.app.navigate('assets',{action:'view:${a._id}'})"><i class="bi bi-eye"></i></button>
            <button class="btn-icon sm" onclick="window.assetsModule.changeStatus('${a._id}','${a.status}')"><i class="bi bi-arrow-repeat"></i></button>
          </div></td>
        </tr>`).join('')}
        </tbody></table></div>`;
    } catch(e) {
      document.getElementById('assetsWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── ASSET FORM ──────────────────────────────────────────────────────────────
  async renderAssetForm(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('assets');return false;"><i class="bi bi-arrow-left"></i> Back</a>
          <h1 class="page-title" style="margin-top:12px;">Register New Asset</h1>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="saveAssetBtn"><i class="bi bi-check-lg"></i> Register Asset</button>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
        <div>
          <div class="card" style="margin-bottom:16px;">
            <div class="card-header"><span class="card-title">Asset Information</span></div>
            <div class="card-body">
              <form id="assetForm">
                <div class="form-row">
                  <div class="form-group col-md-7"><label class="form-label">Asset Name *</label>
                    <input class="form-control" name="name" required placeholder="e.g. Dell Laptop 14-inch"></div>
                  <div class="form-group col-md-5"><label class="form-label">Category *</label>
                    <select class="form-control" name="category" required>
                      ${['machinery','vehicle','furniture','it_equipment','building','land','other'].map(c =>
                        `<option value="${c}">${c.replace(/_/g,' ')}</option>`).join('')}
                    </select>
                  </div>
                </div>
                <div class="form-row">
                  <div class="form-group col-md-6"><label class="form-label">Brand / Make</label>
                    <input class="form-control" name="brand" placeholder="Manufacturer"></div>
                  <div class="form-group col-md-6"><label class="form-label">Model / Variant</label>
                    <input class="form-control" name="model" placeholder="Model number"></div>
                </div>
                <div class="form-row">
                  <div class="form-group col-md-6"><label class="form-label">Serial / VIN Number</label>
                    <input class="form-control" name="serialNumber" placeholder="Serial #"></div>
                  <div class="form-group col-md-6"><label class="form-label">Location</label>
                    <input class="form-control" name="location" placeholder="Where is this asset stored?"></div>
                </div>
                <div class="form-group"><label class="form-label">Description / Notes</label>
                  <textarea class="form-control" name="description" rows="2" placeholder="Additional notes..."></textarea></div>
              </form>
            </div>
          </div>
        </div>
        <div>
          <div class="card" style="margin-bottom:16px;">
            <div class="card-header"><span class="card-title">Financials</span></div>
            <div class="card-body">
              <div class="form-group"><label class="form-label">Purchase Date *</label>
                <input class="form-control" type="date" name="purchaseDate" form="assetForm" required value="${new Date().toISOString().split('T')[0]}"></div>
              <div class="form-group"><label class="form-label">Purchase Cost (₹) *</label>
                <input class="form-control" type="number" name="purchaseCost" form="assetForm" required min="0" placeholder="0.00"></div>
              <div class="form-group"><label class="form-label">Salvage Value (₹)</label>
                <input class="form-control" type="number" name="salvageValue" form="assetForm" min="0" placeholder="0.00"></div>
              <div class="form-group"><label class="form-label">Useful Life (years)</label>
                <input class="form-control" type="number" name="usefulLife" form="assetForm" min="1" placeholder="e.g. 5"></div>
              <div class="form-group"><label class="form-label">Depreciation Method</label>
                <select class="form-control" name="depreciationMethod" form="assetForm">
                  <option value="straight_line">Straight Line</option>
                  <option value="declining_balance">Declining Balance</option>
                  <option value="none">No Depreciation</option>
                </select>
              </div>
            </div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">Warranty & Service</span></div>
            <div class="card-body">
              <div class="form-group"><label class="form-label">Warranty Expiry</label>
                <input class="form-control" type="date" name="warrantyExpiry" form="assetForm"></div>
              <div class="form-group"><label class="form-label">Next Service Date</label>
                <input class="form-control" type="date" name="nextServiceDate" form="assetForm"></div>
            </div>
          </div>
        </div>
      </div>`;

    document.getElementById('saveAssetBtn')?.addEventListener('click', async () => {
      const form = document.getElementById('assetForm');
      if (!form.checkValidity()) { form.reportValidity(); return; }
      const data = Object.fromEntries(new FormData(form).entries());
      ['purchaseCost','salvageValue'].forEach(k => { if (data[k]) data[k] = parseFloat(data[k]); });
      if (data.usefulLife) data.usefulLife = parseInt(data.usefulLife);
      try {
        await window.api.post('/assets', data);
        window.app.showToast('Asset registered successfully', 'success');
        window.app.navigate('assets');
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  // ─── ASSET DETAIL ────────────────────────────────────────────────────────────
  async renderAssetDetail(container, id) {
    try {
      const res   = await window.api.get(`/assets/${id}`);
      const asset = res.data?.asset || res.data;

      const depn  = (asset.purchaseCost||0) - (asset.currentBookValue||asset.purchaseCost||0);
      const pct   = asset.purchaseCost ? Math.min(100, Math.round(depn/asset.purchaseCost*100)) : 0;

      container.innerHTML = `
        <div class="page-header">
          <div class="page-header-left">
            <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('assets');return false;"><i class="bi bi-arrow-left"></i> Back</a>
            <h1 class="page-title" style="margin-top:12px;">${asset.name}</h1>
            <p class="page-subtitle">${asset.assetNumber||''} · ${(asset.category||'').replace(/_/g,' ')}</p>
          </div>
          <div class="page-header-actions">
            ${this._statusBadge(asset.status)}
            <button class="btn btn-outline btn-sm" onclick="window.assetsModule.changeStatus('${asset._id}','${asset.status}')">
              <i class="bi bi-arrow-repeat"></i> Change Status
            </button>
            <button class="btn btn-primary btn-sm" onclick="window.assetsModule.assignAsset('${asset._id}')">
              <i class="bi bi-person-check"></i> Assign
            </button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Asset Details</span></div>
              <div class="card-body" style="font-size:13px;">
                <table style="width:100%;">
                  ${[['Brand/Make',asset.brand||'—'],['Model',asset.model||'—'],
                    ['Serial No',asset.serialNumber||'—'],['Location',asset.location||'—'],
                    ['Assigned To',asset.assignedTo?.name||'Unassigned'],
                    ['Purchase Date',asset.purchaseDate ? new Date(asset.purchaseDate).toLocaleDateString('en-IN') : '—'],
                    ['Warranty Expiry',asset.warrantyExpiry ? new Date(asset.warrantyExpiry).toLocaleDateString('en-IN') : '—'],
                    ['Next Service',asset.nextServiceDate ? new Date(asset.nextServiceDate).toLocaleDateString('en-IN') : '—'],
                  ].map(([k,v]) => `<tr><td style="padding:6px 0;color:var(--color-text-muted);width:120px;">${k}</td>
                    <td style="padding:6px 0;">${v}</td></tr>`).join('')}
                </table>
              </div>
            </div>
            <div class="card">
              <div class="card-header"><span class="card-title">Assignment History</span></div>
              <div class="card-body" id="assignHistory">
                <div class="loading-state"><div class="spinner"></div></div>
              </div>
            </div>
          </div>
          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Valuation</span></div>
              <div class="card-body">
                <div style="font-size:22px;font-weight:700;margin-bottom:2px;">₹${(asset.purchaseCost||0).toLocaleString('en-IN')}</div>
                <div style="font-size:12px;color:var(--color-text-muted);margin-bottom:14px;">Original Purchase Cost</div>
                <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
                  <span>Depreciation</span><span>${pct}% (₹${depn.toLocaleString('en-IN')})</span>
                </div>
                <div style="height:8px;border-radius:8px;background:var(--color-surface-overlay);margin-bottom:14px;">
                  <div style="height:8px;border-radius:8px;background:#ef4444;width:${pct}%;"></div>
                </div>
                <div style="font-size:18px;font-weight:700;color:#10b981;">
                  ₹${(asset.currentBookValue||asset.purchaseCost||0).toLocaleString('en-IN')}</div>
                <div style="font-size:12px;color:var(--color-text-muted);">Net Book Value</div>
                ${asset.usefulLife ? `<div style="margin-top:12px;font-size:12px;color:var(--color-text-muted);">
                  Method: ${(asset.depreciationMethod||'straight_line').replace(/_/g,' ')} · ${asset.usefulLife}yr life</div>` : ''}
              </div>
            </div>
          </div>
        </div>`;

      this._loadAssignHistory(id);
    } catch(e) {
      container.innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  async _loadAssignHistory(id) {
    try {
      const res  = await window.api.get(`/assets/${id}/assignments`);
      const hist = res.data?.assignments || [];
      document.getElementById('assignHistory').innerHTML = hist.length
        ? hist.map(h => `<div style="display:flex;gap:10px;margin-bottom:10px;font-size:13px;">
          <i class="bi bi-person-badge" style="margin-top:2px;"></i>
          <div><strong>${h.employee?.name||'—'}</strong>
            <div style="font-size:11px;color:var(--color-text-muted);">${new Date(h.assignedAt).toLocaleDateString('en-IN')} ${h.returnedAt ? '→ '+new Date(h.returnedAt).toLocaleDateString('en-IN') : '(current)'}</div>
          </div>
        </div>`).join('')
        : `<p style="font-size:13px;color:var(--color-text-muted);">No assignment history.</p>`;
    } catch(e) {}
  }

  // ─── DEPRECIATION SCHEDULE ───────────────────────────────────────────────────
  async renderDepreciation(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Depreciation Schedule</h1>
          <p class="page-subtitle">Accumulated depreciation and net book value for all assets.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" id="runDepreciationBtn"><i class="bi bi-calculator"></i> Run Depreciation</button>
        </div>
      </div>
      ${this._tabs('assets/depreciation')}
      <div class="card">
        <div class="card-body p-0" id="depnWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    document.getElementById('runDepreciationBtn')?.addEventListener('click', () => {
      window.app.confirm('Run monthly depreciation for all assets? This will update book values and post accounting entries.', async () => {
        try {
          await window.api.post('/assets/run-depreciation', {});
          window.app.showToast('Depreciation run completed', 'success');
          this.loadDepreciation();
        } catch(e) { window.app.showToast(e.message, 'danger'); }
      });
    });
    await this.loadDepreciation();
  }

  async loadDepreciation() {
    try {
      const res    = await window.api.get('/assets?limit=200');
      const assets = (res.data?.assets||[]).filter(a => a.usefulLife && a.depreciationMethod !== 'none');
      const wrap   = document.getElementById('depnWrap');

      if (!assets.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No depreciable assets found.</div>`;
        return;
      }

      wrap.innerHTML = `<div style="overflow-x:auto;"><table class="data-table">
        <thead><tr><th>Asset</th><th>Category</th><th>Method</th><th>Original Cost</th><th>Depreciation</th><th>Book Value</th><th>% Depreciated</th></tr></thead>
        <tbody>${assets.map(a => {
          const depn = (a.purchaseCost||0) - (a.currentBookValue||a.purchaseCost||0);
          const pct  = a.purchaseCost ? Math.min(100, Math.round(depn/a.purchaseCost*100)) : 0;
          return `<tr>
            <td><strong>${a.name}</strong><div style="font-size:11px;color:var(--color-text-muted);">${a.assetNumber||''}</div></td>
            <td style="font-size:12px;">${(a.category||'—').replace(/_/g,' ')}</td>
            <td style="font-size:12px;">${(a.depreciationMethod||'SLM').replace(/_/g,' ')}</td>
            <td>₹${(a.purchaseCost||0).toLocaleString('en-IN')}</td>
            <td style="color:#ef4444;">₹${depn.toLocaleString('en-IN')}</td>
            <td style="color:#10b981;font-weight:600;">₹${(a.currentBookValue||a.purchaseCost||0).toLocaleString('en-IN')}</td>
            <td>
              <div style="display:flex;align-items:center;gap:6px;">
                <div style="flex:1;height:4px;border-radius:4px;background:var(--color-surface-overlay);">
                  <div style="height:4px;border-radius:4px;background:#ef4444;width:${pct}%;"></div>
                </div>
                <span style="font-size:12px;white-space:nowrap;">${pct}%</span>
              </div>
            </td>
          </tr>`;
        }).join('')}
        </tbody>
      </table></div>`;
    } catch(e) {
      document.getElementById('depnWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── ASSIGNMENTS ─────────────────────────────────────────────────────────────
  async renderAssignments(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Asset Assignments</h1>
          <p class="page-subtitle">Track which employee has which asset.</p>
        </div>
      </div>
      ${this._tabs('assets/assignments')}
      <div class="card">
        <div class="card-body p-0" id="assignWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    try {
      const res    = await window.api.get('/assets?assigned=true&limit=200');
      const assets = (res.data?.assets||[]).filter(a => a.assignedTo);
      document.getElementById('assignWrap').innerHTML = assets.length
        ? `<div style="overflow-x:auto;"><table class="data-table">
          <thead><tr><th>Asset</th><th>Category</th><th>Assigned To</th><th>Department</th><th>Since</th><th>Book Value</th><th>Actions</th></tr></thead>
          <tbody>${assets.map(a => `<tr>
            <td><strong>${a.name}</strong><div style="font-size:11px;color:var(--color-text-muted);">${a.assetNumber||''}</div></td>
            <td style="font-size:12px;">${(a.category||'—').replace(/_/g,' ')}</td>
            <td>${a.assignedTo?.name||'—'}</td>
            <td style="font-size:12px;">${a.assignedTo?.department||'—'}</td>
            <td style="font-size:12px;color:var(--color-text-muted);">${a.lastAssignedAt ? new Date(a.lastAssignedAt).toLocaleDateString('en-IN') : '—'}</td>
            <td>₹${(a.currentBookValue||a.purchaseCost||0).toLocaleString('en-IN')}</td>
            <td><button class="btn btn-xs btn-outline" onclick="window.assetsModule.returnAsset('${a._id}','${a.name}')">
              <i class="bi bi-arrow-counterclockwise"></i> Return
            </button></td>
          </tr>`).join('')}
          </tbody></table></div>`
        : `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No assets currently assigned.</div>`;
    } catch(e) {
      document.getElementById('assignWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── QUICK ACTIONS ───────────────────────────────────────────────────────────
  changeStatus(id, current) {
    const statuses = ['active','idle','under_maintenance','scrapped','sold'];
    const content  = `<div class="form-group"><label class="form-label">New Status</label>
      <select class="form-control" id="newAssetStatus">
        ${statuses.map(s => `<option value="${s}" ${s===current?'selected':''}>${s.replace(/_/g,' ')}</option>`).join('')}
      </select></div>
      <div class="form-group"><label class="form-label">Note</label>
        <textarea class="form-control" id="statusNote" rows="2" placeholder="Optional note..."></textarea></div>`;
    window.app.showModal('Update Asset Status', content, async () => {
      const status = document.getElementById('newAssetStatus').value;
      try {
        await window.api.put(`/assets/${id}`, { status, statusNote: document.getElementById('statusNote').value });
        window.app.showToast('Status updated', 'success');
        this.loadAssets();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }

  async assignAsset(id) {
    const emps = await window.api.get('/hrms/employees?limit=200').catch(() => ({ data:{ employees:[] } }));
    const empList = emps.data?.employees || [];
    const content = `<div class="form-group"><label class="form-label">Assign to Employee *</label>
      <select class="form-control" id="assignEmpId" required>
        <option value="">Select employee...</option>
        ${empList.map(e => `<option value="${e._id}">${e.name} (${e.employeeId||e.department||'—'})</option>`).join('')}
      </select></div>
      <div class="form-group"><label class="form-label">Notes</label>
        <textarea class="form-control" id="assignNotes" rows="2" placeholder="Handover notes..."></textarea></div>`;
    window.app.showModal('Assign Asset', content, async () => {
      const empId = document.getElementById('assignEmpId').value;
      if (!empId) { window.app.showToast('Select an employee', 'warning'); throw new Error(); }
      try {
        await window.api.post(`/assets/${id}/assign`, { employeeId: empId, notes: document.getElementById('assignNotes').value });
        window.app.showToast('Asset assigned', 'success');
        this.loadAssets();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }

  returnAsset(id, name) {
    const content = `<p style="font-size:14px;">Record return of <strong>${name}</strong>?</p>
      <div class="form-group"><label class="form-label">Return Condition</label>
        <select class="form-control" id="returnCondition">
          <option value="good">Good</option><option value="fair">Fair</option>
          <option value="damaged">Damaged</option><option value="lost">Lost</option>
        </select></div>`;
    window.app.showModal(`Return "${name}"`, content, async () => {
      try {
        await window.api.post(`/assets/${id}/return`, { condition: document.getElementById('returnCondition').value });
        window.app.showToast('Asset returned', 'success');
        this.renderAssignments(document.getElementById('pageContent'));
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }

  _debounce(fn, delay) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), delay); }; }
}

window.AssetsModule = AssetsModule;
window.assetsModule = new AssetsModule();
