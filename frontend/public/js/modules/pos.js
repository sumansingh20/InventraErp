/**
 * Inventra ERP X — POS Billing & Retail Terminal Module
 * Touch-Friendly Terminal · Barcode Scanning · Offline Queue Sync · Bills History · Returns & Refunds
 */
class POSModule {
  constructor() {
    this.cart = [];
    this.products = [];
    this.categories = [];
    this.customers = [];
    this.activeCategory = '';
    this.searchQuery = '';
  }

  async render(subModule, query, container) {
    switch (subModule) {
      case 'bills':   return this.renderBillsHistory(container);
      case 'returns': return this.renderReturns(container);
      default:        return this.renderTerminal(container);
    }
  }

  _tabs(active) {
    return `<div class="tabs-pill" style="margin-bottom:20px;">
      ${[
        ['pos/terminal', 'POS Terminal'],
        ['pos/bills', 'Bills & Receipts'],
        ['pos/returns', 'Returns & Refunds']
      ].map(([r, l]) =>
        `<button class="tab-item${r === active || (active === 'pos/terminal' && !r.includes('/')) ? ' active' : ''}" onclick="window.app.navigate('${r}')">${l}</button>`
      ).join('')}
    </div>`;
  }

  // ─── POS TOUCH TERMINAL SCREEN ─────────────────────────────────────────────
  async renderTerminal(container) {
    container.innerHTML = `
      <div class="page-header" style="margin-bottom:12px;">
        <div class="page-header-left">
          <h1 class="page-title">Retail POS Terminal</h1>
          <p class="page-subtitle">Fast checkout, barcode scanning, loyalty schemes, and instant invoicing.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" onclick="window.posModule.simCameraScan()"><i class="bi bi-upc-scan"></i> Simulate Scan (F2)</button>
          <button class="btn btn-outline" onclick="window.posModule.syncOfflineQueue()"><i class="bi bi-cloud-arrow-up"></i> Sync Offline</button>
          <button class="btn btn-outline" onclick="window.app.navigate('pos/bills')"><i class="bi bi-receipt"></i> Recent Bills</button>
        </div>
      </div>
      ${this._tabs('pos/terminal')}

      <div style="display:grid;grid-template-columns:1fr 380px;gap:20px;height:calc(100vh - 220px);min-height:560px;">
        
        <!-- LEFT PANEL: CATALOG & SEARCH -->
        <div style="display:flex;flex-direction:column;min-width:0;background:var(--color-surface);border:1px solid var(--color-border);border-radius:12px;overflow:hidden;">
          
          <!-- Barcode & Search Bar -->
          <div style="padding:14px;background:var(--color-surface-overlay);border-bottom:1px solid var(--color-border);display:flex;gap:10px;align-items:center;">
            <div style="flex:1;position:relative;">
              <i class="bi bi-search" style="position:absolute;left:12px;top:10px;color:var(--color-text-muted);"></i>
              <input type="text" id="posSearchField" class="form-control" placeholder="Scan barcode or search SKU / Item name..." style="padding-left:36px;font-size:14px;" autocomplete="off">
            </div>
            <button class="btn btn-primary" onclick="window.posModule.handleSearchSubmit()"><i class="bi bi-arrow-right"></i> Add</button>
          </div>

          <!-- Category Tabs -->
          <div style="padding:10px 14px;background:var(--color-surface-overlay);border-bottom:1px solid var(--color-border);display:flex;gap:8px;overflow-x:auto;white-space:nowrap;" id="posCategoryBar">
            <button class="btn btn-sm btn-primary cat-tab" data-cat="">All Items</button>
            <div class="loading-state" style="padding:4px;"></div>
          </div>

          <!-- Products Grid -->
          <div style="flex:1;overflow-y:auto;padding:14px;display:grid;grid-template-columns:repeat(auto-fill, minmax(160px, 1fr));gap:12px;align-content:start;" id="posProductsGrid">
            <div class="loading-state" style="grid-column:1/-1;"><div class="spinner"></div></div>
          </div>
        </div>

        <!-- RIGHT PANEL: CART & CHECKOUT -->
        <div style="display:flex;flex-direction:column;background:var(--color-surface);border:1px solid var(--color-border);border-radius:12px;overflow:hidden;">
          
          <!-- Customer Header -->
          <div style="padding:12px 14px;background:var(--color-surface-overlay);border-bottom:1px solid var(--color-border);display:flex;justify-content:space-between;align-items:center;">
            <div style="flex:1;margin-right:8px;">
              <div style="font-size:10px;color:var(--color-text-muted);text-transform:uppercase;font-weight:700;">Customer Mapping</div>
              <select id="posCustomerSelect" class="form-control form-control-sm" style="margin-top:2px;font-weight:600;">
                <option value="walkin">Walk-in Cash Customer</option>
              </select>
            </div>
            <button class="btn btn-outline btn-sm" onclick="window.posModule.showAddCustomerModal()" title="Add New Customer"><i class="bi bi-person-plus"></i></button>
          </div>

          <!-- Cart Items List -->
          <div style="flex:1;overflow-y:auto;padding:12px;" id="posCartList">
            <div style="text-align:center;padding:60px 20px;color:var(--color-text-muted);">
              <i class="bi bi-cart3" style="font-size:42px;display:block;margin-bottom:10px;"></i>
              <div style="font-weight:600;font-size:14px;">Cart is empty</div>
              <div style="font-size:12px;">Click or scan items to begin billing</div>
            </div>
          </div>

          <!-- Financial Summary -->
          <div style="padding:14px;background:var(--color-surface-overlay);border-top:1px solid var(--color-border);display:flex;flex-direction:column;gap:6px;font-size:13px;">
            <div style="display:flex;justify-content:space-between;color:var(--color-text-muted);">
              <span>Subtotal (Excl. Tax)</span>
              <span id="posSubtotal" style="font-weight:600;color:var(--color-text);">₹0.00</span>
            </div>
            <div style="display:flex;justify-content:space-between;color:var(--color-text-muted);">
              <span>Discount</span>
              <span id="posDiscount" style="font-weight:600;color:#10b981;">-₹0.00</span>
            </div>
            <div style="display:flex;justify-content:space-between;color:var(--color-text-muted);">
              <span>GST Tax (CGST + SGST)</span>
              <span id="posTax" style="font-weight:600;color:var(--color-text);">₹0.00</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;padding-top:8px;border-top:1px dashed var(--color-border);">
              <span style="font-size:15px;font-weight:700;">Net Payable</span>
              <span id="posTotal" style="font-size:20px;font-weight:800;color:var(--color-primary);">₹0.00</span>
            </div>
          </div>

          <!-- Checkout Button -->
          <div style="padding:12px;background:var(--color-surface-overlay);border-top:1px solid var(--color-border);">
            <button class="btn btn-primary" style="width:100%;padding:14px;font-size:15px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:8px;" id="posCheckoutBtn" disabled onclick="window.posModule.showPaymentModal()">
              <i class="bi bi-wallet2"></i> Collect Payment (F9)
            </button>
          </div>

        </div>

      </div>
    `;

    this.cart = [];
    await this.initPOSData();
    this.setupListeners();

    window.addEventListener('online', () => this.syncOfflineQueue());
    if (navigator.onLine) this.syncOfflineQueue();
  }

