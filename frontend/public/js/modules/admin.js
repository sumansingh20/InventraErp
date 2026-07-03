/**
 * Inventra ERP X — Administration Module
 * Users & Roles · Branches · Audit Log · Company Settings
 */
class AdminModule {
  constructor() { this._table = null; }

  async render(subModule, query, container) {
    switch (subModule) {
      case 'branches': return this.renderBranches(container);
      case 'audit':    return this.renderAuditLog(container);
      default:         return this.renderUsers(container);
    }
  }

  destroy() { if (this._table) { try { this._table.destroy(); } catch(e){} } }

  _tabs(active) {
    return `<div class="tabs-pill" style="margin-bottom:20px;">
      ${[['admin/users','Users & Roles'],['admin/branches','Branches'],['admin/audit','Audit Log']].map(([r,l]) =>
        `<button class="tab-item${r===active?' active':''}" onclick="window.app.navigate('${r}')">${l}</button>`).join('')}
    </div>`;
  }

  // ─── USERS & ROLES ─────────────────────────────────────────────────────────────
  async renderUsers(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Users & Access Control</h1>
          <p class="page-subtitle">Manage staff accounts, roles, and branch-level permissions.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="addUserBtn"><i class="bi bi-person-plus"></i> Add User</button>
        </div>
      </div>
      ${this._tabs('admin/users')}
      <div class="card">
        <div class="card-body p-0" id="usersWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    document.getElementById('addUserBtn')?.addEventListener('click', () => this.showUserModal());
    await this.loadUsers();
  }

