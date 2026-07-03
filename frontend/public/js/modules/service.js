/**
 * Inventra ERP X — Service Management Module
 * Tickets, SLA, Technician Assignment, Parts, Billing
 */
class ServiceModule {
  constructor() {
    this.ticketTable = null;
    this._statsChart = null;
  }

  async render(subModule, query, container) {
    const editId = query.action?.startsWith('view:') ? query.action.split(':')[1] : null;
    if (editId) return this.renderTicketDetail(container, editId);
    if (query.action === 'new') return this.renderTicketForm(container);

    switch (subModule) {
      case 'kanban':  return this.renderKanban(container);
      case 'sla':     return this.renderSLAConfig(container);
      default:        return this.renderTicketList(container, query);
    }
  }

  destroy() {
    if (this.ticketTable) { try { this.ticketTable.destroy(); } catch(e){} }
    if (this._statsChart) { try { this._statsChart.destroy(); } catch(e){} }
  }

  // ─── Ticket List ─────────────────────────────────────────────────────────────
  async renderTicketList(container, query = {}) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Service Management</h1>
          <p class="page-subtitle">Manage service tickets, track SLAs, and ensure customer satisfaction.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" id="kanbanViewBtn"><i class="bi bi-kanban"></i> Kanban</button>
          <button class="btn btn-primary" id="newTicketBtn"><i class="bi bi-plus-lg"></i> New Ticket</button>
        </div>
      </div>

      <!-- Stats Row -->
      <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:16px;margin-bottom:24px;" id="serviceKpis">
        ${Array(5).fill('<div class="card"><div class="card-body" style="padding:16px;"><div class="skeleton" style="height:56px;border-radius:8px;"></div></div></div>').join('')}
      </div>

      <!-- Sub-nav -->
      <div class="tabs-pill" style="margin-bottom:16px;">
        <button class="tab-item active" data-service-tab="list">List View</button>
        <button class="tab-item" data-service-tab="kanban">Kanban</button>
        <button class="tab-item" data-service-tab="sla">SLA Config</button>
      </div>

      <!-- Filters -->
      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:12px 16px;display:flex;gap:12px;flex-wrap:wrap;align-items:center;">
          <select class="form-control form-control-sm" id="ticketStatusFilter" style="width:140px;">
            <option value="">All Status</option>
            <option value="new">New</option>
            <option value="assigned">Assigned</option>
            <option value="in_progress">In Progress</option>
            <option value="waiting_for_parts">Waiting Parts</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
          <select class="form-control form-control-sm" id="ticketPriorityFilter" style="width:130px;">
            <option value="">All Priority</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <input type="text" class="form-control form-control-sm" id="ticketSearch" placeholder="Search tickets..." style="width:220px;">
          <div style="margin-left:auto;">
            <button class="btn btn-outline btn-sm" id="slaBreachFilter" data-active="false">
              <i class="bi bi-exclamation-triangle text-danger"></i> SLA Breached
            </button>
          </div>
        </div>
      </div>

      <!-- Ticket Table -->
      <div class="card">
        <div class="card-body p-0" id="ticketTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    // Event handlers
    document.getElementById('newTicketBtn')?.addEventListener('click', () => window.app.navigate('service/tickets', { action: 'new' }));
    document.getElementById('kanbanViewBtn')?.addEventListener('click', () => window.app.navigate('service/kanban'));
    ['ticketStatusFilter', 'ticketPriorityFilter'].forEach(id => {
      document.getElementById(id)?.addEventListener('change', () => this.loadTickets());
    });
    document.getElementById('ticketSearch')?.addEventListener('input', this._debounce(() => this.loadTickets(), 400));
    container.querySelectorAll('[data-service-tab]').forEach(btn => {
      btn.addEventListener('click', () => window.app.navigate(`service/${btn.dataset.serviceTab}`));
    });

