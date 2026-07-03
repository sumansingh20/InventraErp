/**
 * Inventra ERP X — Workflow Automation Module
 * Visual Rule Builder · Trigger-Action Engine · Execution History
 */
class WorkflowModule {
  constructor() { this._ruleEditor = null; }

  async render(subModule, query, container) {
    switch(subModule) {
      case 'history': return this.renderHistory(container);
      case 'edit':    return this.renderEditor(container, query.id);
      default:        return this.renderRuleList(container, query);
    }
  }

  _tabs(active) {
    return `<div class="tabs-pill" style="margin-bottom:20px;">
      ${[['workflow','Automation Rules'],['workflow/history','Execution History']].map(([r,l]) =>
        `<button class="tab-item${r===active?' active':''}" onclick="window.app.navigate('${r}')">${l}</button>`).join('')}
    </div>`;
  }

  // ─── RULE LIST ────────────────────────────────────────────────────────────────
  async renderRuleList(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Workflow Automation</h1>
          <p class="page-subtitle">Create trigger-based rules to automate repetitive business processes.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" onclick="window.app.navigate('workflow/edit')">
            <i class="bi bi-lightning-fill"></i> New Rule
          </button>
        </div>
      </div>
      ${this._tabs('workflow')}

      <!-- Starter Templates -->
      <div class="card" style="margin-bottom:20px;border:2px solid var(--color-primary)20;background:linear-gradient(135deg,var(--color-primary)08,transparent);">
        <div class="card-header" style="border-bottom:1px solid var(--color-primary)20;">
          <span class="card-title">⚡ Quick Start Templates</span>
          <span style="font-size:12px;color:var(--color-text-muted);">Apply a template to get started instantly</span>
        </div>
        <div class="card-body" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px;padding:16px;">
          ${[
            { icon:'bi-box-seam', label:'Low Stock Alert', desc:'Notify when product stock falls below threshold', trigger:'stock_low', module:'inventory' },
            { icon:'bi-cart-check', label:'PO Auto-Approve', desc:'Auto-approve POs under ₹5,000', trigger:'po_created', module:'purchase' },
            { icon:'bi-person-plus', label:'Welcome New Employee', desc:'Send onboarding email when employee is created', trigger:'employee_created', module:'hrms' },
            { icon:'bi-file-earmark-check', label:'Invoice Reminder', desc:'Alert customer 3 days before invoice due', trigger:'invoice_due_soon', module:'sales' },
            { icon:'bi-star-fill', label:'Lead Score Alert', desc:'Escalate lead when score exceeds 80', trigger:'lead_score_high', module:'crm' },
            { icon:'bi-calendar-x', label:'Leave Auto-Reject', desc:'Reject leave if headcount below minimum', trigger:'leave_submitted', module:'hrms' },
          ].map(t => `
            <div style="border:1px solid var(--color-border);border-radius:10px;padding:14px;cursor:pointer;transition:all 0.15s;background:var(--color-surface-raised);"
              onmouseover="this.style.borderColor='var(--color-primary)';this.style.boxShadow='0 0 0 3px var(--color-primary)15'"
              onmouseout="this.style.borderColor='var(--color-border)';this.style.boxShadow=''"
              onclick="window.workflowModule.createFromTemplate('${t.trigger}','${t.label}','${t.module}')">
              <i class="bi ${t.icon}" style="font-size:22px;color:var(--color-primary);margin-bottom:8px;display:block;"></i>
              <div style="font-weight:600;font-size:13px;margin-bottom:4px;">${t.label}</div>
              <div style="font-size:11px;color:var(--color-text-muted);">${t.desc}</div>
            </div>`).join('')}
        </div>
      </div>

      <!-- Active Rules -->
      <div class="card">
        <div class="card-header">
          <span class="card-title">Active Rules</span>
          <div style="display:flex;gap:8px;align-items:center;">
            <select class="form-control form-control-sm" id="wfModuleFilter" style="width:140px;">
              <option value="">All Modules</option>
              ${['inventory','sales','purchase','crm','hrms','accounting','warehouse','manufacturing'].map(m =>
                `<option value="${m}">${m.charAt(0).toUpperCase()+m.slice(1)}</option>`).join('')}
            </select>
            <select class="form-control form-control-sm" id="wfStatusFilter" style="width:110px;">
              <option value="">All Status</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </div>
        </div>
        <div class="card-body p-0" id="ruleListWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    ['wfModuleFilter','wfStatusFilter'].forEach(id =>
      document.getElementById(id)?.addEventListener('change', () => this.loadRules()));
    await this.loadRules();
  }

  async loadRules() {
    const module = document.getElementById('wfModuleFilter')?.value || '';
    const active = document.getElementById('wfStatusFilter')?.value;
    try {
      const res   = await window.api.get(`/workflow/rules?module=${module}${active!==undefined&&active!==''?'&isActive='+active:''}&limit=100`);
      const rules = res.data?.rules || [];
      const wrap  = document.getElementById('ruleListWrap');
      if (!wrap) return;

      if (!rules.length) {
        wrap.innerHTML = `
          <div style="padding:60px;text-align:center;">
            <i class="bi bi-lightning" style="font-size:48px;color:var(--color-primary);display:block;margin-bottom:16px;"></i>
            <h3 style="font-size:16px;">No automation rules yet</h3>
            <p style="font-size:13px;color:var(--color-text-muted);">Create a rule or pick a quick-start template above.</p>
            <button class="btn btn-primary btn-sm" onclick="window.app.navigate('workflow/edit')">Create First Rule</button>
          </div>`;
        return;
      }

      const triggerLabels = {
        stock_low: 'Stock Falls Below Min',
        po_created: 'PO Created',
        employee_created: 'Employee Created',
        invoice_due_soon: 'Invoice Due Soon',
        lead_score_high: 'Lead Score High',
        leave_submitted: 'Leave Submitted',
        order_placed: 'Order Placed',
        payment_received: 'Payment Received',
        ticket_opened: 'Service Ticket Opened',
        custom: 'Custom Trigger'
      };

      const actionIcons = {
        send_email: 'bi-envelope',
        send_notification: 'bi-bell',
        create_task: 'bi-check2-square',
        update_field: 'bi-pencil',
        send_whatsapp: 'bi-whatsapp',
        webhook: 'bi-globe',
        approve: 'bi-check-circle',
        reject: 'bi-x-circle',
        generate_po: 'bi-cart',
      };

      wrap.innerHTML = `
        <div style="padding:4px;">
          ${rules.map(r => `
            <div style="display:flex;align-items:center;gap:16px;padding:14px 16px;border-bottom:1px solid var(--color-border);transition:background 0.1s;"
              onmouseover="this.style.background='var(--color-surface-overlay)'" onmouseout="this.style.background=''">
              <!-- Status Toggle -->
              <label style="cursor:pointer;flex-shrink:0;">
                <input type="checkbox" ${r.isActive?'checked':''} style="display:none;"
                  onchange="window.workflowModule.toggleRule('${r._id}',this.checked)">
                <div style="width:40px;height:22px;border-radius:11px;background:${r.isActive?'var(--color-primary)':'var(--color-surface-overlay)'};position:relative;transition:background 0.2s;">
                  <div style="width:18px;height:18px;border-radius:50%;background:#fff;position:absolute;top:2px;${r.isActive?'right:2px':'left:2px'};transition:all 0.2s;box-shadow:0 1px 4px rgba(0,0,0,0.2);"></div>
                </div>
              </label>
              <!-- Icon -->
              <div style="width:40px;height:40px;border-radius:10px;background:var(--color-primary)15;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                <i class="bi bi-lightning-fill" style="color:var(--color-primary);font-size:16px;"></i>
              </div>
              <!-- Info -->
              <div style="flex:1;min-width:0;">
                <div style="font-weight:600;font-size:14px;">${r.name}</div>
                <div style="font-size:12px;color:var(--color-text-muted);margin-top:2px;">
                  <span style="background:var(--color-surface-overlay);padding:2px 8px;border-radius:20px;margin-right:6px;">${r.module||'global'}</span>
                  When: <strong>${triggerLabels[r.trigger]||r.trigger}</strong>
                  → ${(r.actions||[]).map(a => `<i class="bi ${actionIcons[a.type]||'bi-gear'}" title="${a.type}"></i>`).join(' ')}
                </div>
              </div>
              <!-- Run Count -->
              <div style="text-align:right;flex-shrink:0;">
                <div style="font-size:16px;font-weight:700;color:var(--color-primary);">${r.executionCount||0}</div>
                <div style="font-size:10px;color:var(--color-text-muted);">executions</div>
              </div>
              <!-- Actions -->
              <div style="display:flex;gap:6px;flex-shrink:0;">
                <button class="btn-icon sm" onclick="window.app.navigate('workflow/edit',{id:'${r._id}'})" title="Edit">
                  <i class="bi bi-pencil"></i></button>
                <button class="btn-icon sm" onclick="window.workflowModule.runNow('${r._id}','${r.name}')" title="Run Now">
                  <i class="bi bi-play-fill"></i></button>
                <button class="btn-icon sm text-danger" onclick="window.workflowModule.deleteRule('${r._id}','${r.name}')" title="Delete">
                  <i class="bi bi-trash"></i></button>
              </div>
            </div>`).join('')}
        </div>`;
    } catch(e) {
      document.getElementById('ruleListWrap').innerHTML = `
        <div style="padding:40px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-exclamation-triangle" style="font-size:32px;display:block;margin-bottom:8px;"></i>
          <p>Workflow API not available. Rules engine is ready for configuration.</p>
        </div>`;
    }
  }

  // ─── RULE EDITOR ─────────────────────────────────────────────────────────────
  async renderEditor(container, id = null) {
    let rule = { name:'', module:'inventory', trigger:'stock_low', conditions:[], actions:[{ type:'send_notification', config:{} }], isActive:true };
    if (id) {
      try {
        const res = await window.api.get(`/workflow/rules/${id}`);
        rule = res.data?.rule || rule;
      } catch(e) {}
    }

    const triggers = [
      { value:'stock_low',          label:'Stock Falls Below Minimum', module:'inventory' },
      { value:'product_created',    label:'New Product Added', module:'inventory' },
      { value:'order_placed',       label:'Sale Order Placed', module:'sales' },
      { value:'invoice_due_soon',   label:'Invoice Due in N Days', module:'sales' },
      { value:'payment_received',   label:'Payment Received', module:'sales' },
      { value:'po_created',         label:'Purchase Order Created', module:'purchase' },
      { value:'po_approved',        label:'Purchase Order Approved', module:'purchase' },
      { value:'lead_created',       label:'New Lead Created', module:'crm' },
      { value:'lead_score_high',    label:'Lead Score Exceeds Threshold', module:'crm' },
      { value:'employee_created',   label:'New Employee Onboarded', module:'hrms' },
      { value:'leave_submitted',    label:'Leave Request Submitted', module:'hrms' },
      { value:'ticket_opened',      label:'Service Ticket Opened', module:'service' },
      { value:'ticket_sla_breach',  label:'SLA Breach Detected', module:'service' },
      { value:'asset_due_service',  label:'Asset Due for Service', module:'assets' },
      { value:'vehicle_low_fuel',   label:'Vehicle Fuel Low', module:'fleet' },
      { value:'custom',             label:'Custom / Scheduled', module:'all' },
    ];

    const actionTypes = [
      { value:'send_notification', label:'📢 In-App Notification', fields:[{name:'title',ph:'Notification title'},{name:'message',ph:'Message body...'}] },
      { value:'send_email',        label:'📧 Send Email', fields:[{name:'to',ph:'Recipient email or {{field}}'},{name:'subject',ph:'Email subject'},{name:'body',ph:'Email body (HTML supported)',type:'textarea'}] },
      { value:'send_whatsapp',     label:'💬 Send WhatsApp', fields:[{name:'phone',ph:'Phone number or {{customer.phone}}'},{name:'message',ph:'WhatsApp message...'}] },
      { value:'create_task',       label:'✅ Create Task', fields:[{name:'title',ph:'Task title'},{name:'assignTo',ph:'User ID or {{createdBy}}'},{name:'dueIn',ph:'Due in N days',type:'number'}] },
      { value:'update_field',      label:'✏️ Update Field', fields:[{name:'field',ph:'e.g. status'},{name:'value',ph:'New value'}] },
      { value:'webhook',           label:'🌐 HTTP Webhook', fields:[{name:'url',ph:'https://...'},{name:'method',ph:'POST'},{name:'headers',ph:'JSON headers (optional)'}] },
      { value:'approve',           label:'✔️ Auto-Approve Record', fields:[] },
      { value:'generate_po',       label:'🛒 Generate Purchase Order', fields:[{name:'supplierId',ph:'Supplier ID or {{supplier}}'},{name:'quantity',ph:'Quantity to order',type:'number'}] },
    ];

    let actions = rule.actions?.length ? [...rule.actions] : [{ type:'send_notification', config:{} }];
    let conditions = rule.conditions?.length ? [...rule.conditions] : [];

    const renderActions = () => {
      const wrap = document.getElementById('actionsBuilder');
      if (!wrap) return;
      wrap.innerHTML = actions.map((act, i) => {
        const def = actionTypes.find(a => a.value === act.type) || actionTypes[0];
        return `
          <div style="border:1px solid var(--color-border);border-radius:10px;padding:14px;margin-bottom:8px;background:var(--color-surface-overlay);">
            <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;">
              <span style="width:22px;height:22px;border-radius:50%;background:var(--color-primary);color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${i+1}</span>
              <select class="form-control form-control-sm" onchange="window.workflowModule._updateActionType(${i},this.value)" style="flex:1;">
                ${actionTypes.map(a => `<option value="${a.value}" ${act.type===a.value?'selected':''}>${a.label}</option>`).join('')}
              </select>
              ${actions.length>1 ? `<button class="btn-icon sm text-danger" onclick="window.workflowModule._removeAction(${i})"><i class="bi bi-trash"></i></button>` : ''}
            </div>
            ${def.fields.map(f => `
              <div class="form-group" style="margin-bottom:8px;">
                <label class="form-label" style="font-size:11px;">${f.name.replace(/([A-Z])/g,' $1').trim()}</label>
                ${f.type==='textarea'
                  ? `<textarea class="form-control form-control-sm" placeholder="${f.ph}" rows="2"
                      onchange="window.workflowModule._setActionConfig(${i},'${f.name}',this.value)">${act.config?.[f.name]||''}</textarea>`
                  : `<input class="form-control form-control-sm" type="${f.type||'text'}" placeholder="${f.ph}"
                      value="${act.config?.[f.name]||''}" onchange="window.workflowModule._setActionConfig(${i},'${f.name}',this.value)">`
                }
              </div>`).join('')}
          </div>`;
      }).join('');
    };

    const renderConditions = () => {
      const wrap = document.getElementById('conditionsBuilder');
      if (!wrap) return;
      wrap.innerHTML = conditions.length
        ? conditions.map((c, i) => `
          <div style="display:grid;grid-template-columns:2fr 1fr 2fr auto;gap:8px;align-items:center;margin-bottom:8px;">
            <input class="form-control form-control-sm" placeholder="Field (e.g. quantity)" value="${c.field||''}"
              onchange="window.workflowModule._setCondField(${i},'field',this.value)">
            <select class="form-control form-control-sm" onchange="window.workflowModule._setCondField(${i},'operator',this.value)">
              ${['equals','not_equals','greater_than','less_than','contains','starts_with','is_empty'].map(op =>
                `<option value="${op}" ${c.operator===op?'selected':''}>${op.replace(/_/g,' ')}</option>`).join('')}
            </select>
            <input class="form-control form-control-sm" placeholder="Value" value="${c.value||''}"
              onchange="window.workflowModule._setCondField(${i},'value',this.value)">
            <button class="btn-icon sm text-danger" onclick="window.workflowModule._removeCond(${i})"><i class="bi bi-trash"></i></button>
          </div>`).join('')
        : `<div style="font-size:12px;color:var(--color-text-muted);padding:8px 0;">No conditions — rule always fires when trigger occurs.</div>`;
    };

    // Expose helpers on module instance
    this._updateActionType = (i, type) => { actions[i] = { type, config:{} }; renderActions(); };
    this._removeAction     = (i) => { actions.splice(i,1); renderActions(); };
    this._setActionConfig  = (i, key, val) => { if(!actions[i].config) actions[i].config={}; actions[i].config[key]=val; };
    this._setCondField     = (i, key, val) => { conditions[i][key]=val; };
    this._removeCond       = (i) => { conditions.splice(i,1); renderConditions(); };

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('workflow');return false;"><i class="bi bi-arrow-left"></i> Back</a>
          <h1 class="page-title" style="margin-top:12px;">${id ? 'Edit Rule' : 'New Automation Rule'}</h1>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="saveRuleBtn"><i class="bi bi-check-lg"></i> Save Rule</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;">
        <!-- LEFT: Trigger + Conditions -->
        <div>
          <div class="card" style="margin-bottom:16px;">
            <div class="card-header"><span class="card-title" style="font-size:15px;">1. Rule Info</span></div>
            <div class="card-body">
              <div class="form-group"><label class="form-label">Rule Name *</label>
                <input class="form-control" id="ruleName" required placeholder="e.g. Low Stock Alert" value="${rule.name}"></div>
              <div class="form-row">
                <div class="form-group col-md-6"><label class="form-label">Module</label>
                  <select class="form-control" id="ruleModule">
                    ${['inventory','sales','purchase','crm','hrms','accounting','warehouse','manufacturing','service','fleet','assets'].map(m =>
                      `<option value="${m}" ${rule.module===m?'selected':''}>${m.charAt(0).toUpperCase()+m.slice(1)}</option>`).join('')}
                  </select>
                </div>
                <div class="form-group col-md-6"><label class="form-label">Status</label>
                  <select class="form-control" id="ruleActive">
                    <option value="true" ${rule.isActive?'selected':''}>Active</option>
                    <option value="false" ${!rule.isActive?'selected':''}>Inactive</option>
                  </select>
                </div>
              </div>
              <div class="form-group"><label class="form-label">Description</label>
                <input class="form-control" id="ruleDesc" placeholder="What does this rule do?" value="${rule.description||''}"></div>
            </div>
          </div>

          <div class="card" style="margin-bottom:16px;">
            <div class="card-header">
              <span class="card-title" style="font-size:15px;">2. Trigger — When this happens...</span>
            </div>
            <div class="card-body">
              <div class="form-group">
                <select class="form-control" id="ruleTrigger">
                  ${triggers.map(t =>
                    `<option value="${t.value}" ${rule.trigger===t.value?'selected':''}>${t.label} (${t.module})</option>`).join('')}
                </select>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <span class="card-title" style="font-size:15px;">3. Conditions — Only if...</span>
              <button class="btn btn-outline btn-sm" id="addCondBtn"><i class="bi bi-plus-lg"></i> Add Condition</button>
            </div>
            <div class="card-body" id="conditionsBuilder"></div>
          </div>
        </div>

        <!-- RIGHT: Actions -->
        <div>
          <div class="card">
            <div class="card-header">
              <span class="card-title" style="font-size:15px;">4. Actions — Then do this...</span>
              <button class="btn btn-outline btn-sm" id="addActionBtn"><i class="bi bi-plus-lg"></i> Add Action</button>
            </div>
            <div class="card-body" id="actionsBuilder"></div>

            <!-- Variable Reference -->
            <div style="border-top:1px solid var(--color-border);padding:12px 16px;">
              <div style="font-size:12px;font-weight:600;margin-bottom:8px;">Available Variables</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;">
                ${['{{id}}','{{name}}','{{amount}}','{{status}}','{{createdBy}}','{{companyName}}','{{date}}','{{quantity}}','{{customer.name}}','{{customer.email}}'].map(v =>
                  `<code style="font-size:11px;background:var(--color-surface-overlay);padding:2px 6px;border-radius:4px;cursor:pointer;"
                    onclick="navigator.clipboard.writeText('${v}').then(()=>window.app.showToast('Copied','success'))">${v}</code>`).join('')}
              </div>
            </div>
          </div>

          <!-- Test Run -->
          <div class="card" style="margin-top:16px;">
            <div class="card-header"><span class="card-title" style="font-size:15px;">5. Test & Deploy</span></div>
            <div class="card-body">
              <p style="font-size:13px;color:var(--color-text-muted);margin-bottom:12px;">Save the rule first, then use Run Now to test it against real data.</p>
              <div style="display:flex;gap:8px;">
                <button class="btn btn-success" id="saveActivateBtn">
                  <i class="bi bi-lightning-fill"></i> Save & Activate
                </button>
                <button class="btn btn-outline btn-sm" id="saveDraftBtn">
                  <i class="bi bi-floppy"></i> Save as Draft
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>`;

    renderActions();
    renderConditions();

    document.getElementById('addActionBtn')?.addEventListener('click', () => {
      actions.push({ type:'send_notification', config:{} });
      renderActions();
    });
    document.getElementById('addCondBtn')?.addEventListener('click', () => {
      conditions.push({ field:'', operator:'equals', value:'' });
      renderConditions();
    });

    const save = async (activate = true) => {
      const name = document.getElementById('ruleName').value;
      if (!name) { window.app.showToast('Rule name is required', 'warning'); return; }
      const payload = {
        name,
        module: document.getElementById('ruleModule').value,
        trigger: document.getElementById('ruleTrigger').value,
        description: document.getElementById('ruleDesc').value,
        conditions,
        actions,
        isActive: activate ? true : (document.getElementById('ruleActive').value === 'true')
      };
      try {
        if (id) await window.api.put(`/workflow/rules/${id}`, payload);
        else    await window.api.post('/workflow/rules', payload);
        window.app.showToast(id ? 'Rule updated' : 'Rule created', 'success');
        window.app.navigate('workflow');
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    };

    document.getElementById('saveRuleBtn')?.addEventListener('click', () => save(true));
    document.getElementById('saveActivateBtn')?.addEventListener('click', () => save(true));
    document.getElementById('saveDraftBtn')?.addEventListener('click', () => save(false));
  }

  // ─── EXECUTION HISTORY ────────────────────────────────────────────────────────
  async renderHistory(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Execution History</h1>
          <p class="page-subtitle">Log of all automation rule runs with status and output.</p>
        </div>
      </div>
      ${this._tabs('workflow/history')}
      <div class="card">
        <div class="card-body p-0" id="historyWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    try {
      const res   = await window.api.get('/workflow/history?limit=100');
      const logs  = res.data?.logs || [];
      const wrap  = document.getElementById('historyWrap');

      if (!logs.length) {
        wrap.innerHTML = `<div style="padding:60px;text-align:center;color:var(--color-text-muted);">
          <i class="bi bi-clock-history" style="font-size:48px;display:block;margin-bottom:16px;"></i>
          <h3 style="font-size:16px;">No executions yet</h3>
          <p style="font-size:13px;">Create and activate a rule to start seeing logs here.</p></div>`;
        return;
      }

      wrap.innerHTML = `<div style="overflow-x:auto;"><table class="data-table">
        <thead><tr><th>Rule</th><th>Trigger</th><th>Executed At</th><th>Duration</th><th>Status</th><th>Output</th></tr></thead>
        <tbody>${logs.map(l => `<tr>
          <td><strong>${l.rule?.name||'—'}</strong></td>
          <td style="font-size:12px;">${l.trigger||'manual'}</td>
          <td style="font-size:12px;white-space:nowrap;">${new Date(l.executedAt||l.createdAt).toLocaleString('en-IN')}</td>
          <td style="font-size:12px;">${l.duration ? l.duration+'ms' : '—'}</td>
          <td><span class="badge badge-${l.status==='success'?'success':'danger'}">${l.status||'unknown'}</span></td>
          <td style="font-size:11px;color:var(--color-text-muted);max-width:200px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${l.output||l.error||'—'}</td>
        </tr>`).join('')}
        </tbody></table></div>`;
    } catch(e) {
      document.getElementById('historyWrap').innerHTML = `<div style="padding:40px;text-align:center;color:var(--color-text-muted);">
        <p style="font-size:13px;">Execution history API is ready. Run some rules to see logs here.</p></div>`;
    }
  }

  // ─── ACTIONS ─────────────────────────────────────────────────────────────────
  async toggleRule(id, active) {
    try {
      await window.api.put(`/workflow/rules/${id}`, { isActive: active });
      window.app.showToast(active ? 'Rule activated ✅' : 'Rule deactivated', active ? 'success' : 'warning');
    } catch(e) { window.app.showToast(e.message, 'danger'); }
  }

  runNow(id, name) {
    window.app.confirm(`Run rule "${name}" manually now against current data?`, async () => {
      try {
        await window.api.post(`/workflow/rules/${id}/execute`, {});
        window.app.showToast(`Rule "${name}" executed`, 'success');
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  deleteRule(id, name) {
    window.app.showConfirm('Delete Rule', `Permanently delete "${name}"? This cannot be undone.`, async () => {
      try {
        await window.api.delete(`/workflow/rules/${id}`);
        window.app.showToast('Rule deleted', 'success');
        this.loadRules();
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  createFromTemplate(trigger, name, module) {
    const actionDefaults = {
      stock_low:        [{ type:'send_notification', config:{ title:'Low Stock Alert', message:'{{name}} is below minimum stock level.' } }],
      po_created:       [{ type:'send_notification', config:{ title:'PO Created', message:'New PO #{{orderNumber}} pending approval.' } }],
      employee_created: [{ type:'send_email', config:{ to:'{{email}}', subject:'Welcome to the team!', body:'<p>Dear {{name}},</p><p>Welcome aboard!</p>' } }],
      invoice_due_soon: [{ type:'send_email', config:{ to:'{{customer.email}}', subject:'Invoice Due Reminder', body:'Your invoice {{invoiceNumber}} is due on {{dueDate}}.' } }],
      lead_score_high:  [{ type:'create_task', config:{ title:'Follow up with {{name}}', dueIn:'1' } }],
      leave_submitted:  [{ type:'send_notification', config:{ title:'Leave Request', message:'{{employee.name}} has requested leave.' } }],
    };
    window.app.navigate('workflow/edit', {
      _template: JSON.stringify({ name, trigger, module, actions: actionDefaults[trigger]||[] })
    });
  }
}

window.WorkflowModule = WorkflowModule;
window.workflowModule = new WorkflowModule();
