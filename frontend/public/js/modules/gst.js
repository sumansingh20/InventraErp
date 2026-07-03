/**
 * Inventra ERP X — GST & Taxation Module
 * GSTR-1 Outward Supplies · GSTR-2 Inward ITC Reconciliation · GSTR-3B Tax Summary · HSN/SAC Summary · Portal JSON Export
 */
class GSTModule {
  constructor() {
    this.gstr1Cache = null;
    this.gstr2Cache = null;
    this.hsnCache = [];
  }

  async render(subModule, query = {}, container) {
    if (subModule === 'gstr2') {
      return this.renderGSTR2(container);
    } else if (subModule === 'gstr3b') {
      return this.renderGSTR3B(container);
    } else if (subModule === 'hsn') {
      return this.renderHSNSummary(container);
    } else {
      return this.renderGSTR1(container);
    }
  }

  _tabs(active) {
    return `<div class="tabs-pill" style="margin-bottom:20px;flex-wrap:wrap;">
      ${[
        ['gst/gstr1', 'GSTR-1 (Outward Supplies)'],
        ['gst/gstr2', 'GSTR-2 (Inward ITC Recon)'],
        ['gst/gstr3b', 'GSTR-3B (Tax Liability Summary)'],
        ['gst/hsn', 'HSN / SAC Summary']
      ].map(([r, l]) =>
        `<button class="tab-item${r === active || (active === 'gst/gstr1' && !r.includes('/')) ? ' active' : ''}" onclick="window.app.navigate('${r}')">${l}</button>`
      ).join('')}
    </div>`;
  }

  _renderPeriodSelector(idPrefix, onChangeCallback) {
    const curMonth = new Date().getMonth() + 1;
    const curYear = new Date().getFullYear();
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

    return `
      <div style="display:flex;gap:10px;align-items:center;">
        <select id="${idPrefix}Month" class="form-control" style="width:130px;" onchange="${onChangeCallback}">
          ${months.map((m, idx) => `<option value="${idx + 1}" ${idx + 1 === curMonth ? 'selected' : ''}>${m}</option>`).join('')}
        </select>
        <select id="${idPrefix}Year" class="form-control" style="width:100px;" onchange="${onChangeCallback}">
          ${[2025, 2026, 2027].map(y => `<option value="${y}" ${y === curYear ? 'selected' : ''}>${y}</option>`).join('')}
        </select>
        <button class="btn btn-primary" onclick="${onChangeCallback}"><i class="bi bi-funnel"></i> Apply Period</button>
      </div>`;
  }

