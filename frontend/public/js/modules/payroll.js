/**
 * Inventra ERP X — Payroll Module
 * Salary Components, Structures, Payroll Runs, Payslip Generation
 */
class PayrollModule {
  constructor() {
    this._chart = null;
  }

  async render(subModule, query, container) {
    switch (subModule) {
      case 'components': return this.renderComponents(container);
      case 'runs':       return this.renderRuns(container, query);
      default:           return this.renderDashboard(container);
    }
  }

  destroy() {
    if (this._chart) { try { this._chart.destroy(); } catch(e){} }
  }

  // ─── Dashboard ───────────────────────────────────────────────────────────────
  async renderDashboard(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Payroll Management</h1>
          <p class="page-subtitle">Process salaries, manage components, and generate payslips.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.app.navigate('payroll/runs',{action:'new'})">
            <i class="bi bi-plus-lg"></i> New Payroll Run
          </button>
        </div>
      </div>

      <div class="tabs-pill" style="margin-bottom:20px;">
        <button class="tab-item active" data-payroll-tab="payroll">Dashboard</button>
        <button class="tab-item" data-payroll-tab="payroll/runs">Payroll Runs</button>
        <button class="tab-item" data-payroll-tab="payroll/components">Salary Components</button>
      </div>

      <!-- KPIs -->
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:24px;" id="payrollKpis">
        ${Array(4).fill('<div class="card"><div class="card-body" style="padding:16px;"><div class="skeleton" style="height:60px;border-radius:8px;"></div></div></div>').join('')}
      </div>

      <!-- Recent Payroll Runs -->
      <div class="card">
        <div class="card-header">
          <span class="card-title">Recent Payroll Runs</span>
          <button class="btn btn-outline btn-sm" onclick="window.app.navigate('payroll/runs')">View All</button>
        </div>
        <div class="card-body p-0" id="recentRunsWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    container.querySelectorAll('[data-payroll-tab]').forEach(btn => {
      btn.addEventListener('click', () => window.app.navigate(btn.dataset.payrollTab));
    });

    await Promise.all([this.loadPayrollKPIs(), this.loadRecentRuns()]);
  }

  async loadPayrollKPIs() {
    try {
      const res = await window.api.get('/payroll/runs?status=paid&limit=1');
      const lastRun = res.data?.runs?.[0];
      document.getElementById('payrollKpis').innerHTML = `
        ${this._kpiCard('Last Net Payroll', lastRun ? '₹' + (lastRun.totalNet||0).toLocaleString('en-IN') : 'N/A', 'bi-cash-coin', '#10b981')}
        ${this._kpiCard('Last Employees Paid', lastRun?.totalEmployees || '—', 'bi-people', '#6366f1')}
        ${this._kpiCard('Last PF Contribution', lastRun ? '₹' + (lastRun.totalPF||0).toLocaleString('en-IN') : 'N/A', 'bi-shield-check', '#3b82f6')}
        ${this._kpiCard('Last ESI Contribution', lastRun ? '₹' + (lastRun.totalESI||0).toLocaleString('en-IN') : 'N/A', 'bi-heart', '#f59e0b')}
      `;
    } catch(e) {}
  }

  async loadRecentRuns() {
    try {
      const res = await window.api.get('/payroll/runs?limit=5');
      const runs = res.data?.runs || [];
      const wrap = document.getElementById('recentRunsWrap');
      if (!wrap) return;

      if (!runs.length) {
        wrap.innerHTML = this._emptyState('No payroll runs yet', 'bi-cash-coin', 'Create your first payroll run to process salaries');
        return;
      }

      wrap.innerHTML = `
        <table class="data-table">
          <thead><tr><th>Run No</th><th>Period</th><th>Employees</th><th>Gross</th><th>Net Pay</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            ${runs.map(r => `
              <tr>
                <td><strong>${r.runNo}</strong></td>
                <td>${this._monthName(r.month)} ${r.year}</td>
                <td>${r.totalEmployees}</td>
                <td>₹${(r.totalGross||0).toLocaleString('en-IN')}</td>
                <td class="text-success"><strong>₹${(r.totalNet||0).toLocaleString('en-IN')}</strong></td>
                <td>${this._statusBadge(r.status)}</td>
                <td>
                  <div class="table-actions">
                    <button class="btn-icon sm" onclick="window.app.navigate('payroll/runs',{action:'view:${r._id}'})"><i class="bi bi-eye"></i></button>
                    ${r.status === 'draft' ? `<button class="btn btn-xs btn-warning" onclick="window.payrollModule.processRun('${r._id}')">Process</button>` : ''}
                    ${r.status === 'processing' ? `<button class="btn btn-xs btn-success" onclick="window.payrollModule.approveRun('${r._id}')">Approve</button>` : ''}
                    ${r.status === 'approved' ? `<button class="btn btn-xs btn-primary" onclick="window.payrollModule.markPaid('${r._id}')">Mark Paid</button>` : ''}
                  </div>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>`;
    } catch(e) {
      document.getElementById('recentRunsWrap').innerHTML = this._errorState(e.message);
    }
  }

  // ─── Payroll Runs List ────────────────────────────────────────────────────────
  async renderRuns(container, query = {}) {
    const viewId = query.action?.startsWith('view:') ? query.action.split(':')[1] : null;
    if (viewId) return this.renderRunDetail(container, viewId);
    if (query.action === 'new') return this.renderRunForm(container);

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Payroll Runs</h1>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.app.navigate('payroll/runs',{action:'new'})"><i class="bi bi-plus-lg"></i> New Payroll Run</button>
        </div>
      </div>
      <div class="tabs-pill" style="margin-bottom:20px;">
        <button class="tab-item" data-payroll-tab="payroll">Dashboard</button>
        <button class="tab-item active" data-payroll-tab="payroll/runs">Payroll Runs</button>
        <button class="tab-item" data-payroll-tab="payroll/components">Salary Components</button>
      </div>
      <div class="card">
        <div class="card-header">
          <span class="card-title">All Payroll Runs</span>
          <select class="form-control form-control-sm" id="runStatusFilter" style="width:140px;">
            <option value="">All Status</option>
            <option value="draft">Draft</option>
            <option value="processing">Processing</option>
            <option value="approved">Approved</option>
            <option value="paid">Paid</option>
          </select>
        </div>
        <div class="card-body p-0" id="runsTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    container.querySelectorAll('[data-payroll-tab]').forEach(btn => {
      btn.addEventListener('click', () => window.app.navigate(btn.dataset.payrollTab));
    });
    document.getElementById('runStatusFilter')?.addEventListener('change', () => this.loadRuns());
    await this.loadRuns();
  }

  async loadRuns() {
    const status = document.getElementById('runStatusFilter')?.value || '';
    try {
      const res = await window.api.get(`/payroll/runs?status=${status}&limit=30`);
      const runs = res.data?.runs || [];
      const wrap = document.getElementById('runsTableWrap');
      if (!wrap) return;

      if (!runs.length) {
        wrap.innerHTML = this._emptyState('No payroll runs', 'bi-cash-coin', 'Create a new payroll run to start processing');
        return;
      }

      wrap.innerHTML = `
        <div style="overflow-x:auto;">
          <table class="data-table">
            <thead><tr><th>Run No</th><th>Month/Year</th><th>Period</th><th>Employees</th><th>Gross</th><th>Deductions</th><th>Net Pay</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${runs.map(r => `
                <tr>
                  <td><strong>${r.runNo}</strong></td>
                  <td>${this._monthName(r.month)} ${r.year}</td>
                  <td style="font-size:12px;color:var(--color-text-muted);">${new Date(r.periodStart).toLocaleDateString('en-IN')} – ${new Date(r.periodEnd).toLocaleDateString('en-IN')}</td>
                  <td>${r.totalEmployees}</td>
                  <td>₹${(r.totalGross||0).toLocaleString('en-IN')}</td>
                  <td class="text-danger">₹${(r.totalDeductions||0).toLocaleString('en-IN')}</td>
                  <td class="text-success"><strong>₹${(r.totalNet||0).toLocaleString('en-IN')}</strong></td>
                  <td>${this._statusBadge(r.status)}</td>
                  <td>
                    <div class="table-actions">
                      <button class="btn-icon sm" title="View" onclick="window.app.navigate('payroll/runs',{action:'view:${r._id}'})"><i class="bi bi-eye"></i></button>
                      ${r.status === 'draft' ? `<button class="btn btn-xs btn-warning" onclick="window.payrollModule.processRun('${r._id}')"><i class="bi bi-gear"></i> Process</button>` : ''}
                      ${r.status === 'processing' ? `<button class="btn btn-xs btn-success" onclick="window.payrollModule.approveRun('${r._id}')"><i class="bi bi-check"></i> Approve</button>` : ''}
                      ${r.status === 'approved' ? `<button class="btn btn-xs btn-primary" onclick="window.payrollModule.markPaid('${r._id}')"><i class="bi bi-bank"></i> Mark Paid</button>` : ''}
                    </div>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`;
    } catch(e) {
      document.getElementById('runsTableWrap').innerHTML = this._errorState(e.message);
    }
  }

  // ─── Run Form (Create) ────────────────────────────────────────────────────────
  async renderRunForm(container) {
    const now = new Date();
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('payroll/runs');return false;"><i class="bi bi-arrow-left"></i> Back</a>
          <h1 class="page-title" style="margin-top:12px;">Create Payroll Run</h1>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="createRunBtn"><i class="bi bi-check-lg"></i> Create Draft</button>
        </div>
      </div>
      <div class="card" style="max-width:600px;">
        <div class="card-body">
          <form id="runForm">
            <div class="form-row">
              <div class="form-group col-md-6">
                <label class="form-label">Month *</label>
                <select class="form-control" name="month" required>
                  ${Array.from({length:12},(_,i) => `<option value="${i+1}" ${i+1===now.getMonth()+1?'selected':''}>${this._monthName(i+1)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group col-md-6">
                <label class="form-label">Year *</label>
                <input class="form-control" type="number" name="year" value="${now.getFullYear()}" min="2020" max="2030" required>
              </div>
            </div>
            <div class="form-group">
              <label class="form-label">Payment Mode</label>
              <select class="form-control" name="paymentMode">
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cheque">Cheque</option>
                <option value="cash">Cash</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Notes</label>
              <textarea class="form-control" name="notes" rows="2" placeholder="Optional notes..."></textarea>
            </div>
            <div style="background:var(--color-surface-overlay);border-radius:8px;padding:16px;margin-top:8px;">
              <p style="font-size:13px;color:var(--color-text-muted);margin:0;"><i class="bi bi-info-circle"></i> This will create a draft payroll run. You'll need to process it to calculate individual salaries, then approve and mark as paid.</p>
            </div>
          </form>
        </div>
      </div>`;

    document.getElementById('createRunBtn')?.addEventListener('click', async () => {
      const form = document.getElementById('runForm');
      if (!form.checkValidity()) { form.reportValidity(); return; }
      const data = Object.fromEntries(new FormData(form).entries());
      data.month = parseInt(data.month);
      data.year = parseInt(data.year);
      try {
        const res = await window.api.post('/payroll/runs', data);
        window.app.showToast('Payroll run created in draft mode', 'success');
        window.app.navigate('payroll/runs', { action: `view:${res.data._id}` });
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  // ─── Run Detail ───────────────────────────────────────────────────────────────
  async renderRunDetail(container, runId) {
    try {
      const res = await window.api.get(`/payroll/runs/${runId}`);
      const { run, entries } = res.data;

      container.innerHTML = `
        <div class="page-header">
          <div class="page-header-left">
            <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('payroll/runs');return false;"><i class="bi bi-arrow-left"></i> Back</a>
            <h1 class="page-title" style="margin-top:12px;">${run.runNo} — ${this._monthName(run.month)} ${run.year}</h1>
          </div>
          <div class="page-header-actions">
            ${this._statusBadge(run.status)}
            ${run.status === 'draft' ? `<button class="btn btn-warning" onclick="window.payrollModule.processRun('${run._id}')"><i class="bi bi-gear"></i> Process Payroll</button>` : ''}
            ${run.status === 'processing' ? `<button class="btn btn-success" onclick="window.payrollModule.approveRun('${run._id}')"><i class="bi bi-check-circle"></i> Approve</button>` : ''}
            ${run.status === 'approved' ? `<button class="btn btn-primary" onclick="window.payrollModule.markPaid('${run._id}')"><i class="bi bi-bank"></i> Mark as Paid</button>` : ''}
          </div>
        </div>

        <!-- Summary -->
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:24px;">
          ${this._kpiCard('Employees', run.totalEmployees, 'bi-people', '#6366f1')}
          ${this._kpiCard('Gross Payroll', '₹'+(run.totalGross||0).toLocaleString('en-IN'), 'bi-cash', '#10b981')}
          ${this._kpiCard('Total Deductions', '₹'+(run.totalDeductions||0).toLocaleString('en-IN'), 'bi-dash-circle', '#ef4444')}
          ${this._kpiCard('Net Payable', '₹'+(run.totalNet||0).toLocaleString('en-IN'), 'bi-wallet2', '#3b82f6')}
        </div>

        <!-- Statutory Summary -->
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-bottom:24px;">
          ${this._kpiCard('PF Contribution', '₹'+(run.totalPF||0).toLocaleString('en-IN'), 'bi-shield', '#6366f1')}
          ${this._kpiCard('ESI Contribution', '₹'+(run.totalESI||0).toLocaleString('en-IN'), 'bi-heart', '#f59e0b')}
          ${this._kpiCard('Professional Tax', '₹'+(run.totalPT||0).toLocaleString('en-IN'), 'bi-building', '#8b5cf6')}
        </div>

        <!-- Employee Entries -->
        <div class="card">
          <div class="card-header"><span class="card-title">Employee Salary Entries (${entries.length})</span></div>
          <div class="card-body p-0">
            ${entries.length === 0 ? this._emptyState('No entries yet', 'bi-people', 'Process the payroll to calculate employee salaries') :
            `<div style="overflow-x:auto;">
              <table class="data-table">
                <thead><tr><th>Employee</th><th>ID</th><th>Basic</th><th>HRA</th><th>Gross</th><th>PF</th><th>ESI</th><th>PT</th><th>Net Pay</th><th>Status</th><th>Payslip</th></tr></thead>
                <tbody>
                  ${entries.map(e => `
                    <tr>
                      <td><strong>${e.employee?.name || '—'}</strong></td>
                      <td style="color:var(--color-text-muted);">${e.employee?.employeeId || '—'}</td>
                      <td>₹${(e.basicSalary||0).toLocaleString('en-IN')}</td>
                      <td>₹${(e.hra||0).toLocaleString('en-IN')}</td>
                      <td>₹${(e.grossEarnings||0).toLocaleString('en-IN')}</td>
                      <td class="text-danger">₹${(e.pf||0).toLocaleString('en-IN')}</td>
                      <td class="text-danger">₹${(e.esi||0).toLocaleString('en-IN')}</td>
                      <td class="text-danger">₹${(e.pt||0).toLocaleString('en-IN')}</td>
                      <td class="text-success"><strong>₹${(e.netPay||0).toLocaleString('en-IN')}</strong></td>
                      <td>${this._statusBadge(e.status)}</td>
                      <td>
                        ${['approved','paid'].includes(e.status) ? `<a href="/api/v1/payroll/entries/${e._id}/payslip" target="_blank" class="btn-icon sm" title="Download Payslip"><i class="bi bi-file-earmark-pdf"></i></a>` : '—'}
                      </td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>`}
          </div>
        </div>`;
    } catch(e) {
      container.innerHTML = this._errorState(e.message);
    }
  }

  // ─── Salary Components ────────────────────────────────────────────────────────
  async renderComponents(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Salary Components</h1>
          <p class="page-subtitle">Configure earnings, deductions, and statutory components.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="addComponentBtn"><i class="bi bi-plus-lg"></i> Add Component</button>
        </div>
      </div>
      <div class="tabs-pill" style="margin-bottom:20px;">
        <button class="tab-item" data-payroll-tab="payroll">Dashboard</button>
        <button class="tab-item" data-payroll-tab="payroll/runs">Payroll Runs</button>
        <button class="tab-item active" data-payroll-tab="payroll/components">Salary Components</button>
      </div>
      <div class="card">
        <div class="card-body p-0" id="componentsWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    container.querySelectorAll('[data-payroll-tab]').forEach(btn => {
      btn.addEventListener('click', () => window.app.navigate(btn.dataset.payrollTab));
    });

    document.getElementById('addComponentBtn')?.addEventListener('click', () => this.showComponentModal());
    await this.loadComponents();
  }

  async loadComponents() {
    try {
      const res = await window.api.get('/payroll/components');
      const comps = res.data || [];
      const wrap = document.getElementById('componentsWrap');
      if (!wrap) return;

      const grouped = { earning: comps.filter(c=>c.type==='earning'), deduction: comps.filter(c=>c.type==='deduction'), reimbursement: comps.filter(c=>c.type==='reimbursement') };

      wrap.innerHTML = `
        <table class="data-table">
          <thead><tr><th>Name</th><th>Code</th><th>Type</th><th>Calculation</th><th>Value</th><th>Taxable</th><th>Statutory</th><th>Actions</th></tr></thead>
          <tbody>
            ${comps.map(c => `
              <tr>
                <td><strong>${c.name}</strong></td>
                <td><code>${c.code}</code></td>
                <td><span class="badge badge-${c.type==='earning'?'success':c.type==='deduction'?'danger':'info'}">${c.type}</span></td>
                <td style="font-size:12px;">${c.calculationType?.replace(/_/g,' ')}</td>
                <td>${c.calculationType==='fixed' ? `₹${c.value}` : `${c.value}%`}</td>
                <td>${c.isTaxable ? '<i class="bi bi-check-circle text-success"></i>' : '<i class="bi bi-x-circle text-muted"></i>'}</td>
                <td>${c.isStatutory ? `<span class="badge badge-primary" style="font-size:10px;">${c.statutoryCode}</span>` : '—'}</td>
                <td>
                  <button class="btn-icon sm" onclick="window.payrollModule.showComponentModal('${c._id}')"><i class="bi bi-pencil"></i></button>
                  <button class="btn-icon sm text-danger" onclick="window.payrollModule.deleteComponent('${c._id}','${c.name}')"><i class="bi bi-trash"></i></button>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
        ${comps.length === 0 ? this._emptyState('No salary components', 'bi-list-ul', 'Add earning, deduction, and statutory components to use in payroll') : ''}`;
    } catch(e) {
      document.getElementById('componentsWrap').innerHTML = this._errorState(e.message);
    }
  }

  showComponentModal(compId = null) {
    const content = `
      <form id="componentForm">
        <div class="form-row">
          <div class="form-group col-md-6"><label class="form-label">Name *</label><input class="form-control" name="name" required placeholder="e.g. House Rent Allowance"></div>
          <div class="form-group col-md-6"><label class="form-label">Code *</label><input class="form-control" name="code" required placeholder="e.g. HRA" style="text-transform:uppercase;"></div>
        </div>
        <div class="form-row">
          <div class="form-group col-md-4">
            <label class="form-label">Type</label>
            <select class="form-control" name="type">
              <option value="earning">Earning</option>
              <option value="deduction">Deduction</option>
              <option value="reimbursement">Reimbursement</option>
            </select>
          </div>
          <div class="form-group col-md-4">
            <label class="form-label">Calculation Type</label>
            <select class="form-control" name="calculationType">
              <option value="fixed">Fixed Amount</option>
              <option value="percentage_of_basic">% of Basic</option>
              <option value="percentage_of_gross">% of Gross</option>
            </select>
          </div>
          <div class="form-group col-md-4"><label class="form-label">Value *</label><input class="form-control" type="number" step="0.01" name="value" required placeholder="Amount or %"></div>
        </div>
        <div class="form-row">
          <div class="form-group col-md-6">
            <label class="form-check-label" style="display:flex;gap:8px;align-items:center;">
              <input type="checkbox" name="isTaxable" checked> Taxable Component
            </label>
          </div>
          <div class="form-group col-md-6">
            <label class="form-check-label" style="display:flex;gap:8px;align-items:center;">
              <input type="checkbox" name="isStatutory" id="isStatutoryChk"> Statutory Component
            </label>
          </div>
        </div>
        <div id="statutoryCodeDiv" style="display:none;">
          <div class="form-group"><label class="form-label">Statutory Code</label>
            <select class="form-control" name="statutoryCode">
              <option value="PF">PF</option><option value="ESI">ESI</option><option value="PT">PT</option><option value="TDS">TDS</option>
            </select>
          </div>
        </div>
      </form>`;

    window.app.showModal(compId ? 'Edit Salary Component' : 'Add Salary Component', content, async () => {
      const form = document.getElementById('componentForm');
      const data = Object.fromEntries(new FormData(form).entries());
      data.isTaxable = !!form.querySelector('[name=isTaxable]')?.checked;
      data.isStatutory = !!form.querySelector('[name=isStatutory]')?.checked;
      try {
        await window.api.post('/payroll/components', data);
        window.app.showToast('Salary component saved', 'success');
        this.loadComponents();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });

    setTimeout(() => {
      const chk = document.getElementById('isStatutoryChk');
      const div = document.getElementById('statutoryCodeDiv');
      if (chk && div) {
        chk.addEventListener('change', () => div.style.display = chk.checked ? 'block' : 'none');
      }
    }, 100);
  }

  async deleteComponent(id, name) {
    window.app.confirm(`Deactivate component "${name}"?`, async () => {
      try {
        await window.api.delete(`/payroll/components/${id}`);
        window.app.showToast('Component deactivated', 'success');
        this.loadComponents();
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  // ─── Run Actions ──────────────────────────────────────────────────────────────
  async processRun(id) {
    window.app.confirm('Process payroll for all employees? This will calculate all salaries.', async () => {
      try {
        const res = await window.api.post(`/payroll/runs/${id}/process`);
        window.app.showToast(res.message || 'Payroll processed', 'success');
        window.app.navigate('payroll/runs', { action: `view:${id}` });
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  async approveRun(id) {
    window.app.confirm('Approve this payroll run? This will lock in the calculations.', async () => {
      try {
        await window.api.post(`/payroll/runs/${id}/approve`);
        window.app.showToast('Payroll approved', 'success');
        window.app.navigate('payroll/runs', { action: `view:${id}` });
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  async markPaid(id) {
    const content = `
      <div class="form-group"><label class="form-label">Payment Date</label><input class="form-control" type="date" id="paymentDateInput" value="${new Date().toISOString().split('T')[0]}"></div>`;
    window.app.showModal('Mark Payroll as Paid', content, async () => {
      const paymentDate = document.getElementById('paymentDateInput')?.value;
      try {
        await window.api.post(`/payroll/runs/${id}/mark-paid`, { paymentDate });
        window.app.showToast('Payroll marked as paid! Payslips available for download.', 'success');
        window.app.navigate('payroll/runs', { action: `view:${id}` });
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────────
  _monthName(n) {
    return ['', 'January','February','March','April','May','June','July','August','September','October','November','December'][n] || '—';
  }
  _statusBadge(s) {
    const map = { draft:'secondary', processing:'warning', approved:'info', paid:'success', cancelled:'danger' };
    return `<span class="badge badge-${map[s]||'secondary'}">${s||'—'}</span>`;
  }
  _kpiCard(label, value, icon, color) {
    return `<div class="card"><div class="card-body" style="padding:16px;display:flex;align-items:center;gap:12px;">
      <div style="width:44px;height:44px;border-radius:12px;background:${color}20;display:flex;align-items:center;justify-content:center;flex-shrink:0;"><i class="bi ${icon}" style="font-size:20px;color:${color};"></i></div>
      <div><div style="font-size:20px;font-weight:700;color:var(--color-text-primary);">${value}</div><div style="font-size:12px;color:var(--color-text-muted);">${label}</div></div>
    </div></div>`;
  }
  _emptyState(msg, icon, sub) {
    return `<div style="padding:60px 20px;text-align:center;"><i class="bi ${icon}" style="font-size:48px;color:var(--color-text-muted);display:block;margin-bottom:16px;"></i><h3 style="color:var(--color-text-muted);font-size:16px;">${msg}</h3><p style="color:var(--color-text-subtle);font-size:13px;">${sub}</p></div>`;
  }
  _errorState(msg) {
    return `<div style="padding:40px;text-align:center;color:var(--color-danger);">${msg}</div>`;
  }
}

window.PayrollModule = PayrollModule;
window.payrollModule = new PayrollModule();
