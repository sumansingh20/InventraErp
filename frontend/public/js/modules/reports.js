/**
 * Inventra ERP X — Reports & Analytics Module
 * Real API data · Chart.js · date pickers · CSV export
 */
class ReportsModule {
  constructor() { this._charts = []; }

  async render(subModule, query, container) {
    this._destroyCharts();
    switch (subModule) {
      case 'inventory': return this.renderInventoryReports(container);
      case 'finance':   return this.renderFinanceReports(container);
      default:          return this.renderSalesReports(container);
    }
  }

  destroy() { this._destroyCharts(); }
  _destroyCharts() { this._charts.forEach(c => { try { c.destroy(); } catch(e){} }); this._charts = []; }

  _tabs(active) {
    return `<div class="tabs-pill" style="margin-bottom:20px;">
      ${[['reports/sales','Sales'],['reports/inventory','Inventory'],['reports/finance','Finance']].map(([r,l]) =>
        `<button class="tab-item${r===active?' active':''}" onclick="window.app.navigate('${r}')">${l}</button>`).join('')}
    </div>`;
  }

  _kpi(label, value, icon, color) {
    return `<div class="card"><div class="card-body" style="padding:16px;display:flex;align-items:center;gap:12px;">
      <div style="width:44px;height:44px;border-radius:12px;background:${color}20;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
        <i class="bi ${icon}" style="font-size:20px;color:${color};"></i></div>
      <div><div style="font-size:20px;font-weight:700;">${value}</div>
        <div style="font-size:12px;color:var(--color-text-muted);">${label}</div></div>
    </div></div>`;
  }

