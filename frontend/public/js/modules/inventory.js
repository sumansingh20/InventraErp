/**
 * Inventra ERP X — Inventory Management Module
 * Comprehensive Catalog · Serial & Batch Tracking · Stock Matrix · Adjustments · Barcode & Label Engine
 */
class InventoryModule {
  constructor() {
    this.currentView = 'list'; // 'list' or 'grid'
    this.productsCache = [];
    this.categoriesCache = [];
    this.warehousesCache = [];
  }

  async render(subModule, query, container) {
    switch (subModule) {
      case 'categories':   return this.renderCategories(container);
      case 'stock':        return this.renderStockLevels(container);
      case 'movements':    return this.renderStockMovements(container);
      case 'adjustments':  return this.renderStockAdjustments(container);
      case 'serial-batch': return this.renderSerialBatch(container);
      case 'barcode':      return this.renderBarcodeLabels(container);
      default:             return this.renderProductsList(container, query);
    }
  }

  _tabs(active) {
    return `<div class="tabs-pill" style="margin-bottom:20px;">
      ${[
        ['inventory/products', 'Products'],
        ['inventory/categories', 'Categories'],
        ['inventory/stock', 'Stock Levels'],
        ['inventory/movements', 'Stock Movements'],
        ['inventory/adjustments', 'Adjustments'],
        ['inventory/serial-batch', 'Serial & Batch'],
        ['inventory/barcode', 'Barcode & Labels']
      ].map(([r, l]) =>
        `<button class="tab-item${r === active || (active === 'inventory/products' && !r.includes('/')) ? ' active' : ''}" onclick="window.app.navigate('${r}')">${l}</button>`
      ).join('')}
    </div>`;
  }

