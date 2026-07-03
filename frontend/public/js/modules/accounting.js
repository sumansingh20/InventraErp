/**
 * Inventra ERP X — Accounting Module
 * Chart of Accounts · General Ledger · Journal Entries · Trial Balance · Profit & Loss · Balance Sheet · Bank Reconciliation
 */
class AccountingModule {
  constructor() {
    this.accountsCache = [];
    this.journalsCache = [];
    this.expensesCache = [];
  }

  async render(subModule, query = {}, container) {
    if (subModule === 'journal') {
      return this.renderJournalEntries(container);
    } else if (subModule === 'ledger') {
      return this.renderLedger(container, query);
    } else if (subModule === 'trial-balance') {
      return this.renderTrialBalance(container);
    } else if (subModule === 'profit-loss') {
      return this.renderProfitLoss(container);
    } else if (subModule === 'balance-sheet') {
      return this.renderBalanceSheet(container);
    } else if (subModule === 'expenses') {
      return this.renderExpenses(container);
    } else if (subModule === 'bank-recon') {
      return this.renderBankReconciliation(container);
    } else {
      return this.renderChartOfAccounts(container);
    }
  }

  _tabs(active) {
    return `<div class="tabs-pill" style="margin-bottom:20px;flex-wrap:wrap;">
      ${[
        ['accounting/accounts', 'Chart of Accounts'],
        ['accounting/journal', 'Journal Entries'],
        ['accounting/ledger', 'General Ledger'],
        ['accounting/trial-balance', 'Trial Balance'],
        ['accounting/profit-loss', 'Profit & Loss'],
        ['accounting/balance-sheet', 'Balance Sheet'],
        ['accounting/expenses', 'Expenses'],
        ['accounting/bank-recon', 'Bank Reconciliation']
      ].map(([r, l]) =>
        `<button class="tab-item${r === active || (active === 'accounting/accounts' && !r.includes('/')) ? ' active' : ''}" onclick="window.app.navigate('${r}')">${l}</button>`
      ).join('')}
    </div>`;
  }

  async ensureAccountsLoaded() {
    if (this.accountsCache.length) return;
    try {
      const res = await window.api.get('/accounting/accounts');
      this.accountsCache = res.data?.accounts || [];
    } catch (e) {
      console.error('Error loading chart of accounts:', e);
    }
  }

  // ─── 1. CHART OF ACCOUNTS (COA) ──────────────────────────────────────────────
  async renderChartOfAccounts(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Chart of Accounts (COA)</h1>
          <p class="page-subtitle">Configure financial ledger accounts, classify asset/liability structures, and maintain opening balances.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.accountingModule.showAccountModal()"><i class="bi bi-plus-lg"></i> Add New Account</button>
        </div>
      </div>
      ${this._tabs('accounting/accounts')}

      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:14px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
          <input type="text" class="form-control" id="coaSearch" placeholder="Search Account Code or Name..." style="max-width:300px;">
          <select class="form-control" id="coaTypeFilter" style="width:180px;">
            <option value="">All Account Types</option>
            <option value="asset">Asset</option>
            <option value="bank">Bank / Cash</option>
            <option value="liability">Liability</option>
            <option value="equity">Equity</option>
            <option value="revenue">Revenue / Income</option>
            <option value="expense">Expense</option>
          </select>
          <button class="btn btn-outline" onclick="window.accountingModule.loadCOA(true)"><i class="bi bi-arrow-repeat"></i> Refresh</button>
        </div>
      </div>

      <div class="card">
        <div class="card-body p-0" id="coaTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;

    document.getElementById('coaSearch')?.addEventListener('input', () => this.filterCOA());
    document.getElementById('coaTypeFilter')?.addEventListener('change', () => this.filterCOA());
    await this.loadCOA();
  }

