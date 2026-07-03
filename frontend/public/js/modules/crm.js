/**
 * Inventra ERP X — CRM Module
 * Leads · Opportunities · Activities · Pipeline Kanban · Follow-ups
 */
class CRMModule {
  constructor() { this._charts = []; }

  async render(subModule, query, container) {
    this._destroyCharts();
    switch (subModule) {
      case 'opportunities': return this.renderOpportunities(container, query);
      case 'activities':    return this.renderActivities(container);
      case 'pipeline':      return this.renderPipeline(container);
      default:              return this.renderLeads(container, query);
    }
  }

  destroy() { this._destroyCharts(); }
  _destroyCharts() { this._charts.forEach(c => { try { c.destroy(); } catch(e){} }); this._charts = []; }

  _tabs(active) {
    return `<div class="tabs-pill" style="margin-bottom:20px;">
      ${[['crm/leads','Leads'],['crm/pipeline','Pipeline'],['crm/opportunities','Opportunities'],['crm/activities','Activities']].map(([r,l]) =>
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

  _stageBadge(s) {
    const map = { new:'info', contacted:'primary', qualified:'warning', proposal:'warning', negotiation:'warning', won:'success', lost:'danger', inactive:'secondary' };
    return `<span class="badge badge-${map[s]||'secondary'}">${(s||'new').replace(/_/g,' ')}</span>`;
  }

  // ─── LEADS LIST ──────────────────────────────────────────────────────────────
  async renderLeads(container, query = {}) {
    if (query.action === 'new') return this.renderLeadForm(container);
    if (query.action?.startsWith('view:')) return this.renderLeadDetail(container, query.action.split(':')[1]);

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Sales Leads</h1>
          <p class="page-subtitle">Track potential customers and qualify them through your funnel.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-outline" onclick="window.app.navigate('crm/pipeline')"><i class="bi bi-kanban"></i> Pipeline</button>
          <button class="btn btn-primary" onclick="window.app.navigate('crm/leads',{action:'new'})"><i class="bi bi-plus-lg"></i> New Lead</button>
        </div>
      </div>
      ${this._tabs('crm/leads')}
      <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-bottom:20px;" id="leadKpis">
        ${Array(5).fill(0).map(() => `<div class="card"><div class="card-body p-3"><div class="skeleton" style="height:50px;border-radius:8px;"></div></div></div>`).join('')}
      </div>
      <div class="card" style="margin-bottom:16px;">
        <div class="card-body" style="padding:10px 16px;display:flex;gap:12px;flex-wrap:wrap;align-items:center;">
          <select class="form-control form-control-sm" id="leadStageFilter" style="width:140px;">
            <option value="">All Stages</option>
            <option value="new">New</option><option value="contacted">Contacted</option>
            <option value="qualified">Qualified</option><option value="proposal">Proposal</option>
            <option value="negotiation">Negotiation</option><option value="won">Won</option>
            <option value="lost">Lost</option>
          </select>
          <select class="form-control form-control-sm" id="leadSourceFilter" style="width:130px;">
            <option value="">All Sources</option>
            <option value="website">Website</option><option value="referral">Referral</option>
            <option value="cold_call">Cold Call</option><option value="social_media">Social Media</option>
            <option value="email">Email</option><option value="walk_in">Walk-in</option>
          </select>
          <input type="text" class="form-control form-control-sm" id="leadSearch" placeholder="Search leads..." style="width:220px;">
        </div>
      </div>
      <div class="card">
        <div class="card-body p-0" id="leadsTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    ['leadStageFilter','leadSourceFilter'].forEach(id => {
      document.getElementById(id)?.addEventListener('change', () => this.loadLeads());
    });
    document.getElementById('leadSearch')?.addEventListener('input',
      this._debounce(() => this.loadLeads(), 400));
    await Promise.all([this.loadLeadKPIs(), this.loadLeads()]);
  }

  async loadLeadKPIs() {
    try {
      const res = await window.api.get('/crm/leads?limit=500');
      const leads = res.data?.leads || [];
      const byStage = s => leads.filter(l => l.status === s);
      const val = leads.reduce((a,l) => a+(l.estimatedValue||0), 0);
      document.getElementById('leadKpis').innerHTML = `
        ${this._kpi('Total Leads', leads.length, 'bi-funnel', '#6366f1')}
        ${this._kpi('Qualified', byStage('qualified').length, 'bi-patch-check', '#3b82f6')}
        ${this._kpi('In Proposal', (byStage('proposal').length+byStage('negotiation').length), 'bi-file-earmark-text', '#f59e0b')}
        ${this._kpi('Won', byStage('won').length, 'bi-trophy', '#10b981')}
        ${this._kpi('Pipeline Value', '₹'+val.toLocaleString('en-IN'), 'bi-currency-rupee', '#8b5cf6')}`;
    } catch(e) {}
  }

  async loadLeads() {
    const stage  = document.getElementById('leadStageFilter')?.value || '';
    const source = document.getElementById('leadSourceFilter')?.value || '';
    const search = document.getElementById('leadSearch')?.value || '';
    try {
      const res = await window.api.get(`/crm/leads?limit=100&status=${stage}&source=${source}&search=${encodeURIComponent(search)}`);
      const leads = res.data?.leads || [];
      const wrap  = document.getElementById('leadsTableWrap');
      if (!wrap) return;

      if (!leads.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-funnel" style="font-size:48px;display:block;margin-bottom:16px;"></i>
          <h3 style="font-size:16px;">No leads found</h3>
          <p style="font-size:13px;">Adjust your filters or add your first lead.</p></div>`;
        return;
      }

