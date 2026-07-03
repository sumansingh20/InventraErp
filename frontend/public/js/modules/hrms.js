/**
 * Inventra ERP X — HRMS Module
 * Employees · Attendance Calendar · Leave Workflow · Recruitment · Performance
 */
class HRMSModule {
  constructor() { this._clockTimer = null; }

  async render(subModule, query, container) {
    // Clear clock timer on navigate
    if (this._clockTimer) { clearInterval(this._clockTimer); this._clockTimer = null; }

    switch (subModule) {
      case 'attendance':   return this.renderAttendance(container, query);
      case 'leaves':       return this.renderLeaves(container, query);
      case 'recruitment':  return this.renderRecruitment(container);
      case 'performance':  return this.renderPerformance(container);
      default:             return this.renderEmployees(container, query);
    }
  }

  destroy() {
    if (this._clockTimer) { clearInterval(this._clockTimer); this._clockTimer = null; }
  }

  _tabs(active) {
    return `<div class="tabs-pill" style="margin-bottom:20px;">
      ${[
        ['hrms','Employees'],
        ['hrms/attendance','Attendance'],
        ['hrms/leaves','Leave'],
        ['hrms/recruitment','Recruitment'],
        ['hrms/performance','Performance'],
      ].map(([r,l]) =>
        `<button class="tab-item${r===active?' active':''}" onclick="window.app.navigate('${r}')">${l}</button>`
      ).join('')}
    </div>`;
  }

  _kpi(label, value, icon, color, sub = '') {
    return `<div class="card"><div class="card-body" style="padding:16px;display:flex;align-items:center;gap:14px;">
      <div style="width:44px;height:44px;border-radius:12px;background:${color}20;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
        <i class="bi ${icon}" style="font-size:20px;color:${color};"></i></div>
      <div><div style="font-size:22px;font-weight:800;letter-spacing:-0.5px;">${value}</div>
        <div style="font-size:11px;color:var(--color-text-muted);">${label}</div>
        ${sub ? `<div style="font-size:11px;color:${color};margin-top:2px;">${sub}</div>` : ''}
      </div></div></div>`;
  }

  _statusBadge(s) {
    const m = {
      active:'success', inactive:'secondary', on_probation:'warning',
      terminated:'danger', resigned:'danger',
      present:'success', absent:'danger', late:'warning', half_day:'info', on_leave:'secondary',
      pending:'warning', approved:'success', rejected:'danger', cancelled:'secondary'
    };
    return `<span class="badge badge-${m[s]||'secondary'}">${(s||'—').replace(/_/g,' ')}</span>`;
  }

  // ─── EMPLOYEES LIST ───────────────────────────────────────────────────────────
  async renderEmployees(container, query = {}) {
    if (query.action === 'new') return this.renderEmployeeForm(container);
    if (query.action?.startsWith('view:')) return this.renderEmployeeDetail(container, query.action.split(':')[1]);

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Employees</h1>
          <p class="page-subtitle">Manage your workforce — profiles, departments, designations, and more.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.app.navigate('hrms',{action:'new'})">
            <i class="bi bi-person-plus-fill"></i> Add Employee
          </button>
        </div>
      </div>
      ${this._tabs('hrms')}

      <!-- KPI Row -->
      <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-bottom:20px;" id="hrmsKpis">
        ${Array(5).fill(0).map(() => `<div class="card"><div class="card-body p-3"><div class="skeleton" style="height:55px;border-radius:8px;"></div></div></div>`).join('')}
      </div>

      <!-- Filters -->
      <div class="card" style="margin-bottom:12px;">
        <div class="card-body" style="padding:10px 16px;display:flex;gap:12px;flex-wrap:wrap;align-items:center;">
          <select class="form-control form-control-sm" id="empDeptFilter" style="width:160px;">
            <option value="">All Departments</option>
            ${['Sales','Operations','Finance','HR','IT','Warehouse','Procurement','Marketing','Management'].map(d =>
              `<option value="${d}">${d}</option>`).join('')}
          </select>
          <select class="form-control form-control-sm" id="empStatusFilter" style="width:140px;">
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="on_probation">Probation</option>
            <option value="terminated">Terminated</option>
            <option value="resigned">Resigned</option>
          </select>
          <input type="text" class="form-control form-control-sm" id="empSearch"
            placeholder="Search name, ID, email..." style="width:230px;">
        </div>
      </div>

      <!-- Table -->
      <div class="card">
        <div class="card-body p-0" id="empWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    ['empDeptFilter','empStatusFilter'].forEach(id =>
      document.getElementById(id)?.addEventListener('change', () => this.loadEmployees()));
    document.getElementById('empSearch')?.addEventListener('input',
      this._debounce(() => this.loadEmployees(), 400));