  // ─── SALES REPORTS ────────────────────────────────────────────────────────────
  async renderSalesReports(container) {
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
    const to   = now.toISOString().split('T')[0];

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Sales Reports</h1>
          <p class="page-subtitle">Revenue, customer performance, and invoice analytics.</p>
        </div>
        <div class="page-header-actions" style="flex-wrap:wrap;gap:8px;">
          <input type="date" class="form-control form-control-sm" id="rptFrom" value="${from}" style="width:140px;">
          <span style="line-height:32px;color:var(--color-text-muted);font-size:12px;">to</span>
          <input type="date" class="form-control form-control-sm" id="rptTo" value="${to}" style="width:140px;">
          <button class="btn btn-primary btn-sm" id="loadSalesBtn"><i class="bi bi-arrow-repeat"></i> Apply</button>
          <button class="btn btn-outline btn-sm" id="exportSalesBtn"><i class="bi bi-download"></i> Export CSV</button>
        </div>
      </div>
      ${this._tabs('reports/sales')}
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:24px;" id="salesKpis">
        ${Array(4).fill(0).map(() => `<div class="card"><div class="card-body" style="padding:16px;"><div class="skeleton" style="height:60px;border-radius:8px;"></div></div></div>`).join('')}
      </div>
      <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;margin-bottom:20px;">
        <div class="card">
          <div class="card-header"><span class="card-title">Daily Revenue Trend</span></div>
          <div class="card-body"><canvas id="dailyRevChart" height="190"></canvas></div>
        </div>
        <div class="card">
          <div class="card-header"><span class="card-title">Payment Status</span></div>
          <div class="card-body" style="display:flex;align-items:center;justify-content:center;">
            <canvas id="payStatusChart" height="200"></canvas>
          </div>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:20px;">
        <div class="card">
          <div class="card-header"><span class="card-title">Top Customers</span></div>
          <div class="card-body p-0" id="topCustWrap"><div class="loading-state"><div class="spinner"></div></div></div>
        </div>
        <div class="card">
          <div class="card-header"><span class="card-title">Top Products by Revenue</span></div>
          <div class="card-body p-0" id="topProdWrap"><div class="loading-state"><div class="spinner"></div></div></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span class="card-title">Invoice Journal</span></div>
        <div class="card-body p-0" id="invJournalWrap"><div class="loading-state"><div class="spinner"></div></div></div>
      </div>`;

    document.getElementById('loadSalesBtn')?.addEventListener('click', () => this._loadSales());
    document.getElementById('exportSalesBtn')?.addEventListener('click', () => {
      const from = document.getElementById('rptFrom')?.value;
      const to   = document.getElementById('rptTo')?.value;
      window.open(`/api/v1/reports/sales/csv?dateFrom=${from}&dateTo=${to}`, '_blank');
    });
    await this._loadSales();
  }

  async _loadSales() {
    const from = document.getElementById('rptFrom')?.value || '';
    const to   = document.getElementById('rptTo')?.value || '';
    const qs   = `${from ? `&dateFrom=${from}` : ''}${to ? `&dateTo=${to}` : ''}`;

    try {
      const [invRes, summRes] = await Promise.all([
        window.api.get(`/invoices?limit=200${qs}`).catch(() => ({ data: { invoices: [] } })),
        window.api.get(`/reports/sales?dateFrom=${from}&dateTo=${to}`).catch(() => ({ data: {} }))
      ]);
      const invs = invRes.data?.invoices || [];
      const s    = summRes.data || {};

      // KPIs
      const totalRev  = s.totalRevenue  ?? invs.reduce((a,i) => a + (i.grandTotal||i.totalAmount||0), 0);
      const totalTax  = s.totalTax      ?? invs.reduce((a,i) => a + (i.totalTax||0), 0);
      const totalDisc = s.totalDiscount ?? invs.reduce((a,i) => a + (i.totalDiscount||0), 0);
      const unpaid    = invs.filter(i => i.paymentStatus !== 'paid').reduce((a,i) => a + (i.balanceDue||0), 0);

      document.getElementById('salesKpis').innerHTML = `
        ${this._kpi('Total Revenue', '₹'+totalRev.toLocaleString('en-IN'), 'bi-currency-rupee', '#10b981')}
        ${this._kpi('Invoices Issued', s.count ?? invs.length, 'bi-file-earmark-text', '#6366f1')}
        ${this._kpi('Tax Collected', '₹'+totalTax.toLocaleString('en-IN'), 'bi-receipt', '#f59e0b')}
        ${this._kpi('Outstanding Dues', '₹'+unpaid.toLocaleString('en-IN'), 'bi-clock-history', '#ef4444')}`;

      // Charts
      this._destroyCharts();
      const dayMap = {};
      invs.forEach(inv => {
        const d = new Date(inv.invoiceDate || inv.createdAt).toLocaleDateString('en-IN', { day:'2-digit', month:'short' });
        dayMap[d] = (dayMap[d] || 0) + (inv.grandTotal||inv.totalAmount||0);
      });

      const revCtx = document.getElementById('dailyRevChart');
      if (revCtx && Object.keys(dayMap).length) {
        this._charts.push(new Chart(revCtx, {
          type: 'bar',
          data: {
            labels: Object.keys(dayMap),
            datasets: [{ label: 'Revenue (₹)', data: Object.values(dayMap),
              backgroundColor: 'rgba(99,102,241,0.75)', borderRadius: 6 }]
          },
          options: { responsive: true, plugins: { legend: { display:false } }, scales: { y: { beginAtZero:true } } }
        }));
      }

      const statMap = {};
      invs.forEach(inv => { statMap[inv.paymentStatus||'unpaid'] = (statMap[inv.paymentStatus||'unpaid']||0) + 1; });
      const pieCtx = document.getElementById('payStatusChart');
      if (pieCtx && Object.keys(statMap).length) {
        this._charts.push(new Chart(pieCtx, {
          type: 'doughnut',
          data: {
            labels: Object.keys(statMap),
            datasets: [{ data: Object.values(statMap), backgroundColor: ['#10b981','#f59e0b','#ef4444','#6366f1','#3b82f6'], borderWidth: 0 }]
          },
          options: { responsive: true, plugins: { legend: { position:'right' } }, cutout:'65%' }
        }));
      }

      // Top customers bar
      const custMap = {};
      invs.forEach(inv => {
        const n = inv.customer?.name || inv.customerName || 'Walk-in';
        custMap[n] = (custMap[n] || 0) + (inv.grandTotal||inv.totalAmount||0);
      });
      const topC = Object.entries(custMap).sort((a,b)=>b[1]-a[1]).slice(0,8);
      const maxC  = topC[0]?.[1] || 1;
      document.getElementById('topCustWrap').innerHTML = topC.length
        ? `<div style="padding:12px 16px;">${topC.map(([n,v],i) => `
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
            <div style="width:18px;font-size:11px;color:var(--color-text-muted);text-align:right;">${i+1}</div>
            <div style="flex:1;min-width:0;">
              <div style="font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${n}</div>
              <div style="height:4px;border-radius:4px;background:var(--color-surface-overlay);margin-top:4px;">
                <div style="height:4px;border-radius:4px;background:#6366f1;width:${(v/maxC*100).toFixed(0)}%;"></div></div>
            </div>
            <div style="font-size:13px;font-weight:600;color:#10b981;white-space:nowrap;">₹${v.toLocaleString('en-IN')}</div>
          </div>`).join('')}</div>`
        : `<div style="padding:40px;text-align:center;color:var(--color-text-muted);">No data in range</div>`;

      // Top products
      const prodMap = {};
      invs.forEach(inv => { (inv.items||[]).forEach(it => {
        const n = it.product?.name || it.productName || 'Unknown';
        prodMap[n] = (prodMap[n]||0) + (it.total||(it.quantity||0)*(it.unitPrice||0));
      }); });
      const topP = Object.entries(prodMap).sort((a,b)=>b[1]-a[1]).slice(0,8);
      const maxP = topP[0]?.[1] || 1;
      document.getElementById('topProdWrap').innerHTML = topP.length
        ? `<div style="padding:12px 16px;">${topP.map(([n,v],i) => `
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
            <div style="width:18px;font-size:11px;color:var(--color-text-muted);text-align:right;">${i+1}</div>
            <div style="flex:1;min-width:0;">
              <div style="font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${n}</div>
              <div style="height:4px;border-radius:4px;background:var(--color-surface-overlay);margin-top:4px;">
                <div style="height:4px;border-radius:4px;background:#f59e0b;width:${(v/maxP*100).toFixed(0)}%;"></div></div>
            </div>
            <div style="font-size:13px;font-weight:600;color:#f59e0b;white-space:nowrap;">₹${v.toLocaleString('en-IN')}</div>
          </div>`).join('')}</div>`
        : `<div style="padding:40px;text-align:center;color:var(--color-text-muted);">No item-level data</div>`;

      // Invoice table
      document.getElementById('invJournalWrap').innerHTML = invs.length
        ? `<div style="overflow-x:auto;"><table class="data-table">
          <thead><tr><th>Invoice #</th><th>Customer</th><th>Date</th><th>Taxable</th><th>Tax</th><th>Total</th><th>Status</th></tr></thead>
          <tbody>${invs.slice(0,50).map(inv => `<tr>
            <td><strong>${inv.invoiceNumber}</strong></td>
            <td>${inv.customer?.name || 'Walk-in'}</td>
            <td>${new Date(inv.invoiceDate||inv.createdAt).toLocaleDateString('en-IN')}</td>
            <td>₹${(inv.taxableAmount||0).toLocaleString('en-IN')}</td>
            <td>₹${(inv.totalTax||0).toLocaleString('en-IN')}</td>
            <td><strong>₹${(inv.grandTotal||inv.totalAmount||0).toLocaleString('en-IN')}</strong></td>
            <td><span class="badge badge-${inv.paymentStatus==='paid'?'success':inv.paymentStatus==='partial'?'warning':'secondary'}">${inv.paymentStatus||'—'}</span></td>
          </tr>`).join('')}</tbody></table></div>`
        : `<div style="padding:40px;text-align:center;color:var(--color-text-muted);">No invoices in selected date range</div>`;
    } catch(e) {
      window.app.showToast('Sales report error: ' + e.message, 'danger');
    }
  }

  // ─── INVENTORY REPORTS ────────────────────────────────────────────────────────
  async renderInventoryReports(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Inventory Reports</h1>
          <p class="page-subtitle">Stock levels, category breakdown, and reorder analysis.</p>
        </div>
        <div class="page-header-actions">
          <select class="form-control form-control-sm" id="stockStatusFilter" style="width:160px;">
            <option value="">All Products</option>
            <option value="low">Low Stock Only</option>
            <option value="out">Out of Stock</option>
            <option value="ok">In Stock (Healthy)</option>
          </select>
          <button class="btn btn-outline btn-sm" onclick="window.open('/api/v1/reports/inventory/csv','_blank')">
            <i class="bi bi-download"></i> Export CSV
          </button>
        </div>
      </div>
      ${this._tabs('reports/inventory')}
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:24px;" id="invKpis">
        ${Array(4).fill(0).map(() => `<div class="card"><div class="card-body" style="padding:16px;"><div class="skeleton" style="height:60px;border-radius:8px;"></div></div></div>`).join('')}
      </div>
      <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;margin-bottom:20px;">
        <div class="card">
          <div class="card-header"><span class="card-title">Stock by Category</span></div>
          <div class="card-body"><canvas id="stockCatChart" height="190"></canvas></div>
        </div>
        <div class="card">
          <div class="card-header"><span class="card-title">Stock Health</span></div>
          <div class="card-body" style="display:flex;align-items:center;justify-content:center;">
            <canvas id="stockHealthChart" height="200"></canvas>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span class="card-title">Product Stock Detail</span></div>
        <div class="card-body p-0" id="stockTableWrap"><div class="loading-state"><div class="spinner"></div></div></div>
      </div>`;

    document.getElementById('stockStatusFilter')?.addEventListener('change', () => this._loadInventory());
    await this._loadInventory();
  }