  async loadUsers() {
    try {
      const res = await window.api.get('/users');
      const users = res.data?.users || [];
      const wrap  = document.getElementById('usersWrap');
      if (!wrap) return;

      if (!users.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-people" style="font-size:48px;display:block;margin-bottom:16px;"></i>
          <h3 style="font-size:16px;">No users yet</h3>
          <p style="font-size:13px;">Add your first team member to get started.</p></div>`;
        return;
      }

      wrap.innerHTML = `
        <div style="overflow-x:auto;">
          <table class="data-table">
            <thead><tr>
              <th>User</th><th>Email</th><th>Role</th><th>Branch</th><th>Last Login</th><th>Status</th><th>Actions</th>
            </tr></thead>
            <tbody>
              ${users.map(u => `
                <tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:10px;">
                      <div style="width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,#6366f1,#3b82f6);display:flex;align-items:center;justify-content:center;font-weight:700;color:#fff;flex-shrink:0;font-size:13px;">
                        ${(u.name||'?')[0].toUpperCase()}
                      </div>
                      <div>
                        <div style="font-weight:600;">${u.name}</div>
                        <div style="font-size:11px;color:var(--color-text-muted);">${u.employeeId||'Staff'}</div>
                      </div>
                    </div>
                  </td>
                  <td>${u.email}</td>
                  <td><span class="badge badge-${u.role==='superadmin'?'danger':u.role==='admin'?'primary':u.role==='manager'?'info':'secondary'}">${u.role||'staff'}</span></td>
                  <td>${u.branch?.name||'All Branches'}</td>
                  <td style="font-size:12px;color:var(--color-text-muted);">${u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('en-IN') : 'Never'}</td>
                  <td><span class="badge badge-${u.isActive!==false?'success':'secondary'}">${u.isActive!==false?'Active':'Disabled'}</span></td>
                  <td>
                    <div class="table-actions">
                      <button class="btn-icon sm" title="Edit" onclick="window.adminModule.showUserModal('${u._id}')"><i class="bi bi-pencil"></i></button>
                      <button class="btn-icon sm text-${u.isActive!==false?'danger':'success'}" title="${u.isActive!==false?'Disable':'Enable'}"
                        onclick="window.adminModule.toggleUser('${u._id}',${u.isActive!==false})">
                        <i class="bi bi-${u.isActive!==false?'person-dash':'person-check'}"></i></button>
                    </div>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`;
    } catch(e) {
      document.getElementById('usersWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  async showUserModal(userId = null) {
    let user = {};
    if (userId) {
      try { const r = await window.api.get(`/users/${userId}`); user = r.data?.user || {}; } catch(e) {}
    }
    const branches = await window.api.get('/branches').catch(() => ({ data:{ branches:[] } }));
    const branchList = branches.data?.branches || [];

    const content = `
      <form id="userModalForm">
        <div class="form-group"><label class="form-label">Full Name *</label>
          <input class="form-control" name="name" value="${user.name||''}" required placeholder="e.g. Rahul Sharma"></div>
        <div class="form-group"><label class="form-label">Email Address *</label>
          <input class="form-control" type="email" name="email" value="${user.email||''}" required placeholder="rahul@company.com"></div>
        ${!userId ? `<div class="form-group"><label class="form-label">Password *</label>
          <input class="form-control" type="password" name="password" required placeholder="Min 8 chars" minlength="8"></div>` : ''}
        <div class="form-row">
          <div class="form-group col-md-6">
            <label class="form-label">Role</label>
            <select class="form-control" name="role">
              ${['admin','manager','sales','purchase','warehouse','accountant','hrms','staff'].map(r =>
                `<option value="${r}" ${user.role===r?'selected':''}>${r.charAt(0).toUpperCase()+r.slice(1)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group col-md-6">
            <label class="form-label">Branch</label>
            <select class="form-control" name="branch">
              <option value="">All Branches</option>
              ${branchList.map(b => `<option value="${b._id}" ${user.branch?._id===b._id?'selected':''}>${b.name}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-group"><label class="form-label">Phone</label>
          <input class="form-control" name="phone" value="${user.phone||''}" placeholder="+91 XXXXX XXXXX"></div>
      </form>`;

    window.app.showModal(userId ? 'Edit User' : 'Add New User', content, async () => {
      const form = document.getElementById('userModalForm');
      if (!form.checkValidity()) { form.reportValidity(); throw new Error('Validation failed'); }
      const data = Object.fromEntries(new FormData(form).entries());
      if (!data.branch) delete data.branch;
      try {
        if (userId) {
          delete data.password;
          await window.api.put(`/users/${userId}`, data);
          window.app.showToast('User updated', 'success');
        } else {
          await window.api.post('/users', data);
          window.app.showToast('User created successfully', 'success');
        }
        this.loadUsers();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }

  async toggleUser(id, currentlyActive) {
    window.app.confirm(
      `${currentlyActive ? 'Disable' : 'Enable'} this user account?`,
      async () => {
        try {
          await window.api.put(`/users/${id}`, { isActive: !currentlyActive });
          window.app.showToast(`User ${currentlyActive ? 'disabled' : 'enabled'}`, 'success');
          this.loadUsers();
        } catch(e) { window.app.showToast(e.message, 'danger'); }
      }
    );
  }

  // ─── BRANCHES ──────────────────────────────────────────────────────────────────
  async renderBranches(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Branch Management</h1>
          <p class="page-subtitle">Manage your company's branches, locations, and GSTIN details.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="addBranchBtn"><i class="bi bi-building-add"></i> Add Branch</button>
        </div>
      </div>
      ${this._tabs('admin/branches')}
      <div class="card">
        <div class="card-body p-0" id="branchesWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    document.getElementById('addBranchBtn')?.addEventListener('click', () => this.showBranchModal());
    await this.loadBranches();
  }

  async loadBranches() {
    try {
      const res = await window.api.get('/branches');
      const branches = res.data?.branches || [];
      const wrap = document.getElementById('branchesWrap');
      if (!wrap) return;

      if (!branches.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-building" style="font-size:48px;display:block;margin-bottom:16px;"></i>
          <h3 style="font-size:16px;">No branches yet</h3>
          <p style="font-size:13px;">Add your headquarters or first branch.</p></div>`;
        return;
      }

      wrap.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px;padding:16px;">
          ${branches.map(b => `
            <div style="border:1px solid var(--color-border);border-radius:12px;padding:16px;background:var(--color-surface-raised);">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px;">
                <div>
                  <div style="font-weight:700;font-size:15px;">${b.name}</div>
                  <div style="font-size:12px;color:var(--color-primary);font-family:monospace;">${b.code||'—'}</div>
                </div>
                <div class="table-actions">
                  <button class="btn-icon sm" onclick="window.adminModule.showBranchModal('${b._id}')"><i class="bi bi-pencil"></i></button>
                  <button class="btn-icon sm" title="Switch to this branch" onclick="window.adminModule.switchBranch('${b._id}','${b.name}')">
                    <i class="bi bi-arrow-repeat"></i></button>
                </div>
              </div>
              <div style="font-size:12px;color:var(--color-text-muted);margin-bottom:8px;">
                <i class="bi bi-geo-alt"></i> ${b.address||'No address set'}
              </div>
              ${b.gstNumber ? `<div style="font-size:12px;color:var(--color-text-muted);"><i class="bi bi-file-earmark-text"></i> GSTIN: <code>${b.gstNumber}</code></div>` : ''}
              ${b.phone ? `<div style="font-size:12px;color:var(--color-text-muted);margin-top:4px;"><i class="bi bi-telephone"></i> ${b.phone}</div>` : ''}
            </div>`).join('')}
        </div>`;
    } catch(e) {
      document.getElementById('branchesWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  showBranchModal(branchId = null) {
    const content = `
      <form id="branchModalForm">
        <div class="form-row">
          <div class="form-group col-md-7"><label class="form-label">Branch Name *</label>
            <input class="form-control" name="name" required placeholder="e.g. Mumbai Head Office"></div>
          <div class="form-group col-md-5"><label class="form-label">Branch Code *</label>
            <input class="form-control" name="code" required placeholder="e.g. MUM-HO" style="text-transform:uppercase;"></div>
        </div>
        <div class="form-group"><label class="form-label">Address</label>
          <textarea class="form-control" name="address" rows="2" placeholder="Full address..."></textarea></div>
        <div class="form-row">
          <div class="form-group col-md-6"><label class="form-label">Phone</label>
            <input class="form-control" name="phone" placeholder="+91 XXXXX XXXXX"></div>
          <div class="form-group col-md-6"><label class="form-label">Email</label>
            <input class="form-control" type="email" name="email" placeholder="branch@company.com"></div>
        </div>
        <div class="form-group"><label class="form-label">GSTIN</label>
          <input class="form-control" name="gstNumber" placeholder="e.g. 07AAAAA1111A1Z1" style="text-transform:uppercase;"></div>
      </form>`;

    window.app.showModal(branchId ? 'Edit Branch' : 'Add New Branch', content, async () => {
      const form = document.getElementById('branchModalForm');
      if (!form.checkValidity()) { form.reportValidity(); throw new Error('Validation failed'); }
      const data = Object.fromEntries(new FormData(form).entries());
      try {
        if (branchId) {
          await window.api.put(`/branches/${branchId}`, data);
          window.app.showToast('Branch updated', 'success');
        } else {
          await window.api.post('/branches', data);
          window.app.showToast('Branch created', 'success');
        }
        this.loadBranches();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }

  switchBranch(id, name) {
    window.app.confirm(`Switch active branch to "${name}"?`, () => {
      try { window.auth?.changeBranch?.(id); } catch(e) {}
      localStorage.setItem('inventra_activeBranchId', id);
      localStorage.setItem('inventra_activeBranchName', name);
      window.app.showToast(`Active branch: ${name}`, 'success');
    });
  }

  // ─── AUDIT LOG ────────────────────────────────────────────────────────────────
  async renderAuditLog(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Audit Log</h1>
          <p class="page-subtitle">Track all system events, user actions, and security events.</p>
        </div>
        <div class="page-header-actions">
          <select class="form-control form-control-sm" id="auditActionFilter" style="width:150px;">
            <option value="">All Actions</option>
            <option value="CREATE">Creates</option>
            <option value="UPDATE">Updates</option>
            <option value="DELETE">Deletes</option>
            <option value="LOGIN">Logins</option>
            <option value="EXPORT">Exports</option>
          </select>
          <button class="btn btn-outline btn-sm" id="refreshAuditBtn"><i class="bi bi-arrow-repeat"></i> Refresh</button>
        </div>
      </div>
      ${this._tabs('admin/audit')}
      <div class="card">
        <div class="card-body p-0" id="auditWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    document.getElementById('auditActionFilter')?.addEventListener('change', () => this.loadAuditLog());
    document.getElementById('refreshAuditBtn')?.addEventListener('click', () => this.loadAuditLog());
    await this.loadAuditLog();
  }

  async loadAuditLog() {
    const action = document.getElementById('auditActionFilter')?.value || '';
    try {
      const res = await window.api.get(`/audit-logs?limit=50${action ? `&action=${action}` : ''}`).catch(() => ({ data: { logs:[] } }));
      const logs = res.data?.logs || [];
      const wrap = document.getElementById('auditWrap');
      if (!wrap) return;

      if (!logs.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-journal-text" style="font-size:48px;display:block;margin-bottom:16px;"></i>
          <p>No audit events recorded yet.</p></div>`;
        return;
      }

      wrap.innerHTML = `
        <div style="overflow-x:auto;">
          <table class="data-table">
            <thead><tr><th>Timestamp</th><th>User</th><th>Action</th><th>Module</th><th>Details</th><th>IP</th></tr></thead>
            <tbody>
              ${logs.map(l => `<tr>
                <td style="font-size:12px;white-space:nowrap;">${new Date(l.createdAt||l.timestamp).toLocaleString('en-IN')}</td>
                <td>${l.user?.name||l.userName||'System'}</td>
                <td><span class="badge badge-${l.action==='DELETE'?'danger':l.action==='LOGIN'?'success':l.action==='UPDATE'?'warning':'info'}" style="font-size:10px;">${l.action||'—'}</span></td>
                <td style="font-size:12px;">${l.module||l.entity||'—'}</td>
                <td style="font-size:12px;max-width:220px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${l.description||''}">${l.description||l.details||'—'}</td>
                <td style="font-size:11px;color:var(--color-text-muted);">${l.ipAddress||'—'}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>`;
    } catch(e) {
      document.getElementById('auditWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }
}

window.AdminModule = AdminModule;
window.adminModule = new AdminModule();