    await Promise.all([this.loadHRMSKPIs(), this.loadEmployees()]);
  }

  async loadHRMSKPIs() {
    try {
      const [empRes, attRes, leaveRes] = await Promise.all([
        window.api.get('/hrms/employees?limit=500'),
        window.api.get(`/hrms/attendance?month=${new Date().getMonth()+1}&year=${new Date().getFullYear()}&limit=500`),
        window.api.get('/hrms/leaves?status=pending&limit=100')
      ]);
      const emps   = empRes.data || [];
      const att    = attRes.data || [];
      const leaves = leaveRes.data || [];

      const active  = emps.filter(e => e.status === 'active').length;
      const present = att.filter(a => a.status === 'present').length;
      const absent  = att.filter(a => a.status === 'absent').length;

      document.getElementById('hrmsKpis').innerHTML = `
        ${this._kpi('Total Employees', emps.length, 'bi-people-fill', '#6366f1', `${active} active`)}
        ${this._kpi('Present Today', present, 'bi-check-circle-fill', '#10b981')}
        ${this._kpi('Absent Today', absent, 'bi-x-circle-fill', '#ef4444')}
        ${this._kpi('Leave Requests', leaves.length, 'bi-calendar-x', '#f59e0b', 'pending')}
        ${this._kpi('New This Month', emps.filter(e => new Date(e.createdAt) > new Date(new Date().getFullYear(), new Date().getMonth(), 1)).length, 'bi-person-plus', '#8b5cf6')}`;
    } catch(e) {}
  }

  async loadEmployees() {
    const dept   = document.getElementById('empDeptFilter')?.value || '';
    const status = document.getElementById('empStatusFilter')?.value || '';
    const search = document.getElementById('empSearch')?.value || '';
    try {
      const res  = await window.api.get(`/hrms/employees?department=${encodeURIComponent(dept)}&status=${status}&search=${encodeURIComponent(search)}&limit=100`);
      const emps = res.data || [];
      const wrap = document.getElementById('empWrap');
      if (!wrap) return;

      if (!emps.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-people" style="font-size:48px;display:block;margin-bottom:16px;"></i>
          <h3 style="font-size:16px;">No employees found</h3>
          <p style="font-size:13px;">Add your first employee or adjust your filters.</p>
          <button class="btn btn-primary btn-sm" onclick="window.app.navigate('hrms',{action:'new'})">Add Employee</button></div>`;
        return;
      }

      wrap.innerHTML = `<div style="overflow-x:auto;"><table class="data-table">
        <thead><tr><th>Employee ID</th><th>Name</th><th>Department</th><th>Designation</th><th>Contact</th><th>Join Date</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${emps.map(e => `<tr>
          <td><code style="font-size:11px;color:var(--color-primary);">${e.employeeId||'—'}</code></td>
          <td>
            <div style="display:flex;align-items:center;gap:10px;">
              <div style="width:32px;height:32px;border-radius:50%;background:var(--color-primary)20;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;color:var(--color-primary);flex-shrink:0;">
                ${(e.name||'E').charAt(0).toUpperCase()}
              </div>
              <div>
                <div style="font-weight:600;">${e.name}</div>
                <div style="font-size:11px;color:var(--color-text-muted);">${e.email||''}</div>
              </div>
            </div>
          </td>
          <td>${e.department||'—'}</td>
          <td style="font-size:13px;">${e.designation||'—'}</td>
          <td style="font-size:12px;">${e.phone||'—'}</td>
          <td style="font-size:12px;color:var(--color-text-muted);">${e.joinDate ? new Date(e.joinDate).toLocaleDateString('en-IN') : '—'}</td>
          <td>${this._statusBadge(e.status)}</td>
          <td><div class="table-actions">
            <button class="btn-icon sm" onclick="window.app.navigate('hrms',{action:'view:${e._id}'})"><i class="bi bi-eye"></i></button>
            <button class="btn-icon sm" onclick="window.hrmsModule.markAttendanceFor('${e._id}','${e.name}')"><i class="bi bi-check2-square"></i></button>
          </div></td>
        </tr>`).join('')}
        </tbody></table></div>`;
    } catch(e) {
      document.getElementById('empWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── EMPLOYEE FORM ────────────────────────────────────────────────────────────
  async renderEmployeeForm(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('hrms');return false;"><i class="bi bi-arrow-left"></i> Back</a>
          <h1 class="page-title" style="margin-top:12px;">Add Employee</h1>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="saveEmpBtn"><i class="bi bi-check-lg"></i> Save Employee</button>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
        <div>
          <div class="card" style="margin-bottom:16px;">
            <div class="card-header"><span class="card-title">Personal Information</span></div>
            <div class="card-body">
              <form id="empForm">
                <div class="form-row">
                  <div class="form-group col-md-7"><label class="form-label">Full Name *</label>
                    <input class="form-control" name="name" required placeholder="Employee full name"></div>
                  <div class="form-group col-md-5"><label class="form-label">Employee ID</label>
                    <input class="form-control" name="employeeId" placeholder="Auto-generated if blank"></div>
                </div>
                <div class="form-row">
                  <div class="form-group col-md-6"><label class="form-label">Email *</label>
                    <input class="form-control" type="email" name="email" required placeholder="employee@company.com"></div>
                  <div class="form-group col-md-6"><label class="form-label">Phone</label>
                    <input class="form-control" name="phone" placeholder="+91 XXXXX XXXXX"></div>
                </div>
                <div class="form-row">
                  <div class="form-group col-md-6"><label class="form-label">Date of Birth</label>
                    <input class="form-control" type="date" name="dateOfBirth"></div>
                  <div class="form-group col-md-6"><label class="form-label">Gender</label>
                    <select class="form-control" name="gender">
                      <option value="">Select</option>
                      <option value="male">Male</option><option value="female">Female</option><option value="other">Other</option>
                    </select>
                  </div>
                </div>
                <div class="form-group"><label class="form-label">Address</label>
                  <textarea class="form-control" name="address" rows="2" placeholder="Residential address..."></textarea></div>
              </form>
            </div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">Bank Details</span></div>
            <div class="card-body">
              <div class="form-row">
                <div class="form-group col-md-6"><label class="form-label">Bank Name</label>
                  <input class="form-control" name="bankName" form="empForm" placeholder="e.g. HDFC Bank"></div>
                <div class="form-group col-md-6"><label class="form-label">Account Number</label>
                  <input class="form-control" name="accountNumber" form="empForm" placeholder="Account number"></div>
              </div>
              <div class="form-row">
                <div class="form-group col-md-6"><label class="form-label">IFSC Code</label>
                  <input class="form-control" name="ifscCode" form="empForm" placeholder="IFSC code"></div>
                <div class="form-group col-md-6"><label class="form-label">PAN Number</label>
                  <input class="form-control" name="panNumber" form="empForm" placeholder="ABCDE1234F"></div>
              </div>
            </div>
          </div>
        </div>
        <div>
          <div class="card" style="margin-bottom:16px;">
            <div class="card-header"><span class="card-title">Employment Details</span></div>
            <div class="card-body">
              <div class="form-group"><label class="form-label">Department *</label>
                <select class="form-control" name="department" form="empForm" required>
                  <option value="">Select department...</option>
                  ${['Sales','Operations','Finance','HR','IT','Warehouse','Procurement','Marketing','Management'].map(d =>
                    `<option value="${d}">${d}</option>`).join('')}
                </select>
              </div>
              <div class="form-group"><label class="form-label">Designation *</label>
                <input class="form-control" name="designation" form="empForm" required placeholder="e.g. Sales Executive"></div>
              <div class="form-group"><label class="form-label">Employment Type</label>
                <select class="form-control" name="employmentType" form="empForm">
                  <option value="full_time">Full Time</option>
                  <option value="part_time">Part Time</option>
                  <option value="contract">Contract</option>
                  <option value="intern">Intern</option>
                </select>
              </div>
              <div class="form-group"><label class="form-label">Join Date *</label>
                <input class="form-control" type="date" name="joinDate" form="empForm" required value="${new Date().toISOString().split('T')[0]}"></div>
              <div class="form-group"><label class="form-label">Status</label>
                <select class="form-control" name="status" form="empForm">
                  <option value="on_probation">On Probation</option>
                  <option value="active">Active</option>
                </select>
              </div>
            </div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">Salary (₹)</span></div>
            <div class="card-body">
              <div class="form-group"><label class="form-label">Base Salary / Month *</label>
                <input class="form-control" type="number" name="baseSalary" form="empForm" required min="0" placeholder="25000"></div>
              <div class="form-group"><label class="form-label">HRA</label>
                <input class="form-control" type="number" name="hra" form="empForm" min="0" placeholder="0"></div>
              <div class="form-group"><label class="form-label">Other Allowances</label>
                <input class="form-control" type="number" name="otherAllowances" form="empForm" min="0" placeholder="0"></div>
            </div>
          </div>
        </div>
      </div>`;

    document.getElementById('saveEmpBtn')?.addEventListener('click', async () => {
      const form = document.getElementById('empForm');
      if (!form.checkValidity()) { form.reportValidity(); return; }
      const raw = Object.fromEntries(new FormData(form).entries());

      // Structure the payload
      const data = {
        name: raw.name, email: raw.email, phone: raw.phone,
        dateOfBirth: raw.dateOfBirth, gender: raw.gender, address: raw.address,
        department: raw.department, designation: raw.designation,
        employmentType: raw.employmentType, joinDate: raw.joinDate, status: raw.status,
        salaryDetails: {
          baseSalary: parseFloat(raw.baseSalary||0),
          hra: parseFloat(raw.hra||0),
          otherAllowances: parseFloat(raw.otherAllowances||0)
        },
        bankDetails: {
          bankName: raw.bankName, accountNumber: raw.accountNumber,
          ifscCode: raw.ifscCode
        },
        panNumber: raw.panNumber
      };
      if (raw.employeeId) data.employeeId = raw.employeeId;

      try {
        await window.api.post('/hrms/employees', data);
        window.app.showToast('Employee added successfully', 'success');
        window.app.navigate('hrms');
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  // ─── EMPLOYEE DETAIL ──────────────────────────────────────────────────────────
  async renderEmployeeDetail(container, id) {
    try {
      const res  = await window.api.get(`/hrms/employees/${id}`);
      const emp  = res.data;

      const att = emp.attendanceSummary || [];
      const present = att.find(a => a._id === 'present')?.count || 0;
      const absent  = att.find(a => a._id === 'absent')?.count || 0;
      const leave   = att.find(a => a._id === 'on_leave')?.count || 0;

      container.innerHTML = `
        <div class="page-header">
          <div class="page-header-left">
            <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('hrms');return false;"><i class="bi bi-arrow-left"></i> Back</a>
            <h1 class="page-title" style="margin-top:12px;">${emp.name}</h1>
            <p class="page-subtitle">${emp.employeeId||''} · ${emp.designation||''} · ${emp.department||''}</p>
          </div>
          <div class="page-header-actions">
            ${this._statusBadge(emp.status)}
            <button class="btn btn-outline btn-sm" onclick="window.hrmsModule.grantLeave('${emp._id}','${emp.name}')">
              <i class="bi bi-calendar-plus"></i> Grant Leave
            </button>
            <button class="btn btn-primary btn-sm" onclick="window.hrmsModule.markAttendanceFor('${emp._id}','${emp.name}')">
              <i class="bi bi-check2-square"></i> Mark Attendance
            </button>
          </div>
        </div>

        <!-- Quick Stats -->
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:20px;">
          ${this._kpi('Present This Month', present, 'bi-check-circle', '#10b981')}
          ${this._kpi('Absent This Month', absent, 'bi-x-circle', '#ef4444')}
          ${this._kpi('On Leave', leave, 'bi-calendar-x', '#f59e0b')}
          ${this._kpi('Base Salary', '₹'+(emp.salaryDetails?.baseSalary||0).toLocaleString('en-IN'), 'bi-cash', '#8b5cf6')}
        </div>

        <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Personal Details</span></div>
              <div class="card-body" style="font-size:13px;">
                <table style="width:100%;">
                  ${[
                    ['Email', emp.email||'—'],
                    ['Phone', emp.phone||'—'],
                    ['Date of Birth', emp.dateOfBirth ? new Date(emp.dateOfBirth).toLocaleDateString('en-IN') : '—'],
                    ['Gender', emp.gender||'—'],
                    ['Address', emp.address||'—'],
                    ['Employment Type', (emp.employmentType||'—').replace(/_/g,' ')],
                    ['Join Date', emp.joinDate ? new Date(emp.joinDate).toLocaleDateString('en-IN') : '—'],
                    ['Branch', emp.branch?.name||'HQ'],
                    ['Reporting To', emp.reportingTo?.name||'—'],
                    ['PAN', emp.panNumber||'—'],
                  ].map(([k,v]) => `<tr>
                    <td style="padding:6px 0;color:var(--color-text-muted);width:130px;">${k}</td>
                    <td style="padding:6px 0;">${v}</td>
                  </tr>`).join('')}
                </table>
              </div>
            </div>

            <!-- Attendance This Month -->
            <div class="card">
              <div class="card-header">
                <span class="card-title">Attendance — ${new Date().toLocaleString('en-IN', {month:'long', year:'numeric'})}</span>
              </div>
              <div class="card-body p-0" id="empAttendance">
                <div class="loading-state"><div class="spinner"></div></div>
              </div>
            </div>
          </div>

          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Salary Structure</span></div>
              <div class="card-body" style="font-size:13px;">
                ${[
                  ['Base Salary', '₹'+(emp.salaryDetails?.baseSalary||0).toLocaleString('en-IN')],
                  ['HRA', '₹'+(emp.salaryDetails?.hra||0).toLocaleString('en-IN')],
                  ['Other Allowances', '₹'+(emp.salaryDetails?.otherAllowances||0).toLocaleString('en-IN')],
                ].map(([k,v]) => `<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--color-border);">
                  <span style="color:var(--color-text-muted);">${k}</span><span style="font-weight:500;">${v}</span></div>`).join('')}
                <div style="display:flex;justify-content:space-between;padding:10px 0;font-size:15px;font-weight:700;">
                  <span>Gross CTC</span>
                  <span style="color:#10b981;">₹${((emp.salaryDetails?.baseSalary||0)+(emp.salaryDetails?.hra||0)+(emp.salaryDetails?.otherAllowances||0)).toLocaleString('en-IN')}/mo</span>
                </div>
              </div>
            </div>

            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Quick Actions</span></div>
              <div class="card-body" style="display:flex;flex-direction:column;gap:8px;">
                <button class="btn btn-outline btn-sm" style="justify-content:flex-start;gap:8px;"
                  onclick="window.hrmsModule.grantLeave('${emp._id}','${emp.name}')">
                  <i class="bi bi-calendar-plus"></i> Grant Leave
                </button>
                <button class="btn btn-outline btn-sm" style="justify-content:flex-start;gap:8px;"
                  onclick="window.hrmsModule.markAttendanceFor('${emp._id}','${emp.name}')">
                  <i class="bi bi-check2-square"></i> Mark Attendance
                </button>
                <button class="btn btn-outline btn-sm" style="justify-content:flex-start;gap:8px;"
                  onclick="window.app.navigate('payroll')">
                  <i class="bi bi-cash-stack"></i> View Payslips
                </button>
                <button class="btn btn-outline btn-sm text-danger" style="justify-content:flex-start;gap:8px;"
                  onclick="window.hrmsModule.terminateEmployee('${emp._id}','${emp.name}')">
                  <i class="bi bi-person-x"></i> Terminate
                </button>
              </div>
            </div>
          </div>
        </div>`;

      // Load attendance calendar
      this._loadEmployeeAttendance(id);
    } catch(e) {
      container.innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  async _loadEmployeeAttendance(empId) {
    try {
      const now  = new Date();
      const res  = await window.api.get(`/hrms/attendance?employeeId=${empId}&month=${now.getMonth()+1}&year=${now.getFullYear()}&limit=31`);
      const recs = res.data || [];

      const statusMap = {};
      recs.forEach(r => {
        const d = new Date(r.date).getDate();
        statusMap[d] = r.status;
      });

      const daysInMonth = new Date(now.getFullYear(), now.getMonth()+1, 0).getDate();
      const firstDay    = new Date(now.getFullYear(), now.getMonth(), 1).getDay();

      const colors = {
        present: '#10b981', absent: '#ef4444', late: '#f59e0b',
        half_day: '#3b82f6', on_leave: '#8b5cf6', holiday: '#6366f1'
      };

      let cal = `<div style="padding:12px;">
        <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:6px;text-align:center;">
          ${['S','M','T','W','T','F','S'].map(d => `<div style="font-size:11px;font-weight:600;color:var(--color-text-muted);">${d}</div>`).join('')}
        </div>
        <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;">
          ${Array(firstDay).fill(`<div></div>`).join('')}
          ${Array.from({length: daysInMonth}, (_, i) => i+1).map(d => {
            const st  = statusMap[d];
            const bg  = st ? colors[st]||'var(--color-surface-overlay)' : d <= now.getDate() ? 'var(--color-surface-overlay)' : 'transparent';
            const col = st ? '#fff' : 'var(--color-text-muted)';
            return `<div style="height:30px;border-radius:6px;background:${bg};display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;color:${col};cursor:default;" title="${st||'Not marked'}">${d}</div>`;
          }).join('')}
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px;font-size:11px;">
          ${Object.entries(colors).map(([k,v]) => `<span style="display:flex;align-items:center;gap:4px;">
            <span style="width:12px;height:12px;border-radius:3px;background:${v};display:inline-block;"></span>${k.replace(/_/g,' ')}
          </span>`).join('')}
        </div>
      </div>`;

      document.getElementById('empAttendance').innerHTML = cal;
    } catch(e) {
      document.getElementById('empAttendance').innerHTML = `<div style="padding:20px;text-align:center;color:var(--color-text-muted);">Could not load attendance.</div>`;
    }
  }

  // ─── ATTENDANCE CALENDAR (COMPANY-WIDE) ───────────────────────────────────────
  async renderAttendance(container) {
    const now = new Date();
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Attendance</h1>
          <p class="page-subtitle">Daily register, bulk marking, and attendance analytics.</p>
        </div>
        <div class="page-header-actions">
          <select class="form-control form-control-sm" id="attMonth" style="width:110px;">
            ${Array.from({length:12},(_,i) => `<option value="${i+1}" ${i===now.getMonth()?'selected':''}>${new Date(2000,i).toLocaleString('en-IN',{month:'long'})}</option>`).join('')}
          </select>
          <select class="form-control form-control-sm" id="attYear" style="width:80px;">
            ${[now.getFullYear()-1, now.getFullYear(), now.getFullYear()+1].map(y => `<option value="${y}" ${y===now.getFullYear()?'selected':''}>${y}</option>`).join('')}
          </select>
          <button class="btn btn-primary btn-sm" id="bulkMarkBtn"><i class="bi bi-pencil-square"></i> Bulk Mark</button>
        </div>
      </div>
      ${this._tabs('hrms/attendance')}

      <!-- Check-in Terminal + Summary -->
      <div style="display:grid;grid-template-columns:280px 1fr;gap:16px;margin-bottom:16px;">
        <div class="card">
          <div class="card-body" style="text-align:center;padding:20px;">
            <div style="font-size:11px;color:var(--color-text-muted);margin-bottom:4px;">CURRENT TIME</div>
            <div style="font-size:32px;font-weight:800;font-variant-numeric:tabular-nums;letter-spacing:2px;margin-bottom:16px;" id="attClock">--:--:--</div>
            <div style="display:flex;gap:8px;">
              <button class="btn btn-success" style="flex:1;" id="checkInBtn"><i class="bi bi-box-arrow-in-right"></i> Check In</button>
              <button class="btn btn-outline" style="flex:1;" id="checkOutBtn"><i class="bi bi-box-arrow-right"></i> Check Out</button>
            </div>
            <div style="font-size:11px;color:var(--color-text-muted);margin-top:8px;">Records attendance for the logged-in user</div>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;" id="attSummaryKpis">
          ${Array(4).fill(0).map(() => `<div class="card"><div class="card-body p-3"><div class="skeleton" style="height:60px;border-radius:8px;"></div></div></div>`).join('')}
        </div>
      </div>

      <!-- Attendance Table -->
      <div class="card">
        <div class="card-header">
          <span class="card-title">Daily Register</span>
          <select class="form-control form-control-sm" id="attEmpFilter" style="width:200px;">
            <option value="">All Employees</option>
          </select>
        </div>
        <div class="card-body p-0" id="attTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    // Clock
    this._clockTimer = setInterval(() => {
      const el = document.getElementById('attClock');
      if (el) el.textContent = new Date().toLocaleTimeString('en-IN');
      else { clearInterval(this._clockTimer); this._clockTimer = null; }
    }, 1000);

    // Check-in/out
    document.getElementById('checkInBtn')?.addEventListener('click', async () => {
      try {
        await window.api.post('/hrms/attendance/check-in', {});
        window.app.showToast('Check-in recorded ✅', 'success');
        this.loadAttendanceTable();
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
    document.getElementById('checkOutBtn')?.addEventListener('click', async () => {
      try {
        await window.api.post('/hrms/attendance/check-out', {});
        window.app.showToast('Check-out recorded ✅', 'success');
        this.loadAttendanceTable();
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });

    // Populate employee filter
    try {
      const empRes = await window.api.get('/hrms/employees?limit=200&status=active');
      const emps = empRes.data || [];
      const sel = document.getElementById('attEmpFilter');
      emps.forEach(e => sel.innerHTML += `<option value="${e._id}">${e.name}</option>`);
    } catch(e) {}

    ['attMonth','attYear','attEmpFilter'].forEach(id =>
      document.getElementById(id)?.addEventListener('change', () => {
        this.loadAttendanceSummary();
        this.loadAttendanceTable();
      }));

    document.getElementById('bulkMarkBtn')?.addEventListener('click', () => this.showBulkMarkModal());

    await Promise.all([this.loadAttendanceSummary(), this.loadAttendanceTable()]);
  }

  async loadAttendanceSummary() {
    const month = document.getElementById('attMonth')?.value || new Date().getMonth()+1;
    const year  = document.getElementById('attYear')?.value || new Date().getFullYear();
    try {
      const res  = await window.api.get(`/hrms/attendance/summary?month=${month}&year=${year}`);
      const data = res.data || {};
      document.getElementById('attSummaryKpis').innerHTML = `
        ${this._kpi('Total Present', data.totalPresent||0, 'bi-check-circle', '#10b981')}
        ${this._kpi('Total Absent', data.totalAbsent||0, 'bi-x-circle', '#ef4444')}
        ${this._kpi('Late Arrivals', data.totalLate||0, 'bi-clock', '#f59e0b')}
        ${this._kpi('On Leave', data.totalOnLeave||0, 'bi-calendar-x', '#8b5cf6')}`;
    } catch(e) {
      // fallback from raw attendance
      try {
        const month2 = document.getElementById('attMonth')?.value || new Date().getMonth()+1;
        const year2  = document.getElementById('attYear')?.value || new Date().getFullYear();
        const res2   = await window.api.get(`/hrms/attendance?month=${month2}&year=${year2}&limit=500`);
        const recs   = res2.data || [];
        document.getElementById('attSummaryKpis').innerHTML = `
          ${this._kpi('Present', recs.filter(r=>r.status==='present').length, 'bi-check-circle', '#10b981')}
          ${this._kpi('Absent', recs.filter(r=>r.status==='absent').length, 'bi-x-circle', '#ef4444')}
          ${this._kpi('Late', recs.filter(r=>r.status==='late').length, 'bi-clock', '#f59e0b')}
          ${this._kpi('On Leave', recs.filter(r=>r.status==='on_leave').length, 'bi-calendar-x', '#8b5cf6')}`;
      } catch(e2) {}
    }
  }

  async loadAttendanceTable() {
    const month  = document.getElementById('attMonth')?.value || new Date().getMonth()+1;
    const year   = document.getElementById('attYear')?.value || new Date().getFullYear();
    const empId  = document.getElementById('attEmpFilter')?.value || '';
    const wrap   = document.getElementById('attTableWrap');
    if (!wrap) return;
    wrap.innerHTML = `<div class="loading-state"><div class="spinner"></div></div>`;
    try {
      const res  = await window.api.get(`/hrms/attendance?month=${month}&year=${year}${empId?'&employeeId='+empId:''}&limit=200`);
      const recs = res.data || [];
      if (!recs.length) {
        wrap.innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-text-muted);">No attendance records for this period.</div>`;
        return;
      }
      wrap.innerHTML = `<div style="overflow-x:auto;"><table class="data-table">
        <thead><tr><th>Date</th><th>Employee</th><th>Dept</th><th>Check In</th><th>Check Out</th><th>Hours</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${recs.map(r => `<tr>
          <td style="white-space:nowrap;font-size:12px;">${new Date(r.date).toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'})}</td>
          <td><div style="font-weight:500;">${r.employee?.name||'—'}</div>
            <div style="font-size:11px;color:var(--color-text-muted);">${r.employee?.employeeId||''}</div></td>
          <td style="font-size:12px;">${r.employee?.department||'—'}</td>
          <td style="font-size:12px;">${r.checkIn ? new Date(r.checkIn).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}) : '—'}</td>
          <td style="font-size:12px;">${r.checkOut ? new Date(r.checkOut).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}) : '—'}</td>
          <td style="font-size:12px;">${r.workingHours ? r.workingHours.toFixed(1)+'h' : '—'}</td>
          <td>${this._statusBadge(r.status)}</td>
          <td><button class="btn-icon sm" onclick="window.hrmsModule.editAttendance('${r._id}','${r.employee?._id}','${r.status}')"><i class="bi bi-pencil"></i></button></td>
        </tr>`).join('')}
        </tbody></table></div>`;
    } catch(e) {
      wrap.innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── LEAVE MANAGEMENT ─────────────────────────────────────────────────────────
  async renderLeaves(container, query = {}) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Leave Management</h1>
          <p class="page-subtitle">Approve or reject employee leave requests and track balances.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="newLeaveBtn"><i class="bi bi-calendar-plus"></i> Grant Leave</button>
        </div>
      </div>
      ${this._tabs('hrms/leaves')}

      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:20px;" id="leaveKpis">
        ${Array(4).fill(0).map(() => `<div class="card"><div class="card-body p-3"><div class="skeleton" style="height:55px;border-radius:8px;"></div></div></div>`).join('')}
      </div>

      <div class="card" style="margin-bottom:12px;">
        <div class="card-body" style="padding:10px 16px;display:flex;gap:12px;flex-wrap:wrap;">
          <select class="form-control form-control-sm" id="leaveStatusFilter" style="width:130px;">
            <option value="">All Status</option>
            <option value="pending" selected>Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
          <select class="form-control form-control-sm" id="leaveTypeFilter" style="width:140px;">
            <option value="">All Types</option>
            <option value="casual">Casual Leave</option>
            <option value="sick">Sick Leave</option>
            <option value="annual">Annual Leave</option>
            <option value="maternity">Maternity</option>
            <option value="paternity">Paternity</option>
            <option value="unpaid">Unpaid</option>
          </select>
        </div>
      </div>

      <div class="card">
        <div class="card-body p-0" id="leavesWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    document.getElementById('newLeaveBtn')?.addEventListener('click', () => this.grantLeave());
    ['leaveStatusFilter','leaveTypeFilter'].forEach(id =>
      document.getElementById(id)?.addEventListener('change', () => this.loadLeaves()));
    await Promise.all([this.loadLeaveKPIs(), this.loadLeaves()]);
  }

  async loadLeaveKPIs() {
    try {
      const res = await window.api.get('/hrms/leaves?limit=500');
      const leaves = res.data || [];
      document.getElementById('leaveKpis').innerHTML = `
        ${this._kpi('Pending', leaves.filter(l=>l.status==='pending').length, 'bi-hourglass-split', '#f59e0b')}
        ${this._kpi('Approved', leaves.filter(l=>l.status==='approved').length, 'bi-check-circle', '#10b981')}
        ${this._kpi('Rejected', leaves.filter(l=>l.status==='rejected').length, 'bi-x-circle', '#ef4444')}
        ${this._kpi('Total Requests', leaves.length, 'bi-calendar-event', '#6366f1')}`;
    } catch(e) {}
  }

  async loadLeaves() {
    const status = document.getElementById('leaveStatusFilter')?.value || '';
    const type   = document.getElementById('leaveTypeFilter')?.value || '';
    try {
      const res    = await window.api.get(`/hrms/leaves?status=${status}&leaveType=${type}&limit=100`);
      const leaves = res.data || [];
      const wrap   = document.getElementById('leavesWrap');
      if (!wrap) return;

      if (!leaves.length) {
        wrap.innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-text-muted);">No leave requests found.</div>`;
        return;
      }

      wrap.innerHTML = `<div style="overflow-x:auto;"><table class="data-table">
        <thead><tr><th>Employee</th><th>Type</th><th>From</th><th>To</th><th>Days</th><th>Reason</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${leaves.map(l => {
          const days = l.startDate && l.endDate
            ? Math.ceil((new Date(l.endDate)-new Date(l.startDate))/86400000)+1 : '—';
          return `<tr>
            <td>
              <div style="font-weight:500;">${l.employee?.name||'—'}</div>
              <div style="font-size:11px;color:var(--color-text-muted);">${l.employee?.employeeId||''} · ${l.employee?.department||''}</div>
            </td>
            <td><span class="badge badge-info" style="font-size:10px;">${(l.leaveType||'—').replace(/_/g,' ')}</span></td>
            <td style="white-space:nowrap;font-size:12px;">${l.startDate ? new Date(l.startDate).toLocaleDateString('en-IN') : '—'}</td>
            <td style="white-space:nowrap;font-size:12px;">${l.endDate ? new Date(l.endDate).toLocaleDateString('en-IN') : '—'}</td>
            <td style="text-align:center;font-weight:600;">${days}</td>
            <td style="max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px;">${l.reason||'—'}</td>
            <td>${this._statusBadge(l.status)}</td>
            <td><div class="table-actions">
              ${l.status==='pending' ? `
                <button class="btn btn-xs btn-success" onclick="window.hrmsModule.approveLeave('${l._id}')">
                  <i class="bi bi-check-lg"></i> Approve
                </button>
                <button class="btn btn-xs btn-outline text-danger" onclick="window.hrmsModule.rejectLeave('${l._id}')">
                  <i class="bi bi-x-lg"></i> Reject
                </button>` : ''}
            </div></td>
          </tr>`;
        }).join('')}
        </tbody></table></div>`;
    } catch(e) {
      document.getElementById('leavesWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── RECRUITMENT ──────────────────────────────────────────────────────────────
  async renderRecruitment(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Recruitment</h1>
          <p class="page-subtitle">Job openings, applications, and hiring pipeline.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.hrmsModule.createJobOpening()">
            <i class="bi bi-briefcase-fill"></i> Post Job
          </button>
        </div>
      </div>
      ${this._tabs('hrms/recruitment')}
      <div class="card" style="margin-bottom:16px;">
        <div class="card-body p-0" id="jobsWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    try {
      const res  = await window.api.get('/hrms/recruitment/jobs?limit=50');
      const jobs = res.data?.jobs || [];

      document.getElementById('jobsWrap').innerHTML = jobs.length
        ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px;padding:16px;">
          ${jobs.map(j => `
            <div style="border:1px solid var(--color-border);border-radius:12px;padding:18px;background:var(--color-surface-raised);">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px;">
                <div>
                  <div style="font-weight:700;font-size:15px;">${j.title}</div>
                  <div style="font-size:12px;color:var(--color-text-muted);">${j.department||'—'} · ${j.location||'Any'}</div>
                </div>
                <span class="badge badge-${j.status==='open'?'success':'secondary'}">${j.status||'open'}</span>
              </div>
              <div style="display:flex;gap:12px;font-size:12px;margin-bottom:12px;">
                <span><i class="bi bi-people"></i> ${j.applicationsCount||0} applicants</span>
                <span><i class="bi bi-currency-rupee"></i> ${j.salaryRange||'—'}</span>
              </div>
              <div style="font-size:12px;color:var(--color-text-muted);">${j.description ? j.description.substring(0,100)+'...' : ''}</div>
              <div style="margin-top:12px;display:flex;gap:8px;">
                <button class="btn btn-primary btn-sm" onclick="window.hrmsModule.viewApplications('${j._id}','${j.title}')">
                  View Applications
                </button>
              </div>
            </div>`).join('')}
          </div>`
        : `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
            <i class="bi bi-briefcase" style="font-size:48px;display:block;margin-bottom:16px;"></i>
            <h3 style="font-size:16px;">No open positions</h3>
            <p style="font-size:13px;">Post a job to start receiving applications.</p>
            <button class="btn btn-primary btn-sm" onclick="window.hrmsModule.createJobOpening()">Post a Job</button>
          </div>`;
    } catch(e) {
      document.getElementById('jobsWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── PERFORMANCE ──────────────────────────────────────────────────────────────
  async renderPerformance(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Performance Reviews</h1>
          <p class="page-subtitle">Schedule appraisals, set KRAs, and track employee performance.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.hrmsModule.scheduleReview()">
            <i class="bi bi-star-fill"></i> Schedule Review
          </button>
        </div>
      </div>
      ${this._tabs('hrms/performance')}
      <div class="card">
        <div class="card-body p-0" id="perfWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    try {
      const res     = await window.api.get('/hrms/performance/reviews?limit=100');
      const reviews = res.data?.reviews || [];

      document.getElementById('perfWrap').innerHTML = reviews.length
        ? `<div style="overflow-x:auto;"><table class="data-table">
          <thead><tr><th>Employee</th><th>Period</th><th>Reviewer</th><th>Overall Rating</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${reviews.map(r => {
            const rating = r.overallRating||0;
            const stars  = Array.from({length:5}, (_,i) => i < Math.round(rating) ? '★' : '☆').join('');
            return `<tr>
              <td><strong>${r.employee?.name||'—'}</strong><div style="font-size:11px;color:var(--color-text-muted);">${r.employee?.department||''}</div></td>
              <td style="font-size:12px;">${r.reviewPeriod||'—'}</td>
              <td style="font-size:12px;">${r.reviewer?.name||'—'}</td>
              <td><span style="color:#f59e0b;font-size:16px;letter-spacing:1px;">${stars}</span>
                <span style="font-size:12px;color:var(--color-text-muted);margin-left:4px;">${rating.toFixed(1)}/5</span></td>
              <td>${this._statusBadge(r.status)}</td>
              <td><button class="btn-icon sm" onclick="window.hrmsModule.viewReview('${r._id}')"><i class="bi bi-eye"></i></button></td>
            </tr>`;
          }).join('')}
          </tbody></table></div>`
        : `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
            <i class="bi bi-star" style="font-size:48px;display:block;margin-bottom:16px;"></i>
            <h3 style="font-size:16px;">No reviews scheduled</h3>
            <p style="font-size:13px;">Schedule the first performance appraisal cycle.</p>
            <button class="btn btn-primary btn-sm" onclick="window.hrmsModule.scheduleReview()">Schedule Review</button>
          </div>`;
    } catch(e) {
      document.getElementById('perfWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── QUICK ACTIONS ───────────────────────────────────────────────────────────
  async grantLeave(empId = '', empName = '') {
    const emps = empId ? [] : (await window.api.get('/hrms/employees?limit=200&status=active').catch(() => ({ data:[] }))).data || [];
    const content = `
      <form id="leaveForm">
        ${!empId ? `<div class="form-group"><label class="form-label">Employee *</label>
          <select class="form-control" name="employee" required>
            <option value="">Select employee...</option>
            ${emps.map(e => `<option value="${e._id}">${e.name} (${e.employeeId||e.department||'—'})</option>`).join('')}
          </select></div>` : `<input type="hidden" name="employee" value="${empId}" form="leaveForm"><div class="form-group"><label class="form-label">Employee</label><input class="form-control" value="${empName}" readonly></div>`}
        <div class="form-group"><label class="form-label">Leave Type *</label>
          <select class="form-control" name="leaveType" required>
            ${['casual','sick','annual','maternity','paternity','unpaid','compensatory'].map(t =>
              `<option value="${t}">${t.replace(/_/g,' ')}</option>`).join('')}
          </select>
        </div>
        <div class="form-row">
          <div class="form-group col-md-6"><label class="form-label">From Date *</label>
            <input class="form-control" type="date" name="startDate" required value="${new Date().toISOString().split('T')[0]}"></div>
          <div class="form-group col-md-6"><label class="form-label">To Date *</label>
            <input class="form-control" type="date" name="endDate" required value="${new Date().toISOString().split('T')[0]}"></div>
        </div>
        <div class="form-group"><label class="form-label">Reason</label>
          <textarea class="form-control" name="reason" rows="2" placeholder="Reason for leave..."></textarea></div>
      </form>`;
    window.app.showModal('Grant Leave', content, async () => {
      const form = document.getElementById('leaveForm');
      if (!form.checkValidity()) { form.reportValidity(); throw new Error(); }
      const data = Object.fromEntries(new FormData(form).entries());
      if (empId) data.employee = empId;
      data.status = 'approved'; // HR-granted leaves are pre-approved
      try {
        await window.api.post('/hrms/leaves', data);
        window.app.showToast('Leave granted', 'success');
        this.loadLeaves?.();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    }, 'Grant');
  }

  async approveLeave(id) {
    try {
      await window.api.put(`/hrms/leaves/${id}`, { status: 'approved' });
      window.app.showToast('Leave approved ✅', 'success');
      this.loadLeaves();
      this.loadLeaveKPIs();
    } catch(e) { window.app.showToast(e.message, 'danger'); }
  }

  async rejectLeave(id) {
    const content = `<div class="form-group"><label class="form-label">Reason for Rejection</label>
      <textarea class="form-control" id="rejReason" rows="2" placeholder="Why is this leave being rejected?"></textarea></div>`;
    window.app.showModal('Reject Leave', content, async () => {
      try {
        await window.api.put(`/hrms/leaves/${id}`, { status: 'rejected', rejectionReason: document.getElementById('rejReason').value });
        window.app.showToast('Leave rejected', 'warning');
        this.loadLeaves();
        this.loadLeaveKPIs();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    }, 'Reject');
  }

  markAttendanceFor(empId, empName) {
    const today = new Date().toISOString().split('T')[0];
    const content = `
      <div class="form-group"><label class="form-label">Employee</label>
        <input class="form-control" value="${empName}" readonly></div>
      <div class="form-group"><label class="form-label">Date</label>
        <input class="form-control" type="date" id="markDate" value="${today}"></div>
      <div class="form-group"><label class="form-label">Status *</label>
        <select class="form-control" id="markStatus">
          <option value="present">Present</option><option value="absent">Absent</option>
          <option value="late">Late</option><option value="half_day">Half Day</option>
          <option value="on_leave">On Leave</option>
        </select>
      </div>
      <div class="form-row">
        <div class="form-group col-md-6"><label class="form-label">Check In Time</label>
          <input class="form-control" type="time" id="markCheckIn" value="09:00"></div>
        <div class="form-group col-md-6"><label class="form-label">Check Out Time</label>
          <input class="form-control" type="time" id="markCheckOut" value="18:00"></div>
      </div>`;
    window.app.showModal(`Attendance — ${empName}`, content, async () => {
      const date   = document.getElementById('markDate').value;
      const status = document.getElementById('markStatus').value;
      const ci     = document.getElementById('markCheckIn').value;
      const co     = document.getElementById('markCheckOut').value;
      try {
        await window.api.post('/hrms/attendance', {
          employeeId: empId, date,
          checkIn: ci ? `${date}T${ci}:00` : null,
          checkOut: co ? `${date}T${co}:00` : null,
          status
        });
        window.app.showToast('Attendance marked', 'success');
        this.loadAttendanceTable?.();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }

  editAttendance(id, empId, currentStatus) {
    const content = `
      <div class="form-group"><label class="form-label">Status</label>
        <select class="form-control" id="editStatus">
          ${['present','absent','late','half_day','on_leave'].map(s =>
            `<option value="${s}" ${s===currentStatus?'selected':''}>${s.replace(/_/g,' ')}</option>`).join('')}
        </select>
      </div>
      <div class="form-row">
        <div class="form-group col-md-6"><label class="form-label">Check In</label>
          <input class="form-control" type="time" id="editCI"></div>
        <div class="form-group col-md-6"><label class="form-label">Check Out</label>
          <input class="form-control" type="time" id="editCO"></div>
      </div>
      <div class="form-group"><label class="form-label">Notes</label>
        <input class="form-control" id="editNotes" placeholder="Optional note..."></div>`;
    window.app.showModal('Edit Attendance', content, async () => {
      const payload = {
        status: document.getElementById('editStatus').value,
        notes: document.getElementById('editNotes').value
      };
      const ci = document.getElementById('editCI').value;
      const co = document.getElementById('editCO').value;
      if (ci) payload.checkIn = ci;
      if (co) payload.checkOut = co;
      try {
        await window.api.put(`/hrms/attendance/${id}`, payload);
        window.app.showToast('Attendance updated', 'success');
        this.loadAttendanceTable();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }

  showBulkMarkModal() {
    const today = new Date().toISOString().split('T')[0];
    const content = `
      <p style="font-size:13px;color:var(--color-text-muted);">Mark all active employees as a specific status for a date.</p>
      <div class="form-group"><label class="form-label">Date</label>
        <input class="form-control" type="date" id="bulkDate" value="${today}"></div>
      <div class="form-group"><label class="form-label">Mark All As</label>
        <select class="form-control" id="bulkStatus">
          <option value="present">Present</option>
          <option value="holiday">Holiday</option>
          <option value="absent">Absent</option>
        </select>
      </div>`;
    window.app.showModal('Bulk Mark Attendance', content, async () => {
      const date   = document.getElementById('bulkDate').value;
      const status = document.getElementById('bulkStatus').value;
      try {
        const empRes = await window.api.get('/hrms/employees?limit=500&status=active');
        const emps   = empRes.data || [];
        await window.api.post('/hrms/attendance/bulk', {
          records: emps.map(e => ({ employeeId: e._id, date, status }))
        });
        window.app.showToast(`${emps.length} employees marked as ${status}`, 'success');
        this.loadAttendanceTable();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    }, 'Mark All');
  }

  terminateEmployee(id, name) {
    const content = `
      <div class="form-group"><label class="form-label">Termination Date *</label>
        <input class="form-control" type="date" id="termDate" value="${new Date().toISOString().split('T')[0]}" required></div>
      <div class="form-group"><label class="form-label">Termination Type *</label>
        <select class="form-control" id="termType" required>
          <option value="resigned">Resignation</option>
          <option value="terminated">Termination</option>
          <option value="retired">Retirement</option>
          <option value="contract_end">Contract End</option>
        </select>
      </div>
      <div class="form-group"><label class="form-label">Reason *</label>
        <textarea class="form-control" id="termReason" rows="2" required placeholder="State reason clearly..."></textarea></div>`;
    window.app.showModal(`Terminate "${name}"`, content, async () => {
      const date   = document.getElementById('termDate').value;
      const type   = document.getElementById('termType').value;
      const reason = document.getElementById('termReason').value;
      if (!reason) { window.app.showToast('Reason is required', 'warning'); throw new Error(); }
      try {
        await window.api.post(`/hrms/employees/${id}/terminate`, { terminationDate: date, terminationType: type, terminationReason: reason });
        window.app.showToast(`${name} has been terminated`, 'success');
        window.app.navigate('hrms');
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    }, 'Terminate');
  }

  createJobOpening() {
    const content = `
      <form id="jobForm">
        <div class="form-group"><label class="form-label">Job Title *</label>
          <input class="form-control" name="title" required placeholder="e.g. Sales Executive"></div>
        <div class="form-row">
          <div class="form-group col-md-6"><label class="form-label">Department *</label>
            <select class="form-control" name="department" required>
              ${['Sales','Operations','Finance','HR','IT','Warehouse','Marketing'].map(d =>
                `<option value="${d}">${d}</option>`).join('')}
            </select>
          </div>
          <div class="form-group col-md-6"><label class="form-label">Openings</label>
            <input class="form-control" type="number" name="openings" value="1" min="1"></div>
        </div>
        <div class="form-group"><label class="form-label">Salary Range</label>
          <input class="form-control" name="salaryRange" placeholder="e.g. ₹20,000 – ₹35,000"></div>
        <div class="form-group"><label class="form-label">Job Description</label>
          <textarea class="form-control" name="description" rows="4" placeholder="Role description, requirements, qualifications..."></textarea></div>
      </form>`;
    window.app.showModal('Post Job Opening', content, async () => {
      const form = document.getElementById('jobForm');
      if (!form.checkValidity()) { form.reportValidity(); throw new Error(); }
      const data = Object.fromEntries(new FormData(form).entries());
      data.openings = parseInt(data.openings||1);
      try {
        await window.api.post('/hrms/recruitment/jobs', data);
        window.app.showToast('Job posted', 'success');
        this.renderRecruitment(document.getElementById('pageContent'));
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    }, 'Post Job');
  }

  viewApplications(jobId, title) {
    window.app.showToast(`Loading applications for "${title}"...`, 'info');
  }

  scheduleReview() {
    window.app.showToast('Performance review scheduling coming soon.', 'info');
  }

  viewReview(id) {
    window.app.showToast('Review detail view coming soon.', 'info');
  }

  _debounce(fn, delay) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), delay); }; }
}

window.HRMSModule = HRMSModule;
window.hrmsModule = new HRMSModule();