      wrap.innerHTML = `<div style="overflow-x:auto;"><table class="data-table">
        <thead><tr><th>Contact</th><th>Company</th><th>Source</th><th>Est. Value</th><th>Assigned To</th><th>Stage</th><th>Last Activity</th><th>Actions</th></tr></thead>
        <tbody>${leads.map(l => `<tr>
          <td>
            <div style="font-weight:600;">${l.name}</div>
            <div style="font-size:11px;color:var(--color-text-muted);">${l.email||''} ${l.phone ? '· '+l.phone : ''}</div>
          </td>
          <td>${l.companyName||'—'}</td>
          <td style="font-size:12px;">${(l.source||'—').replace(/_/g,' ')}</td>
          <td style="color:#10b981;font-weight:600;">₹${(l.estimatedValue||0).toLocaleString('en-IN')}</td>
          <td>${l.assignedTo?.name||'<span class="text-muted">Unassigned</span>'}</td>
          <td>${this._stageBadge(l.status)}</td>
          <td style="font-size:12px;color:var(--color-text-muted);">${l.lastActivityAt ? new Date(l.lastActivityAt).toLocaleDateString('en-IN') : '—'}</td>
          <td><div class="table-actions">
            <button class="btn-icon sm" onclick="window.app.navigate('crm/leads',{action:'view:${l._id}'})"><i class="bi bi-eye"></i></button>
            <button class="btn-icon sm" onclick="window.crmModule.quickStageUpdate('${l._id}','${l.status}')"><i class="bi bi-arrow-right-circle"></i></button>
          </div></td>
        </tr>`).join('')}
        </tbody></table></div>`;
    } catch(e) {
      document.getElementById('leadsTableWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── PIPELINE KANBAN ─────────────────────────────────────────────────────────
  async renderPipeline(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Sales Pipeline</h1>
          <p class="page-subtitle">Visual funnel — drag leads across stages.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.app.navigate('crm/leads',{action:'new'})"><i class="bi bi-plus-lg"></i> New Lead</button>
        </div>
      </div>
      ${this._tabs('crm/pipeline')}
      <div style="display:flex;gap:12px;overflow-x:auto;padding-bottom:16px;min-height:500px;" id="pipelineBoard">
        <div class="loading-state" style="width:100%;"><div class="spinner"></div></div>
      </div>`;

    await this._loadPipeline();
  }

  async _loadPipeline() {
    const stages = ['new','contacted','qualified','proposal','negotiation','won','lost'];
    const labels = { new:'New', contacted:'Contacted', qualified:'Qualified', proposal:'Proposal', negotiation:'Negotiation', won:'Won 🏆', lost:'Lost' };
    const colors = { new:'#6366f1', contacted:'#3b82f6', qualified:'#f59e0b', proposal:'#8b5cf6', negotiation:'#f59e0b', won:'#10b981', lost:'#ef4444' };
    try {
      const res = await window.api.get('/crm/leads?limit=500');
      const leads = res.data?.leads || [];
      const grouped = {};
      stages.forEach(s => { grouped[s] = leads.filter(l => l.status === s); });

      document.getElementById('pipelineBoard').innerHTML = stages.map(s => `
        <div style="min-width:220px;max-width:220px;background:var(--color-surface);border-radius:12px;padding:12px;border:1px solid var(--color-border);">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
            <span style="font-weight:600;font-size:12px;color:${colors[s]}">${labels[s]}</span>
            <div style="display:flex;gap:6px;align-items:center;">
              <span style="font-size:11px;color:var(--color-text-muted);">₹${grouped[s].reduce((a,l)=>a+(l.estimatedValue||0),0).toLocaleString('en-IN')}</span>
              <span style="background:${colors[s]}20;color:${colors[s]};border-radius:99px;padding:2px 7px;font-size:11px;font-weight:600;">${grouped[s].length}</span>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${grouped[s].map(l => `
              <div style="background:var(--color-surface-raised);border-radius:8px;padding:10px;border:1px solid var(--color-border);cursor:pointer;"
                   onclick="window.app.navigate('crm/leads',{action:'view:${l._id}'})">
                <div style="font-size:13px;font-weight:600;margin-bottom:4px;">${l.name}</div>
                ${l.companyName ? `<div style="font-size:11px;color:var(--color-text-muted);">${l.companyName}</div>` : ''}
                <div style="display:flex;justify-content:space-between;margin-top:6px;">
                  <span style="font-size:12px;color:#10b981;font-weight:600;">₹${(l.estimatedValue||0).toLocaleString('en-IN')}</span>
                  ${l.assignedTo?.name ? `<span style="font-size:11px;color:var(--color-text-muted);">${l.assignedTo.name.split(' ')[0]}</span>` : ''}
                </div>
              </div>`).join('')}
            ${grouped[s].length === 0 ? `<div style="text-align:center;padding:20px;color:var(--color-text-muted);font-size:12px;">No leads</div>` : ''}
          </div>
        </div>`).join('');
    } catch(e) {
      document.getElementById('pipelineBoard').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── LEAD FORM ────────────────────────────────────────────────────────────────
  async renderLeadForm(container) {
    const employees = await window.api.get('/hrms/employees?limit=100').catch(() => ({ data: { employees:[] } }));
    const empList = employees.data?.employees || [];

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('crm/leads');return false;"><i class="bi bi-arrow-left"></i> Back</a>
          <h1 class="page-title" style="margin-top:12px;">New Lead</h1>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="saveLeadBtn"><i class="bi bi-check-lg"></i> Save Lead</button>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
        <div>
          <div class="card" style="margin-bottom:16px;">
            <div class="card-header"><span class="card-title">Contact Information</span></div>
            <div class="card-body">
              <form id="leadForm">
                <div class="form-row">
                  <div class="form-group col-md-6"><label class="form-label">Contact Name *</label>
                    <input class="form-control" name="name" required placeholder="Full name"></div>
                  <div class="form-group col-md-6"><label class="form-label">Company Name</label>
                    <input class="form-control" name="companyName" placeholder="Company / Organization"></div>
                </div>
                <div class="form-row">
                  <div class="form-group col-md-6"><label class="form-label">Phone</label>
                    <input class="form-control" name="phone" placeholder="+91 XXXXX XXXXX"></div>
                  <div class="form-group col-md-6"><label class="form-label">Email</label>
                    <input class="form-control" type="email" name="email" placeholder="contact@company.com"></div>
                </div>
                <div class="form-group"><label class="form-label">Website</label>
                  <input class="form-control" name="website" placeholder="https://"></div>
                <div class="form-group"><label class="form-label">Address / Location</label>
                  <input class="form-control" name="location" placeholder="City, State"></div>
                <div class="form-group"><label class="form-label">Notes</label>
                  <textarea class="form-control" name="notes" rows="3" placeholder="Initial notes, context, requirements..."></textarea></div>
              </form>
            </div>
          </div>
        </div>
        <div>
          <div class="card">
            <div class="card-header"><span class="card-title">Lead Details</span></div>
            <div class="card-body">
              <div class="form-group">
                <label class="form-label">Lead Source</label>
                <select class="form-control" name="source" form="leadForm">
                  ${['website','referral','cold_call','social_media','email','exhibition','advertisement','walk_in','other'].map(s =>
                    `<option value="${s}">${s.replace(/_/g,' ')}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Stage</label>
                <select class="form-control" name="status" form="leadForm">
                  ${['new','contacted','qualified','proposal','negotiation'].map(s =>
                    `<option value="${s}">${s}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Estimated Value (₹)</label>
                <input class="form-control" type="number" name="estimatedValue" form="leadForm" placeholder="0" min="0">
              </div>
              <div class="form-group">
                <label class="form-label">Expected Close Date</label>
                <input class="form-control" type="date" name="expectedCloseDate" form="leadForm">
              </div>
              <div class="form-group">
                <label class="form-label">Assign To</label>
                <select class="form-control" name="assignedTo" form="leadForm">
                  <option value="">Unassigned</option>
                  ${empList.map(e => `<option value="${e._id}">${e.name}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Product / Service Interest</label>
                <input class="form-control" name="productInterest" form="leadForm" placeholder="e.g. ERP Software, Bulk Orders">
              </div>
            </div>
          </div>
        </div>
      </div>`;

    document.getElementById('saveLeadBtn')?.addEventListener('click', async () => {
      const form = document.getElementById('leadForm');
      if (!form.checkValidity()) { form.reportValidity(); return; }
      const data = Object.fromEntries(new FormData(form).entries());
      if (!data.assignedTo) delete data.assignedTo;
      if (data.estimatedValue) data.estimatedValue = parseFloat(data.estimatedValue);
      try {
        await window.api.post('/crm/leads', data);
        window.app.showToast('Lead created successfully', 'success');
        window.app.navigate('crm/leads');
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  // ─── LEAD DETAIL ──────────────────────────────────────────────────────────────
  async renderLeadDetail(container, leadId) {
    try {
      const res  = await window.api.get(`/crm/leads/${leadId}`);
      const lead = res.data?.lead || res.data;

      container.innerHTML = `
        <div class="page-header">
          <div class="page-header-left">
            <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('crm/leads');return false;"><i class="bi bi-arrow-left"></i> Back</a>
            <h1 class="page-title" style="margin-top:12px;">${lead.name}</h1>
            <p class="page-subtitle">${lead.companyName||''}</p>
          </div>
          <div class="page-header-actions">
            ${this._stageBadge(lead.status)}
            <button class="btn btn-outline btn-sm" onclick="window.crmModule.quickStageUpdate('${lead._id}','${lead.status}')">
              <i class="bi bi-arrow-right-circle"></i> Update Stage
            </button>
            <button class="btn btn-primary btn-sm" onclick="window.crmModule.logActivity('${lead._id}')">
              <i class="bi bi-calendar-plus"></i> Log Activity
            </button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Contact Details</span></div>
              <div class="card-body" style="font-size:13px;">
                <table style="width:100%;">
                  ${[['Email',lead.email||'—'],['Phone',lead.phone||'—'],['Company',lead.companyName||'—'],
                     ['Website',lead.website?`<a href="${lead.website}" target="_blank">${lead.website}</a>`:'—'],
                     ['Location',lead.location||'—'],['Source',(lead.source||'—').replace(/_/g,' ')],
                     ['Assigned To',lead.assignedTo?.name||'Unassigned'],
                     ['Created',new Date(lead.createdAt).toLocaleString('en-IN')]].map(([k,v]) => `
                    <tr><td style="padding:6px 0;color:var(--color-text-muted);width:120px;">${k}</td>
                        <td style="padding:6px 0;">${v}</td></tr>`).join('')}
                </table>
                ${lead.notes ? `<div style="margin-top:12px;padding:10px;background:var(--color-surface-overlay);border-radius:8px;"><strong>Notes:</strong><p style="margin:4px 0 0;white-space:pre-line;">${lead.notes}</p></div>` : ''}
              </div>
            </div>
            <!-- Activities -->
            <div class="card">
              <div class="card-header"><span class="card-title">Activity Timeline</span></div>
              <div class="card-body" id="leadActivities">
                <div class="loading-state"><div class="spinner"></div></div>
              </div>
            </div>
          </div>
          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Opportunity</span></div>
              <div class="card-body" style="font-size:13px;">
                <div style="font-size:24px;font-weight:700;color:#10b981;margin-bottom:4px;">
                  ₹${(lead.estimatedValue||0).toLocaleString('en-IN')}</div>
                <div style="color:var(--color-text-muted);margin-bottom:12px;">Estimated Value</div>
                ${lead.expectedCloseDate ? `<div style="font-size:12px;"><i class="bi bi-calendar"></i> Expected Close: ${new Date(lead.expectedCloseDate).toLocaleDateString('en-IN')}</div>` : ''}
                ${lead.probability ? `<div style="margin-top:8px;"><div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;"><span>Win Probability</span><span>${lead.probability}%</span></div>
                  <div style="height:6px;border-radius:6px;background:var(--color-surface-overlay);"><div style="height:6px;border-radius:6px;background:#10b981;width:${lead.probability}%;"></div></div></div>` : ''}
              </div>
            </div>
            <div class="card">
              <div class="card-header"><span class="card-title">Quick Actions</span></div>
              <div class="card-body" style="display:flex;flex-direction:column;gap:8px;">
                <button class="btn btn-outline btn-sm" style="justify-content:flex-start;gap:8px;" onclick="window.crmModule.logActivity('${lead._id}')">
                  <i class="bi bi-telephone"></i> Log Call
                </button>
                <button class="btn btn-outline btn-sm" style="justify-content:flex-start;gap:8px;" onclick="window.crmModule.logActivity('${lead._id}','email')">
                  <i class="bi bi-envelope"></i> Log Email
                </button>
                <button class="btn btn-outline btn-sm" style="justify-content:flex-start;gap:8px;" onclick="window.crmModule.logActivity('${lead._id}','meeting')">
                  <i class="bi bi-people"></i> Log Meeting
                </button>
                <button class="btn btn-success btn-sm" onclick="window.crmModule.quickStageUpdate('${lead._id}','won')">
                  <i class="bi bi-trophy"></i> Mark as Won
                </button>
                <button class="btn btn-outline btn-sm text-danger" onclick="window.crmModule.quickStageUpdate('${lead._id}','lost')">
                  <i class="bi bi-x-circle"></i> Mark as Lost
                </button>
              </div>
            </div>
          </div>
        </div>`;

      this._loadLeadActivities(leadId);
    } catch(e) {
      container.innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  async _loadLeadActivities(leadId) {
    try {
      const res = await window.api.get(`/crm/activities?lead=${leadId}&limit=20`);
      const acts = res.data?.activities || [];
      document.getElementById('leadActivities').innerHTML = acts.length
        ? acts.map(a => `
          <div style="display:flex;gap:12px;margin-bottom:14px;">
            <div style="width:32px;height:32px;border-radius:50%;background:var(--color-surface-overlay);display:flex;align-items:center;justify-content:center;flex-shrink:0;">
              <i class="bi bi-${a.type==='call'?'telephone':a.type==='email'?'envelope':a.type==='meeting'?'people':'chat'}" style="font-size:13px;"></i>
            </div>
            <div>
              <div style="font-size:13px;font-weight:500;">${(a.type||'activity').replace(/_/g,' ')}</div>
              <div style="font-size:12px;color:var(--color-text-muted);">${a.assignedTo?.name||'System'} · ${new Date(a.createdAt).toLocaleString('en-IN')}</div>
              ${a.description ? `<div style="font-size:13px;margin-top:4px;color:var(--color-text-secondary);">${a.description}</div>` : ''}
            </div>
          </div>`).join('')
        : `<div style="text-align:center;padding:24px;color:var(--color-text-muted);font-size:13px;">No activities yet.<br>Log a call, email, or meeting.</div>`;
    } catch(e) {}
  }

  // ─── OPPORTUNITIES ───────────────────────────────────────────────────────────
  async renderOpportunities(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Opportunities</h1>
          <p class="page-subtitle">High-value deals in active pursuit.</p>
        </div>
      </div>
      ${this._tabs('crm/opportunities')}
      <div class="card">
        <div class="card-body p-0" id="oppsWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    try {
      const res = await window.api.get('/crm/opportunities?limit=100');
      const opps = res.data?.opportunities || [];
      document.getElementById('oppsWrap').innerHTML = opps.length
        ? `<div style="overflow-x:auto;"><table class="data-table">
          <thead><tr><th>Lead</th><th>Title</th><th>Value (₹)</th><th>Probability</th><th>Expected Close</th><th>Assigned</th><th>Status</th></tr></thead>
          <tbody>${opps.map(o => `<tr>
            <td>${o.lead?.name||'—'}</td>
            <td><strong>${o.title}</strong></td>
            <td style="color:#10b981;font-weight:600;">₹${(o.value||0).toLocaleString('en-IN')}</td>
            <td>
              <div style="display:flex;align-items:center;gap:8px;">
                <div style="flex:1;height:4px;border-radius:4px;background:var(--color-surface-overlay);">
                  <div style="height:4px;border-radius:4px;background:#6366f1;width:${o.probability||0}%;"></div></div>
                <span style="font-size:12px;white-space:nowrap;">${o.probability||0}%</span>
              </div>
            </td>
            <td>${o.expectedCloseDate ? new Date(o.expectedCloseDate).toLocaleDateString('en-IN') : '—'}</td>
            <td>${o.assignedTo?.name||'—'}</td>
            <td>${this._stageBadge(o.status)}</td>
          </tr>`).join('')}</tbody></table></div>`
        : `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No opportunities yet. Qualify leads to create opportunities.</div>`;
    } catch(e) {
      document.getElementById('oppsWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── ACTIVITIES ───────────────────────────────────────────────────────────────
  async renderActivities(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Activity Feed</h1>
          <p class="page-subtitle">All calls, emails, meetings, and tasks across your CRM.</p>
        </div>
        <div class="page-header-actions">
          <select class="form-control form-control-sm" id="actTypeFilter" style="width:140px;">
            <option value="">All Types</option>
            <option value="call">Calls</option><option value="email">Emails</option>
            <option value="meeting">Meetings</option><option value="task">Tasks</option>
          </select>
        </div>
      </div>
      ${this._tabs('crm/activities')}
      <div class="card">
        <div class="card-body p-0" id="actsWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    document.getElementById('actTypeFilter')?.addEventListener('change', () => this._loadActivities());
    await this._loadActivities();
  }

  async _loadActivities() {
    const type = document.getElementById('actTypeFilter')?.value || '';
    try {
      const res  = await window.api.get(`/crm/activities?type=${type}&limit=50`);
      const acts = res.data?.activities || [];
      document.getElementById('actsWrap').innerHTML = acts.length
        ? `<div style="overflow-x:auto;"><table class="data-table">
          <thead><tr><th>Date</th><th>Type</th><th>Lead / Contact</th><th>Description</th><th>Logged By</th></tr></thead>
          <tbody>${acts.map(a => `<tr>
            <td style="white-space:nowrap;">${new Date(a.createdAt).toLocaleString('en-IN')}</td>
            <td><span class="badge badge-info" style="font-size:10px;">${(a.type||'—').toUpperCase()}</span></td>
            <td>${a.lead?.name||a.opportunity?.title||'—'}</td>
            <td style="max-width:220px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${a.description||'—'}</td>
            <td>${a.assignedTo?.name||'System'}</td>
          </tr>`).join('')}</tbody></table></div>`
        : `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">No activities recorded yet.</div>`;
    } catch(e) {
      document.getElementById('actsWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-danger);">${e.message}</div>`;
    }
  }

  // ─── QUICK ACTIONS ───────────────────────────────────────────────────────────
  quickStageUpdate(id, currentStage) {
    const stages = ['new','contacted','qualified','proposal','negotiation','won','lost'];
    const content = `
      <div class="form-group"><label class="form-label">Move to Stage</label>
        <select class="form-control" id="newStageSelect">
          ${stages.map(s => `<option value="${s}" ${s===currentStage?'selected':''}>${s}</option>`).join('')}
        </select>
      </div>
      <div class="form-group"><label class="form-label">Note</label>
        <textarea class="form-control" id="stageNote" rows="2" placeholder="Optional note..."></textarea>
      </div>`;
    window.app.showModal('Update Lead Stage', content, async () => {
      const status = document.getElementById('newStageSelect').value;
      const note   = document.getElementById('stageNote').value;
      try {
        await window.api.put(`/crm/leads/${id}`, { status, stageNote: note });
        window.app.showToast('Lead stage updated', 'success');
        window.app.navigate('crm/leads');
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }

  logActivity(leadId, type = 'call') {
    const types = ['call','email','meeting','task','note','demo','follow_up'];
    const content = `
      <form id="activityForm">
        <div class="form-group"><label class="form-label">Activity Type</label>
          <select class="form-control" name="type">
            ${types.map(t => `<option value="${t}" ${t===type?'selected':''}>${t.replace(/_/g,' ')}</option>`).join('')}
          </select>
        </div>
        <div class="form-group"><label class="form-label">Description *</label>
          <textarea class="form-control" name="description" rows="3" required placeholder="What happened?"></textarea>
        </div>
        <div class="form-group"><label class="form-label">Next Follow-up</label>
          <input class="form-control" type="datetime-local" name="followUpDate">
        </div>
      </form>`;
    window.app.showModal('Log Activity', content, async () => {
      const form = document.getElementById('activityForm');
      if (!form.checkValidity()) { form.reportValidity(); throw new Error(); }
      const data = Object.fromEntries(new FormData(form).entries());
      data.lead = leadId;
      try {
        await window.api.post('/crm/activities', data);
        window.app.showToast('Activity logged', 'success');
        this._loadLeadActivities(leadId);
      } catch(e) { window.app.showToast(e.message, 'danger'); throw e; }
    });
  }

  _debounce(fn, delay) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), delay); }; }
}

window.CRMModule = CRMModule;
window.crmModule = new CRMModule();