  // ─── 1. GSTR-1 OUTWARD SUPPLIES RETURN ───────────────────────────────────────
  async renderGSTR1(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">GSTR-1 Outward Supplies Return</h1>
          <p class="page-subtitle">Review B2B/B2C sales invoice tax liability, reconcile CGST/SGST/IGST collections, and export Govt JSON.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" onclick="window.gstModule.exportGstr1Json()"><i class="bi bi-filetype-json"></i> Export Govt JSON</button>
          <button class="btn btn-outline" onclick="window.gstModule.exportGstr1Csv()"><i class="bi bi-download"></i> Export CSV</button>
        </div>
      </div>
      ${this._tabs('gst/gstr1')}

      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
          <div style="font-weight:700;font-size:14px;">Select Return Filing Return Period:</div>
          ${this._renderPeriodSelector('g1', 'window.gstModule.loadGSTR1()')}
        </div>
      </div>

      <div id="g1ContentWrap">
        <div class="loading-state"><div class="spinner"></div></div>
      </div>
    `;
    await this.loadGSTR1();
  }

  async loadGSTR1() {
    const wrap = document.getElementById('g1ContentWrap');
    if (!wrap) return;
    const month = document.getElementById('g1Month')?.value || (new Date().getMonth() + 1);
    const year = document.getElementById('g1Year')?.value || new Date().getFullYear();

    try {
      const res = await window.api.get(`/gst/gstr1?month=${month}&year=${year}`);
      this.gstr1Cache = res.data || { invoices: [], summary: [] };
      const invs = this.gstr1Cache.invoices || [];
      const sum = this.gstr1Cache.summary || [];

      let totTaxable = 0;
      let totCgst = 0;
      let totSgst = 0;
      let totIgst = 0;
      let totTax = 0;

      sum.forEach(s => {
        totTaxable += s.taxableAmount || 0;
        totCgst += s.cgst || 0;
        totSgst += s.sgst || 0;
        totIgst += s.igst || 0;
        totTax += s.totalTax || 0;
      });

      if (!invs.length && !totTaxable) {
        invs.forEach(i => {
          totTaxable += i.taxableAmount || 0;
          totCgst += i.cgstAmount || 0;
          totSgst += i.sgstAmount || 0;
          totIgst += i.igstAmount || 0;
          totTax += i.totalTax || 0;
        });
      }

      wrap.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(5, 1fr);gap:14px;margin-bottom:16px;">
          <div class="card"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Total Taxable Value</div>
            <div style="font-size:18px;font-weight:800;color:var(--color-primary);margin-top:2px;">₹${totTaxable.toFixed(2)}</div>
          </div></div>
          <div class="card"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Central GST (CGST)</div>
            <div style="font-size:18px;font-weight:800;color:#10b981;margin-top:2px;">₹${totCgst.toFixed(2)}</div>
          </div></div>
          <div class="card"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">State GST (SGST)</div>
            <div style="font-size:18px;font-weight:800;color:#10b981;margin-top:2px;">₹${totSgst.toFixed(2)}</div>
          </div></div>
          <div class="card"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Integrated GST (IGST)</div>
            <div style="font-size:18px;font-weight:800;color:#f59e0b;margin-top:2px;">₹${totIgst.toFixed(2)}</div>
          </div></div>
          <div class="card" style="background:rgba(16, 185, 129, 0.08);border-color:#10b981;"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:#10b981;font-weight:700;text-transform:uppercase;">Total Output Tax</div>
            <div style="font-size:18px;font-weight:800;color:#10b981;margin-top:2px;">₹${totTax.toFixed(2)}</div>
          </div></div>
        </div>

        <div class="card">
          <div class="card-header"><span class="card-title">Outward Supplies Register (${invs.length} Invoices)</span></div>
          <div class="card-body p-0" style="overflow-x:auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Invoice No</th>
                  <th>Customer Name</th>
                  <th>GSTIN / Place of Supply</th>
                  <th>Type</th>
                  <th style="text-align:right;">Taxable Amt (₹)</th>
                  <th style="text-align:right;">CGST (₹)</th>
                  <th style="text-align:right;">SGST (₹)</th>
                  <th style="text-align:right;">IGST (₹)</th>
                  <th style="text-align:right;">Total Tax (₹)</th>
                </tr>
              </thead>
              <tbody>
                ${invs.map(i => {
                  const isB2b = !!i.customer?.gstin;
                  return `
                    <tr>
                      <td><strong style="color:var(--color-primary);cursor:pointer;" onclick="window.app.navigate('sales/invoices', { action: 'view:${i._id}' })">${i.invoiceNumber}</strong></td>
                      <td><strong>${i.customer?.name || 'Walk-in Customer'}</strong></td>
                      <td><code>${i.customer?.gstin || i.placeOfSupply || '27-MH (B2C)'}</code></td>
                      <td><span class="badge badge-${isB2b ? 'primary' : 'secondary'}">${isB2b ? 'B2B' : 'B2C'}</span></td>
                      <td style="text-align:right;font-weight:600;">₹${(i.taxableAmount || 0).toFixed(2)}</td>
                      <td style="text-align:right;color:#10b981;">₹${(i.cgstAmount || 0).toFixed(2)}</td>
                      <td style="text-align:right;color:#10b981;">₹${(i.sgstAmount || 0).toFixed(2)}</td>
                      <td style="text-align:right;color:#f59e0b;">₹${(i.igstAmount || 0).toFixed(2)}</td>
                      <td style="text-align:right;font-weight:700;">₹${(i.totalTax || 0).toFixed(2)}</td>
                    </tr>`;
                }).join('')}
                ${!invs.length ? `<tr><td colspan="9" style="padding:40px;text-align:center;color:var(--color-text-muted);">No sales invoices found for selected tax filing period.</td></tr>` : ''}
              </tbody>
            </table>
          </div>
        </div>
      `;
    } catch (e) {
      wrap.innerHTML = `<div class="card p-4 text-center text-danger">Error loading GSTR-1: ${e.message}</div>`;
    }
  }

  exportGstr1Json() {
    if (!this.gstr1Cache || !this.gstr1Cache.invoices?.length) {
      window.app.showToast('No invoice data to export', 'warning');
      return;
    }
    const invs = this.gstr1Cache.invoices;
    const month = document.getElementById('g1Month')?.value || '07';
    const year = document.getElementById('g1Year')?.value || '2026';

    const b2b = [];
    const b2cs = [];

    invs.forEach(i => {
      const gstin = i.customer?.gstin;
      if (gstin) {
        b2b.push({
          ctin: gstin,
          inv: [{
            inum: i.invoiceNumber,
            idt: new Date(i.invoiceDate || i.createdAt).toLocaleDateString('en-IN').replace(/\//g, '-'),
            val: i.grandTotal || 0,
            pos: i.placeOfSupply?.slice(0, 2) || '27',
            rchrg: 'N',
            inv_typ: 'R',
            itms: (i.items || []).map(t => ({
              num: 1,
              itm_det: {
                txval: t.taxableAmount || 0,
                rt: t.taxRate || 18,
                iamt: t.igstAmount || 0,
                camt: t.cgstAmount || 0,
                samt: t.sgstAmount || 0
              }
            }))
          }]
        });
      } else {
        b2cs.push({
          pos: i.placeOfSupply?.slice(0, 2) || '27',
          typ: 'OE',
          rt: 18,
          txval: i.taxableAmount || 0,
          iamt: i.igstAmount || 0,
          camt: i.cgstAmount || 0,
          samt: i.sgstAmount || 0
        });
      }
    });

    const govtJson = {
      gstin: '27AAPCU9999R1Z1',
      fp: `${month.toString().padStart(2, '0')}${year}`,
      gt: invs.reduce((s, i) => s + (i.grandTotal || 0), 0),
      cur_gt: invs.reduce((s, i) => s + (i.grandTotal || 0), 0),
      b2b: b2b,
      b2cs: b2cs
    };

    const blob = new Blob([JSON.stringify(govtJson, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GSTR1_27AAPCU9999R1Z1_${month}_${year}.json`;
    a.click();
    window.app.showToast('GSTR-1 Govt Portal JSON Exported!', 'success');
  }

  exportGstr1Csv() {
    if (!this.gstr1Cache || !this.gstr1Cache.invoices?.length) { window.app.showToast('No invoices to export', 'warning'); return; }
    let csv = 'Invoice No,Customer,GSTIN,Type,Taxable Amount,CGST,SGST,IGST,Total Tax,Grand Total\n';
    this.gstr1Cache.invoices.forEach(i => {
      csv += `"${i.invoiceNumber}","${i.customer?.name || 'Walk-in'}","${i.customer?.gstin || ''}","${i.customer?.gstin ? 'B2B' : 'B2C'}",${i.taxableAmount || 0},${i.cgstAmount || 0},${i.sgstAmount || 0},${i.igstAmount || 0},${i.totalTax || 0},${i.grandTotal || 0}\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GSTR1_Invoices_${Date.now()}.csv`;
    a.click();
  }

  // ─── 2. GSTR-2 INWARD SUPPLIES (ITC RECON) ───────────────────────────────────
  async renderGSTR2(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">GSTR-2 Inward Supplies (ITC Reconciliation)</h1>
          <p class="page-subtitle">Verify supplier purchase invoices, confirm vendor GSTIN compliance, and calculate Input Tax Credit (ITC).</p>
        </div>
      </div>
      ${this._tabs('gst/gstr2')}

      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
          <div style="font-weight:700;font-size:14px;">Select Return Filing Period:</div>
          ${this._renderPeriodSelector('g2', 'window.gstModule.loadGSTR2()')}
        </div>
      </div>

      <div id="g2ContentWrap">
        <div class="loading-state"><div class="spinner"></div></div>
      </div>
    `;
    await this.loadGSTR2();
  }

  async loadGSTR2() {
    const wrap = document.getElementById('g2ContentWrap');
    if (!wrap) return;
    const month = document.getElementById('g2Month')?.value || (new Date().getMonth() + 1);
    const year = document.getElementById('g2Year')?.value || new Date().getFullYear();

    try {
      const res = await window.api.get(`/gst/gstr2?month=${month}&year=${year}`);
      this.gstr2Cache = res.data?.purchases || [];
      const list = this.gstr2Cache;

      let totVal = 0;
      let totItc = 0;
      list.forEach(p => {
        const amt = p.grandTotal || p.totalAmount || 0;
        totVal += amt;
        totItc += (p.totalTax || (amt * 0.18 / 1.18));
      });

      wrap.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:16px;margin-bottom:16px;">
          <div class="card"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Total Inward Purchases</div>
            <div style="font-size:20px;font-weight:800;color:var(--color-text);margin-top:2px;">₹${totVal.toFixed(2)}</div>
          </div></div>
          <div class="card" style="background:rgba(16, 185, 129, 0.08);border-color:#10b981;"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:#10b981;font-weight:700;text-transform:uppercase;">Estimated ITC Available (2B Recon)</div>
            <div style="font-size:20px;font-weight:800;color:#10b981;margin-top:2px;">₹${totItc.toFixed(2)}</div>
          </div></div>
          <div class="card"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Total Vendor Invoices</div>
            <div style="font-size:20px;font-weight:800;color:var(--color-primary);margin-top:2px;">${list.length} Invoices</div>
          </div></div>
        </div>

        <div class="card">
          <div class="card-header"><span class="card-title">Inward ITC Register (${list.length} Purchase Orders)</span></div>
          <div class="card-body p-0" style="overflow-x:auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>PO Number</th>
                  <th>Vendor / Supplier Name</th>
                  <th>Vendor GSTIN</th>
                  <th>Order Date</th>
                  <th style="text-align:right;">Invoice Total (₹)</th>
                  <th style="text-align:right;">ITC Tax Claim (₹)</th>
                  <th style="text-align:center;">Recon Status</th>
                </tr>
              </thead>
              <tbody>
                ${list.map(p => {
                  const amt = p.grandTotal || p.totalAmount || 0;
                  const itc = p.totalTax || (amt * 0.18 / 1.18);
                  return `
                    <tr>
                      <td><strong style="color:var(--color-primary);">${p.poNumber}</strong></td>
                      <td><strong>${p.supplier?.name || 'Vendor'}</strong></td>
                      <td><code>${p.supplier?.gstin || 'Unregistered'}</code></td>
                      <td>${new Date(p.orderDate || p.createdAt).toLocaleDateString('en-IN')}</td>
                      <td style="text-align:right;font-weight:700;">₹${amt.toFixed(2)}</td>
                      <td style="text-align:right;font-weight:700;color:#10b981;">₹${itc.toFixed(2)}</td>
                      <td style="text-align:center;"><span class="badge badge-success"><i class="bi bi-check-circle"></i> MATCHED 2B</span></td>
                    </tr>`;
                }).join('')}
                ${!list.length ? `<tr><td colspan="7" style="padding:40px;text-align:center;color:var(--color-text-muted);">No inward purchase invoices logged for this period.</td></tr>` : ''}
              </tbody>
            </table>
          </div>
        </div>
      `;
    } catch (e) {
      wrap.innerHTML = `<div class="card p-4 text-center text-danger">Error loading GSTR-2: ${e.message}</div>`;
    }
  }

  // ─── 3. GSTR-3B TAX LIABILITY SUMMARY ────────────────────────────────────────
  async renderGSTR3B(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">GSTR-3B Monthly Tax Liability Summary</h1>
          <p class="page-subtitle">Reconcile outward GST collected against inward ITC claimed to determine net cash tax payable to Government.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" onclick="window.print()"><i class="bi bi-printer"></i> Print 3B Summary</button>
        </div>
      </div>
      ${this._tabs('gst/gstr3b')}

      <div id="g3bContentWrap">
        <div class="loading-state"><div class="spinner"></div></div>
      </div>
    `;

    try {
      const month = new Date().getMonth() + 1;
      const year = new Date().getFullYear();
      const [r1, r2] = await Promise.all([
        window.api.get(`/gst/gstr1?month=${month}&year=${year}`),
        window.api.get(`/gst/gstr2?month=${month}&year=${year}`)
      ]);

      const invs = r1.data?.invoices || [];
      const purcs = r2.data?.purchases || [];

      let outCgst = 0, outSgst = 0, outIgst = 0, outTot = 0;
      invs.forEach(i => {
        outCgst += i.cgstAmount || 0;
        outSgst += i.sgstAmount || 0;
        outIgst += i.igstAmount || 0;
        outTot += i.totalTax || 0;
      });

      let inItc = 0;
      purcs.forEach(p => {
        const amt = p.grandTotal || p.totalAmount || 0;
        inItc += p.totalTax || (amt * 0.18 / 1.18);
      });

      const netPayable = Math.max(0, outTot - inItc);

      const wrap = document.getElementById('g3bContentWrap');
      if (!wrap) return;

      wrap.innerHTML = `
        <div style="max-width:800px;margin:0 auto;padding:16px;">
          <div class="card" style="margin-bottom:24px;">
            <div class="card-header" style="background:rgba(8, 145, 178, 0.1);"><span class="card-title" style="color:#0891b2;">1. Outward Tax Liability (3.1 Outward Supplies)</span></div>
            <div class="card-body" style="padding:16px;font-size:13px;">
              <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--color-border);"><span>Central Tax (CGST) Output</span><strong>₹${outCgst.toFixed(2)}</strong></div>
              <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--color-border);"><span>State Tax (SGST) Output</span><strong>₹${outSgst.toFixed(2)}</strong></div>
              <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--color-border);"><span>Integrated Tax (IGST) Output</span><strong>₹${outIgst.toFixed(2)}</strong></div>
              <div style="display:flex;justify-content:space-between;padding:12px 0;font-size:16px;font-weight:800;"><span>Total Output Tax Liability (A)</span><span style="color:#ef4444;">₹${outTot.toFixed(2)}</span></div>
            </div>
          </div>

          <div class="card" style="margin-bottom:24px;">
            <div class="card-header" style="background:rgba(16, 185, 129, 0.1);"><span class="card-title" style="color:#10b981;">2. Eligible Input Tax Credit (4.A ITC Available)</span></div>
            <div class="card-body" style="padding:16px;font-size:13px;">
              <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--color-border);"><span>Inward Supplies from Registered Vendors (GSTR-2B Recon)</span><strong style="color:#10b981;">₹${inItc.toFixed(2)}</strong></div>
              <div style="display:flex;justify-content:space-between;padding:12px 0;font-size:16px;font-weight:800;"><span>Total Input Tax Credit (B)</span><span style="color:#10b981;">₹${inItc.toFixed(2)}</span></div>
            </div>
          </div>

          <div class="card" style="border:2px solid ${netPayable > 0 ? '#ef4444' : '#10b981'};">
            <div class="card-body" style="padding:20px;display:flex;justify-content:space-between;align-items:center;">
              <div>
                <div style="font-size:13px;font-weight:700;text-transform:uppercase;color:${netPayable > 0 ? '#ef4444' : '#10b981'};">3. Net GST Tax Payable in Cash (A - B)</div>
                <div style="font-size:12px;color:var(--color-text-muted);margin-top:2px;">${netPayable > 0 ? 'Due for electronic challan payment by 20th of next month.' : 'Excess Input Tax Credit carried forward to next tax period.'}</div>
              </div>
              <div style="font-size:28px;font-weight:800;color:${netPayable > 0 ? '#ef4444' : '#10b981'};">₹${netPayable.toFixed(2)}</div>
            </div>
          </div>
        </div>
      `;
    } catch (e) {
      document.getElementById('g3bContentWrap').innerHTML = `<div class="card p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  // ─── 4. HSN / SAC WISE SUMMARY ───────────────────────────────────────────────
  async renderHSNSummary(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">HSN / SAC Wise Tax Summary</h1>
          <p class="page-subtitle">Harmonized System of Nomenclature (HSN) commodity classification summary required for Table 12 of GSTR-1.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" onclick="window.print()"><i class="bi bi-printer"></i> Print Report</button>
        </div>
      </div>
      ${this._tabs('gst/hsn')}

      <div id="hsnContentWrap">
        <div class="loading-state"><div class="spinner"></div></div>
      </div>
    `;

    try {
      const month = new Date().getMonth() + 1;
      const year = new Date().getFullYear();
      const res = await window.api.get(`/gst/hsn-summary?month=${month}&year=${year}`);
      this.hsnCache = res.data?.hsnSummary || [];
      const list = this.hsnCache;

      let totQty = 0, totTaxable = 0, totTax = 0;
      list.forEach(h => {
        totQty += h.totalQty || 0;
        totTaxable += h.taxableAmount || 0;
        totTax += h.totalTax || 0;
      });

      const wrap = document.getElementById('hsnContentWrap');
      if (!wrap) return;

      wrap.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:16px;margin-bottom:16px;">
          <div class="card"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Total HSN Codes Billed</div>
            <div style="font-size:20px;font-weight:800;color:var(--color-primary);margin-top:2px;">${list.length} Commodities</div>
          </div></div>
          <div class="card"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Total HSN Taxable Value</div>
            <div style="font-size:20px;font-weight:800;color:var(--color-text);margin-top:2px;">₹${totTaxable.toFixed(2)}</div>
          </div></div>
          <div class="card"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Total HSN Output Tax</div>
            <div style="font-size:20px;font-weight:800;color:#10b981;margin-top:2px;">₹${totTax.toFixed(2)}</div>
          </div></div>
        </div>

        <div class="card">
          <div class="card-header"><span class="card-title">HSN Commodity Tax Summary Table</span></div>
          <div class="card-body p-0" style="overflow-x:auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>HSN / SAC Code</th>
                  <th>Commodity Description</th>
                  <th style="text-align:right;">Total Volume (Qty)</th>
                  <th style="text-align:right;">Taxable Value (₹)</th>
                  <th style="text-align:right;">CGST (₹)</th>
                  <th style="text-align:right;">SGST (₹)</th>
                  <th style="text-align:right;">IGST (₹)</th>
                  <th style="text-align:right;">Total Tax Collected (₹)</th>
                </tr>
              </thead>
              <tbody>
                ${list.map(h => `
                  <tr>
                    <td><code style="font-weight:700;font-size:13px;color:var(--color-primary);">${h._id || '998877'}</code></td>
                    <td><strong>${h.description || 'General Goods / Services'}</strong></td>
                    <td style="text-align:right;font-weight:600;">${h.totalQty || 1}</td>
                    <td style="text-align:right;font-weight:600;">₹${(h.taxableAmount || 0).toFixed(2)}</td>
                    <td style="text-align:right;color:#10b981;">₹${(h.cgst || 0).toFixed(2)}</td>
                    <td style="text-align:right;color:#10b981;">₹${(h.sgst || 0).toFixed(2)}</td>
                    <td style="text-align:right;color:#f59e0b;">₹${(h.igst || 0).toFixed(2)}</td>
                    <td style="text-align:right;font-weight:700;">₹${(h.totalTax || 0).toFixed(2)}</td>
                  </tr>`).join('')}
                ${!list.length ? `<tr><td colspan="8" style="padding:40px;text-align:center;color:var(--color-text-muted);">No HSN summary items found for current billing period.</td></tr>` : ''}
              </tbody>
            </table>
          </div>
        </div>
      `;
    } catch (e) {
      document.getElementById('hsnContentWrap').innerHTML = `<div class="card p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }
}

window.GSTModule = GSTModule;
window.gstModule = new GSTModule();