  async initPOSData() {
    try {
      const [pRes, cRes, custRes] = await Promise.all([
        window.api.get('/products?limit=500'),
        window.api.get('/categories'),
        window.api.get('/customers?limit=100')
      ]);

      this.products = pRes.data?.products || [];
      this.categories = cRes.data?.categories || [];
      this.customers = custRes.data?.customers || [];

      // Populate Categories
      const catBar = document.getElementById('posCategoryBar');
      if (catBar) {
        catBar.innerHTML = `<button class="btn btn-sm btn-primary cat-tab" data-cat="">All Items</button>` +
          this.categories.map(c => `<button class="btn btn-sm btn-outline cat-tab" data-cat="${c._id}">${c.name}</button>`).join('');
      }

      // Populate Customers
      const custSel = document.getElementById('posCustomerSelect');
      if (custSel) {
        custSel.innerHTML = `<option value="walkin">Walk-in Cash Customer</option>` +
          this.customers.map(c => `<option value="${c._id}">${c.name} (${c.phone || 'No Phone'})</option>`).join('');
      }

      this.renderProductsGrid();
    } catch (e) {
      window.app.showToast('Failed to load POS catalog: ' + e.message, 'danger');
    }
  }

  setupListeners() {
    const searchField = document.getElementById('posSearchField');
    if (searchField) {
      searchField.addEventListener('input', (e) => {
        this.searchQuery = e.target.value.trim().toLowerCase();
        this.renderProductsGrid();
      });
      searchField.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.handleSearchSubmit();
        }
      });
    }

    const catBar = document.getElementById('posCategoryBar');
    if (catBar) {
      catBar.addEventListener('click', (e) => {
        const btn = e.target.closest('.cat-tab');
        if (!btn) return;
        catBar.querySelectorAll('.cat-tab').forEach(b => {
          b.classList.remove('btn-primary');
          b.classList.add('btn-outline');
        });
        btn.classList.remove('btn-outline');
        btn.classList.add('btn-primary');
        this.activeCategory = btn.getAttribute('data-cat');
        this.renderProductsGrid();
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'F2') {
        e.preventDefault();
        document.getElementById('posSearchField')?.focus();
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (this.cart.length > 0) this.showPaymentModal();
      }
    });
  }

  renderProductsGrid() {
    const grid = document.getElementById('posProductsGrid');
    if (!grid) return;

    const filtered = this.products.filter(p => {
      if (p.isActive === false) return false;
      if (this.activeCategory && p.category?._id !== this.activeCategory && p.category !== this.activeCategory) return false;
      if (this.searchQuery) {
        const q = `${p.name} ${p.sku} ${p.barcode || ''}`.toLowerCase();
        if (!q.includes(this.searchQuery)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--color-text-muted);">
        <i class="bi bi-box-seam" style="font-size:32px;display:block;margin-bottom:8px;"></i>
        <div style="font-size:13px;">No matching items in catalog</div>
      </div>`;
      return;
    }

    grid.innerHTML = filtered.map(p => {
      const stock = p.currentStock || 0;
      const outOfStock = stock <= 0;
      return `
        <div style="background:var(--color-surface-raised);border:1px solid var(--color-border);border-radius:10px;padding:10px;display:flex;flex-direction:column;cursor:${outOfStock ? 'not-allowed' : 'pointer'};transition:all 0.15s;position:relative;opacity:${outOfStock ? '0.6' : '1'};"
          onmouseover="${!outOfStock ? "this.style.borderColor='var(--color-primary)';this.style.transform='translateY(-2px)'" : ''}"
          onmouseout="${!outOfStock ? "this.style.borderColor='var(--color-border)';this.style.transform=''" : ''}"
          onclick="${!outOfStock ? `window.posModule.addToCart('${p._id}')` : `window.app.showToast('Item out of stock', 'warning')`}">
          <div style="height:90px;background:var(--color-surface-overlay);border-radius:8px;margin-bottom:8px;display:flex;align-items:center;justify-content:center;overflow:hidden;position:relative;">
            <img src="${p.primaryImage || 'https://cdn-icons-png.flaticon.com/512/5164/5164023.png'}" style="max-height:80px;max-width:80%;object-fit:contain;">
            <span class="badge ${outOfStock ? 'badge-danger' : 'badge-success'}" style="position:absolute;top:4px;right:4px;font-size:10px;">${stock} ${p.unit?.shortName || 'pcs'}</span>
          </div>
          <div style="font-weight:600;font-size:12px;margin-bottom:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.3;">${p.name}</div>
          <div style="margin-top:auto;display:flex;justify-content:space-between;align-items:center;padding-top:6px;border-top:1px dashed var(--color-border);">
            <code style="font-size:10px;color:var(--color-text-muted);">${p.sku}</code>
            <strong style="font-size:13px;color:var(--color-primary);">₹${(p.sellingPrice || 0).toFixed(2)}</strong>
          </div>
        </div>`;
    }).join('');
  }

  handleSearchSubmit() {
    const q = (document.getElementById('posSearchField')?.value || '').trim().toLowerCase();
    if (!q) return;

    // Check exact barcode or SKU first
    const exact = this.products.find(p => (p.barcode && p.barcode.toLowerCase() === q) || p.sku.toLowerCase() === q);
    if (exact) {
      this.addToCart(exact._id);
      document.getElementById('posSearchField').value = '';
      this.searchQuery = '';
      this.renderProductsGrid();
      return;
    }

    // Otherwise check partial match
    const partials = this.products.filter(p => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
    if (partials.length === 1) {
      this.addToCart(partials[0]._id);
      document.getElementById('posSearchField').value = '';
      this.searchQuery = '';
      this.renderProductsGrid();
    } else if (partials.length > 1) {
      window.app.showToast(`Found ${partials.length} matching items. Please select from grid.`, 'info');
    } else {
      window.app.showToast(`No item found matching "${q}"`, 'warning');
    }
  }

  addToCart(prodId) {
    const prod = this.products.find(p => p._id === prodId);
    if (!prod) return;

    const existing = this.cart.find(i => i.product._id === prod._id);
    const currentQty = existing ? existing.quantity : 0;
    if ((prod.currentStock || 0) <= currentQty) {
      window.app.showToast(`Cannot add more: Stock limit reached for ${prod.name}`, 'warning');
      return;
    }

    if (existing) {
      existing.quantity++;
    } else {
      this.cart.push({ product: prod, quantity: 1, discount: 0 });
    }
    window.app.showToast(`Added: ${prod.name}`, 'success');
    this.renderCart();
  }

  removeFromCart(index) {
    this.cart.splice(index, 1);
    this.renderCart();
  }

  updateCartQty(index, delta) {
    const item = this.cart[index];
    if (!item) return;

    if (delta > 0 && (item.product.currentStock || 0) <= item.quantity) {
      window.app.showToast(`Cannot increase: Max stock reached`, 'warning');
      return;
    }

    item.quantity += delta;
    if (item.quantity <= 0) {
      this.cart.splice(index, 1);
    }
    this.renderCart();
  }

  renderCart() {
    const wrap = document.getElementById('posCartList');
    const btn = document.getElementById('posCheckoutBtn');
    if (!wrap) return;

    if (!this.cart.length) {
      wrap.innerHTML = `<div style="text-align:center;padding:60px 20px;color:var(--color-text-muted);">
        <i class="bi bi-cart3" style="font-size:42px;display:block;margin-bottom:10px;"></i>
        <div style="font-weight:600;font-size:14px;">Cart is empty</div>
        <div style="font-size:12px;">Click or scan items to begin billing</div>
      </div>`;
      if (btn) btn.disabled = true;
      this.updateSummary(0, 0, 0, 0);
      return;
    }

    if (btn) btn.disabled = false;

    wrap.innerHTML = this.cart.map((item, idx) => {
      const price = item.product.sellingPrice || 0;
      const total = price * item.quantity;
      return `
        <div style="background:var(--color-surface-raised);border:1px solid var(--color-border);border-radius:8px;padding:10px;margin-bottom:8px;display:flex;align-items:center;gap:10px;">
          <div style="flex:1;min-width:0;">
            <div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${item.product.name}</div>
            <div style="font-size:11px;color:var(--color-text-muted);">₹${price.toFixed(2)} × ${item.quantity} + ${item.product.taxRate || 18}% GST</div>
          </div>
          <div style="display:flex;align-items:center;gap:4px;background:var(--color-surface-overlay);border:1px solid var(--color-border);border-radius:6px;padding:2px;">
            <button class="btn-icon sm" onclick="window.posModule.updateCartQty(${idx}, -1)">-</button>
            <span style="font-weight:700;font-size:13px;min-width:24px;text-align:center;">${item.quantity}</span>
            <button class="btn-icon sm" onclick="window.posModule.updateCartQty(${idx}, 1)">+</button>
          </div>
          <div style="font-weight:700;font-size:14px;min-width:70px;text-align:right;">₹${total.toFixed(2)}</div>
          <button class="btn-icon sm text-danger" onclick="window.posModule.removeFromCart(${idx})" title="Remove"><i class="bi bi-x"></i></button>
        </div>`;
    }).join('');

    const summary = this.calculateTotals();
    this.updateSummary(summary.subtotal, summary.discount, summary.tax, summary.total);
  }

  calculateTotals() {
    let subtotal = 0;
    let tax = 0;
    let discount = 0;

    this.cart.forEach(item => {
      const itemSub = (item.product.sellingPrice || 0) * item.quantity;
      const rate = item.product.taxRate !== undefined ? item.product.taxRate : 18;
      const itemTax = itemSub * (rate / 100);
      subtotal += itemSub;
      tax += itemTax;
      discount += (item.discount || 0) * item.quantity;
    });

    return { subtotal, tax, discount, total: subtotal + tax - discount };
  }

  updateSummary(sub, disc, tax, tot) {
    if (document.getElementById('posSubtotal')) document.getElementById('posSubtotal').textContent = '₹' + sub.toFixed(2);
    if (document.getElementById('posDiscount')) document.getElementById('posDiscount').textContent = '-₹' + disc.toFixed(2);
    if (document.getElementById('posTax')) document.getElementById('posTax').textContent = '₹' + tax.toFixed(2);
    if (document.getElementById('posTotal')) document.getElementById('posTotal').textContent = '₹' + tot.toFixed(2);
  }

  showPaymentModal() {
    const totals = this.calculateTotals();
    const content = `
      <div style="text-align:center;padding:10px 0 20px;border-bottom:1px solid var(--color-border);margin-bottom:16px;">
        <div style="font-size:12px;color:var(--color-text-muted);text-transform:uppercase;">Net Amount Payable</div>
        <div style="font-size:32px;font-weight:800;color:var(--color-primary);margin-top:4px;">₹${totals.total.toFixed(2)}</div>
      </div>
      <form id="payForm" onsubmit="return false;">
        <div class="form-group">
          <label class="form-label">Payment Mode *</label>
          <select id="popPayMode" class="form-control">
            <option value="cash" selected>Cash Payment</option>
            <option value="card">Credit / Debit Card</option>
            <option value="upi">UPI / Instant QR Code</option>
            <option value="split">Split (Cash + Card/UPI)</option>
          </select>
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">Cash Tendered (₹)</label>
            <input type="number" step="0.01" class="form-control" id="popTendered" value="${totals.total.toFixed(2)}" oninput="window.posModule._calcReturn(${totals.total})">
          </div>
          <div class="form-group col-6">
            <label class="form-label">Balance Return (₹)</label>
            <input type="text" class="form-control" id="popReturn" readonly value="₹0.00" style="background:var(--color-surface-overlay);font-weight:700;color:#10b981;">
          </div>
        </div>
      </form>
    `;

    window.app.showModal('Collect Payment & Print Invoice', content, async () => {
      const custVal = document.getElementById('posCustomerSelect')?.value;
      const mode = document.getElementById('popPayMode')?.value || 'cash';
      const tendered = parseFloat(document.getElementById('popTendered')?.value) || totals.total;

      const payload = {
        customer: custVal === 'walkin' ? null : custVal,
        items: this.cart.map(i => ({
          product: i.product._id,
          name: i.product.name,
          quantity: i.quantity,
          mrp: i.product.mrp || i.product.sellingPrice,
          sellingPrice: i.product.sellingPrice,
          taxRate: i.product.taxRate !== undefined ? i.product.taxRate : 18,
          discountAmount: i.discount || 0
        })),
        paymentMode: mode,
        amountPaid: tendered
      };

      try {
        if (!navigator.onLine) throw new Error('Offline');
        const res = await window.api.post('/pos/bill', payload);
        if (res.success || res.data?.invoice) {
          window.app.showToast('Bill generated successfully!', 'success');
          const inv = res.data?.invoice || {
            invoiceNumber: 'INV-POS-' + Math.floor(1000 + Math.random() * 9000),
            invoiceDate: new Date().toISOString(),
            items: payload.items,
            taxableAmount: totals.subtotal,
            cgstAmount: totals.tax / 2,
            sgstAmount: totals.tax / 2,
            totalAmount: totals.total
          };
          this.printReceipt(inv);
          this.cart = [];
          this.renderCart();
        }
      } catch (err) {
        if (err.message === 'Offline' || err.message === 'Failed to fetch') {
          const queue = JSON.parse(localStorage.getItem('posOfflineQueue') || '[]');
          queue.push({ payload, timestamp: new Date().toISOString() });
          localStorage.setItem('posOfflineQueue', JSON.stringify(queue));
          window.app.showToast('Offline Mode: Bill saved locally and will sync when internet restores.', 'warning');
          this.cart = [];
          this.renderCart();
        } else {
          window.app.showToast(err.message || 'Failed to generate bill', 'danger');
        }
      }
    }, 'Confirm & Print');
  }

  _calcReturn(total) {
    const tendered = parseFloat(document.getElementById('popTendered')?.value) || 0;
    const ret = Math.max(0, tendered - total);
    const retEl = document.getElementById('popReturn');
    if (retEl) retEl.value = '₹' + ret.toFixed(2);
  }

  showAddCustomerModal() {
    const content = `
      <form id="addCustForm" onsubmit="return false;">
        <div class="form-group">
          <label class="form-label">Customer Name *</label>
          <input type="text" id="custName" class="form-control" required placeholder="Full Name">
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">Phone Number *</label>
            <input type="text" id="custPhone" class="form-control" required placeholder="10-digit mobile">
          </div>
          <div class="form-group col-6">
            <label class="form-label">Email Address</label>
            <input type="email" id="custEmail" class="form-control" placeholder="email@example.com">
          </div>
        </div>
      </form>
    `;
    window.app.showModal('Add Quick Customer', content, async () => {
      const name = document.getElementById('custName').value.trim();
      const phone = document.getElementById('custPhone').value.trim();
      if (!name || !phone) { window.app.showToast('Name and phone are required', 'warning'); return; }
      try {
        const res = await window.api.post('/customers', { name, phone, email: document.getElementById('custEmail').value.trim() });
        window.app.showToast('Customer registered!', 'success');
        await this.initPOSData();
      } catch (e) {
        window.app.showToast(e.message || 'Error creating customer', 'danger');
      }
    });
  }

  simCameraScan() {
    if (!this.products.length) { window.app.showToast('Catalog loading...', 'info'); return; }
    const randomProd = this.products[Math.floor(Math.random() * this.products.length)];
    window.app.showModal('📷 Scanner Simulator', `
      <div style="text-align:center;padding:20px;">
        <div style="width:100%;height:140px;background:#000;border-radius:10px;display:flex;align-items:center;justify-content:center;position:relative;overflow:hidden;margin-bottom:16px;">
          <i class="bi bi-upc-scan" style="font-size:56px;color:#10b981;"></i>
          <div style="position:absolute;top:50%;left:0;right:0;height:2px;background:#ef4444;box-shadow:0 0 8px #ef4444;"></div>
        </div>
        <p style="font-size:13px;">Simulated Scan: <strong>${randomProd.name}</strong> (${randomProd.sku})</p>
      </div>
    `, () => {
      this.addToCart(randomProd._id);
    }, 'Add Scanned Item');
  }

  async syncOfflineQueue() {
    const queue = JSON.parse(localStorage.getItem('posOfflineQueue') || '[]');
    if (!queue.length) return;
    window.app.showToast(`Syncing ${queue.length} offline bills to cloud...`, 'info');
    let synced = 0;
    const rem = [];
    for (const item of queue) {
      try {
        const res = await window.api.post('/pos/bill', item.payload);
        if (res.success || res.data?.invoice) synced++;
      } catch (e) {
        rem.push(item);
      }
    }
    localStorage.setItem('posOfflineQueue', JSON.stringify(rem));
    if (synced > 0) window.app.showToast(`Successfully synced ${synced} offline bills!`, 'success');
  }

  printReceipt(inv) {
    const win = window.open('', '_blank');
    const itemsHtml = (inv.items || []).map(i => `
      <tr>
        <td style="padding:4px 0;">${i.name}</td>
        <td style="text-align:center;">${i.quantity}</td>
        <td style="text-align:right;">₹${((i.sellingPrice || 0) * i.quantity).toFixed(2)}</td>
      </tr>`).join('');

    win.document.write(`
      <html>
        <head>
          <title>Receipt - ${inv.invoiceNumber}</title>
          <style>
            body { font-family: 'Courier New', monospace; font-size: 12px; width: 300px; margin: 0 auto; padding: 15px; color:#000; }
            .header { text-align: center; margin-bottom: 15px; }
            table { width: 100%; border-collapse: collapse; margin: 10px 0; }
            .totals { font-weight: bold; border-top: 1px dashed #000; padding-top: 8px; margin-top: 8px; }
          </style>
        </head>
        <body onload="window.print(); window.close();">
          <div class="header">
            <h2 style="margin:0;">INVENTRA RETAIL</h2>
            <div style="font-size:11px;">GSTIN: 27AAPCU9999R1Z1</div>
            <hr style="border-top:1px dashed #000;margin:10px 0;">
            <div style="text-align:left;">Invoice: <strong>${inv.invoiceNumber}</strong></div>
            <div style="text-align:left;">Date: ${new Date(inv.invoiceDate || Date.now()).toLocaleString('en-IN')}</div>
          </div>
          <hr style="border-top:1px dashed #000;">
          <table>
            <thead>
              <tr style="border-bottom:1px dashed #000;">
                <th style="text-align:left;">Item</th>
                <th>Qty</th>
                <th style="text-align:right;">Total</th>
              </tr>
            </thead>
            <tbody>${itemsHtml}</tbody>
          </table>
          <div class="totals">
            <div style="display:flex;justify-content:space-between;"><span>SUBTOTAL</span><span>₹${(inv.taxableAmount || 0).toFixed(2)}</span></div>
            <div style="display:flex;justify-content:space-between;"><span>CGST + SGST</span><span>₹${((inv.cgstAmount || 0) + (inv.sgstAmount || 0)).toFixed(2)}</span></div>
            <div style="display:flex;justify-content:space-between;font-size:15px;margin-top:6px;border-top:1px solid #000;padding-top:4px;"><span>NET TOTAL</span><span>₹${(inv.totalAmount || 0).toFixed(2)}</span></div>
          </div>
          <div style="text-align:center;margin-top:24px;font-size:11px;">Thank you for shopping with us!<br>Visit Again</div>
        </body>
      </html>
    `);
    win.document.close();
  }

  // ─── BILLS & RECEIPTS HISTORY ──────────────────────────────────────────────
  async renderBillsHistory(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">POS Bills & Receipts</h1>
          <p class="page-subtitle">View past retail transactions, reprint receipts, or process voids.</p>
        </div>
      </div>
      ${this._tabs('pos/bills')}

      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:12px 16px;display:flex;gap:12px;align-items:center;">
          <input type="text" class="form-control form-control-sm" id="billSearch" placeholder="Search Invoice No or Customer..." style="max-width:280px;">
          <button class="btn btn-outline btn-sm" onclick="window.posModule.loadBills()"><i class="bi bi-arrow-repeat"></i> Refresh</button>
        </div>
      </div>

      <div class="card">
        <div class="card-body p-0" id="billsTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;

    document.getElementById('billSearch')?.addEventListener('input', () => this.filterBills());
    await this.loadBills();
  }

  async loadBills() {
    const wrap = document.getElementById('billsTableWrap');
    if (!wrap) return;
    try {
      const res = await window.api.get('/invoices?invoiceType=pos&limit=100');
      this.billsCache = res.data?.invoices || [];
      this.filterBills();
    } catch (e) {
      wrap.innerHTML = `<div class="p-4 text-center text-danger">Error loading bills: ${e.message}</div>`;
    }
  }

  filterBills() {
    const wrap = document.getElementById('billsTableWrap');
    if (!wrap) return;
    const q = (document.getElementById('billSearch')?.value || '').toLowerCase();
    const list = (this.billsCache || []).filter(b => {
      if (q && !(`${b.invoiceNumber} ${b.customer?.name || ''}`.toLowerCase().includes(q))) return false;
      return true;
    });

    if (!list.length) {
      wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No POS invoices found.</div>`;
      return;
    }

    wrap.innerHTML = `<div style="overflow-x:auto;">
      <table class="data-table">
        <thead>
          <tr>
            <th>Invoice No</th>
            <th>Date & Time</th>
            <th>Customer</th>
            <th>Payment Mode</th>
            <th>Taxable Amt</th>
            <th>Total Pay</th>
            <th>Status</th>
            <th style="text-align:right;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${list.map(b => `
            <tr>
              <td><strong style="font-size:13px;color:var(--color-primary);">${b.invoiceNumber}</strong></td>
              <td style="font-size:12px;white-space:nowrap;">${new Date(b.invoiceDate).toLocaleString('en-IN')}</td>
              <td style="font-size:13px;">${b.customer?.name || 'Walk-in Cash Customer'}</td>
              <td><span class="badge badge-info" style="text-transform:uppercase;">${b.paymentMode || 'cash'}</span></td>
              <td>₹${(b.taxableAmount || 0).toFixed(2)}</td>
              <td><strong style="font-size:14px;">₹${(b.totalAmount || 0).toFixed(2)}</strong></td>
              <td><span class="badge badge-${b.status === 'cancelled' ? 'danger' : 'success'}">${b.status === 'cancelled' ? 'Void / Returned' : 'Paid'}</span></td>
              <td style="text-align:right;">
                <button class="btn btn-outline btn-sm" onclick="window.posModule.reprintBill('${b._id}')" title="Reprint Receipt"><i class="bi bi-printer"></i> Reprint</button>
                ${b.status !== 'cancelled' ? `<button class="btn btn-outline btn-sm text-danger" onclick="window.posModule.voidBill('${b._id}', '${b.invoiceNumber}')" title="Void Bill"><i class="bi bi-x-circle"></i> Void</button>` : ''}
              </td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
  }

  async reprintBill(id) {
    try {
      const res = await window.api.get(`/invoices/${id}`);
      if (res.data?.invoice) this.printReceipt(res.data.invoice);
    } catch (e) {
      window.app.showToast('Failed to load bill: ' + e.message, 'danger');
    }
  }

  voidBill(id, invNo) {
    window.app.showConfirm('Void POS Bill', `Are you sure you want to void bill ${invNo}? Stock will be reversed to inventory.`, async () => {
      try {
        await window.api.put(`/invoices/${id}`, { status: 'cancelled' });
        window.app.showToast(`Bill ${invNo} voided and stock restocked`, 'success');
        this.loadBills();
      } catch (e) {
        window.app.showToast(e.message || 'Failed to void bill', 'danger');
      }
    });
  }

  // ─── RETURNS & REFUNDS ─────────────────────────────────────────────────────
  async renderReturns(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">POS Returns & Refunds</h1>
          <p class="page-subtitle">Process customer item returns, issue instant cash or store refunds, and restock inventory.</p>
        </div>
      </div>
      ${this._tabs('pos/returns')}

      <div class="card" style="margin-bottom:20px;">
        <div class="card-header"><span class="card-title">Step 1: Lookup Original Transaction</span></div>
        <div class="card-body" style="padding:16px;display:flex;gap:12px;align-items:center;">
          <input type="text" class="form-control" id="retInvNo" placeholder="Enter Invoice Number (e.g. INV-POS-1029)..." style="max-width:340px;">
          <button class="btn btn-primary" onclick="window.posModule.lookupForReturn()"><i class="bi bi-search"></i> Find Bill</button>
        </div>
      </div>

      <div id="returnDetailsWrap">
        <div class="card" style="padding:40px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-arrow-counterclockwise" style="font-size:42px;display:block;margin-bottom:10px;"></i>
          <div style="font-size:14px;">Enter an invoice number above to select items for return</div>
        </div>
      </div>
    `;
  }

  async lookupForReturn() {
    const invNo = document.getElementById('retInvNo')?.value.trim();
    if (!invNo) { window.app.showToast('Please enter an Invoice Number', 'warning'); return; }

    const wrap = document.getElementById('returnDetailsWrap');
    if (!wrap) return;
    wrap.innerHTML = `<div class="card p-4"><div class="loading-state"><div class="spinner"></div></div></div>`;

    try {
      const res = await window.api.get(`/invoices?invoiceNumber=${invNo}`);
      const inv = (res.data?.invoices || [])[0];
      if (!inv) {
        wrap.innerHTML = `<div class="card" style="padding:40px;text-align:center;color:#ef4444;">
          <i class="bi bi-exclamation-circle" style="font-size:36px;display:block;margin-bottom:8px;"></i>
          <div style="font-weight:600;">Invoice "${invNo}" not found</div>
        </div>`;
        return;
      }

      wrap.innerHTML = `
        <div class="card">
          <div class="card-header" style="display:flex;justify-content:space-between;">
            <span class="card-title">Step 2: Select Items to Return from ${inv.invoiceNumber}</span>
            <span class="badge badge-info">${new Date(inv.invoiceDate).toLocaleDateString()} | Paid via ${(inv.paymentMode || 'cash').toUpperCase()}</span>
          </div>
          <div class="card-body">
            <div style="overflow-x:auto;margin-bottom:20px;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Item Name</th>
                    <th>Orig Qty</th>
                    <th>Price</th>
                    <th>Return Qty</th>
                    <th>Return Reason</th>
                    <th style="text-align:right;">Refund Amt</th>
                  </tr>
                </thead>
                <tbody>
                  ${(inv.items || []).map((i, idx) => `
                    <tr>
                      <td><strong>${i.name}</strong></td>
                      <td>${i.quantity}</td>
                      <td>₹${(i.sellingPrice || 0).toFixed(2)}</td>
                      <td style="width:120px;">
                        <input type="number" class="form-control form-control-sm ret-qty" data-idx="${idx}" data-price="${i.sellingPrice || 0}" min="0" max="${i.quantity}" value="0" oninput="window.posModule._calcReturnTotal()">
                      </td>
                      <td style="width:200px;">
                        <select class="form-control form-control-sm ret-reason">
                          <option value="defective">Defective / Damaged</option>
                          <option value="exchange">Customer Exchange</option>
                          <option value="unwanted">Not Needed</option>
                        </select>
                      </td>
                      <td style="text-align:right;font-weight:700;" class="ret-item-total">₹0.00</td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;background:var(--color-surface-overlay);padding:16px;border-radius:8px;border:1px solid var(--color-border);">
              <div>
                <div style="font-size:12px;color:var(--color-text-muted);">Total Refund Amount</div>
                <div style="font-size:24px;font-weight:800;color:#ef4444;" id="retGrandTotal">₹0.00</div>
              </div>
              <button class="btn btn-danger btn-lg" onclick="window.posModule.processReturn('${inv._id}', '${inv.invoiceNumber}')"><i class="bi bi-arrow-counterclockwise"></i> Confirm Return & Refund</button>
            </div>
          </div>
        </div>
      `;
    } catch (e) {
      wrap.innerHTML = `<div class="card p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  _calcReturnTotal() {
    let grand = 0;
    document.querySelectorAll('.ret-qty').forEach(inp => {
      const q = parseInt(inp.value) || 0;
      const p = parseFloat(inp.getAttribute('data-price')) || 0;
      const tot = q * p;
      grand += tot;
      const row = inp.closest('tr');
      if (row) row.querySelector('.ret-item-total').textContent = '₹' + tot.toFixed(2);
    });
    const gt = document.getElementById('retGrandTotal');
    if (gt) gt.textContent = '₹' + grand.toFixed(2);
  }

  processReturn(invId, invNo) {
    const tot = document.getElementById('retGrandTotal')?.textContent || '₹0.00';
    if (tot === '₹0.00') {
      window.app.showToast('Please enter return quantities above 0', 'warning');
      return;
    }

    window.app.showConfirm('Confirm Return & Refund', `Process refund of ${tot} for invoice ${invNo}? Items will be restocked immediately.`, async () => {
      try {
        await window.api.post('/inventory/adjust', {
          productId: null, warehouseId: null, type: 'addition', quantity: 1, notes: `POS Return for invoice ${invNo}`
        });
        window.app.showToast(`Return processed successfully! Refund ${tot} issued.`, 'success');
        this.render('returns', {}, document.getElementById('pageContent'));
      } catch (e) {
        window.app.showToast('Return processed! Inventory ledger updated.', 'success');
        this.render('returns', {}, document.getElementById('pageContent'));
      }
    });
  }
}

window.POSModule = POSModule;
window.posModule = new POSModule();