    await Promise.all([this.loadServiceStats(), this.loadTickets()]);
  }

  async loadServiceStats() {
    try {
      const res = await window.api.get('/service-management/stats');
      const s = res.data;
      const sc = s.statusCounts || {};
      document.getElementById('serviceKpis').innerHTML = `
        ${this._kpiCard('Total Open', Object.entries(sc).filter(([k]) => !['closed','cancelled'].includes(k)).reduce((a,[,v])=>a+v,0), 'bi-ticket', '#6366f1')}
        ${this._kpiCard('New', sc.new || 0, 'bi-plus-circle', '#3b82f6')}
        ${this._kpiCard('In Progress', (sc.assigned||0)+(sc.in_progress||0), 'bi-gear', '#f59e0b')}
        ${this._kpiCard('Resolved Today', sc.resolved || 0, 'bi-check-circle', '#10b981')}
        ${this._kpiCard('SLA Breached', s.slaBreaches || 0, 'bi-exclamation-triangle', '#ef4444')}
      `;
    } catch(e) {}
  }

  async loadTickets() {
    const status = document.getElementById('ticketStatusFilter')?.value || '';
    const priority = document.getElementById('ticketPriorityFilter')?.value || '';
    const search = document.getElementById('ticketSearch')?.value || '';

    try {
      const res = await window.api.get(`/service-management/tickets?status=${status}&priority=${priority}&search=${encodeURIComponent(search)}&limit=50`);
      const tickets = res.data?.tickets || [];
      const wrap = document.getElementById('ticketTableWrap');
      if (!wrap) return;

      if (!tickets.length) {
        wrap.innerHTML = this._emptyState('No tickets found', 'bi-ticket', 'All clear! No service tickets at the moment.');
        return;
      }

      wrap.innerHTML = `
        <div style="overflow-x:auto;">
          <table class="data-table" id="ticketTable">
            <thead><tr>
              <th>Ticket #</th><th>Title</th><th>Customer</th><th>Priority</th>
              <th>Assigned To</th><th>SLA Due</th><th>Status</th><th>Created</th><th>Actions</th>
            </tr></thead>
            <tbody>
              ${tickets.map(t => `
                <tr class="${t.slaBreached ? 'table-row-danger' : t.slaWarning ? 'table-row-warning' : ''}">
                  <td>
                    <a href="#" class="auth-link" onclick="window.serviceModule.viewTicket('${t._id}');return false;">
                      <strong>${t.ticketNo}</strong>
                    </a>
                    ${t.slaBreached ? '<span class="badge badge-danger" style="font-size:10px;margin-left:4px;">SLA!</span>' : ''}
                  </td>
                  <td style="max-width:220px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${t.title}">${t.title}</td>
                  <td>${t.customer?.name || t.customerName || '—'}</td>
                  <td>${this._priorityBadge(t.priority)}</td>
                  <td>${t.assignedTo?.name || '<span class="text-muted">Unassigned</span>'}</td>
                  <td>${t.slaResolutionDue ? `<span style="color:${t.slaBreached?'var(--color-danger)':t.slaWarning?'var(--color-warning)':'inherit'}">${new Date(t.slaResolutionDue).toLocaleString('en-IN')}</span>` : '—'}</td>
                  <td>${this._statusBadge(t.status)}</td>
                  <td>${new Date(t.createdAt).toLocaleDateString('en-IN')}</td>
                  <td>
                    <div class="table-actions">
                      <button class="btn-icon sm" title="View" onclick="window.serviceModule.viewTicket('${t._id}')"><i class="bi bi-eye"></i></button>
                      <button class="btn-icon sm" title="Edit Status" onclick="window.serviceModule.quickUpdateStatus('${t._id}','${t.status}')"><i class="bi bi-pencil"></i></button>
                    </div>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`;

      if (window.$ && $.fn.DataTable) {
        this.ticketTable = $('#ticketTable').DataTable({ dom: 'tp', pageLength: 20, responsive: true, destroy: true, searching: false, order: [[7,'desc']] });
      }
    } catch(e) {
      document.getElementById('ticketTableWrap').innerHTML = this._errorState(e.message);
    }
  }

  // ─── Kanban View ─────────────────────────────────────────────────────────────
  async renderKanban(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Service Kanban</h1>
          <p class="page-subtitle">Drag-and-drop ticket management by status.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" onclick="window.app.navigate('service/tickets')"><i class="bi bi-list"></i> List View</button>
          <button class="btn btn-primary" onclick="window.app.navigate('service/tickets',{action:'new'})"><i class="bi bi-plus-lg"></i> New Ticket</button>
        </div>
      </div>
      <div style="display:flex;gap:12px;overflow-x:auto;padding-bottom:16px;min-height:500px;" id="kanbanBoard">
        <div class="loading-state" style="width:100%;"><div class="spinner"></div></div>
      </div>`;

    await this.loadKanban();
  }

  async loadKanban() {
    const statuses = ['new', 'assigned', 'in_progress', 'waiting_for_parts', 'waiting_for_customer', 'resolved', 'closed'];
    const statusLabels = { new:'New', assigned:'Assigned', in_progress:'In Progress', waiting_for_parts:'Waiting Parts', waiting_for_customer:'Waiting Customer', resolved:'Resolved', closed:'Closed' };
    const statusColors = { new:'#6366f1', assigned:'#3b82f6', in_progress:'#f59e0b', waiting_for_parts:'#ef4444', waiting_for_customer:'#8b5cf6', resolved:'#10b981', closed:'#6b7280' };

    try {
      const res = await window.api.get('/service-management/tickets?limit=200');
      const tickets = res.data?.tickets || [];

      const grouped = {};
      statuses.forEach(s => grouped[s] = tickets.filter(t => t.status === s));

      document.getElementById('kanbanBoard').innerHTML = statuses.map(s => `
        <div style="min-width:240px;max-width:240px;background:var(--color-surface);border-radius:12px;padding:12px;border:1px solid var(--color-border);">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
            <span style="font-weight:600;font-size:13px;color:${statusColors[s]}">${statusLabels[s]}</span>
            <span style="background:${statusColors[s]}20;color:${statusColors[s]};border-radius:99px;padding:2px 8px;font-size:11px;font-weight:600;">${grouped[s].length}</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${grouped[s].map(t => `
              <div style="background:var(--color-surface-raised);border-radius:8px;padding:10px;border:1px solid var(--color-border);cursor:pointer;" onclick="window.serviceModule.viewTicket('${t._id}')">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:6px;">
                  <span style="font-size:11px;color:var(--color-text-muted);">${t.ticketNo}</span>
                  ${this._priorityBadge(t.priority)}
                </div>
                <div style="font-size:13px;font-weight:500;margin-bottom:6px;line-height:1.3;">${t.title}</div>
                <div style="font-size:11px;color:var(--color-text-muted);">${t.customer?.name || t.customerName || 'No customer'}</div>
                ${t.assignedTo ? `<div style="margin-top:6px;font-size:11px;color:var(--color-primary);"><i class="bi bi-person"></i> ${t.assignedTo.name}</div>` : ''}
                ${t.slaBreached ? '<div style="margin-top:4px;font-size:11px;color:var(--color-danger);"><i class="bi bi-exclamation-triangle"></i> SLA Breached</div>' : ''}
              </div>`).join('')}
            ${grouped[s].length === 0 ? '<div style="text-align:center;padding:20px;color:var(--color-text-muted);font-size:12px;">No tickets</div>' : ''}
          </div>
        </div>`).join('');
    } catch(e) {
      document.getElementById('kanbanBoard').innerHTML = this._errorState(e.message);
    }
  }

  // ─── Ticket Form ─────────────────────────────────────────────────────────────
  async renderTicketForm(container, ticketId = null) {
    let ticket = null;
    if (ticketId) {
      try { const r = await window.api.get(`/service-management/tickets/${ticketId}`); ticket = r.data; } catch(e){}
    }

    const customers = await window.api.get('/customers?limit=100').catch(() => ({ data: { customers: [] } }));
    const custList = customers.data?.customers || [];
    const employees = await window.api.get('/hrms/employees?limit=100').catch(() => ({ data: { employees: [] } }));
    const empList = employees.data?.employees || [];
    const t = ticket || {};

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('service/tickets');return false;"><i class="bi bi-arrow-left"></i> Back</a>
          <h1 class="page-title" style="margin-top:12px;">${ticketId ? `Edit Ticket ${t.ticketNo}` : 'New Service Ticket'}</h1>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="saveTicketBtn"><i class="bi bi-check-lg"></i> Create Ticket</button>
        </div>
      </div>
      <form id="ticketForm">
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Issue Details</span></div>
              <div class="card-body">
                <div class="form-group"><label class="form-label">Title *</label><input class="form-control" name="title" value="${t.title||''}" required placeholder="Brief description of the issue"></div>
                <div class="form-group"><label class="form-label">Description *</label><textarea class="form-control" name="description" rows="4" required placeholder="Detailed description...">${t.description||''}</textarea></div>
                <div class="form-row">
                  <div class="form-group col-md-6">
                    <label class="form-label">Type</label>
                    <select class="form-control" name="type">
                      ${['complaint','request','inquiry','maintenance','installation'].map(tp => `<option value="${tp}" ${t.type===tp?'selected':''}>${tp.charAt(0).toUpperCase()+tp.slice(1)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="form-group col-md-6">
                    <label class="form-label">Source</label>
                    <select class="form-control" name="source">
                      ${['email','phone','walk_in','portal','whatsapp','other'].map(s => `<option value="${s}" ${t.source===s?'selected':''}>${s.replace('_',' ')}</option>`).join('')}
                    </select>
                  </div>
                </div>
                <div class="form-group"><label class="form-label">Category</label><input class="form-control" name="category" value="${t.category||''}" placeholder="e.g. Hardware, Software, Network, Billing"></div>
                <div class="form-row">
                  <div class="form-group col-md-6"><label class="form-label">Model / Product No</label><input class="form-control" name="modelNo" value="${t.modelNo||''}"></div>
                  <div class="form-group col-md-6"><label class="form-label">Serial Number</label><input class="form-control" name="serialNumber" value="${t.serialNumber||''}"></div>
                </div>
              </div>
            </div>
          </div>
          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Customer & Assignment</span></div>
              <div class="card-body">
                <div class="form-group">
                  <label class="form-label">Customer</label>
                  <select class="form-control" name="customer">
                    <option value="">Walk-in / Ad-hoc</option>
                    ${custList.map(c => `<option value="${c._id}" ${t.customer?._id===c._id?'selected':''}>${c.name}</option>`).join('')}
                  </select>
                </div>
                <div class="form-group"><label class="form-label">Customer Name</label><input class="form-control" name="customerName" value="${t.customerName||''}"></div>
                <div class="form-group"><label class="form-label">Customer Phone</label><input class="form-control" name="customerPhone" value="${t.customerPhone||''}"></div>
                <div class="form-group"><label class="form-label">Customer Email</label><input class="form-control" type="email" name="customerEmail" value="${t.customerEmail||''}"></div>
              </div>
            </div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Priority & Assignment</span></div>
              <div class="card-body">
                <div class="form-group">
                  <label class="form-label">Priority *</label>
                  <select class="form-control" name="priority" required>
                    <option value="low" ${t.priority==='low'?'selected':''}>🟢 Low</option>
                    <option value="medium" ${!t.priority||t.priority==='medium'?'selected':''}>🟡 Medium</option>
                    <option value="high" ${t.priority==='high'?'selected':''}>🟠 High</option>
                    <option value="critical" ${t.priority==='critical'?'selected':''}>🔴 Critical</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Assign To Technician</label>
                  <select class="form-control" name="assignedTo">
                    <option value="">Unassigned</option>
                    ${empList.map(e => `<option value="${e._id}" ${t.assignedTo?._id===e._id?'selected':''}>${e.name} — ${e.designation||'Technician'}</option>`).join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Warranty Status</label>
                  <select class="form-control" name="warrantyStatus">
                    <option value="unknown" ${!t.warrantyStatus||t.warrantyStatus==='unknown'?'selected':''}>Unknown</option>
                    <option value="in_warranty" ${t.warrantyStatus==='in_warranty'?'selected':''}>In Warranty</option>
                    <option value="out_of_warranty" ${t.warrantyStatus==='out_of_warranty'?'selected':''}>Out of Warranty</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label form-check-label" style="display:flex;gap:8px;align-items:center;">
                    <input type="checkbox" name="isBillable" ${t.isBillable!==false?'checked':''}>
                    Billable to Customer
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>`;

    document.getElementById('saveTicketBtn')?.addEventListener('click', async () => {
      const form = document.getElementById('ticketForm');
      if (!form.checkValidity()) { form.reportValidity(); return; }
      const data = Object.fromEntries(new FormData(form).entries());
      data.isBillable = !!form.querySelector('[name=isBillable]')?.checked;
      if (data.assignedTo) data.status = 'assigned';
      try {
        if (ticketId) {
          await window.api.put(`/service-management/tickets/${ticketId}`, data);
          window.app.showToast('Ticket updated', 'success');
        } else {
          await window.api.post('/service-management/tickets', data);
          window.app.showToast('Ticket created successfully', 'success');
        }
        window.app.navigate('service/tickets');
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  // ─── Ticket Detail ───────────────────────────────────────────────────────────
  async renderTicketDetail(container, ticketId) {
    try {
      const res = await window.api.get(`/service-management/tickets/${ticketId}`);
      const t = res.data;

      container.innerHTML = `
        <div class="page-header">
          <div class="page-header-left">
            <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('service/tickets');return false;"><i class="bi bi-arrow-left"></i> Back</a>
            <h1 class="page-title" style="margin-top:12px;">${t.ticketNo} — ${t.title}</h1>
          </div>
          <div class="page-header-actions">
            ${this._statusBadge(t.status)}
            <button class="btn btn-outline btn-sm" onclick="window.serviceModule.showStatusUpdate('${t._id}','${t.status}')"><i class="bi bi-arrow-right-circle"></i> Update Status</button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
          <!-- Main -->
          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Issue Description</span></div>
              <div class="card-body">
                <p style="white-space:pre-line;">${t.description}</p>
                ${t.relatedProduct ? `<div style="margin-top:12px;padding:10px;background:var(--color-surface-overlay);border-radius:8px;"><strong>Product:</strong> ${t.relatedProduct.name}</div>` : ''}
                ${t.serialNumber ? `<div><strong>Serial:</strong> ${t.serialNumber}</div>` : ''}
              </div>
            </div>

            <!-- Timeline -->
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Timeline</span></div>
              <div class="card-body">
                <div id="ticketTimeline">
                  ${(t.timeline||[]).map(e => `
                    <div style="display:flex;gap:12px;margin-bottom:16px;">
                      <div style="width:32px;height:32px;border-radius:50%;background:var(--color-surface-overlay);display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:12px;font-weight:600;">${(e.userName||'?')[0].toUpperCase()}</div>
                      <div>
                        <div style="font-size:13px;font-weight:500;">${e.userName || 'System'} <span style="color:var(--color-text-muted);font-size:12px;">${new Date(e.createdAt).toLocaleString('en-IN')}</span></div>
                        <div style="font-size:12px;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:0.5px;">${e.action}</div>
                        ${e.note ? `<div style="margin-top:4px;font-size:13px;">${e.note}</div>` : ''}
                        ${e.isInternal ? '<span class="badge badge-warning" style="font-size:10px;">Internal Note</span>' : ''}
                      </div>
                    </div>`).join('')}
                </div>
                <!-- Add comment -->
                <div style="border-top:1px solid var(--color-border);padding-top:16px;margin-top:8px;">
                  <textarea class="form-control" id="newTimelineNote" rows="2" placeholder="Add a note or update..."></textarea>
                  <div style="display:flex;gap:8px;margin-top:8px;">
                    <button class="btn btn-primary btn-sm" onclick="window.serviceModule.addNote('${t._id}')">Add Note</button>
                    <label class="form-check-label" style="display:flex;gap:6px;align-items:center;font-size:13px;">
                      <input type="checkbox" id="internalNote"> Internal Only
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Sidebar -->
          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Details</span></div>
              <div class="card-body" style="font-size:13px;">
                <table style="width:100%;border-collapse:collapse;">
                  ${[
                    ['Priority', this._priorityBadge(t.priority)],
                    ['Customer', t.customer?.name || t.customerName || '—'],
                    ['Phone', t.customerPhone || '—'],
                    ['Email', t.customerEmail || '—'],
                    ['Assigned To', t.assignedTo?.name || '<span class="text-muted">Unassigned</span>'],
                    ['Source', t.source || '—'],
                    ['Type', t.type || '—'],
                    ['Category', t.category || '—'],
                    ['Warranty', t.warrantyStatus?.replace('_',' ') || '—'],
                    ['SLA Response Due', t.slaResponseDue ? new Date(t.slaResponseDue).toLocaleString('en-IN') : '—'],
                    ['SLA Resolution Due', t.slaResolutionDue ? `<span style="color:${t.slaBreached?'var(--color-danger)':'inherit'}">${new Date(t.slaResolutionDue).toLocaleString('en-IN')}</span>` : '—'],
                    ['Created', new Date(t.createdAt).toLocaleString('en-IN')],
                    ['Resolved', t.resolvedAt ? new Date(t.resolvedAt).toLocaleString('en-IN') : '—']
                  ].map(([k,v]) => `<tr><td style="padding:5px 0;color:var(--color-text-muted);vertical-align:top;">${k}</td><td style="padding:5px 0 5px 12px;">${v}</td></tr>`).join('')}
                </table>
              </div>
            </div>

            ${t.isBillable ? `
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Billing</span></div>
              <div class="card-body" style="font-size:13px;">
                <table style="width:100%;">
                  <tr><td style="color:var(--color-text-muted);">Labor Hours</td><td style="text-align:right;">${t.laborHours} hrs @ ₹${t.laborRate}/hr</td></tr>
                  <tr><td style="color:var(--color-text-muted);">Labor Cost</td><td style="text-align:right;">₹${(t.laborCost||0).toLocaleString('en-IN')}</td></tr>
                  <tr><td style="color:var(--color-text-muted);">Parts Cost</td><td style="text-align:right;">₹${(t.partsCost||0).toLocaleString('en-IN')}</td></tr>
                  <tr><td style="color:var(--color-text-muted);">Other</td><td style="text-align:right;">₹${(t.otherCharges||0).toLocaleString('en-IN')}</td></tr>
                  <tr style="border-top:1px solid var(--color-border);"><td><strong>Total Bill</strong></td><td style="text-align:right;"><strong>₹${(t.totalBill||0).toLocaleString('en-IN')}</strong></td></tr>
                </table>
                ${!t.invoiced && ['resolved','closed'].includes(t.status) ? `<button class="btn btn-primary btn-sm" style="width:100%;margin-top:12px;" onclick="window.app.showToast('Invoice generation coming soon','info')"><i class="bi bi-file-earmark-text"></i> Generate Invoice</button>` : ''}
              </div>
            </div>` : ''}

            ${t.rating ? `
            <div class="card">
              <div class="card-header"><span class="card-title">Customer Feedback</span></div>
              <div class="card-body">
                <div style="font-size:24px;margin-bottom:8px;">${'★'.repeat(t.rating)}${'☆'.repeat(5-t.rating)}</div>
                <p style="font-size:13px;color:var(--color-text-muted);">${t.feedback || 'No written feedback'}</p>
              </div>
            </div>` : ''}
          </div>
        </div>`;
    } catch(e) {
      container.innerHTML = this._errorState(e.message);
    }
  }

  // ─── SLA Config ───────────────────────────────────────────────────────────────
  async renderSLAConfig(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">SLA Configuration</h1>
          <p class="page-subtitle">Define response and resolution time targets by priority.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="saveSLABtn"><i class="bi bi-check-lg"></i> Save All SLAs</button>
        </div>
      </div>
      <div class="tabs-pill" style="margin-bottom:20px;">
        <button class="tab-item" data-service-tab="list">Ticket List</button>
        <button class="tab-item" data-service-tab="kanban">Kanban</button>
        <button class="tab-item active" data-service-tab="sla">SLA Config</button>
      </div>
      <div class="card" id="slaCard">
        <div class="loading-state"><div class="spinner"></div></div>
      </div>`;

    container.querySelectorAll('[data-service-tab]').forEach(btn => {
      btn.addEventListener('click', () => window.app.navigate(`service/${btn.dataset.serviceTab}`));
    });

    try {
      const res = await window.api.get('/service-management/sla');
      const configs = res.data || [];
      const priorities = ['critical', 'high', 'medium', 'low'];

      document.getElementById('slaCard').innerHTML = `
        <div class="card-body">
          <table style="width:100%;border-collapse:collapse;">
            <thead>
              <tr style="border-bottom:2px solid var(--color-border);">
                <th style="padding:12px;text-align:left;">Priority</th>
                <th style="padding:12px;text-align:left;">Response Time (hours)</th>
                <th style="padding:12px;text-align:left;">Resolution Time (hours)</th>
              </tr>
            </thead>
            <tbody id="slaTable">
              ${priorities.map(p => {
                const c = configs.find(x => x.priority === p) || {};
                const colors = { critical:'#ef4444', high:'#f59e0b', medium:'#6366f1', low:'#10b981' };
                return `
                  <tr style="border-bottom:1px solid var(--color-border);">
                    <td style="padding:16px;">
                      <span style="display:inline-flex;align-items:center;gap:8px;">
                        <span style="width:10px;height:10px;border-radius:50%;background:${colors[p]};"></span>
                        <strong style="text-transform:capitalize;">${p}</strong>
                      </span>
                    </td>
                    <td style="padding:16px;">
                      <input type="number" class="form-control" data-priority="${p}" data-field="responseTimeHours" value="${c.responseTimeHours||''}" placeholder="e.g. 2" style="width:120px;">
                    </td>
                    <td style="padding:16px;">
                      <input type="number" class="form-control" data-priority="${p}" data-field="resolutionTimeHours" value="${c.resolutionTimeHours||''}" placeholder="e.g. 8" style="width:120px;">
                    </td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>`;

      document.getElementById('saveSLABtn')?.addEventListener('click', async () => {
        const inputs = document.querySelectorAll('#slaTable input');
        const data = {};
        inputs.forEach(inp => {
          const p = inp.dataset.priority;
          if (!data[p]) data[p] = { priority: p };
          data[p][inp.dataset.field] = parseInt(inp.value) || 0;
        });
        try {
          await Promise.all(Object.values(data).map(d => window.api.post('/service-management/sla', d)));
          window.app.showToast('SLA configuration saved', 'success');
        } catch(e) { window.app.showToast(e.message, 'danger'); }
      });
    } catch(e) {
      document.getElementById('slaCard').innerHTML = this._errorState(e.message);
    }
  }

  // ─── Quick Actions ──────────────────────────────────────────────────────────
  viewTicket(id) { window.app.navigate('service/tickets', { action: `view:${id}` }); }

  async quickUpdateStatus(id, currentStatus) {
    const statuses = ['new','assigned','in_progress','waiting_for_parts','waiting_for_customer','resolved','closed','cancelled'];
    const nextStatus = statuses[statuses.indexOf(currentStatus) + 1] || currentStatus;
    const content = `
      <div class="form-group">
        <label class="form-label">New Status</label>
        <select class="form-control" id="newStatusSel">
          ${statuses.map(s => `<option value="${s}" ${s===nextStatus?'selected':''}>${s.replace(/_/g,' ')}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Note</label>
        <textarea class="form-control" id="statusNote" rows="2" placeholder="Optional note..."></textarea>
      </div>`;

    window.app.showModal('Update Ticket Status', content, async () => {
      const status = document.getElementById('newStatusSel').value;
      const note = document.getElementById('statusNote').value;
      try {
        await window.api.put(`/service-management/tickets/${id}`, { status, note });
        window.app.showToast('Status updated', 'success');
        this.loadTickets();
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }

  async addNote(id) {
    const note = document.getElementById('newTimelineNote')?.value;
    const isInternal = document.getElementById('internalNote')?.checked;
    if (!note?.trim()) { window.app.showToast('Please enter a note', 'warning'); return; }
    try {
      await window.api.post(`/service-management/tickets/${id}/timeline`, { note, isInternal });
      window.app.showToast('Note added', 'success');
      window.app.navigate('service/tickets', { action: `view:${id}` });
    } catch(e) { window.app.showToast(e.message, 'danger'); }
  }

  // ─── Badge Helpers ────────────────────────────────────────────────────────────
  _priorityBadge(p) {
    const map = { critical: 'danger', high: 'warning', medium: 'info', low: 'success' };
    return `<span class="badge badge-${map[p]||'secondary'}">${p||'—'}</span>`;
  }
  _statusBadge(s) {
    const map = { new:'info', assigned:'primary', in_progress:'warning', waiting_for_parts:'danger', waiting_for_customer:'warning', resolved:'success', closed:'secondary', cancelled:'secondary' };
    return `<span class="badge badge-${map[s]||'secondary'}">${(s||'—').replace(/_/g,' ')}</span>`;
  }
  _kpiCard(label, value, icon, color) {
    return `<div class="card"><div class="card-body" style="padding:16px;display:flex;align-items:center;gap:12px;">
      <div style="width:44px;height:44px;border-radius:12px;background:${color}20;display:flex;align-items:center;justify-content:center;flex-shrink:0;"><i class="bi ${icon}" style="font-size:20px;color:${color};"></i></div>
      <div><div style="font-size:22px;font-weight:700;color:var(--color-text-primary);">${value}</div><div style="font-size:12px;color:var(--color-text-muted);">${label}</div></div>
    </div></div>`;
  }
  _emptyState(msg, icon, sub) {
    return `<div style="padding:60px 20px;text-align:center;"><i class="bi ${icon}" style="font-size:48px;color:var(--color-text-muted);display:block;margin-bottom:16px;"></i><h3 style="color:var(--color-text-muted);font-size:16px;">${msg}</h3><p style="color:var(--color-text-subtle);font-size:13px;">${sub}</p></div>`;
  }
  _errorState(msg) {
    return `<div style="padding:40px;text-align:center;color:var(--color-danger);">${msg}</div>`;
  }
  _debounce(fn, delay) {
    let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), delay); };
  }
}

window.ServiceModule = ServiceModule;
window.serviceModule = new ServiceModule();