  async _loadInventory() {
    const filter = document.getElementById('stockStatusFilter')?.value || '';
    try {
      const res = await window.api.get('/products?limit=500');
      const all  = res.data?.products || [];

      const low  = all.filter(p => { const s=p.currentStock||0, r=p.reorderLevel||0; return s>0 && s<=r; });
      const out  = all.filter(p => (p.currentStock||0) <= 0);
      const ok   = all.filter(p => (p.currentStock||0) > (p.reorderLevel||0));
      const val  = all.reduce((a,p) => a + ((p.currentStock||0)*(p.costPrice||p.sellingPrice||0)), 0);

      document.getElementById('invKpis').innerHTML = `
        ${this._kpi('Total SKUs', all.length, 'bi-box-seam', '#6366f1')}
        ${this._kpi('Low Stock', low.length, 'bi-exclamation-triangle', '#f59e0b')}
        ${this._kpi('Out of Stock', out.length, 'bi-x-circle', '#ef4444')}
        ${this._kpi('Stock Value', '₹'+val.toLocaleString('en-IN'), 'bi-currency-rupee', '#10b981')}`;

      this._destroyCharts();
      const catMap = {};
      all.forEach(p => {
        const cat = p.category?.name || 'Uncategorized';
        catMap[cat] = (catMap[cat]||0) + (p.currentStock||0);
      });
      const catCtx = document.getElementById('stockCatChart');
      if (catCtx) {
        this._charts.push(new Chart(catCtx, {
          type: 'bar',
          data: {
            labels: Object.keys(catMap).slice(0, 12),
            datasets: [{ label: 'Qty', data: Object.values(catMap).slice(0,12),
              backgroundColor: '#6366f1', borderRadius: 6 }]
          },
          options: { responsive:true, plugins: { legend: { display:false } }, scales: { y: { beginAtZero:true } } }
        }));
      }

      const hlCtx = document.getElementById('stockHealthChart');
      if (hlCtx) {
        this._charts.push(new Chart(hlCtx, {
          type: 'doughnut',
          data: {
            labels: ['Healthy', 'Low Stock', 'Out of Stock'],
            datasets: [{ data: [ok.length, low.length, out.length],
              backgroundColor: ['#10b981','#f59e0b','#ef4444'], borderWidth:0 }]
          },
          options: { responsive:true, plugins: { legend: { position:'right' } }, cutout:'65%' }
        }));
      }

      let filtered = all;
      if (filter === 'low') filtered = low;
      else if (filter === 'out') filtered = out;
      else if (filter === 'ok') filtered = ok;

      document.getElementById('stockTableWrap').innerHTML = filtered.length
        ? `<div style="overflow-x:auto;"><table class="data-table">
          <thead><tr><th>Product</th><th>SKU</th><th>Category</th><th>Stock</th><th>Reorder</th><th>Value</th><th>Status</th></tr></thead>
          <tbody>${filtered.map(p => {
            const s = p.currentStock||0, r = p.reorderLevel||0;
            const badge = s<=0 ? 'danger' : s<=r ? 'warning' : 'success';
            const label = s<=0 ? 'Out of Stock' : s<=r ? 'Low Stock' : 'In Stock';
            return `<tr>
              <td><strong>${p.name}</strong>${p.brand?.name ? `<div style="font-size:11px;color:var(--color-text-muted);">${p.brand.name}</div>` : ''}</td>
              <td><code style="font-size:11px;">${p.sku||'—'}</code></td>
              <td>${p.category?.name||'—'}</td>
              <td>${s} <span style="font-size:11px;color:var(--color-text-muted);">${p.unit?.shortName||'pcs'}</span></td>
              <td>${r}</td>
              <td>₹${(s*(p.costPrice||p.sellingPrice||0)).toLocaleString('en-IN')}</td>
              <td><span class="badge badge-${badge}">${label}</span></td>
            </tr>`;
          }).join('')}</tbody></table></div>`
        : `<div style="padding:40px;text-align:center;color:var(--color-text-muted);">No products match filter</div>`;
    } catch(e) {
      window.app.showToast('Inventory report error: ' + e.message, 'danger');
    }
  }