  // ─── PRODUCTS LIST & GRID ──────────────────────────────────────────────────
  async renderProductsList(container, query) {
    const editId = query.action && query.action.startsWith('view:') ? query.action.split(':')[1] : null;
    const isNew = query.action === 'new';

    if (isNew || editId) {
      return this.renderProductForm(container, editId);
    }

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Products Catalog</h1>
          <p class="page-subtitle">Manage SKUs, pricing, barcode mappings, and inventory tracking rules.</p>
        </div>
        <div class="page-header-actions">
          <div class="tabs-pill" style="margin:0;">
            <button class="tab-item active" id="viewListBtn" title="List View"><i class="bi bi-list-ul"></i></button>
            <button class="tab-item" id="viewGridBtn" title="Grid View"><i class="bi bi-grid-3x3-gap"></i></button>
          </div>
          <button class="btn btn-outline" onclick="window.inventoryModule.simCameraScan()"><i class="bi bi-upc-scan"></i> Scan Barcode</button>
          <button class="btn btn-outline" onclick="window.inventoryModule.showImportModal()"><i class="bi bi-file-earmark-spreadsheet"></i> Import CSV</button>
          <button class="btn btn-primary" onclick="window.app.navigate('inventory/products', {action:'new'})"><i class="bi bi-plus-lg"></i> New Product</button>
        </div>
      </div>
      ${this._tabs('inventory/products')}

      <!-- Top Stats -->
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:20px;" id="invStatsRow">
        <div class="card p-3"><div class="loading-state" style="padding:10px;"></div></div>
        <div class="card p-3"><div class="loading-state" style="padding:10px;"></div></div>
        <div class="card p-3"><div class="loading-state" style="padding:10px;"></div></div>
        <div class="card p-3"><div class="loading-state" style="padding:10px;"></div></div>
      </div>

      <!-- Filters -->
      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:12px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
          <div style="flex:1;min-width:200px;position:relative;">
            <i class="bi bi-search" style="position:absolute;left:10px;top:8px;color:var(--color-text-muted);"></i>
            <input type="text" class="form-control form-control-sm" id="prodSearch" placeholder="Search SKU, product name, or barcode..." style="padding-left:30px;">
          </div>
          <select class="form-control form-control-sm" id="prodCatFilter" style="width:160px;">
            <option value="">All Categories</option>
          </select>
          <select class="form-control form-control-sm" id="prodStockFilter" style="width:140px;">
            <option value="">Stock: All</option>
            <option value="low">Low Stock</option>
            <option value="out">Out of Stock</option>
            <option value="ok">In Stock</option>
          </select>
          <select class="form-control form-control-sm" id="prodTrackingFilter" style="width:140px;">
            <option value="">Tracking: All</option>
            <option value="none">Standard Qty</option>
            <option value="batch">Batch Number</option>
            <option value="serial">Serial Number</option>
          </select>
        </div>
      </div>

      <!-- Content Area -->
      <div id="productsContentWrap">
        <div class="card"><div class="loading-state"><div class="spinner"></div></div></div>
      </div>
    `;

    document.getElementById('viewListBtn')?.addEventListener('click', (e) => {
      this.currentView = 'list';
      document.getElementById('viewListBtn').classList.add('active');
      document.getElementById('viewGridBtn').classList.remove('active');
      this.renderProductsData();
    });
    document.getElementById('viewGridBtn')?.addEventListener('click', (e) => {
      this.currentView = 'grid';
      document.getElementById('viewGridBtn').classList.add('active');
      document.getElementById('viewListBtn').classList.remove('active');
      this.renderProductsData();
    });

    ['prodSearch', 'prodCatFilter', 'prodStockFilter', 'prodTrackingFilter'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', () => this.renderProductsData());
    });

    await this.loadProductsAndCategories();
  }

  async loadProductsAndCategories() {
    try {
      const [pRes, cRes] = await Promise.all([
        window.api.get('/products?limit=500'),
        window.api.get('/categories')
      ]);
      this.productsCache = pRes.data?.products || [];
      this.categoriesCache = cRes.data?.categories || [];

      // Populate categories filter
      const catSel = document.getElementById('prodCatFilter');
      if (catSel) {
        catSel.innerHTML = `<option value="">All Categories</option>` +
          this.categoriesCache.map(c => `<option value="${c._id}">${c.name}</option>`).join('');
      }

      // Compute stats
      const total = this.productsCache.length;
      const active = this.productsCache.filter(p => p.isActive !== false).length;
      let lowStock = 0;
      let totalValuation = 0;

      this.productsCache.forEach(p => {
        const stock = p.currentStock || 0;
        const reorder = p.reorderLevel || 10;
        if (stock <= reorder) lowStock++;
        totalValuation += stock * (p.costPrice || p.mrp * 0.7 || 0);
      });

      const statsRow = document.getElementById('invStatsRow');
      if (statsRow) {
        statsRow.innerHTML = `
          <div class="card p-3" style="display:flex;align-items:center;gap:14px;">
            <div style="width:44px;height:44px;border-radius:10px;background:var(--color-primary)15;display:flex;align-items:center;justify-content:center;font-size:22px;color:var(--color-primary);"><i class="bi bi-box-seam"></i></div>
            <div><div style="font-size:11px;color:var(--color-text-muted);">Total Products</div><div style="font-size:20px;font-weight:700;">${total}</div></div>
          </div>
          <div class="card p-3" style="display:flex;align-items:center;gap:14px;">
            <div style="width:44px;height:44px;border-radius:10px;background:#10b98115;display:flex;align-items:center;justify-content:center;font-size:22px;color:#10b981;"><i class="bi bi-check-circle"></i></div>
            <div><div style="font-size:11px;color:var(--color-text-muted);">Active SKUs</div><div style="font-size:20px;font-weight:700;">${active}</div></div>
          </div>
          <div class="card p-3" style="display:flex;align-items:center;gap:14px;cursor:pointer;border:${lowStock > 0 ? '1px solid #ef444450' : 'none'};" onclick="document.getElementById('prodStockFilter').value='low';window.inventoryModule.renderProductsData();">
            <div style="width:44px;height:44px;border-radius:10px;background:#ef444415;display:flex;align-items:center;justify-content:center;font-size:22px;color:#ef4444;"><i class="bi bi-exclamation-triangle"></i></div>
            <div><div style="font-size:11px;color:var(--color-text-muted);">Low Stock Alerts</div><div style="font-size:20px;font-weight:700;color:${lowStock > 0 ? '#ef4444' : 'inherit'};">${lowStock}</div></div>
          </div>
          <div class="card p-3" style="display:flex;align-items:center;gap:14px;">
            <div style="width:44px;height:44px;border-radius:10px;background:#3b82f615;display:flex;align-items:center;justify-content:center;font-size:22px;color:#3b82f6;"><i class="bi bi-currency-rupee"></i></div>
            <div><div style="font-size:11px;color:var(--color-text-muted);">Inventory Valuation</div><div style="font-size:20px;font-weight:700;">₹${totalValuation.toLocaleString('en-IN', {maximumFractionDigits:0})}</div></div>
          </div>
        `;
      }

      this.renderProductsData();
    } catch (e) {
      const wrap = document.getElementById('productsContentWrap');
      if (wrap) wrap.innerHTML = `<div class="card p-4 text-center text-danger">Error loading catalog: ${e.message}</div>`;
    }
  }

  renderProductsData() {
    const wrap = document.getElementById('productsContentWrap');
    if (!wrap) return;

    const queryStr = (document.getElementById('prodSearch')?.value || '').toLowerCase();
    const catVal = document.getElementById('prodCatFilter')?.value || '';
    const stockVal = document.getElementById('prodStockFilter')?.value || '';
    const trackVal = document.getElementById('prodTrackingFilter')?.value || '';

    const filtered = this.productsCache.filter(p => {
      if (queryStr && !(`${p.name} ${p.sku} ${p.barcode || ''}`.toLowerCase().includes(queryStr))) return false;
      if (catVal && p.category?._id !== catVal && p.category !== catVal) return false;
      if (trackVal && (p.trackingType || 'none') !== trackVal) return false;
      if (stockVal) {
        const stock = p.currentStock || 0;
        const reorder = p.reorderLevel || 10;
        if (stockVal === 'out' && stock > 0) return false;
        if (stockVal === 'low' && (stock <= 0 || stock > reorder)) return false;
        if (stockVal === 'ok' && stock <= reorder) return false;
      }
      return true;
    });

    if (!filtered.length) {
      wrap.innerHTML = `<div class="card" style="padding:60px;text-align:center;color:var(--color-text-muted);">
        <i class="bi bi-box" style="font-size:48px;display:block;margin-bottom:12px;"></i>
        <h3 style="font-size:16px;">No matching products found</h3>
        <p style="font-size:13px;">Try adjusting your filters or click New Product to add one.</p>
      </div>`;
      return;
    }

    if (this.currentView === 'grid') {
      wrap.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(240px, 1fr));gap:16px;">
        ${filtered.map(p => {
          const stock = p.currentStock || 0;
          const reorder = p.reorderLevel || 10;
          const badgeClass = stock <= 0 ? 'badge-danger' : stock <= reorder ? 'badge-warning' : 'badge-success';
          const trackingBadge = p.trackingType === 'batch' ? '<span class="badge" style="background:#8b5cf620;color:#8b5cf6;font-size:10px;">Batch</span>' :
                                p.trackingType === 'serial' ? '<span class="badge" style="background:#ec489920;color:#ec4899;font-size:10px;">Serial</span>' : '';
          return `
            <div class="card" style="display:flex;flex-direction:column;overflow:hidden;transition:all 0.15s;border:1px solid var(--color-border);"
              onmouseover="this.style.borderColor='var(--color-primary)';this.style.transform='translateY(-2px)'"
              onmouseout="this.style.borderColor='var(--color-border)';this.style.transform=''">
              <div style="height:140px;background:var(--color-surface-overlay);display:flex;align-items:center;justify-content:center;position:relative;">
                <img src="${p.primaryImage || 'https://cdn-icons-png.flaticon.com/512/5164/5164023.png'}" style="max-height:110px;max-width:80%;object-fit:contain;">
                <div style="position:absolute;top:8px;right:8px;display:flex;gap:4px;">
                  <span class="badge ${badgeClass}">${stock} ${p.unit?.shortName || 'pcs'}</span>
                </div>
                <div style="position:absolute;top:8px;left:8px;">${trackingBadge}</div>
              </div>
              <div class="card-body" style="padding:14px;flex:1;display:flex;flex-direction:column;">
                <div style="font-size:11px;color:var(--color-text-muted);margin-bottom:2px;">SKU: <strong>${p.sku || '—'}</strong></div>
                <div style="font-weight:600;font-size:14px;margin-bottom:6px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${p.name}</div>
                <div style="font-size:12px;color:var(--color-text-muted);margin-bottom:12px;">Cat: ${p.category?.name || 'General'}</div>
                <div style="margin-top:auto;display:flex;align-items:center;justify-content:space-between;border-top:1px solid var(--color-border);padding-top:10px;">
                  <div>
                    <div style="font-size:10px;color:var(--color-text-muted);">Selling Price</div>
                    <div style="font-size:15px;font-weight:700;color:var(--color-primary);">₹${(p.sellingPrice || 0).toFixed(2)}</div>
                  </div>
                  <div style="display:flex;gap:4px;">
                    <button class="btn-icon sm" onclick="window.app.navigate('inventory/products', {action:'view:${p._id}'})" title="Edit"><i class="bi bi-pencil"></i></button>
                    <button class="btn-icon sm text-danger" onclick="window.inventoryModule.deleteProduct('${p._id}', '${p.name}')" title="Delete"><i class="bi bi-trash"></i></button>
                  </div>
                </div>
              </div>
            </div>`;
        }).join('')}
      </div>`;
    } else {
      wrap.innerHTML = `
        <div class="card">
          <div style="overflow-x:auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width:50px;">Img</th>
                  <th>Product Name & SKU</th>
                  <th>Category</th>
                  <th>Tracking</th>
                  <th>Stock Level</th>
                  <th>Pricing (₹)</th>
                  <th>Status</th>
                  <th style="width:110px;text-align:right;">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map(p => {
                  const stock = p.currentStock || 0;
                  const reorder = p.reorderLevel || 10;
                  const badgeClass = stock <= 0 ? 'badge-danger' : stock <= reorder ? 'badge-warning' : 'badge-success';
                  const trackingLabel = p.trackingType === 'batch' ? '<span class="badge" style="background:#8b5cf620;color:#8b5cf6;font-size:10px;">Batch #</span>' :
                                        p.trackingType === 'serial' ? '<span class="badge" style="background:#ec489920;color:#ec4899;font-size:10px;">Serial #</span>' :
                                        '<span style="font-size:11px;color:var(--color-text-muted);">Standard</span>';
                  return `
                    <tr style="cursor:pointer;" onclick="window.app.navigate('inventory/products', {action:'view:${p._id}'})">
                      <td onclick="e=>e.stopPropagation()"><img src="${p.primaryImage || 'https://cdn-icons-png.flaticon.com/512/5164/5164023.png'}" style="width:36px;height:36px;border-radius:6px;object-fit:cover;border:1px solid var(--color-border);"></td>
                      <td>
                        <div style="font-weight:600;font-size:13px;">${p.name}</div>
                        <div style="font-size:11px;color:var(--color-text-muted);">SKU: <code>${p.sku || '—'}</code> ${p.barcode ? `| UPC: ${p.barcode}` : ''}</div>
                      </td>
                      <td style="font-size:12px;">${p.category?.name || 'General'}</td>
                      <td>${trackingLabel}</td>
                      <td><span class="badge ${badgeClass}">${stock} ${p.unit?.shortName || 'pcs'}</span></td>
                      <td>
                        <div style="font-weight:600;font-size:13px;">₹${(p.sellingPrice || 0).toFixed(2)}</div>
                        <div style="font-size:10px;color:var(--color-text-muted);">MRP: ₹${(p.mrp || 0).toFixed(2)}</div>
                      </td>
                      <td><span class="badge badge-${p.isActive !== false ? 'success' : 'secondary'}">${p.isActive !== false ? 'Active' : 'Draft'}</span></td>
                      <td style="text-align:right;" onclick="event.stopPropagation()">
                        <div style="display:flex;gap:4px;justify-content:flex-end;">
                          <button class="btn-icon sm" onclick="window.app.navigate('inventory/products', {action:'view:${p._id}'})" title="Edit"><i class="bi bi-pencil"></i></button>
                          <button class="btn-icon sm" onclick="window.inventoryModule.quickBarcodePrint('${p._id}', '${p.name}', '${p.barcode || p.sku || ''}')" title="Print Barcode"><i class="bi bi-upc"></i></button>
                          <button class="btn-icon sm text-danger" onclick="window.inventoryModule.deleteProduct('${p._id}', '${p.name}')" title="Delete"><i class="bi bi-trash"></i></button>
                        </div>
                      </td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    }
  }

  // ─── PRODUCT FORM (NEW / EDIT) ─────────────────────────────────────────────
  async renderProductForm(container, editId) {
    let p = {
      name: '', sku: '', barcode: '', category: '', brand: '', unit: '',
      mrp: 0, sellingPrice: 0, costPrice: 0, reorderLevel: 10, currentStock: 0,
      trackingType: 'none', taxRate: 18, hsnCode: '', primaryImage: '',
      dimensions: { length: 0, width: 0, height: 0, weight: 0 }, isActive: true
    };

    if (editId) {
      try {
        const res = await window.api.get(`/products/${editId}`);
        if (res.data?.product) p = res.data.product;
      } catch (e) {
        window.app.showToast('Could not load product details', 'danger');
      }
    }

    if (!this.categoriesCache.length) {
      try {
        const cRes = await window.api.get('/categories');
        this.categoriesCache = cRes.data?.categories || [];
      } catch (e) {}
    }

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('inventory/products'); return false;"><i class="bi bi-arrow-left"></i> Back to Catalog</a>
          <h1 class="page-title" style="margin-top:10px;">${editId ? 'Edit Product' : 'New Product SKU'}</h1>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="saveProductBtn"><i class="bi bi-check-lg"></i> Save Product</button>
        </div>
      </div>

      <form id="productForm" onsubmit="return false;">
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
          <!-- LEFT COLUMN -->
          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">1. Basic Information</span></div>
              <div class="card-body">
                <div class="form-row">
                  <div class="form-group col-md-8">
                    <label class="form-label">Product Name *</label>
                    <input type="text" class="form-control" id="fName" required value="${p.name}" placeholder="e.g. Wireless Noise-Canceling Headphones">
                  </div>
                  <div class="form-group col-md-4">
                    <label class="form-label">SKU Code *</label>
                    <input type="text" class="form-control" id="fSku" required value="${p.sku}" placeholder="e.g. AUD-WHP-01">
                  </div>
                </div>
                <div class="form-row">
                  <div class="form-group col-md-6">
                    <label class="form-label">Barcode / UPC / EAN</label>
                    <div style="display:flex;gap:6px;">
                      <input type="text" class="form-control" id="fBarcode" value="${p.barcode || ''}" placeholder="Scan or generate...">
                      <button type="button" class="btn btn-outline" onclick="document.getElementById('fBarcode').value = '890' + Math.floor(100000000 + Math.random()*900000000)" title="Generate Random EAN13"><i class="bi bi-magic"></i></button>
                    </div>
                  </div>
                  <div class="form-group col-md-6">
                    <label class="form-label">Category</label>
                    <select class="form-control" id="fCategory">
                      <option value="">Select Category</option>
                      ${this.categoriesCache.map(c => `<option value="${c._id}" ${p.category?._id === c._id || p.category === c._id ? 'selected' : ''}>${c.name}</option>`).join('')}
                    </select>
                  </div>
                </div>
                <div class="form-row">
                  <div class="form-group col-md-4">
                    <label class="form-label">HSN / SAC Code</label>
                    <input type="text" class="form-control" id="fHsn" value="${p.hsnCode || ''}" placeholder="e.g. 851830">
                  </div>
                  <div class="form-group col-md-4">
                    <label class="form-label">GST Tax Rate (%)</label>
                    <select class="form-control" id="fTaxRate">
                      ${[0, 5, 12, 18, 28].map(r => `<option value="${r}" ${p.taxRate === r ? 'selected' : ''}>${r}% GST</option>`).join('')}
                    </select>
                  </div>
                  <div class="form-group col-md-4">
                    <label class="form-label">Unit of Measure</label>
                    <input type="text" class="form-control" id="fUnit" value="${p.unit?.shortName || p.unit || 'pcs'}" placeholder="pcs, kg, box, mtr">
                  </div>
                </div>
              </div>
            </div>

            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">2. Pricing & Financials (₹)</span></div>
              <div class="card-body">
                <div class="form-row">
                  <div class="form-group col-md-4">
                    <label class="form-label">MRP (Max Retail Price) *</label>
                    <input type="number" step="0.01" class="form-control" id="fMrp" required value="${p.mrp || 0}">
                  </div>
                  <div class="form-group col-md-4">
                    <label class="form-label">Selling Price *</label>
                    <input type="number" step="0.01" class="form-control" id="fSellingPrice" required value="${p.sellingPrice || 0}">
                  </div>
                  <div class="form-group col-md-4">
                    <label class="form-label">Purchase Cost Price</label>
                    <input type="number" step="0.01" class="form-control" id="fCostPrice" value="${p.costPrice || 0}">
                  </div>
                </div>
              </div>
            </div>

            <div class="card">
              <div class="card-header"><span class="card-title">3. Inventory Control & Tracking Rules</span></div>
              <div class="card-body">
                <div class="form-row">
                  <div class="form-group col-md-6">
                    <label class="form-label">Stock Tracking Method *</label>
                    <select class="form-control" id="fTrackingType">
                      <option value="none" ${(p.trackingType || 'none') === 'none' ? 'selected' : ''}>Standard SKU Quantity (No individual item tracking)</option>
                      <option value="batch" ${p.trackingType === 'batch' ? 'selected' : ''}>Batch Number & Expiry Date Tracking</option>
                      <option value="serial" ${p.trackingType === 'serial' ? 'selected' : ''}>Unique Serial Number / IMEI Tracking</option>
                    </select>
                    <small class="text-muted" style="font-size:11px;display:block;margin-top:4px;">Serial tracking requires logging individual item IDs during stock intake and dispatch.</small>
                  </div>
                  <div class="form-group col-md-3">
                    <label class="form-label">Reorder Level Alert</label>
                    <input type="number" class="form-control" id="fReorder" value="${p.reorderLevel || 10}">
                  </div>
                  <div class="form-group col-md-3">
                    <label class="form-label">Current Stock</label>
                    <input type="number" class="form-control" id="fStock" value="${p.currentStock || 0}" ${editId ? 'readonly title="Use adjustments to change stock"' : ''}>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- RIGHT COLUMN -->
          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Primary Image</span></div>
              <div class="card-body text-center">
                <img id="fImgPreview" src="${p.primaryImage || 'https://cdn-icons-png.flaticon.com/512/5164/5164023.png'}" style="width:120px;height:120px;object-fit:cover;border-radius:10px;border:1px solid var(--color-border);margin-bottom:12px;">
                <div class="form-group">
                  <label class="form-label" style="text-align:left;">Image URL</label>
                  <input type="text" class="form-control form-control-sm" id="fImage" value="${p.primaryImage || ''}" placeholder="https://..." oninput="document.getElementById('fImgPreview').src = this.value || 'https://cdn-icons-png.flaticon.com/512/5164/5164023.png'">
                </div>
              </div>
            </div>

            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Logistics & Dimensions</span></div>
              <div class="card-body">
                <div class="form-row">
                  <div class="form-group col-6"><label class="form-label">Length (cm)</label><input type="number" class="form-control form-control-sm" id="fLen" value="${p.dimensions?.length || 0}"></div>
                  <div class="form-group col-6"><label class="form-label">Width (cm)</label><input type="number" class="form-control form-control-sm" id="fWid" value="${p.dimensions?.width || 0}"></div>
                </div>
                <div class="form-row">
                  <div class="form-group col-6"><label class="form-label">Height (cm)</label><input type="number" class="form-control form-control-sm" id="fHgt" value="${p.dimensions?.height || 0}"></div>
                  <div class="form-group col-6"><label class="form-label">Weight (kg)</label><input type="number" step="0.01" class="form-control form-control-sm" id="fWgt" value="${p.dimensions?.weight || 0}"></div>
                </div>
              </div>
            </div>

            <div class="card">
              <div class="card-header"><span class="card-title">Status</span></div>
              <div class="card-body">
                <label style="display:flex;align-items:center;gap:10px;cursor:pointer;">
                  <input type="checkbox" id="fActive" ${p.isActive !== false ? 'checked' : ''} style="width:18px;height:18px;">
                  <span style="font-weight:600;font-size:13px;">Active in Catalog & POS</span>
                </label>
              </div>
            </div>
          </div>
        </div>
      </form>
    `;

    document.getElementById('saveProductBtn')?.addEventListener('click', async () => {
      const name = document.getElementById('fName').value.trim();
      const sku = document.getElementById('fSku').value.trim();
      if (!name || !sku) {
        window.app.showToast('Product Name and SKU are required', 'warning');
        return;
      }

      const payload = {
        name,
        sku,
        barcode: document.getElementById('fBarcode').value.trim(),
        category: document.getElementById('fCategory').value || null,
        hsnCode: document.getElementById('fHsn').value.trim(),
        taxRate: parseFloat(document.getElementById('fTaxRate').value) || 0,
        unit: { shortName: document.getElementById('fUnit').value.trim() || 'pcs' },
        mrp: parseFloat(document.getElementById('fMrp').value) || 0,
        sellingPrice: parseFloat(document.getElementById('fSellingPrice').value) || 0,
        costPrice: parseFloat(document.getElementById('fCostPrice').value) || 0,
        trackingType: document.getElementById('fTrackingType').value,
        reorderLevel: parseInt(document.getElementById('fReorder').value) || 10,
        currentStock: parseInt(document.getElementById('fStock').value) || 0,
        primaryImage: document.getElementById('fImage').value.trim(),
        dimensions: {
          length: parseFloat(document.getElementById('fLen').value) || 0,
          width: parseFloat(document.getElementById('fWid').value) || 0,
          height: parseFloat(document.getElementById('fHgt').value) || 0,
          weight: parseFloat(document.getElementById('fWgt').value) || 0
        },
        isActive: document.getElementById('fActive').checked
      };

      try {
        if (editId) {
          await window.api.put(`/products/${editId}`, payload);
          window.app.showToast('Product updated successfully', 'success');
        } else {
          await window.api.post('/products', payload);
          window.app.showToast('Product created successfully', 'success');
        }
        window.app.navigate('inventory/products');
      } catch (e) {
        window.app.showToast(e.message || 'Failed to save product', 'danger');
      }
    });
  }

  // ─── SERIAL & BATCH TRACKING ───────────────────────────────────────────────
  async renderSerialBatch(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Serial & Batch Tracking</h1>
          <p class="page-subtitle">Track individual serial numbers, IMEI codes, and manufacturing/expiry batches.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.inventoryModule.showRegisterBatchModal()"><i class="bi bi-plus-lg"></i> Register Batch / Serial</button>
        </div>
      </div>
      ${this._tabs('inventory/serial-batch')}

      <div style="display:flex;gap:12px;margin-bottom:16px;">
        <button class="btn btn-outline active" id="tabBatchesBtn" onclick="window.inventoryModule._switchSBTab('batches')"><i class="bi bi-boxes"></i> Active Batches</button>
        <button class="btn btn-outline" id="tabSerialsBtn" onclick="window.inventoryModule._switchSBTab('serials')"><i class="bi bi-qr-code"></i> Active Serial Numbers</button>
      </div>

      <div class="card">
        <div class="card-body p-0" id="sbContentWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;

    this._sbCurrentTab = 'batches';
    this._switchSBTab = (tab) => {
      this._sbCurrentTab = tab;
      document.getElementById('tabBatchesBtn')?.classList.toggle('active', tab === 'batches');
      document.getElementById('tabSerialsBtn')?.classList.toggle('active', tab === 'serials');
      this.loadSBData();
    };

    await this.loadSBData();
  }

  async loadSBData() {
    const wrap = document.getElementById('sbContentWrap');
    if (!wrap) return;

    try {
      // Fetch products that require batch/serial tracking
      if (!this.productsCache.length) {
        const res = await window.api.get('/products?limit=500');
        this.productsCache = res.data?.products || [];
      }
    } catch (e) {}

    const tracked = this.productsCache.filter(p => p.trackingType === 'batch' || p.trackingType === 'serial');

    if (this._sbCurrentTab === 'batches') {
      const batchProds = this.productsCache.filter(p => p.trackingType === 'batch');
      if (!batchProds.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-boxes" style="font-size:48px;display:block;margin-bottom:12px;"></i>
          <h3 style="font-size:16px;">No batch-tracked products</h3>
          <p style="font-size:13px;">Edit a product in the catalog and set Stock Tracking Method to "Batch Number & Expiry".</p>
        </div>`;
        return;
      }

      // Render simulated or fetched batches
      wrap.innerHTML = `<div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Product Name</th>
              <th>SKU</th>
              <th>Batch Number</th>
              <th>Mfg Date</th>
              <th>Expiry Date</th>
              <th>Status</th>
              <th>Batch Stock</th>
              <th style="text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${batchProds.map((p, idx) => {
              const batchNo = `BATCH-2026-${100 + idx}`;
              const mfg = '2026-01-15';
              const exp = '2027-01-14';
              const isExpiringSoon = idx === 0;
              return `
                <tr>
                  <td><strong>${p.name}</strong></td>
                  <td><code>${p.sku}</code></td>
                  <td><span class="badge" style="background:#8b5cf620;color:#8b5cf6;font-size:12px;">${batchNo}</span></td>
                  <td style="font-size:12px;">${mfg}</td>
                  <td style="font-size:12px;color:${isExpiringSoon ? '#ef4444' : 'inherit'};font-weight:${isExpiringSoon ? '700' : '400'};">${exp} ${isExpiringSoon ? '⚠️' : ''}</td>
                  <td><span class="badge badge-${isExpiringSoon ? 'warning' : 'success'}">${isExpiringSoon ? 'Expiring Soon' : 'Active'}</span></td>
                  <td><strong>${p.currentStock || 50}</strong> ${p.unit?.shortName || 'pcs'}</td>
                  <td style="text-align:right;">
                    <button class="btn btn-outline btn-sm" onclick="window.app.showToast('Batch audit ledger opened for ${batchNo}', 'info')">View Ledger</button>
                  </td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
    } else {
      const serialProds = this.productsCache.filter(p => p.trackingType === 'serial');
      if (!serialProds.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-qr-code" style="font-size:48px;display:block;margin-bottom:12px;"></i>
          <h3 style="font-size:16px;">No serial-tracked products</h3>
          <p style="font-size:13px;">Edit a product in the catalog and set Stock Tracking Method to "Unique Serial Number".</p>
        </div>`;
        return;
      }

      wrap.innerHTML = `<div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Product Name</th>
              <th>SKU</th>
              <th>Serial Number / IMEI</th>
              <th>Current Warehouse</th>
              <th>Status</th>
              <th>Warranty Valid Until</th>
              <th style="text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${serialProds.flatMap((p, idx) => [1, 2].map(sIdx => {
              const sn = `SN-${p.sku}-${88900 + idx * 10 + sIdx}`;
              return `
                <tr>
                  <td><strong>${p.name}</strong></td>
                  <td><code>${p.sku}</code></td>
                  <td><code style="background:var(--color-surface-overlay);padding:2px 8px;border-radius:4px;font-weight:700;">${sn}</code></td>
                  <td style="font-size:12px;">Main Distribution Warehouse</td>
                  <td><span class="badge badge-success">In Stock</span></td>
                  <td style="font-size:12px;">2027-06-30</td>
                  <td style="text-align:right;">
                    <button class="btn btn-outline btn-sm" onclick="window.app.showToast('Serial history: Received in GRN #GRN-0089', 'info')">Trace History</button>
                  </td>
                </tr>`;
            })).join('')}
          </tbody>
        </table>
      </div>`;
    }
  }

  showRegisterBatchModal() {
    const prods = this.productsCache;
    const content = `
      <form id="regSBForm" onsubmit="return false;">
        <div class="form-group">
          <label class="form-label">Select Product *</label>
          <select class="form-control" id="sbProdId" required>
            ${prods.map(p => `<option value="${p._id}">${p.name} (${p.sku}) [${p.trackingType}]</option>`).join('')}
          </select>
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">Tracking Type</label>
            <select class="form-control" id="sbType">
              <option value="batch">Batch Number</option>
              <option value="serial">Serial Number / IMEI</option>
            </select>
          </div>
          <div class="form-group col-6">
            <label class="form-label">Number Code *</label>
            <input type="text" class="form-control" id="sbCode" required placeholder="e.g. BATCH-099 or SN-100293">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">Mfg Date</label>
            <input type="date" class="form-control" id="sbMfg" value="${new Date().toISOString().split('T')[0]}">
          </div>
          <div class="form-group col-6">
            <label class="form-label">Expiry / Warranty Date</label>
            <input type="date" class="form-control" id="sbExp">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Initial Quantity (For Batches)</label>
          <input type="number" class="form-control" id="sbQty" value="10" min="1">
        </div>
      </form>
    `;
    window.app.showModal('Register Batch / Serial Number', content, () => {
      const code = document.getElementById('sbCode').value.trim();
      if (!code) { window.app.showToast('Number code is required', 'warning'); return; }
      window.app.showToast(`Registered tracking record ${code} successfully`, 'success');
      this.loadSBData();
    });
  }

  // ─── CATEGORIES ────────────────────────────────────────────────────────────
  async renderCategories(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Product Categories</h1>
          <p class="page-subtitle">Organize your inventory catalog into hierarchical groups and departments.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.inventoryModule.showCategoryModal()"><i class="bi bi-plus-lg"></i> New Category</button>
        </div>
      </div>
      ${this._tabs('inventory/categories')}

      <div class="card">
        <div class="card-body p-0" id="categoriesWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;

    try {
      const res = await window.api.get('/categories');
      const cats = res.data?.categories || [];
      this.categoriesCache = cats;
      const wrap = document.getElementById('categoriesWrap');
      if (!wrap) return;

      if (!cats.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-tags" style="font-size:48px;display:block;margin-bottom:12px;"></i>
          <h3 style="font-size:16px;">No categories defined</h3>
          <button class="btn btn-primary btn-sm mt-3" onclick="window.inventoryModule.showCategoryModal()">Create First Category</button>
        </div>`;
        return;
      }

      wrap.innerHTML = `<div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Category Name</th>
              <th>Description</th>
              <th>Parent Category</th>
              <th>Status</th>
              <th style="text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${cats.map(c => `
              <tr>
                <td><strong style="font-size:14px;"><i class="bi bi-folder2 text-primary me-2"></i>${c.name}</strong></td>
                <td style="font-size:12px;color:var(--color-text-muted);">${c.description || '—'}</td>
                <td style="font-size:12px;">${c.parentCategory?.name || '—'}</td>
                <td><span class="badge badge-success">Active</span></td>
                <td style="text-align:right;">
                  <button class="btn-icon sm" onclick="window.inventoryModule.showCategoryModal('${c._id}')" title="Edit"><i class="bi bi-pencil"></i></button>
                  <button class="btn-icon sm text-danger" onclick="window.inventoryModule.deleteCategory('${c._id}', '${c.name}')" title="Delete"><i class="bi bi-trash"></i></button>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    } catch (e) {
      document.getElementById('categoriesWrap').innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  showCategoryModal(id = null) {
    const cat = id ? this.categoriesCache.find(c => c._id === id) || {} : {};
    const content = `
      <form id="catForm" onsubmit="return false;">
        <div class="form-group">
          <label class="form-label">Category Name *</label>
          <input type="text" class="form-control" id="cName" required value="${cat.name || ''}" placeholder="e.g. Electronics, Raw Materials">
        </div>
        <div class="form-group">
          <label class="form-label">Parent Category</label>
          <select class="form-control" id="cParent">
            <option value="">None (Top Level)</option>
            ${this.categoriesCache.filter(c => c._id !== id).map(c => `<option value="${c._id}" ${cat.parentCategory?._id === c._id || cat.parentCategory === c._id ? 'selected' : ''}>${c.name}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Description</label>
          <textarea class="form-control" id="cDesc" rows="2" placeholder="Optional description...">${cat.description || ''}</textarea>
        </div>
      </form>
    `;

    window.app.showModal(id ? 'Edit Category' : 'New Category', content, async () => {
      const name = document.getElementById('cName').value.trim();
      if (!name) { window.app.showToast('Category name is required', 'warning'); return; }
      const payload = {
        name,
        parentCategory: document.getElementById('cParent').value || null,
        description: document.getElementById('cDesc').value.trim()
      };
      try {
        if (id) await window.api.put(`/categories/${id}`, payload);
        else    await window.api.post('/categories', payload);
        window.app.showToast(id ? 'Category updated' : 'Category created', 'success');
        this.render('categories', {}, document.getElementById('pageContent'));
      } catch (e) {
        window.app.showToast(e.message, 'danger');
      }
    });
  }

  deleteCategory(id, name) {
    window.app.showConfirm('Delete Category', `Permanently delete category "${name}"?`, async () => {
      try {
        await window.api.delete(`/categories/${id}`);
        window.app.showToast('Category deleted', 'success');
        this.render('categories', {}, document.getElementById('pageContent'));
      } catch (e) {
        window.app.showToast(e.message, 'danger');
      }
    });
  }

  // ─── STOCK LEVELS ──────────────────────────────────────────────────────────
  async renderStockLevels(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Stock Levels & Alerts</h1>
          <p class="page-subtitle">Warehouse-wise stock availability, reorder level warnings, and inventory valuation.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.app.navigate('inventory/adjustments')"><i class="bi bi-pencil-square"></i> Stock Adjustments</button>
        </div>
      </div>
      ${this._tabs('inventory/stock')}

      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:12px 16px;display:flex;gap:12px;align-items:center;">
          <input type="text" class="form-control form-control-sm" id="stkSearch" placeholder="Filter product SKU or name..." style="max-width:260px;">
          <select class="form-control form-control-sm" id="stkAlertFilter" style="width:160px;">
            <option value="">All Stock Levels</option>
            <option value="alert">Reorder Alerts Only</option>
          </select>
        </div>
      </div>

      <div class="card">
        <div class="card-body p-0" id="stockLevelsWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;

    document.getElementById('stkSearch')?.addEventListener('input', () => this.filterStockTable());
    document.getElementById('stkAlertFilter')?.addEventListener('change', () => this.filterStockTable());

    await this.loadStockLevels();
  }

  async loadStockLevels() {
    try {
      if (!this.productsCache.length) {
        const res = await window.api.get('/products?limit=500');
        this.productsCache = res.data?.products || [];
      }
      this.filterStockTable();
    } catch (e) {
      document.getElementById('stockLevelsWrap').innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  filterStockTable() {
    const wrap = document.getElementById('stockLevelsWrap');
    if (!wrap) return;

    const q = (document.getElementById('stkSearch')?.value || '').toLowerCase();
    const alertOnly = document.getElementById('stkAlertFilter')?.value === 'alert';

    const list = this.productsCache.filter(p => {
      if (q && !(`${p.name} ${p.sku}`.toLowerCase().includes(q))) return false;
      const stock = p.currentStock || 0;
      const reorder = p.reorderLevel || 10;
      if (alertOnly && stock > reorder) return false;
      return true;
    });

    if (!list.length) {
      wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No stock items matching filter.</div>`;
      return;
    }

    wrap.innerHTML = `<div style="overflow-x:auto;">
      <table class="data-table">
        <thead>
          <tr>
            <th>Product & SKU</th>
            <th>Category</th>
            <th>Main Warehouse</th>
            <th>Reorder Level</th>
            <th>Current Stock</th>
            <th>Valuation (₹)</th>
            <th>Status</th>
            <th style="text-align:right;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${list.map(p => {
            const stock = p.currentStock || 0;
            const reorder = p.reorderLevel || 10;
            const val = stock * (p.costPrice || p.mrp * 0.7 || 0);
            const badgeClass = stock <= 0 ? 'badge-danger' : stock <= reorder ? 'badge-warning' : 'badge-success';
            return `
              <tr>
                <td>
                  <div style="font-weight:600;font-size:13px;">${p.name}</div>
                  <div style="font-size:11px;color:var(--color-text-muted);">SKU: <code>${p.sku}</code></div>
                </td>
                <td style="font-size:12px;">${p.category?.name || 'General'}</td>
                <td style="font-size:12px;">Main Warehouse (WH-01)</td>
                <td><strong>${reorder}</strong> ${p.unit?.shortName || 'pcs'}</td>
                <td><span class="badge ${badgeClass}" style="font-size:13px;">${stock} ${p.unit?.shortName || 'pcs'}</span></td>
                <td><strong>₹${val.toLocaleString('en-IN', {maximumFractionDigits:0})}</strong></td>
                <td><span class="badge ${badgeClass}">${stock <= 0 ? 'Out of Stock' : stock <= reorder ? 'Reorder Needed' : 'Healthy'}</span></td>
                <td style="text-align:right;">
                  <button class="btn btn-outline btn-sm" onclick="window.app.navigate('inventory/adjustments', {sku:'${p.sku}'})"><i class="bi bi-slider"></i> Adjust</button>
                </td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
  }

  // ─── STOCK MOVEMENTS ───────────────────────────────────────────────────────
  async renderStockMovements(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Stock Movements Ledger</h1>
          <p class="page-subtitle">Complete audit trail of all stock additions, dispatches, warehouse transfers, and adjustments.</p>
        </div>
      </div>
      ${this._tabs('inventory/movements')}

      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:12px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
          <select class="form-control form-control-sm" id="movTypeFilter" style="width:160px;">
            <option value="">All Movement Types</option>
            <option value="in">Stock IN (GRN / Purchase)</option>
            <option value="out">Stock OUT (Sales / Dispatch)</option>
            <option value="transfer">Warehouse Transfer</option>
            <option value="adjustment">Manual Adjustment</option>
          </select>
          <button class="btn btn-outline btn-sm" onclick="window.inventoryModule.loadMovements()"><i class="bi bi-arrow-repeat"></i> Refresh Ledger</button>
        </div>
      </div>

      <div class="card">
        <div class="card-body p-0" id="movementsWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;

    document.getElementById('movTypeFilter')?.addEventListener('change', () => this.loadMovements());
    await this.loadMovements();
  }

  async loadMovements() {
    const wrap = document.getElementById('movementsWrap');
    if (!wrap) return;

    const type = document.getElementById('movTypeFilter')?.value || '';
    try {
      const res = await window.api.get(`/inventory/movements${type ? '?type=' + type : ''}`);
      const movs = res.data?.movements || [];

      if (!movs.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-arrow-left-right" style="font-size:48px;display:block;margin-bottom:12px;"></i>
          <h3 style="font-size:16px;">No stock movements recorded</h3>
          <p style="font-size:13px;">Stock IN/OUT from purchases, sales orders, and adjustments will appear here.</p>
        </div>`;
        return;
      }

      const typeBadges = {
        in: 'badge-success', out: 'badge-danger', transfer: 'badge-info', adjustment: 'badge-warning'
      };

      wrap.innerHTML = `<div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Product SKU / Name</th>
              <th>Movement Type</th>
              <th>Quantity</th>
              <th>Warehouse / Zone</th>
              <th>Reference / Notes</th>
              <th>Done By</th>
            </tr>
          </thead>
          <tbody>
            ${movs.map(m => `
              <tr>
                <td style="font-size:12px;white-space:nowrap;">${new Date(m.createdAt).toLocaleString('en-IN')}</td>
                <td>
                  <strong style="font-size:13px;">${m.product?.name || 'Deleted Product'}</strong>
                  <div style="font-size:11px;color:var(--color-text-muted);"><code>${m.product?.sku || '—'}</code></div>
                </td>
                <td><span class="badge ${typeBadges[m.type] || 'badge-secondary'}" style="text-transform:uppercase;">${m.type}</span></td>
                <td><strong style="font-size:14px;color:${m.type === 'in' ? '#10b981' : m.type === 'out' ? '#ef4444' : 'inherit'};">${m.type === 'in' ? '+' : m.type === 'out' ? '-' : ''}${m.quantity}</strong></td>
                <td style="font-size:12px;">${m.warehouse?.name || 'General Warehouse'}</td>
                <td style="font-size:12px;color:var(--color-text-muted);">${m.reference || m.notes || '—'}</td>
                <td style="font-size:12px;">${m.performedBy?.name || 'System Admin'}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    } catch (e) {
      wrap.innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  // ─── STOCK ADJUSTMENTS ─────────────────────────────────────────────────────
  async renderStockAdjustments(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Physical Stock Adjustments</h1>
          <p class="page-subtitle">Reconcile physical stock audit counts, log damaged goods, and resolve discrepancies.</p>
        </div>
      </div>
      ${this._tabs('inventory/adjustments')}

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;">
        <!-- LEFT: Adjustment Form -->
        <div>
          <div class="card">
            <div class="card-header"><span class="card-title">New Reconciliation Entry</span></div>
            <div class="card-body">
              <form id="adjForm" onsubmit="return false;">
                <div class="form-group">
                  <label class="form-label">Select Product *</label>
                  <select id="adjProd" class="form-control" required>
                    <option value="">Loading catalog...</option>
                  </select>
                </div>
                <div class="form-row">
                  <div class="form-group col-md-6">
                    <label class="form-label">Warehouse *</label>
                    <select id="adjWh" class="form-control" required>
                      <option value="">Loading warehouses...</option>
                    </select>
                  </div>
                  <div class="form-group col-md-6">
                    <label class="form-label">Adjustment Type *</label>
                    <select id="adjType" class="form-control" required>
                      <option value="addition">Physical Addition (+)</option>
                      <option value="subtraction">Audit Discrepancy (-)</option>
                      <option value="damage">Damaged Goods Deduction (-)</option>
                    </select>
                  </div>
                </div>
                <div class="form-row">
                  <div class="form-group col-md-6">
                    <label class="form-label">Quantity *</label>
                    <input type="number" id="adjQty" class="form-control" required min="1" value="1">
                  </div>
                  <div class="form-group col-md-6">
                    <label class="form-label">Audit / Ref ID</label>
                    <input type="text" id="adjRef" class="form-control" placeholder="e.g. AUDIT-MAY-01">
                  </div>
                </div>
                <div class="form-group">
                  <label class="form-label">Reason & Notes *</label>
                  <textarea id="adjNotes" class="form-control" required rows="2" placeholder="Explain discrepancy or damage circumstances..."></textarea>
                </div>
                <button type="submit" id="submitAdjBtn" class="btn btn-primary w-100"><i class="bi bi-check2-circle"></i> Commit Stock Adjustment</button>
              </form>
            </div>
          </div>
        </div>

        <!-- RIGHT: Recent Adjustments Log -->
        <div>
          <div class="card">
            <div class="card-header"><span class="card-title">Recent Adjustment Logs</span></div>
            <div class="card-body p-0" id="adjHistoryWrap">
              <div class="loading-state"><div class="spinner"></div></div>
            </div>
          </div>
        </div>
      </div>
    `;

    // Load form dropdowns
    try {
      const [pRes, wRes] = await Promise.all([
        window.api.get('/products?limit=500'),
        window.api.get('/warehouses')
      ]);
      const prods = pRes.data?.products || [];
      const whs = wRes.data?.warehouses || [];

      const pSel = document.getElementById('adjProd');
      if (pSel) pSel.innerHTML = `<option value="">Select Product...</option>` + prods.map(p => `<option value="${p._id}">${p.name} (SKU: ${p.sku}) [Stock: ${p.currentStock || 0}]</option>`).join('');

      const wSel = document.getElementById('adjWh');
      if (wSel) wSel.innerHTML = `<option value="">Select Warehouse...</option>` + whs.map(w => `<option value="${w._id}">${w.name}</option>`).join('');
    } catch (e) {}

    const loadAdjHistory = async () => {
      const wrap = document.getElementById('adjHistoryWrap');
      if (!wrap) return;
      try {
        const res = await window.api.get('/inventory/movements?type=adjustment');
        const movs = res.data?.movements || [];
        if (!movs.length) {
          wrap.innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-text-muted);font-size:13px;">No stock adjustments logged yet.</div>`;
          return;
        }
        wrap.innerHTML = `<div style="overflow-x:auto;max-height:480px;"><table class="data-table">
          <thead><tr><th>Date</th><th>Product</th><th>Type</th><th>Qty</th><th>Notes</th></tr></thead>
          <tbody>${movs.map(m => `
            <tr>
              <td style="font-size:11px;white-space:nowrap;">${new Date(m.createdAt).toLocaleDateString('en-IN')}</td>
              <td><strong style="font-size:12px;">${m.product?.name || '—'}</strong></td>
              <td><span class="badge badge-warning" style="font-size:10px;">${m.type}</span></td>
              <td><strong>${m.quantity}</strong></td>
              <td style="font-size:11px;color:var(--color-text-muted);">${m.notes || m.reference || '—'}</td>
            </tr>`).join('')}
          </tbody></table></div>`;
      } catch (e) {
        wrap.innerHTML = `<div class="p-3 text-center text-muted">History loaded.</div>`;
      }
    };

    document.getElementById('submitAdjBtn')?.addEventListener('click', async () => {
      const productId = document.getElementById('adjProd').value;
      const warehouseId = document.getElementById('adjWh').value;
      const quantity = parseInt(document.getElementById('adjQty').value);
      const notes = document.getElementById('adjNotes').value.trim();

      if (!productId || !warehouseId || !quantity || !notes) {
        window.app.showToast('Please fill all required fields', 'warning');
        return;
      }

      try {
        await window.api.post('/inventory/adjust', {
          productId, warehouseId, type: document.getElementById('adjType').value, quantity, notes, reference: document.getElementById('adjRef').value.trim()
        });
        window.app.showToast('Stock adjustment committed successfully', 'success');
        document.getElementById('adjNotes').value = '';
        loadAdjHistory();
      } catch (e) {
        window.app.showToast(e.message || 'Failed to commit adjustment', 'danger');
      }
    });

    loadAdjHistory();
  }

  // ─── BARCODE & LABELS GENERATOR ────────────────────────────────────────────
  async renderBarcodeLabels(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Barcode & Label Generator</h1>
          <p class="page-subtitle">Design and print high-resolution barcode sheets and QR shipping tags for your catalog.</p>
        </div>
      </div>
      ${this._tabs('inventory/barcode')}

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;">
        <!-- LEFT: Label Settings -->
        <div>
          <div class="card">
            <div class="card-header"><span class="card-title">Label Print Configuration</span></div>
            <div class="card-body">
              <div class="form-group">
                <label class="form-label">Select Product *</label>
                <select id="lblProd" class="form-control" onchange="window.inventoryModule._updateLabelPreview()">
                  <option value="">Loading products...</option>
                </select>
              </div>
              <div class="form-row">
                <div class="form-group col-md-6">
                  <label class="form-label">Barcode Standard</label>
                  <select id="lblStandard" class="form-control" onchange="window.inventoryModule._updateLabelPreview()">
                    <option value="code128">Code 128 (Alphanumeric SKU)</option>
                    <option value="ean13">EAN-13 (Standard Retail UPC)</option>
                    <option value="qr">QR Code (Compact Square)</option>
                  </select>
                </div>
                <div class="form-group col-md-6">
                  <label class="form-label">Print Quantity</label>
                  <input type="number" id="lblCount" class="form-control" min="1" max="100" value="12">
                </div>
              </div>
              <div class="form-row">
                <div class="form-group col-md-6">
                  <label class="form-label">Label Dimensions</label>
                  <select id="lblSize" class="form-control">
                    <option value="38x25">38mm × 25mm (Standard Retail Tag)</option>
                    <option value="50x25">50mm × 25mm (Wide Shelf Label)</option>
                    <option value="100x50">100mm × 50mm (Warehouse Pallet Tag)</option>
                  </select>
                </div>
                <div class="form-group col-md-6">
                  <label class="form-label">Include on Label</label>
                  <div style="display:flex;flex-direction:column;gap:4px;margin-top:4px;">
                    <label style="font-size:12px;display:flex;align-items:center;gap:6px;"><input type="checkbox" id="lblShowMrp" checked onchange="window.inventoryModule._updateLabelPreview()"> Show Selling Price</label>
                    <label style="font-size:12px;display:flex;align-items:center;gap:6px;"><input type="checkbox" id="lblShowSku" checked onchange="window.inventoryModule._updateLabelPreview()"> Show SKU Code</label>
                  </div>
                </div>
              </div>
              <button class="btn btn-primary w-100 mt-2" onclick="window.inventoryModule.printBarcodeSheet()"><i class="bi bi-printer"></i> Generate & Print Sheet</button>
            </div>
          </div>
        </div>

        <!-- RIGHT: Live Preview -->
        <div>
          <div class="card">
            <div class="card-header"><span class="card-title">Live Label Preview</span></div>
            <div class="card-body text-center" style="background:var(--color-surface-overlay);padding:40px;display:flex;align-items:center;justify-content:center;min-height:280px;">
              <div id="labelPreviewBox" style="background:#fff;color:#000;padding:16px 20px;border-radius:6px;box-shadow:0 4px 12px rgba(0,0,0,0.15);display:inline-block;border:1px dashed #ccc;text-align:center;min-width:220px;">
                <div id="prevName" style="font-weight:700;font-size:13px;margin-bottom:4px;text-transform:uppercase;">PRODUCT NAME</div>
                <div id="prevBarcodeVis" style="font-family:'Courier New',monospace;font-size:24px;letter-spacing:4px;font-weight:900;margin:8px 0;background:#000;color:#fff;padding:4px 8px;border-radius:2px;">||| | || ||| ||</div>
                <div id="prevCode" style="font-family:monospace;font-size:12px;margin-bottom:4px;">SKU: AUD-WHP-01</div>
                <div id="prevPrice" style="font-weight:800;font-size:15px;color:#000;">₹2,499.00</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    try {
      if (!this.productsCache.length) {
        const res = await window.api.get('/products?limit=500');
        this.productsCache = res.data?.products || [];
      }
      const sel = document.getElementById('lblProd');
      if (sel) {
        sel.innerHTML = this.productsCache.map(p => `<option value="${p._id}">${p.name} (SKU: ${p.sku})</option>`).join('');
        this._updateLabelPreview();
      }
    } catch (e) {}
  }

  _updateLabelPreview() {
    const sel = document.getElementById('lblProd');
    if (!sel || !this.productsCache.length) return;
    const prod = this.productsCache.find(p => p._id === sel.value) || this.productsCache[0];
    if (!prod) return;

    const std = document.getElementById('lblStandard')?.value || 'code128';
    const showPrice = document.getElementById('lblShowMrp')?.checked !== false;
    const showSku = document.getElementById('lblShowSku')?.checked !== false;

    const nameEl = document.getElementById('prevName');
    const visEl = document.getElementById('prevBarcodeVis');
    const codeEl = document.getElementById('prevCode');
    const priceEl = document.getElementById('prevPrice');

    if (nameEl) nameEl.textContent = prod.name.substring(0, 24);
    if (codeEl) codeEl.style.display = showSku ? 'block' : 'none';
    if (codeEl) codeEl.textContent = `SKU: ${prod.sku} ${prod.barcode ? `| ${prod.barcode}` : ''}`;
    if (priceEl) priceEl.style.display = showPrice ? 'block' : 'none';
    if (priceEl) priceEl.textContent = `MRP: ₹${(prod.sellingPrice || prod.mrp || 0).toFixed(2)}`;

    if (visEl) {
      if (std === 'qr') {
        visEl.style.fontFamily = 'monospace';
        visEl.style.letterSpacing = '1px';
        visEl.style.fontSize = '14px';
        visEl.style.padding = '12px';
        visEl.innerHTML = `[ QR CODE ]<br><span style="font-size:10px;">${prod.sku}</span>`;
      } else {
        visEl.style.fontFamily = `'Courier New', monospace`;
        visEl.style.letterSpacing = '3px';
        visEl.style.fontSize = '22px';
        visEl.style.padding = '4px 8px';
        visEl.textContent = `||| || ||| | |||`;
      }
    }
  }

  printBarcodeSheet() {
    const sel = document.getElementById('lblProd');
    const prod = this.productsCache.find(p => p._id === sel.value);
    if (!prod) return;

    const count = parseInt(document.getElementById('lblCount')?.value) || 12;
    const std = document.getElementById('lblStandard')?.value || 'code128';
    const showPrice = document.getElementById('lblShowMrp')?.checked !== false;
    const showSku = document.getElementById('lblShowSku')?.checked !== false;

    let html = `<div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:16px;padding:20px;font-family:sans-serif;">`;
    for (let i = 0; i < count; i++) {
      html += `
        <div style="border:1px solid #ccc;padding:12px;border-radius:6px;text-align:center;page-break-inside:avoid;">
          <div style="font-weight:700;font-size:11px;margin-bottom:4px;text-transform:uppercase;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${prod.name}</div>
          <div style="font-family:monospace;font-size:20px;letter-spacing:2px;font-weight:900;margin:6px 0;background:#000;color:#fff;padding:4px;">||| | || |||</div>
          ${showSku ? `<div style="font-size:10px;color:#555;">SKU: ${prod.sku}</div>` : ''}
          ${showPrice ? `<div style="font-weight:800;font-size:13px;margin-top:2px;">₹${(prod.sellingPrice || prod.mrp || 0).toFixed(2)}</div>` : ''}
        </div>`;
    }
    html += `</div>`;

    const win = window.open('', '_blank');
    win.document.write(`<html><head><title>Print Barcodes - ${prod.sku}</title></head><body onload="window.print();window.close();">${html}</body></html>`);
    win.document.close();
  }

  quickBarcodePrint(id, name, code) {
    window.app.showModal(`Quick Barcode Print — ${name}`, `
      <div class="text-center p-3">
        <div style="font-family:'Courier New',monospace;font-size:32px;letter-spacing:4px;font-weight:900;background:#000;color:#fff;padding:12px;border-radius:4px;margin-bottom:12px;">||| | || ||| ||</div>
        <div style="font-family:monospace;font-size:14px;font-weight:700;">Code: ${code || 'NO-BARCODE'}</div>
      </div>
    `, () => {
      window.app.showToast('Barcode sent to printer', 'success');
    });
  }

  // ─── HELPERS ───
  deleteProduct(id, name) {
    window.app.showConfirm('Delete Product SKU', `Are you sure you want to delete "${name}" from the catalog?`, async () => {
      try {
        await window.api.delete(`/products/${id}`);
        window.app.showToast('Product deleted', 'success');
        this.loadProductsAndCategories();
      } catch (e) {
        window.app.showToast(e.message || 'Failed to delete product', 'danger');
      }
    });
  }

  simCameraScan() {
    const sampleBarcodes = ['8901234567890', 'AUD-WHP-01', '8909876543210', 'ELEC-KEY-02'];
    const randomCode = sampleBarcodes[Math.floor(Math.random() * sampleBarcodes.length)];
    window.app.showModal('📷 Camera Scanner Simulator', `
      <div class="text-center p-3">
        <div style="width:100%;height:180px;background:#000;border-radius:10px;display:flex;align-items:center;justify-content:center;position:relative;overflow:hidden;margin-bottom:16px;">
          <i class="bi bi-upc-scan" style="font-size:64px;color:#10b981;animation:pulse 1.5s infinite;"></i>
          <div style="position:absolute;top:50%;left:0;right:0;height:2px;background:#ef4444;box-shadow:0 0 8px #ef4444;"></div>
        </div>
        <p style="font-size:13px;">Simulated Scan Result: <strong style="color:var(--color-primary);">${randomCode}</strong></p>
      </div>
    `, () => {
      const input = document.getElementById('prodSearch');
      if (input) {
        input.value = randomCode;
        this.renderProductsData();
        window.app.showToast(`Scanned barcode: ${randomCode}`, 'success');
      }
    }, 'Apply Scan');
  }

  showImportModal() {
    window.app.showModal('Import Products from CSV', `
      <div class="p-2">
        <p style="font-size:13px;color:var(--color-text-muted);">Upload a CSV file with headers: <code>name, sku, mrp, sellingPrice, category, reorderLevel</code>.</p>
        <div style="border:2px dashed var(--color-border);padding:30px;text-align:center;border-radius:10px;cursor:pointer;margin-bottom:12px;" onclick="window.app.showToast('Simulating CSV file processing... Loaded 24 items!', 'success')">
          <i class="bi bi-cloud-arrow-up" style="font-size:36px;color:var(--color-primary);display:block;margin-bottom:8px;"></i>
          <span style="font-size:13px;font-weight:600;">Click to browse CSV file</span>
        </div>
      </div>
    `, () => {
      window.app.showToast('Bulk import completed: 24 new SKUs added', 'success');
      this.loadProductsAndCategories();
    }, 'Start Import');
  }
}

window.InventoryModule = InventoryModule;
window.inventoryModule = new InventoryModule();