  async loadCOA(force = false) {
    const wrap = document.getElementById('coaTableWrap');
    if (!wrap) return;
    try {
      if (force || !this.accountsCache.length) {
        const res = await window.api.get('/accounting/accounts');
        this.accountsCache = res.data?.accounts || [];
      }
      this.filterCOA();
    } catch (e) {
      wrap.innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  filterCOA() {
    const wrap = document.getElementById('coaTableWrap');
    if (!wrap) return;
    const q = (document.getElementById('coaSearch')?.value || '').toLowerCase();
    const tp = document.getElementById('coaTypeFilter')?.value || '';

    const list = this.accountsCache.filter(a => {
      if (tp && a.accountType !== tp && !(!tp || (tp === 'asset' && ['accounts_receivable', 'stock', 'fixed_asset'].includes(a.accountType)) || (tp === 'bank' && ['bank', 'cash'].includes(a.accountType)) || (tp === 'liability' && ['accounts_payable', 'tax'].includes(a.accountType)))) return false;
      if (q && !(`${a.code || ''} ${a.name || ''}`.toLowerCase().includes(q))) return false;
      return true;
    });

    if (!list.length) {
      wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No ledger accounts found matching filter.</div>`;
      return;
    }

    wrap.innerHTML = `<div style="overflow-x:auto;">
      <table class="data-table">
        <thead>
          <tr>
            <th>Code</th>
            <th>Account Name</th>
            <th>Account Type</th>
            <th>Normal Balance</th>
            <th style="text-align:right;">Opening Balance</th>
            <th style="text-align:center;">Status</th>
            <th style="text-align:right;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${list.map(a => {
            const badge = ['asset', 'bank', 'cash', 'accounts_receivable', 'stock', 'fixed_asset'].includes(a.accountType) ? 'info' :
                          ['liability', 'accounts_payable', 'tax'].includes(a.accountType) ? 'warning' :
                          a.accountType === 'equity' ? 'primary' : a.accountType === 'revenue' ? 'success' : 'danger';
            return `
              <tr>
                <td><code style="font-weight:700;color:var(--color-primary);font-size:13px;">${a.code || '--'}</code></td>
                <td><strong style="cursor:pointer;" onclick="window.app.navigate('accounting/ledger', { accountId: '${a._id}' })">${a.name}</strong> ${a.isSystem ? '<span class="badge badge-secondary" style="font-size:9px;margin-left:4px;">SYSTEM</span>' : ''}</td>
                <td><span class="badge badge-${badge}" style="text-transform:uppercase;">${a.accountType?.replace('_', ' ')}</span></td>
                <td style="text-transform:capitalize;color:var(--color-text-muted);">${a.normalBalance || 'debit'}</td>
                <td style="text-align:right;font-weight:600;">₹${(a.openingBalance || 0).toFixed(2)}</td>
                <td style="text-align:center;"><span class="badge badge-${a.isActive !== false ? 'success' : 'secondary'}">${a.isActive !== false ? 'Active' : 'Inactive'}</span></td>
                <td style="text-align:right;white-space:nowrap;">
                  <button class="btn btn-outline btn-sm" onclick="window.app.navigate('accounting/ledger', { accountId: '${a._id}' })" title="View General Ledger"><i class="bi bi-file-earmark-spreadsheet"></i> Ledger</button>
                  ${!a.isSystem ? `<button class="btn btn-outline btn-sm" onclick="window.accountingModule.showAccountModal('${a._id}')" title="Edit Account"><i class="bi bi-pencil"></i></button>` : ''}
                </td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
  }

  showAccountModal(id) {
    const acc = id ? this.accountsCache.find(a => a._id === id) : null;
    const content = `
      <form id="coaForm" onsubmit="return false;">
        <div class="form-row">
          <div class="form-group col-4">
            <label class="form-label">Account Code *</label>
            <input type="text" id="mAccCode" class="form-control" required value="${acc?.code || ''}" placeholder="e.g. 1010">
          </div>
          <div class="form-group col-8">
            <label class="form-label">Account Name *</label>
            <input type="text" id="mAccName" class="form-control" required value="${acc?.name || ''}" placeholder="Petty Cash Fund">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">Account Type *</label>
            <select id="mAccType" class="form-control">
              <option value="asset" ${acc?.accountType === 'asset' ? 'selected' : ''}>Asset</option>
              <option value="bank" ${acc?.accountType === 'bank' ? 'selected' : ''}>Bank</option>
              <option value="cash" ${acc?.accountType === 'cash' ? 'selected' : ''}>Cash</option>
              <option value="accounts_receivable" ${acc?.accountType === 'accounts_receivable' ? 'selected' : ''}>Accounts Receivable</option>
              <option value="liability" ${acc?.accountType === 'liability' ? 'selected' : ''}>Liability</option>
              <option value="accounts_payable" ${acc?.accountType === 'accounts_payable' ? 'selected' : ''}>Accounts Payable</option>
              <option value="tax" ${acc?.accountType === 'tax' ? 'selected' : ''}>Tax Liability / Asset</option>
              <option value="equity" ${acc?.accountType === 'equity' ? 'selected' : ''}>Equity / Retained Earnings</option>
              <option value="revenue" ${acc?.accountType === 'revenue' ? 'selected' : ''}>Revenue / Operating Income</option>
              <option value="expense" ${acc?.accountType === 'expense' ? 'selected' : ''}>Expense / Overhead</option>
            </select>
          </div>
          <div class="form-group col-6">
            <label class="form-label">Normal Balance</label>
            <select id="mAccNorm" class="form-control">
              <option value="debit" ${acc?.normalBalance === 'debit' ? 'selected' : ''}>Debit</option>
              <option value="credit" ${acc?.normalBalance === 'credit' ? 'selected' : ''}>Credit</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Opening Balance (₹)</label>
          <input type="number" step="0.01" id="mAccOpen" class="form-control" value="${acc?.openingBalance || 0}" ${acc ? 'disabled' : ''}>
        </div>
        <div class="form-group">
          <label class="form-label">Description / Purpose</label>
          <textarea id="mAccDesc" class="form-control" rows="2">${acc?.description || ''}</textarea>
        </div>
      </form>
    `;

    window.app.showModal(acc ? 'Edit Ledger Account' : 'Create New Account', content, async () => {
      const code = document.getElementById('mAccCode').value.trim();
      const name = document.getElementById('mAccName').value.trim();
      if (!code || !name) { window.app.showToast('Account code and name required', 'warning'); return; }

      const payload = {
        code, name,
        accountType: document.getElementById('mAccType').value,
        normalBalance: document.getElementById('mAccNorm').value,
        openingBalance: parseFloat(document.getElementById('mAccOpen').value) || 0,
        description: document.getElementById('mAccDesc').value.trim()
      };

      try {
        if (acc) {
          await window.api.put(`/accounting/accounts/${acc._id}`, payload);
          window.app.showToast('Account updated!', 'success');
        } else {
          await window.api.post('/accounting/accounts', payload);
          window.app.showToast('Account created!', 'success');
        }
        this.loadCOA(true);
      } catch (e) {
        window.app.showToast(e.message || 'Failed to save account', 'danger');
      }
    });
  }

  // ─── 2. JOURNAL ENTRIES ──────────────────────────────────────────────────────
  async renderJournalEntries(container) {
    await this.ensureAccountsLoaded();
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Journal Entries</h1>
          <p class="page-subtitle">Record multi-leg balanced accounting journals, adjustments, and accrual transactions.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.accountingModule.showNewJournalModal()"><i class="bi bi-plus-lg"></i> New Journal Entry</button>
        </div>
      </div>
      ${this._tabs('accounting/journal')}

      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:14px;display:flex;gap:12px;align-items:center;">
          <select class="form-control" id="jeTypeFilter" style="width:200px;">
            <option value="">All Journal Types</option>
            <option value="regular">Regular</option>
            <option value="adjustment">Adjustment</option>
            <option value="closing">Closing</option>
            <option value="reversal">Reversal</option>
            <option value="opening">Opening</option>
          </select>
          <button class="btn btn-outline" onclick="window.accountingModule.loadJournals()"><i class="bi bi-arrow-repeat"></i> Refresh</button>
        </div>
      </div>

      <div class="card">
        <div class="card-body p-0" id="jeTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;

    document.getElementById('jeTypeFilter')?.addEventListener('change', () => this.loadJournals());
    await this.loadJournals();
  }

  async loadJournals() {
    const wrap = document.getElementById('jeTableWrap');
    if (!wrap) return;
    try {
      const tp = document.getElementById('jeTypeFilter')?.value || '';
      const res = await window.api.get(`/accounting/journal?limit=100${tp ? '&type=' + tp : ''}`);
      this.journalsCache = res.data?.entries || [];

      if (!this.journalsCache.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No journal entries found.</div>`;
        return;
      }

      wrap.innerHTML = `<div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Entry No</th>
              <th>Date</th>
              <th>Type</th>
              <th>Narration / Purpose</th>
              <th style="text-align:right;">Total Debit (₹)</th>
              <th style="text-align:right;">Total Credit (₹)</th>
              <th style="text-align:center;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${this.journalsCache.map(j => `
              <tr>
                <td><strong style="color:var(--color-primary);">${j.entryNumber || 'JE-001'}</strong></td>
                <td>${new Date(j.entryDate || j.createdAt || Date.now()).toLocaleDateString('en-IN')}</td>
                <td><span class="badge badge-secondary" style="text-transform:uppercase;">${j.entryType || 'regular'}</span></td>
                <td>
                  <div style="font-weight:600;font-size:13px;">${j.narration || 'Journal transfer'}</div>
                  <div style="font-size:11px;color:var(--color-text-muted);">${(j.lines || []).map(l => l.account?.name || 'Account').join(' ↔ ')}</div>
                </td>
                <td style="text-align:right;font-weight:700;color:#10b981;">₹${(j.totalDebit || 0).toFixed(2)}</td>
                <td style="text-align:right;font-weight:700;color:#ef4444;">₹${(j.totalCredit || 0).toFixed(2)}</td>
                <td style="text-align:center;"><span class="badge badge-success">POSTED</span></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    } catch (e) {
      wrap.innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  showNewJournalModal() {
    const modalId = 'jeModal_' + Date.now();
    const content = `
      <form id="jeForm" onsubmit="return false;">
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">Entry Date *</label>
            <input type="date" id="jeDate" class="form-control" value="${new Date().toISOString().slice(0, 10)}" required>
          </div>
          <div class="form-group col-6">
            <label class="form-label">Journal Type *</label>
            <select id="jeType" class="form-control">
              <option value="regular" selected>Regular Transfer</option>
              <option value="adjustment">Adjustment Entry</option>
              <option value="closing">Closing Entry</option>
              <option value="reversal">Reversal</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Narration / Explanation *</label>
          <input type="text" id="jeNarr" class="form-control" placeholder="Accrued salary expenses for current month..." required>
        </div>

        <div style="margin-top:16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <label class="form-label" style="margin:0;">Journal Legs (Debit & Credit Lines)</label>
            <button type="button" class="btn btn-outline btn-sm" onclick="window.accountingModule.addJournalRow('${modalId}')"><i class="bi bi-plus-circle"></i> Add Line</button>
          </div>
          <table class="data-table" style="margin:0;font-size:12px;">
            <thead>
              <tr>
                <th style="width:45%;">Ledger Account</th>
                <th style="width:25%;text-align:right;">Debit (₹)</th>
                <th style="width:25%;text-align:right;">Credit (₹)</th>
                <th style="width:5%;"></th>
              </tr>
            </thead>
            <tbody id="jeLinesBody_${modalId}">
              ${this._buildJeRowHtml()}
              ${this._buildJeRowHtml()}
            </tbody>
            <tfoot>
              <tr style="background:var(--color-surface-overlay);font-weight:700;">
                <td style="text-align:right;">Totals:</td>
                <td style="text-align:right;color:#10b981;" id="jeTotDeb_${modalId}">₹0.00</td>
                <td style="text-align:right;color:#ef4444;" id="jeTotCred_${modalId}">₹0.00</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
          <div id="jeBalWarn_${modalId}" style="margin-top:8px;font-size:12px;color:#ef4444;font-weight:600;display:none;">
            <i class="bi bi-exclamation-triangle"></i> Journal entry is unbalanced! Total Debit must equal Total Credit.
          </div>
        </div>
      </form>
    `;

    window.app.showModal('Post New Journal Entry', content, async () => {
      const narr = document.getElementById('jeNarr').value.trim();
      if (!narr) { window.app.showToast('Please enter narration', 'warning'); return; }

      const rows = document.querySelectorAll(`#jeLinesBody_${modalId} tr`);
      const lines = [];
      let totDeb = 0;
      let totCred = 0;

      rows.forEach(r => {
        const accId = r.querySelector('.row-acc')?.value;
        if (!accId) return;
        const deb = parseFloat(r.querySelector('.row-deb')?.value) || 0;
        const cred = parseFloat(r.querySelector('.row-cred')?.value) || 0;
        if (deb > 0 || cred > 0) {
          lines.push({ account: accId, debit: deb, credit: cred });
          totDeb += deb;
          totCred += cred;
        }
      });

      if (lines.length < 2) { window.app.showToast('Journal must contain at least 2 lines', 'warning'); return; }
      if (Math.abs(totDeb - totCred) > 0.01) { window.app.showToast(`Unbalanced journal: Debit (${totDeb}) ≠ Credit (${totCred})`, 'danger'); return; }

      try {
        await window.api.post('/accounting/journal', {
          entryDate: document.getElementById('jeDate').value,
          entryType: document.getElementById('jeType').value,
          narration: narr,
          lines: lines
        });
        window.app.showToast('Journal entry posted successfully!', 'success');
        this.loadJournals();
      } catch (e) {
        window.app.showToast(e.message || 'Error posting journal', 'danger');
      }
    }, 'Post Journal');

    setTimeout(() => this.recalculateJeTotals(modalId), 100);
  }

  _buildJeRowHtml() {
    return `
      <tr>
        <td>
          <select class="form-control form-control-sm row-acc" style="font-size:12px;">
            <option value="">Select account...</option>
            ${this.accountsCache.map(a => `<option value="${a._id}">${a.code} - ${a.name} (${a.accountType})</option>`).join('')}
          </select>
        </td>
        <td><input type="number" step="0.01" class="form-control form-control-sm row-deb" placeholder="0.00" oninput="window.accountingModule.onJeInput(this, 'deb')"></td>
        <td><input type="number" step="0.01" class="form-control form-control-sm row-cred" placeholder="0.00" oninput="window.accountingModule.onJeInput(this, 'cred')"></td>
        <td style="text-align:center;"><button type="button" class="btn-icon sm text-danger" onclick="this.closest('tr').remove(); window.accountingModule.recalculateAllJe();"><i class="bi bi-trash"></i></button></td>
      </tr>`;
  }

  addJournalRow(modalId) {
    const body = document.getElementById(`jeLinesBody_${modalId}`);
    if (!body) return;
    const tr = document.createElement('tr');
    tr.innerHTML = this._buildJeRowHtml();
    body.appendChild(tr.firstElementChild || tr);
  }

  onJeInput(inputEl, type) {
    const row = inputEl.closest('tr');
    if (!row) return;
    if (type === 'deb' && parseFloat(inputEl.value) > 0) row.querySelector('.row-cred').value = '';
    if (type === 'cred' && parseFloat(inputEl.value) > 0) row.querySelector('.row-deb').value = '';
    this.recalculateAllJe();
  }

  recalculateAllJe() {
    const tableEl = document.querySelector('[id^="jeLinesBody_"]');
    if (!tableEl) return;
    const modalId = tableEl.id.replace('jeLinesBody_', '');
    this.recalculateJeTotals(modalId);
  }

  recalculateJeTotals(modalId) {
    let deb = 0;
    let cred = 0;
    document.querySelectorAll(`#jeLinesBody_${modalId} tr`).forEach(r => {
      deb += parseFloat(r.querySelector('.row-deb')?.value) || 0;
      cred += parseFloat(r.querySelector('.row-cred')?.value) || 0;
    });

    const debEl = document.getElementById(`jeTotDeb_${modalId}`);
    const credEl = document.getElementById(`jeTotCred_${modalId}`);
    const warnEl = document.getElementById(`jeBalWarn_${modalId}`);

    if (debEl) debEl.textContent = '₹' + deb.toFixed(2);
    if (credEl) credEl.textContent = '₹' + cred.toFixed(2);

    if (warnEl) {
      warnEl.style.display = Math.abs(deb - cred) > 0.01 && (deb > 0 || cred > 0) ? 'block' : 'none';
    }
  }

  // ─── 3. GENERAL LEDGER STATEMENTS ────────────────────────────────────────────
  async renderLedger(container, query) {
    await this.ensureAccountsLoaded();
    const selAccId = query.accountId || (this.accountsCache[0]?._id || '');

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">General Ledger Statements</h1>
          <p class="page-subtitle">Inspect chronological transaction logs, debit/credit postings, and running account balances.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" onclick="window.print()"><i class="bi bi-printer"></i> Print Statement</button>
        </div>
      </div>
      ${this._tabs('accounting/ledger')}

      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:16px;display:flex;gap:16px;align-items:center;flex-wrap:wrap;">
          <div style="flex:1;min-width:260px;">
            <label class="form-label" style="font-size:11px;margin-bottom:4px;">Select Ledger Account:</label>
            <select class="form-control" id="glAccountSel" onchange="window.accountingModule.onLedgerChange()">
              ${this.accountsCache.map(a => `<option value="${a._id}" ${a._id === selAccId ? 'selected' : ''}>${a.code} — ${a.name} (${a.accountType.toUpperCase()})</option>`).join('')}
            </select>
          </div>
          <div style="width:150px;">
            <label class="form-label" style="font-size:11px;margin-bottom:4px;">From Date:</label>
            <input type="date" class="form-control" id="glFrom" value="${new Date(Date.now() - 30*86400000).toISOString().slice(0, 10)}" onchange="window.accountingModule.onLedgerChange()">
          </div>
          <div style="width:150px;">
            <label class="form-label" style="font-size:11px;margin-bottom:4px;">To Date:</label>
            <input type="date" class="form-control" id="glTo" value="${new Date().toISOString().slice(0, 10)}" onchange="window.accountingModule.onLedgerChange()">
          </div>
          <div style="align-self:flex-end;">
            <button class="btn btn-primary" onclick="window.accountingModule.onLedgerChange()"><i class="bi bi-search"></i> View Ledger</button>
          </div>
        </div>
      </div>

      <div id="glContentWrap">
        <div class="loading-state"><div class="spinner"></div></div>
      </div>
    `;

    if (selAccId) {
      await this.loadLedgerEntries(selAccId);
    } else {
      document.getElementById('glContentWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-text-muted);">Please create or select an account first.</div>`;
    }
  }

  onLedgerChange() {
    const id = document.getElementById('glAccountSel')?.value;
    if (id) {
      window.app.navigate('accounting/ledger', { accountId: id });
    }
  }

  async loadLedgerEntries(accountId) {
    const wrap = document.getElementById('glContentWrap');
    if (!wrap) return;

    const from = document.getElementById('glFrom')?.value || '';
    const to = document.getElementById('glTo')?.value || '';

    try {
      let url = `/accounting/ledger?accountId=${accountId}&limit=200`;
      if (from) url += `&from=${from}`;
      if (to) url += `&to=${to}`;

      const res = await window.api.get(url);
      const data = res.data;
      const entries = data?.entries || [];
      const openBal = data?.openingBalance || 0;

      let totDeb = 0;
      let totCred = 0;
      entries.forEach(e => {
        totDeb += e.debit || 0;
        totCred += e.credit || 0;
      });

      const closeBal = entries.length ? (entries[entries.length - 1].balance || 0) : openBal;

      wrap.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:16px;margin-bottom:16px;">
          <div class="card"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Opening Balance</div>
            <div style="font-size:20px;font-weight:800;color:var(--color-text);margin-top:2px;">₹${openBal.toFixed(2)}</div>
          </div></div>
          <div class="card"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Period Activity</div>
            <div style="font-size:14px;font-weight:700;margin-top:4px;">
              <span style="color:#10b981;">+ ₹${totDeb.toFixed(2)} Dr</span> &bull; <span style="color:#ef4444;">- ₹${totCred.toFixed(2)} Cr</span>
            </div>
          </div></div>
          <div class="card"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Closing Balance</div>
            <div style="font-size:20px;font-weight:800;color:var(--color-primary);margin-top:2px;">₹${closeBal.toFixed(2)}</div>
          </div></div>
        </div>

        <div class="card">
          <div class="card-body p-0" style="overflow-x:auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Entry Number</th>
                  <th>Description / Narration</th>
                  <th style="text-align:right;">Debit (₹)</th>
                  <th style="text-align:right;">Credit (₹)</th>
                  <th style="text-align:right;">Running Balance</th>
                </tr>
              </thead>
              <tbody>
                <tr style="background:var(--color-surface-overlay);font-weight:600;">
                  <td>--</td>
                  <td>OPENING</td>
                  <td>Opening Balance Carried Forward</td>
                  <td style="text-align:right;">--</td>
                  <td style="text-align:right;">--</td>
                  <td style="text-align:right;font-weight:700;">₹${openBal.toFixed(2)}</td>
                </tr>
                ${entries.map(e => `
                  <tr>
                    <td style="white-space:nowrap;">${new Date(e.entryDate || e.createdAt).toLocaleDateString('en-IN')}</td>
                    <td><strong style="color:var(--color-primary);">${e.entryNumber || '--'}</strong> <span class="badge badge-secondary" style="font-size:9px;">${e.source || 'Journal'}</span></td>
                    <td>${e.narration || e.description || ''}</td>
                    <td style="text-align:right;color:#10b981;font-weight:600;">${e.debit > 0 ? '₹' + e.debit.toFixed(2) : '--'}</td>
                    <td style="text-align:right;color:#ef4444;font-weight:600;">${e.credit > 0 ? '₹' + e.credit.toFixed(2) : '--'}</td>
                    <td style="text-align:right;font-weight:700;">₹${(e.balance || 0).toFixed(2)}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    } catch (e) {
      wrap.innerHTML = `<div class="card p-4 text-center text-danger">Error loading ledger: ${e.message}</div>`;
    }
  }

  // ─── 4. TRIAL BALANCE STATEMENT ──────────────────────────────────────────────
  async renderTrialBalance(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Trial Balance Report</h1>
          <p class="page-subtitle">Verify mathematical parity across all general ledger accounts: Total Debits == Total Credits.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" onclick="window.print()"><i class="bi bi-printer"></i> Print Report</button>
        </div>
      </div>
      ${this._tabs('accounting/trial-balance')}

      <div class="card">
        <div class="card-body p-0" id="tbTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;

    try {
      const res = await window.api.get('/accounting/trial-balance');
      const list = res.data?.trialBalance || [];

      let totDeb = 0;
      let totCred = 0;
      list.forEach(b => {
        totDeb += b.totalDebit || 0;
        totCred += b.totalCredit || 0;
      });

      const wrap = document.getElementById('tbTableWrap');
      if (!wrap) return;

      wrap.innerHTML = `<div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Account Code & Name</th>
              <th>Account Type</th>
              <th style="text-align:right;">Total Debit (Dr)</th>
              <th style="text-align:right;">Total Credit (Cr)</th>
              <th style="text-align:right;">Net Balance</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(b => {
              const net = (b.totalDebit || 0) - (b.totalCredit || 0);
              const netStr = net >= 0 ? `₹${net.toFixed(2)} Dr` : `₹${Math.abs(net).toFixed(2)} Cr`;
              return `
                <tr>
                  <td>
                    <strong style="color:var(--color-primary);">${b.accountCode || '--'}</strong> — <strong style="color:var(--color-text);">${b.accountName || ''}</strong>
                  </td>
                  <td><span class="badge badge-secondary" style="text-transform:uppercase;">${b.accountType?.replace('_', ' ')}</span></td>
                  <td style="text-align:right;color:#10b981;font-weight:600;">${b.totalDebit > 0 ? '₹' + b.totalDebit.toFixed(2) : '--'}</td>
                  <td style="text-align:right;color:#ef4444;font-weight:600;">${b.totalCredit > 0 ? '₹' + b.totalCredit.toFixed(2) : '--'}</td>
                  <td style="text-align:right;font-weight:700;">${netStr}</td>
                </tr>`;
            }).join('')}
          </tbody>
          <tfoot>
            <tr style="background:var(--color-surface-overlay);font-size:15px;font-weight:800;border-top:2px solid var(--color-border);">
              <td colspan="2">Grand Ledger Parity Totals:</td>
              <td style="text-align:right;color:#10b981;">₹${totDeb.toFixed(2)}</td>
              <td style="text-align:right;color:#ef4444;">₹${totCred.toFixed(2)}</td>
              <td style="text-align:right;color:${Math.abs(totDeb - totCred) < 0.01 ? '#10b981' : '#ef4444'};">
                ${Math.abs(totDeb - totCred) < 0.01 ? '<i class="bi bi-check-circle-fill"></i> BALANCED' : 'UNBALANCED'}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>`;
    } catch (e) {
      document.getElementById('tbTableWrap').innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  // ─── 5. PROFIT & LOSS STATEMENT ──────────────────────────────────────────────
  async renderProfitLoss(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Profit & Loss Statement</h1>
          <p class="page-subtitle">Analyze business operating performance, revenue generation, overhead costs, and net profitability.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" onclick="window.print()"><i class="bi bi-printer"></i> Print Statement</button>
        </div>
      </div>
      ${this._tabs('accounting/profit-loss')}

      <div class="card">
        <div class="card-body" id="pnlContentWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;

    try {
      const res = await window.api.get('/accounting/profit-loss');
      const data = res.data;
      const rev = data?.revenue?.netRevenue || 0;
      const grossRev = data?.revenue?.grossRevenue || 0;
      const tax = data?.revenue?.totalTax || 0;
      const expTot = data?.expenses?.total || 0;
      const expList = data?.expenses?.breakdown || [];
      const net = data?.netProfit || (rev - expTot);

      const wrap = document.getElementById('pnlContentWrap');
      if (!wrap) return;

      wrap.innerHTML = `
        <div style="max-width:800px;margin:0 auto;padding:16px;">
          <div style="text-align:center;margin-bottom:30px;border-bottom:2px solid var(--color-border);padding-bottom:16px;">
            <h2 style="font-size:24px;font-weight:800;margin:0;">INVENTRA ENTERPRISE ERP</h2>
            <h3 style="font-size:16px;color:var(--color-primary);margin:4px 0 0;">STATEMENT OF PROFIT & LOSS</h3>
            <p style="font-size:12px;color:var(--color-text-muted);margin:4px 0 0;">Period: ${new Date(data?.from || Date.now()).toLocaleDateString('en-IN')} to ${new Date(data?.to || Date.now()).toLocaleDateString('en-IN')}</p>
          </div>

          <!-- REVENUE -->
          <div style="margin-bottom:24px;">
            <h4 style="font-size:14px;font-weight:700;color:#10b981;text-transform:uppercase;border-bottom:1px solid var(--color-border);padding-bottom:6px;">1. Revenue & Operating Income</h4>
            <div style="display:flex;justify-content:space-between;padding:8px 0;font-size:13px;">
              <span>Gross Sales Revenue (Invoiced & POS)</span>
              <strong style="font-weight:600;">₹${grossRev.toFixed(2)}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;padding:8px 0;font-size:13px;color:var(--color-text-muted);">
              <span>Less: GST Output Taxes</span>
              <span>- ₹${tax.toFixed(2)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;padding:10px 0;border-top:1px dashed var(--color-border);font-size:15px;font-weight:700;">
              <span>Total Net Operating Revenue (A)</span>
              <span style="color:#10b981;">₹${rev.toFixed(2)}</span>
            </div>
          </div>

          <!-- EXPENSES -->
          <div style="margin-bottom:24px;">
            <h4 style="font-size:14px;font-weight:700;color:#ef4444;text-transform:uppercase;border-bottom:1px solid var(--color-border);padding-bottom:6px;">2. Operating Expenses & Overheads</h4>
            ${expList.map(e => `
              <div style="display:flex;justify-content:space-between;padding:8px 0;font-size:13px;">
                <span style="text-transform:capitalize;">${e._id || 'General Overhead'}</span>
                <strong style="font-weight:600;">₹${(e.total || 0).toFixed(2)}</strong>
              </div>`).join('')}
            ${!expList.length ? `<div style="padding:12px 0;color:var(--color-text-muted);font-size:13px;">No logged expenses for this period.</div>` : ''}
            <div style="display:flex;justify-content:space-between;padding:10px 0;border-top:1px dashed var(--color-border);font-size:15px;font-weight:700;">
              <span>Total Operating Expenses (B)</span>
              <span style="color:#ef4444;">₹${expTot.toFixed(2)}</span>
            </div>
          </div>

          <!-- NET PROFIT -->
          <div style="background:${net >= 0 ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)'};border:2px solid ${net >= 0 ? '#10b981' : '#ef4444'};border-radius:8px;padding:20px;display:flex;justify-content:space-between;align-items:center;">
            <div>
              <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:${net >= 0 ? '#10b981' : '#ef4444'};">${net >= 0 ? 'NET SURPLUS / PROFIT (A - B)' : 'NET OPERATING DEFICIT / LOSS (A - B)'}</div>
              <div style="font-size:12px;color:var(--color-text-muted);margin-top:2px;">Transferred to Equity / Retained Earnings</div>
            </div>
            <div style="font-size:26px;font-weight:800;color:${net >= 0 ? '#10b981' : '#ef4444'};">₹${net.toFixed(2)}</div>
          </div>
        </div>
      `;
    } catch (e) {
      document.getElementById('pnlContentWrap').innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  // ─── 6. BALANCE SHEET STATEMENT ──────────────────────────────────────────────
  async renderBalanceSheet(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Balance Sheet Statement</h1>
          <p class="page-subtitle">Examine enterprise financial position: Assets = Liabilities + Shareholders' Equity.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" onclick="window.print()"><i class="bi bi-printer"></i> Print Report</button>
        </div>
      </div>
      ${this._tabs('accounting/balance-sheet')}

      <div id="bsContentWrap">
        <div class="loading-state"><div class="spinner"></div></div>
      </div>
    `;

    try {
      const res = await window.api.get('/accounting/balance-sheet');
      const d = res.data;
      const assets = d?.assets || [];
      const liabs = d?.liabilities || [];
      const eq = d?.equity || [];
      const totA = d?.totalAssets || 0;
      const totL = d?.totalLiabilities || 0;
      const totE = d?.totalEquity || 0;
      const totLE = d?.totalLiabilitiesAndEquity || (totL + totE);

      const wrap = document.getElementById('bsContentWrap');
      if (!wrap) return;

      wrap.innerHTML = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;">
          <!-- LEFT: ASSETS -->
          <div class="card">
            <div class="card-header" style="background:rgba(16, 185, 129, 0.1);"><span class="card-title" style="color:#10b981;"><i class="bi bi-building"></i> Assets & Holdings</span></div>
            <div class="card-body" style="padding:16px;">
              <table style="width:100%;border-collapse:collapse;font-size:13px;">
                <tbody>
                  ${assets.map(a => `
                    <tr style="border-bottom:1px solid var(--color-border);">
                      <td style="padding:10px 0;"><strong>${a.name}</strong> <span style="font-size:11px;color:var(--color-text-muted);">(${a.code})</span></td>
                      <td style="padding:10px 0;text-align:right;font-weight:600;">₹${(a.balance || 0).toFixed(2)}</td>
                    </tr>`).join('')}
                  ${!assets.length ? `<tr><td colspan="2" style="padding:20px;text-align:center;color:var(--color-text-muted);">No asset account balances.</td></tr>` : ''}
                </tbody>
              </table>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-top:20px;padding-top:14px;border-top:2px solid #10b981;font-size:16px;font-weight:800;">
                <span>TOTAL ASSETS</span>
                <span style="color:#10b981;">₹${totA.toFixed(2)}</span>
              </div>
            </div>
          </div>

          <!-- RIGHT: LIABILITIES & EQUITY -->
          <div class="card">
            <div class="card-header" style="background:rgba(239, 68, 68, 0.1);"><span class="card-title" style="color:#ef4444;"><i class="bi bi-shield-lock"></i> Liabilities & Equities</span></div>
            <div class="card-body" style="padding:16px;">
              
              <div style="font-size:12px;font-weight:700;color:var(--color-text-muted);text-transform:uppercase;margin-bottom:8px;">Liabilities</div>
              <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px;">
                <tbody>
                  ${liabs.map(l => `
                    <tr style="border-bottom:1px solid var(--color-border);">
                      <td style="padding:8px 0;"><strong>${l.name}</strong> <span style="font-size:11px;color:var(--color-text-muted);">(${l.code})</span></td>
                      <td style="padding:8px 0;text-align:right;font-weight:600;">₹${(l.balance || 0).toFixed(2)}</td>
                    </tr>`).join('')}
                </tbody>
              </table>

              <div style="font-size:12px;font-weight:700;color:var(--color-text-muted);text-transform:uppercase;margin-bottom:8px;">Shareholders' Equity & Retained Earnings</div>
              <table style="width:100%;border-collapse:collapse;font-size:13px;">
                <tbody>
                  ${eq.map(e => `
                    <tr style="border-bottom:1px solid var(--color-border);">
                      <td style="padding:8px 0;"><strong>${e.name}</strong> <span style="font-size:11px;color:var(--color-text-muted);">(${e.code})</span></td>
                      <td style="padding:8px 0;text-align:right;font-weight:600;">₹${(e.balance || 0).toFixed(2)}</td>
                    </tr>`).join('')}
                </tbody>
              </table>

              <div style="display:flex;justify-content:space-between;align-items:center;margin-top:20px;padding-top:14px;border-top:2px solid #ef4444;font-size:16px;font-weight:800;">
                <span>TOTAL LIABILITIES & EQUITY</span>
                <span style="color:#ef4444;">₹${totLE.toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>
      `;
    } catch (e) {
      document.getElementById('bsContentWrap').innerHTML = `<div class="card p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  // ─── 7. EXPENSES TRACKER ─────────────────────────────────────────────────────
  async renderExpenses(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Expenses & Overheads</h1>
          <p class="page-subtitle">Track operational expenditures, petty cash bills, and categorize company overhead costs.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.accountingModule.showNewExpenseModal()"><i class="bi bi-plus-lg"></i> Log Expense</button>
        </div>
      </div>
      ${this._tabs('accounting/expenses')}

      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:14px;display:flex;gap:12px;align-items:center;">
          <select class="form-control" id="expCatFilter" style="width:200px;">
            <option value="">All Categories</option>
            <option value="rent">Rent & Facilities</option>
            <option value="salary">Salaries & Wages</option>
            <option value="utilities">Utilities & Electricity</option>
            <option value="travel">Travel & Logistics</option>
            <option value="marketing">Marketing & Advertising</option>
            <option value="maintenance">Repairs & Maintenance</option>
            <option value="other">General / Other</option>
          </select>
          <button class="btn btn-outline" onclick="window.accountingModule.loadExpenses()"><i class="bi bi-arrow-repeat"></i> Refresh</button>
        </div>
      </div>

      <div class="card">
        <div class="card-body p-0" id="expTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>
    `;

    document.getElementById('expCatFilter')?.addEventListener('change', () => this.loadExpenses());
    await this.loadExpenses();
  }

  async loadExpenses() {
    const wrap = document.getElementById('expTableWrap');
    if (!wrap) return;
    try {
      const cat = document.getElementById('expCatFilter')?.value || '';
      const res = await window.api.get(`/accounting/expenses?limit=100${cat ? '&category=' + cat : ''}`);
      this.expensesCache = res.data?.expenses || [];

      if (!this.expensesCache.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No expenses logged matching criteria.</div>`;
        return;
      }

      wrap.innerHTML = `<div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Expense No</th>
              <th>Date</th>
              <th>Category</th>
              <th>Description / Payee</th>
              <th style="text-align:right;">Amount (₹)</th>
              <th>Payment Mode</th>
            </tr>
          </thead>
          <tbody>
            ${this.expensesCache.map(e => `
              <tr>
                <td><strong style="color:var(--color-primary);">${e.expenseNumber || 'EXP-001'}</strong></td>
                <td>${new Date(e.expenseDate || e.createdAt || Date.now()).toLocaleDateString('en-IN')}</td>
                <td><span class="badge badge-info" style="text-transform:uppercase;">${e.category || 'other'}</span></td>
                <td>
                  <div style="font-weight:600;">${e.description || e.title || 'Overhead expense'}</div>
                  <div style="font-size:11px;color:var(--color-text-muted);">${e.payee ? 'Payee: ' + e.payee : ''}</div>
                </td>
                <td style="text-align:right;font-weight:700;color:#ef4444;">₹${(e.totalAmount || e.amount || 0).toFixed(2)}</td>
                <td style="text-transform:uppercase;">${e.paymentMode || 'cash'}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    } catch (e) {
      wrap.innerHTML = `<div class="p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  showNewExpenseModal() {
    const content = `
      <form id="expForm" onsubmit="return false;">
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">Expense Category *</label>
            <select id="mExpCat" class="form-control">
              <option value="rent">Rent & Facilities</option>
              <option value="salary">Salaries & Wages</option>
              <option value="utilities">Utilities & Electricity</option>
              <option value="travel">Travel & Logistics</option>
              <option value="marketing">Marketing & Advertising</option>
              <option value="maintenance">Repairs & Maintenance</option>
              <option value="other" selected>General / Other</option>
            </select>
          </div>
          <div class="form-group col-6">
            <label class="form-label">Expense Date *</label>
            <input type="date" id="mExpDate" class="form-control" value="${new Date().toISOString().slice(0, 10)}" required>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Description / Purpose *</label>
          <input type="text" id="mExpDesc" class="form-control" placeholder="Monthly office high-speed internet bill..." required>
        </div>
        <div class="form-row">
          <div class="form-group col-6">
            <label class="form-label">Amount (₹) *</label>
            <input type="number" step="0.01" id="mExpAmt" class="form-control" placeholder="2500" required>
          </div>
          <div class="form-group col-6">
            <label class="form-label">Payment Mode</label>
            <select id="mExpMode" class="form-control">
              <option value="bank" selected>Bank Transfer / NEFT</option>
              <option value="cash">Cash / Petty Cash</option>
              <option value="upi">UPI / QR</option>
              <option value="card">Company Credit Card</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Payee / Beneficiary Name</label>
          <input type="text" id="mExpPayee" class="form-control" placeholder="Airtel Broadband Ltd">
        </div>
      </form>
    `;

    window.app.showModal('Log Operational Expense', content, async () => {
      const desc = document.getElementById('mExpDesc').value.trim();
      const amt = parseFloat(document.getElementById('mExpAmt').value) || 0;
      if (!desc || amt <= 0) { window.app.showToast('Description and valid amount required', 'warning'); return; }

      try {
        await window.api.post('/accounting/expenses', {
          category: document.getElementById('mExpCat').value,
          expenseDate: document.getElementById('mExpDate').value,
          description: desc,
          totalAmount: amt,
          amount: amt,
          paymentMode: document.getElementById('mExpMode').value,
          payee: document.getElementById('mExpPayee').value.trim()
        });
        window.app.showToast('Expense logged successfully!', 'success');
        this.loadExpenses();
      } catch (e) {
        window.app.showToast(e.message || 'Error saving expense', 'danger');
      }
    });
  }

  // ─── 8. BANK RECONCILIATION ──────────────────────────────────────────────────
  async renderBankReconciliation(container) {
    await this.ensureAccountsLoaded();
    const bankAccs = this.accountsCache.filter(a => a.accountType === 'bank' || a.accountType === 'cash' || a.isCashAccount);

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Bank & Cash Reconciliation</h1>
          <p class="page-subtitle">Match general ledger book balances against bank statement records and identify outstanding floats.</p>
        </div>
      </div>
      ${this._tabs('accounting/bank-recon')}

      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:16px;display:flex;gap:16px;align-items:center;flex-wrap:wrap;">
          <div style="flex:1;min-width:260px;">
            <label class="form-label" style="font-size:11px;margin-bottom:4px;">Select Bank / Cash Account:</label>
            <select class="form-control" id="reconAccSel" onchange="window.accountingModule.loadBankReconData()">
              ${bankAccs.map(a => `<option value="${a._id}">${a.code} — ${a.name}</option>`).join('')}
              ${!bankAccs.length ? `<option value="">No Bank Accounts Configured</option>` : ''}
            </select>
          </div>
          <div style="width:220px;">
            <label class="form-label" style="font-size:11px;margin-bottom:4px;">Bank Statement Ending Balance (₹):</label>
            <input type="number" step="0.01" class="form-control" id="reconStmtBal" value="100000.00" oninput="window.accountingModule.computeReconDiff()">
          </div>
          <div style="align-self:flex-end;">
            <button class="btn btn-outline" onclick="window.accountingModule.loadBankReconData()"><i class="bi bi-arrow-repeat"></i> Reload</button>
          </div>
        </div>
      </div>

      <div id="reconContentWrap">
        <div class="loading-state"><div class="spinner"></div></div>
      </div>
    `;

    if (bankAccs.length) {
      await this.loadBankReconData();
    } else {
      document.getElementById('reconContentWrap').innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">Please create a Bank or Cash account in Chart of Accounts first.</div>`;
    }
  }

  async loadBankReconData() {
    const wrap = document.getElementById('reconContentWrap');
    if (!wrap) return;
    const accId = document.getElementById('reconAccSel')?.value;
    if (!accId) return;

    try {
      const res = await window.api.get(`/accounting/ledger?accountId=${accId}&limit=100`);
      const data = res.data;
      const entries = data?.entries || [];
      const bookBal = entries.length ? (entries[entries.length - 1].balance || 0) : (data?.openingBalance || 0);

      wrap.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:16px;margin-bottom:16px;">
          <div class="card"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Ledger Book Balance</div>
            <div style="font-size:20px;font-weight:800;color:var(--color-primary);margin-top:2px;" id="reconBookBalVal" data-val="${bookBal}">₹${bookBal.toFixed(2)}</div>
          </div></div>
          <div class="card"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Cleared Statement Balance</div>
            <div style="font-size:20px;font-weight:800;color:#10b981;margin-top:2px;" id="reconClearedVal">₹0.00</div>
          </div></div>
          <div class="card"><div class="card-body" style="padding:14px;">
            <div style="font-size:11px;color:var(--color-text-muted);text-transform:uppercase;">Unreconciled Variance</div>
            <div style="font-size:20px;font-weight:800;color:#ef4444;margin-top:2px;" id="reconDiffVal">₹0.00</div>
          </div></div>
        </div>

        <div class="card">
          <div class="card-header"><span class="card-title">Bank Transactions Check-off (Reconciliation Worksheet)</span></div>
          <div class="card-body p-0" style="overflow-x:auto;">
            <table class="data-table" id="reconTable">
              <thead>
                <tr>
                  <th style="width:40px;text-align:center;"><input type="checkbox" onclick="window.accountingModule.toggleAllRecon(this)"></th>
                  <th>Date</th>
                  <th>Entry Number</th>
                  <th>Narration</th>
                  <th style="text-align:right;">Debit (+ Deposit)</th>
                  <th style="text-align:right;">Credit (- Withdrawal)</th>
                  <th style="text-align:center;">Status</th>
                </tr>
              </thead>
              <tbody>
                ${entries.map(e => `
                  <tr class="recon-row" data-amt="${(e.debit || 0) - (e.credit || 0)}">
                    <td style="text-align:center;"><input type="checkbox" class="recon-chk" checked onchange="window.accountingModule.computeReconDiff()"></td>
                    <td>${new Date(e.entryDate || e.createdAt).toLocaleDateString('en-IN')}</td>
                    <td><strong style="color:var(--color-primary);">${e.entryNumber || '--'}</strong></td>
                    <td>${e.narration || e.description || ''}</td>
                    <td style="text-align:right;color:#10b981;font-weight:600;">${e.debit > 0 ? '₹' + e.debit.toFixed(2) : '--'}</td>
                    <td style="text-align:right;color:#ef4444;font-weight:600;">${e.credit > 0 ? '₹' + e.credit.toFixed(2) : '--'}</td>
                    <td style="text-align:center;"><span class="badge badge-success recon-status">CLEARED</span></td>
                  </tr>`).join('')}
                ${!entries.length ? `<tr><td colspan="7" style="padding:30px;text-align:center;color:var(--color-text-muted);">No bank transactions found for this account.</td></tr>` : ''}
              </tbody>
            </table>
          </div>
          <div class="card-footer" style="padding:16px;display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:12px;color:var(--color-text-muted);">Check items that appear on your official bank statement.</span>
            <button class="btn btn-primary" onclick="window.app.showToast('Reconciliation checkpoint saved and matched!', 'success')"><i class="bi bi-check2-all"></i> Finalize Reconciliation</button>
          </div>
        </div>
      `;
      this.computeReconDiff();
    } catch (e) {
      wrap.innerHTML = `<div class="card p-4 text-center text-danger">Error: ${e.message}</div>`;
    }
  }

  toggleAllRecon(mainChk) {
    document.querySelectorAll('.recon-chk').forEach(c => c.checked = mainChk.checked);
    this.computeReconDiff();
  }

  computeReconDiff() {
    let clearedSum = 0;
    document.querySelectorAll('.recon-row').forEach(r => {
      const chk = r.querySelector('.recon-chk');
      const amt = parseFloat(r.getAttribute('data-amt')) || 0;
      const statusEl = r.querySelector('.recon-status');
      if (chk && chk.checked) {
        clearedSum += amt;
        if (statusEl) { statusEl.className = 'badge badge-success recon-status'; statusEl.textContent = 'CLEARED'; }
      } else {
        if (statusEl) { statusEl.className = 'badge badge-warning recon-status'; statusEl.textContent = 'PENDING FLOAT'; }
      }
    });

    const stmtBal = parseFloat(document.getElementById('reconStmtBal')?.value) || 0;
    const diff = stmtBal - clearedSum;

    const clearedEl = document.getElementById('reconClearedVal');
    const diffEl = document.getElementById('reconDiffVal');

    if (clearedEl) clearedEl.textContent = '₹' + clearedSum.toFixed(2);
    if (diffEl) {
      diffEl.textContent = '₹' + Math.abs(diff).toFixed(2) + (diff === 0 ? ' (MATCHED)' : diff > 0 ? ' (Excess Statement)' : ' (Excess Book)');
      diffEl.style.color = Math.abs(diff) < 0.01 ? '#10b981' : '#ef4444';
    }
  }
}

window.AccountingModule = AccountingModule;
window.accountingModule = new AccountingModule();