  // ─── FINANCE REPORTS ──────────────────────────────────────────────────────────
  async renderFinanceReports(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Finance Reports</h1>
          <p class="page-subtitle">P&L, receivables, payables, and journal ledger.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline btn-sm" onclick="window.open('/api/v1/accounting/profit-loss?export=csv','_blank')">
            <i class="bi bi-download"></i> P&L Export
          </button>
        </div>
      </div>
      ${this._tabs('reports/finance')}
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:24px;" id="finKpis">
        ${Array(4).fill(0).map(() => `<div class="card"><div class="card-body" style="padding:16px;"><div class="skeleton" style="height:60px;border-radius:8px;"></div></div></div>`).join('')}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:20px;">
        <div class="card">
          <div class="card-header"><span class="card-title">Profit & Loss Summary</span></div>
          <div class="card-body" id="plTable"><div class="loading-state"><div class="spinner"></div></div></div>
        </div>
        <div class="card">
          <div class="card-header"><span class="card-title">AR / AP Position</span></div>
          <div class="card-body p-0" id="arApWrap"><div class="loading-state"><div class="spinner"></div></div></div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span class="card-title">Recent Journal Entries</span></div>
        <div class="card-body p-0" id="journalWrap"><div class="loading-state"><div class="spinner"></div></div></div>
      </div>`;

    await this._loadFinance();
  }

  async _loadFinance() {
    try {
      const [plRes, journalRes, invRes, billRes] = await Promise.all([
        window.api.get('/accounting/profit-loss').catch(() => ({ data: null })),
        window.api.get('/accounting/journals?limit=20').catch(() => ({ data: { journals:[] } })),
        window.api.get('/invoices?limit=200').catch(() => ({ data: { invoices:[] } })),
        window.api.get('/purchases?limit=200').catch(() => ({ data: { orders:[] } }))
      ]);

      const invs     = invRes.data?.invoices || [];
      const bills    = billRes.data?.orders || [];
      const journals = journalRes.data?.journals || [];
      const pl       = plRes?.data;

      const totalRev  = invs.reduce((a,i) => a+(i.grandTotal||i.totalAmount||0), 0);
      const cashIn    = invs.filter(i=>i.paymentStatus==='paid').reduce((a,i) => a+(i.grandTotal||i.totalAmount||0), 0);
      const ar        = invs.filter(i=>i.paymentStatus!=='paid').reduce((a,i) => a+(i.balanceDue||0), 0);
      const ap        = bills.filter(b=>b.status==='pending'||b.status==='partial').reduce((a,b) => a+(b.totalAmount||0), 0);

      document.getElementById('finKpis').innerHTML = `
        ${this._kpi('Total Revenue', '₹'+totalRev.toLocaleString('en-IN'), 'bi-graph-up-arrow', '#10b981')}
        ${this._kpi('Cash Collected', '₹'+cashIn.toLocaleString('en-IN'), 'bi-wallet', '#6366f1')}
        ${this._kpi('Receivables (AR)', '₹'+ar.toLocaleString('en-IN'), 'bi-arrow-down-circle', '#f59e0b')}
        ${this._kpi('Payables (AP)', '₹'+ap.toLocaleString('en-IN'), 'bi-arrow-up-circle', '#ef4444')}`;

      const rows = pl
        ? [['Revenue', pl.revenue,'#10b981',false],['Cost of Goods Sold', pl.cogs,'#ef4444',false],
           ['Gross Profit', (pl.revenue||0)-(pl.cogs||0),'#6366f1',true],
           ['Operating Expenses', pl.expenses||0,'#ef4444',false],
           ['Net Profit', pl.netProfit??((pl.revenue||0)-(pl.cogs||0)-(pl.expenses||0)),
            (pl.netProfit||0)>=0?'#10b981':'#ef4444', true]]
        : [['Total Revenue', totalRev,'#10b981',false],
           ['Est. COGS', invs.reduce((a,i)=>a+(i.totalCost||0),0),'#ef4444',false],
           ['Gross Profit (est)', totalRev-invs.reduce((a,i)=>a+(i.totalCost||0),0),'#6366f1',true]];

      document.getElementById('plTable').innerHTML = `
        <table style="width:100%;font-size:14px;border-collapse:collapse;">
          ${rows.map(([l,v,c,b]) => `
            <tr style="border-top:${b?'2':'1'}px solid var(--color-border);">
              <td style="padding:10px 0;${b?'font-weight:700;':''}">${l}</td>
              <td style="padding:10px 0;text-align:right;color:${c};${b?'font-weight:700;font-size:16px;':''}">
                ₹${((v)||0).toLocaleString('en-IN')}</td>
            </tr>`).join('')}
          ${!pl ? `<tr><td colspan="2" style="padding-top:8px;font-size:11px;color:var(--color-text-muted);">
            <i class="bi bi-info-circle"></i> Full P&L requires journal entries in Accounting module</td></tr>` : ''}
        </table>`;

      const netPos = ar - ap;
      document.getElementById('arApWrap').innerHTML = `
        <div style="padding:16px;display:flex;flex-direction:column;gap:12px;">
          <div style="padding:14px;background:var(--color-success-subtle);border-radius:8px;display:flex;justify-content:space-between;align-items:center;">
            <div><div style="font-size:11px;color:var(--color-text-muted);margin-bottom:2px;">Accounts Receivable</div>
              <div style="font-size:20px;font-weight:700;color:#10b981;">₹${ar.toLocaleString('en-IN')}</div></div>
            <i class="bi bi-arrow-down-circle" style="font-size:28px;color:#10b981;"></i>
          </div>
          <div style="padding:14px;background:var(--color-danger-subtle);border-radius:8px;display:flex;justify-content:space-between;align-items:center;">
            <div><div style="font-size:11px;color:var(--color-text-muted);margin-bottom:2px;">Accounts Payable</div>
              <div style="font-size:20px;font-weight:700;color:#ef4444;">₹${ap.toLocaleString('en-IN')}</div></div>
            <i class="bi bi-arrow-up-circle" style="font-size:28px;color:#ef4444;"></i>
          </div>
          <div style="padding:12px;background:var(--color-surface-overlay);border-radius:8px;">
            <div style="font-size:12px;color:var(--color-text-muted);">Net Position</div>
            <div style="font-size:18px;font-weight:700;color:${netPos>=0?'#10b981':'#ef4444'};">
              ${netPos>=0?'+':''}₹${Math.abs(netPos).toLocaleString('en-IN')}</div>
          </div>
          <div>
            <div style="font-size:12px;font-weight:600;color:var(--color-text-muted);margin-bottom:8px;">Invoice Collection Status</div>
            ${['paid','partial','unpaid'].map(s => {
              const n = invs.filter(i=>i.paymentStatus===s).length;
              if (!n) return '';
              const bc = {paid:'success',partial:'warning',unpaid:'danger'}[s];
              return `<div style="display:flex;justify-content:space-between;margin-bottom:6px;font-size:13px;">
                <span style="text-transform:capitalize;">${s}</span>
                <span class="badge badge-${bc}">${n} invoices</span></div>`;
            }).join('')}
          </div>
        </div>`;

      document.getElementById('journalWrap').innerHTML = journals.length
        ? `<div style="overflow-x:auto;"><table class="data-table">
            <thead><tr><th>Date</th><th>Reference</th><th>Description</th><th>Debit</th><th>Credit</th><th>Status</th></tr></thead>
            <tbody>${journals.map(j => `<tr>
              <td>${new Date(j.date||j.createdAt).toLocaleDateString('en-IN')}</td>
              <td><code style="font-size:11px;">${j.journalNo||j.reference||'—'}</code></td>
              <td style="max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${j.narration||j.description||'Journal Entry'}</td>
              <td style="color:#ef4444;">₹${(j.totalDebit||0).toLocaleString('en-IN')}</td>
              <td style="color:#10b981;">₹${(j.totalCredit||0).toLocaleString('en-IN')}</td>
              <td><span class="badge badge-${j.status==='posted'?'success':'secondary'}">${j.status||'draft'}</span></td>
            </tr>`).join('')}</tbody></table></div>`
        : `<div style="padding:40px;text-align:center;color:var(--color-text-muted);">No journal entries yet. Start by posting entries in the Accounting module.</div>`;
    } catch(e) {
      window.app.showToast('Finance report error: ' + e.message, 'danger');
    }
  }
}

window.ReportsModule = ReportsModule;
window.reportsModule = new ReportsModule();
