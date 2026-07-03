/**
 * Inventra ERP X — Fleet Management Module
 * Vehicles, Fuel Logs, Trips, Maintenance
 */
class FleetModule {
  constructor() {
    this.vehicleTable = null;
    this.fuelTable = null;
    this.tripTable = null;
    this.maintenanceTable = null;
    this._currentTab = 'vehicles';
  }

  async render(subModule, query, container) {
    switch (subModule) {
      case 'fuel':       return this.renderFuelLogs(container);
      case 'trips':      return this.renderTrips(container);
      case 'maintenance': return this.renderMaintenance(container);
      case 'stats':      return this.renderStats(container);
      default:           return this.renderVehicles(container, query);
    }
  }

  destroy() {
    [this.vehicleTable, this.fuelTable, this.tripTable, this.maintenanceTable].forEach(t => {
      if (t) { try { t.destroy(); } catch(e){} }
    });
  }

  // ─── Vehicles ───────────────────────────────────────────────────────────────
  async renderVehicles(container, query = {}) {
    const isNew = query.action === 'new';
    if (isNew) return this.renderVehicleForm(container);

    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Fleet Management</h1>
          <p class="page-subtitle">Vehicles, fuel logs, trips and maintenance tracking.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="addVehicleBtn">
            <i class="bi bi-plus-lg"></i> Add Vehicle
          </button>
        </div>
      </div>

      <!-- Fleet KPIs -->
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:24px;" id="fleetKpis">
        ${this._kpiSkeleton(4)}
      </div>

      <!-- Sub-nav -->
      <div class="tabs-pill" style="margin-bottom:20px;">
        <button class="tab-item active" data-fleet-tab="vehicles"><i class="bi bi-truck"></i> Vehicles</button>
        <button class="tab-item" data-fleet-tab="fuel"><i class="bi bi-fuel-pump"></i> Fuel Logs</button>
        <button class="tab-item" data-fleet-tab="trips"><i class="bi bi-geo-alt"></i> Trips</button>
        <button class="tab-item" data-fleet-tab="maintenance"><i class="bi bi-tools"></i> Maintenance</button>
      </div>

      <!-- Vehicles table -->
      <div class="card" id="vehicleSection">
        <div class="card-header">
          <span class="card-title">All Vehicles</span>
          <div style="display:flex;gap:8px;">
            <select class="form-control form-control-sm" id="vehicleStatusFilter" style="width:140px;">
              <option value="">All Status</option>
              <option value="available">Available</option>
              <option value="on_trip">On Trip</option>
              <option value="maintenance">Maintenance</option>
              <option value="retired">Retired</option>
            </select>
            <input type="text" class="form-control form-control-sm" id="vehicleSearch" placeholder="Search..." style="width:180px;">
          </div>
        </div>
        <div class="card-body p-0">
          <div id="vehicleTableWrap" style="min-height:200px;">
            <div class="loading-state"><div class="spinner"></div></div>
          </div>
        </div>
      </div>`;

    document.getElementById('addVehicleBtn')?.addEventListener('click', () => {
      window.app.navigate('fleet/vehicles', { action: 'new' });
    });

    // Tab switching
    container.querySelectorAll('[data-fleet-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        container.querySelectorAll('[data-fleet-tab]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this._currentTab = btn.dataset.fleetTab;
        window.app.navigate(`fleet/${this._currentTab}`);
      });
    });

    // Filters
    document.getElementById('vehicleStatusFilter')?.addEventListener('change', () => this.loadVehicles());
    document.getElementById('vehicleSearch')?.addEventListener('input', this._debounce(() => this.loadVehicles(), 400));

    await Promise.all([this.loadFleetStats(), this.loadVehicles()]);
  }

  async loadFleetStats() {
    try {
      const res = await window.api.get('/fleet/stats');
      const s = res.data;
      const statuses = s.statusCounts || {};
      const fuel = s.monthlyFuel || {};
      document.getElementById('fleetKpis').innerHTML = `
        ${this._kpiCard('Total Vehicles', Object.values(statuses).reduce((a,b)=>a+b,0), 'bi-truck', '#6366f1')}
        ${this._kpiCard('Available', statuses.available || 0, 'bi-check-circle-fill', '#10b981')}
        ${this._kpiCard('On Trip', statuses.on_trip || 0, 'bi-geo-alt-fill', '#f59e0b')}
        ${this._kpiCard('Monthly Fuel Cost', '₹' + ((fuel.totalCost||0).toLocaleString('en-IN')), 'bi-fuel-pump-fill', '#3b82f6')}
      `;
    } catch(e) {
      document.getElementById('fleetKpis').innerHTML = this._kpiSkeleton(4);
    }
  }

  async loadVehicles() {
    const status = document.getElementById('vehicleStatusFilter')?.value || '';
    const search = document.getElementById('vehicleSearch')?.value || '';
    try {
      const res = await window.api.get(`/fleet/vehicles?status=${status}&search=${encodeURIComponent(search)}&limit=50`);
      const vehicles = res.data?.vehicles || [];
      const wrap = document.getElementById('vehicleTableWrap');
      if (!wrap) return;

      if (!vehicles.length) {
        wrap.innerHTML = this._emptyState('No vehicles found', 'bi-truck', 'Add your first vehicle to get started');
        return;
      }

      wrap.innerHTML = `
        <div style="overflow-x:auto;">
          <table class="data-table" id="vehicleTable">
            <thead><tr>
              <th>Code</th><th>Registration</th><th>Vehicle</th><th>Type</th>
              <th>Status</th><th>Odometer</th><th>Insurance Expiry</th><th>Alerts</th><th>Actions</th>
            </tr></thead>
            <tbody>
              ${vehicles.map(v => `
                <tr>
                  <td><span class="badge badge-info">${v.vehicleCode}</span></td>
                  <td><strong>${v.registrationNo}</strong></td>
                  <td>${v.make} ${v.model} ${v.year ? `(${v.year})` : ''}</td>
                  <td><span class="badge badge-secondary">${v.vehicleType}</span></td>
                  <td>${this._vehicleStatusBadge(v.status)}</td>
                  <td>${(v.currentOdometer||0).toLocaleString('en-IN')} km</td>
                  <td>${v.insuranceExpiry ? new Date(v.insuranceExpiry).toLocaleDateString('en-IN') : '—'}</td>
                  <td>${this._alertIcons(v.alerts || {})}</td>
                  <td>
                    <div class="table-actions">
                      <button class="btn-icon sm" title="View" onclick="window.fleetModule.viewVehicle('${v._id}')"><i class="bi bi-eye"></i></button>
                      <button class="btn-icon sm" title="Edit" onclick="window.fleetModule.editVehicle('${v._id}')"><i class="bi bi-pencil"></i></button>
                      <button class="btn-icon sm text-danger" title="Delete" onclick="window.fleetModule.deleteVehicle('${v._id}','${v.registrationNo}')"><i class="bi bi-trash"></i></button>
                    </div>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`;

      if (window.$ && $.fn.DataTable) {
        this.vehicleTable = $('#vehicleTable').DataTable({
          dom: 'tp', pageLength: 15, responsive: true, destroy: true, searching: false
        });
      }
    } catch(e) {
      document.getElementById('vehicleTableWrap').innerHTML = this._errorState(e.message);
    }
  }

  // ─── Fuel Logs ──────────────────────────────────────────────────────────────
  async renderFuelLogs(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Fuel Logs</h1>
          <p class="page-subtitle">Track fuel consumption, efficiency, and costs across your fleet.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="addFuelBtn">
            <i class="bi bi-plus-lg"></i> Log Fuel Entry
          </button>
        </div>
      </div>
      <div class="tabs-pill" style="margin-bottom:20px;">
        <button class="tab-item" data-fleet-tab="vehicles"><i class="bi bi-truck"></i> Vehicles</button>
        <button class="tab-item active" data-fleet-tab="fuel"><i class="bi bi-fuel-pump"></i> Fuel Logs</button>
        <button class="tab-item" data-fleet-tab="trips"><i class="bi bi-geo-alt"></i> Trips</button>
        <button class="tab-item" data-fleet-tab="maintenance"><i class="bi bi-tools"></i> Maintenance</button>
      </div>
      <div class="card">
        <div class="card-header">
          <span class="card-title">Fuel Log Entries</span>
          <div style="display:flex;gap:8px;">
            <input type="date" class="form-control form-control-sm" id="fuelFrom" style="width:140px;">
            <input type="date" class="form-control form-control-sm" id="fuelTo" style="width:140px;">
            <button class="btn btn-outline btn-sm" id="filterFuelBtn"><i class="bi bi-funnel"></i></button>
          </div>
        </div>
        <div class="card-body p-0" id="fuelTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    container.querySelectorAll('[data-fleet-tab]').forEach(btn => {
      btn.addEventListener('click', () => window.app.navigate(`fleet/${btn.dataset.fleetTab}`));
    });
    document.getElementById('addFuelBtn')?.addEventListener('click', () => this.showFuelModal());
    document.getElementById('filterFuelBtn')?.addEventListener('click', () => this.loadFuelLogs());
    await this.loadFuelLogs();
  }

  async loadFuelLogs() {
    const from = document.getElementById('fuelFrom')?.value || '';
    const to = document.getElementById('fuelTo')?.value || '';
    try {
      const res = await window.api.get(`/fleet/fuel?from=${from}&to=${to}&limit=50`);
      const logs = res.data?.logs || [];
      const wrap = document.getElementById('fuelTableWrap');
      if (!wrap) return;

      if (!logs.length) {
        wrap.innerHTML = this._emptyState('No fuel logs found', 'bi-fuel-pump', 'Start logging fuel entries');
        return;
      }

      wrap.innerHTML = `
        <div style="overflow-x:auto;">
          <table class="data-table" id="fuelTable">
            <thead><tr>
              <th>Date</th><th>Vehicle</th><th>Driver</th><th>Litres</th>
              <th>Rate/L</th><th>Total Cost</th><th>Mileage</th><th>Station</th><th>Actions</th>
            </tr></thead>
            <tbody>
              ${logs.map(l => `
                <tr>
                  <td>${new Date(l.date).toLocaleDateString('en-IN')}</td>
                  <td>${l.vehicle ? `${l.vehicle.make} ${l.vehicle.model} (${l.vehicle.registrationNo})` : '—'}</td>
                  <td>${l.driver?.name || '—'}</td>
                  <td><strong>${l.litresFilled}L</strong></td>
                  <td>₹${l.pricePerLitre}</td>
                  <td class="text-success"><strong>₹${(l.totalCost||0).toLocaleString('en-IN')}</strong></td>
                  <td>${l.mileage ? `${l.mileage} km/L` : '—'}</td>
                  <td>${l.fuelStation || '—'}</td>
                  <td>
                    <button class="btn-icon sm text-danger" onclick="window.fleetModule.deleteFuelLog('${l._id}')"><i class="bi bi-trash"></i></button>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`;

      if (window.$ && $.fn.DataTable) {
        this.fuelTable = $('#fuelTable').DataTable({ dom: 'tp', pageLength: 15, responsive: true, destroy: true, searching: false });
      }
    } catch(e) {
      document.getElementById('fuelTableWrap').innerHTML = this._errorState(e.message);
    }
  }

  // ─── Trips ──────────────────────────────────────────────────────────────────
  async renderTrips(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Trips</h1>
          <p class="page-subtitle">Schedule and track vehicle trips and delivery runs.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="addTripBtn">
            <i class="bi bi-plus-lg"></i> Schedule Trip
          </button>
        </div>
      </div>
      <div class="tabs-pill" style="margin-bottom:20px;">
        <button class="tab-item" data-fleet-tab="vehicles"><i class="bi bi-truck"></i> Vehicles</button>
        <button class="tab-item" data-fleet-tab="fuel"><i class="bi bi-fuel-pump"></i> Fuel Logs</button>
        <button class="tab-item active" data-fleet-tab="trips"><i class="bi bi-geo-alt"></i> Trips</button>
        <button class="tab-item" data-fleet-tab="maintenance"><i class="bi bi-tools"></i> Maintenance</button>
      </div>
      <div class="card">
        <div class="card-header">
          <span class="card-title">Trip Schedule</span>
          <select class="form-control form-control-sm" id="tripStatusFilter" style="width:150px;">
            <option value="">All Status</option>
            <option value="scheduled">Scheduled</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <div class="card-body p-0" id="tripTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    container.querySelectorAll('[data-fleet-tab]').forEach(btn => {
      btn.addEventListener('click', () => window.app.navigate(`fleet/${btn.dataset.fleetTab}`));
    });
    document.getElementById('addTripBtn')?.addEventListener('click', () => this.showTripModal());
    document.getElementById('tripStatusFilter')?.addEventListener('change', () => this.loadTrips());
    await this.loadTrips();
  }

  async loadTrips() {
    const status = document.getElementById('tripStatusFilter')?.value || '';
    try {
      const res = await window.api.get(`/fleet/trips?status=${status}&limit=50`);
      const trips = res.data?.trips || [];
      const wrap = document.getElementById('tripTableWrap');
      if (!wrap) return;

      if (!trips.length) {
        wrap.innerHTML = this._emptyState('No trips found', 'bi-geo-alt', 'Schedule your first trip');
        return;
      }

      wrap.innerHTML = `
        <div style="overflow-x:auto;">
          <table class="data-table" id="tripTable">
            <thead><tr>
              <th>Trip No</th><th>Vehicle</th><th>Driver</th><th>From → To</th>
              <th>Scheduled</th><th>Distance</th><th>Status</th><th>Actions</th>
            </tr></thead>
            <tbody>
              ${trips.map(t => `
                <tr>
                  <td><span class="badge badge-info">${t.tripNo}</span></td>
                  <td>${t.vehicle ? `${t.vehicle.make} ${t.vehicle.model}` : '—'}</td>
                  <td>${t.driver?.name || '—'}</td>
                  <td><strong>${t.from}</strong> → ${t.to}</td>
                  <td>${new Date(t.scheduledStart).toLocaleDateString('en-IN')}</td>
                  <td>${t.distanceKm ? `${t.distanceKm} km` : '—'}</td>
                  <td>${this._tripStatusBadge(t.status)}</td>
                  <td>
                    <div class="table-actions">
                      ${t.status === 'scheduled' ? `<button class="btn btn-xs btn-success" onclick="window.fleetModule.startTrip('${t._id}')">Start</button>` : ''}
                      ${t.status === 'in_progress' ? `<button class="btn btn-xs btn-primary" onclick="window.fleetModule.completeTrip('${t._id}')">Complete</button>` : ''}
                      <button class="btn-icon sm text-danger" onclick="window.fleetModule.deleteTrip('${t._id}','${t.tripNo}')"><i class="bi bi-trash"></i></button>
                    </div>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`;

      if (window.$ && $.fn.DataTable) {
        this.tripTable = $('#tripTable').DataTable({ dom: 'tp', pageLength: 15, responsive: true, destroy: true, searching: false });
      }
    } catch(e) {
      document.getElementById('tripTableWrap').innerHTML = this._errorState(e.message);
    }
  }

  // ─── Maintenance ─────────────────────────────────────────────────────────────
  async renderMaintenance(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Fleet Maintenance</h1>
          <p class="page-subtitle">Schedule and track vehicle maintenance and repairs.</p>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="addMaintenanceBtn">
            <i class="bi bi-plus-lg"></i> Log Maintenance
          </button>
        </div>
      </div>
      <div class="tabs-pill" style="margin-bottom:20px;">
        <button class="tab-item" data-fleet-tab="vehicles"><i class="bi bi-truck"></i> Vehicles</button>
        <button class="tab-item" data-fleet-tab="fuel"><i class="bi bi-fuel-pump"></i> Fuel Logs</button>
        <button class="tab-item" data-fleet-tab="trips"><i class="bi bi-geo-alt"></i> Trips</button>
        <button class="tab-item active" data-fleet-tab="maintenance"><i class="bi bi-tools"></i> Maintenance</button>
      </div>
      <div class="card">
        <div class="card-header">
          <span class="card-title">Maintenance Records</span>
          <select class="form-control form-control-sm" id="maintStatusFilter" style="width:150px;">
            <option value="">All Status</option>
            <option value="scheduled">Scheduled</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
          </select>
        </div>
        <div class="card-body p-0" id="maintTableWrap">
          <div class="loading-state"><div class="spinner"></div></div>
        </div>
      </div>`;

    container.querySelectorAll('[data-fleet-tab]').forEach(btn => {
      btn.addEventListener('click', () => window.app.navigate(`fleet/${btn.dataset.fleetTab}`));
    });
    document.getElementById('addMaintenanceBtn')?.addEventListener('click', () => this.showMaintenanceModal());
    document.getElementById('maintStatusFilter')?.addEventListener('change', () => this.loadMaintenance());
    await this.loadMaintenance();
  }

  async loadMaintenance() {
    const status = document.getElementById('maintStatusFilter')?.value || '';
    try {
      const res = await window.api.get(`/fleet/maintenance?status=${status}&limit=50`);
      const records = res.data?.records || [];
      const wrap = document.getElementById('maintTableWrap');
      if (!wrap) return;

      if (!records.length) {
        wrap.innerHTML = this._emptyState('No maintenance records', 'bi-tools', 'Schedule your first maintenance');
        return;
      }

      wrap.innerHTML = `
        <div style="overflow-x:auto;">
          <table class="data-table" id="maintTable">
            <thead><tr>
              <th>No</th><th>Vehicle</th><th>Type</th><th>Description</th>
              <th>Scheduled</th><th>Workshop</th><th>Total Cost</th><th>Status</th><th>Actions</th>
            </tr></thead>
            <tbody>
              ${records.map(r => `
                <tr>
                  <td><span class="badge badge-info">${r.maintenanceNo}</span></td>
                  <td>${r.vehicle ? `${r.vehicle.make} ${r.vehicle.model} (${r.vehicle.registrationNo})` : '—'}</td>
                  <td><span class="badge badge-warning">${r.maintenanceType}</span></td>
                  <td>${r.description}</td>
                  <td>${r.scheduledDate ? new Date(r.scheduledDate).toLocaleDateString('en-IN') : '—'}</td>
                  <td>${r.workshop || '—'}</td>
                  <td>₹${(r.totalCost||0).toLocaleString('en-IN')}</td>
                  <td>${this._maintStatusBadge(r.status)}</td>
                  <td>
                    <div class="table-actions">
                      ${r.status === 'in_progress' ? `<button class="btn btn-xs btn-success" onclick="window.fleetModule.completeMaintenance('${r._id}')">Mark Done</button>` : ''}
                      <button class="btn-icon sm text-danger" onclick="window.fleetModule.deleteMaintenance('${r._id}','${r.maintenanceNo}')"><i class="bi bi-trash"></i></button>
                    </div>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`;

      if (window.$ && $.fn.DataTable) {
        this.maintenanceTable = $('#maintTable').DataTable({ dom: 'tp', pageLength: 15, responsive: true, destroy: true, searching: false });
      }
    } catch(e) {
      document.getElementById('maintTableWrap').innerHTML = this._errorState(e.message);
    }
  }

  // ─── Modals ──────────────────────────────────────────────────────────────────
  async showFuelModal(logId = null) {
    // Load vehicles for dropdown
    const vRes = await window.api.get('/fleet/vehicles?limit=100').catch(() => ({ data: { vehicles: [] } }));
    const vehicles = vRes.data?.vehicles || [];
    const employees = await window.api.get('/hrms/employees?limit=100').catch(() => ({ data: { employees: [] } }));
    const empList = employees.data?.employees || [];

    const content = `
      <form id="fuelForm">
        <div class="form-row">
          <div class="form-group col-md-6">
            <label class="form-label">Vehicle *</label>
            <select class="form-control" name="vehicle" required>
              <option value="">Select vehicle</option>
              ${vehicles.map(v => `<option value="${v._id}">${v.registrationNo} — ${v.make} ${v.model}</option>`).join('')}
            </select>
          </div>
          <div class="form-group col-md-6">
            <label class="form-label">Driver</label>
            <select class="form-control" name="driver">
              <option value="">Select driver</option>
              ${empList.map(e => `<option value="${e._id}">${e.name}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group col-md-4"><label class="form-label">Date *</label><input class="form-control" type="date" name="date" value="${new Date().toISOString().split('T')[0]}" required></div>
          <div class="form-group col-md-4"><label class="form-label">Odometer Before *</label><input class="form-control" type="number" name="odometerBefore" required></div>
          <div class="form-group col-md-4"><label class="form-label">Odometer After *</label><input class="form-control" type="number" name="odometerAfter" required></div>
        </div>
        <div class="form-row">
          <div class="form-group col-md-4"><label class="form-label">Litres Filled *</label><input class="form-control" type="number" step="0.01" name="litresFilled" required></div>
          <div class="form-group col-md-4"><label class="form-label">Price/Litre *</label><input class="form-control" type="number" step="0.01" name="pricePerLitre" required></div>
          <div class="form-group col-md-4"><label class="form-label">Fuel Station</label><input class="form-control" type="text" name="fuelStation"></div>
        </div>
        <div class="form-group"><label class="form-label">Bill No</label><input class="form-control" type="text" name="billNo"></div>
      </form>`;

    window.app.showModal('Log Fuel Entry', content, async () => {
      const form = document.getElementById('fuelForm');
      const data = Object.fromEntries(new FormData(form).entries());
      try {
        await window.api.post('/fleet/fuel', data);
        window.app.showToast('Fuel entry logged successfully', 'success');
        this.loadFuelLogs();
      } catch(e) {
        window.app.showToast(e.message, 'danger');
        throw e;
      }
    });
  }

  async showTripModal() {
    const vRes = await window.api.get('/fleet/vehicles?status=available&limit=100').catch(() => ({ data: { vehicles: [] } }));
    const vehicles = vRes.data?.vehicles || [];
    const empRes = await window.api.get('/hrms/employees?limit=100').catch(() => ({ data: { employees: [] } }));
    const employees = empRes.data?.employees || [];

    const content = `
      <form id="tripForm">
        <div class="form-row">
          <div class="form-group col-md-6">
            <label class="form-label">Vehicle *</label>
            <select class="form-control" name="vehicle" required>
              <option value="">Select available vehicle</option>
              ${vehicles.map(v => `<option value="${v._id}">${v.registrationNo} — ${v.make} ${v.model}</option>`).join('')}
            </select>
          </div>
          <div class="form-group col-md-6">
            <label class="form-label">Driver</label>
            <select class="form-control" name="driver">
              <option value="">Select driver</option>
              ${employees.map(e => `<option value="${e._id}">${e.name}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group col-md-6"><label class="form-label">From *</label><input class="form-control" type="text" name="from" required placeholder="Starting location"></div>
          <div class="form-group col-md-6"><label class="form-label">To *</label><input class="form-control" type="text" name="to" required placeholder="Destination"></div>
        </div>
        <div class="form-row">
          <div class="form-group col-md-6"><label class="form-label">Scheduled Start *</label><input class="form-control" type="datetime-local" name="scheduledStart" required></div>
          <div class="form-group col-md-6"><label class="form-label">Scheduled End</label><input class="form-control" type="datetime-local" name="scheduledEnd"></div>
        </div>
        <div class="form-row">
          <div class="form-group col-md-6">
            <label class="form-label">Trip Type</label>
            <select class="form-control" name="tripType">
              <option value="official">Official</option>
              <option value="delivery">Delivery</option>
              <option value="pickup">Pickup</option>
              <option value="customer_visit">Customer Visit</option>
            </select>
          </div>
          <div class="form-group col-md-6"><label class="form-label">Purpose</label><input class="form-control" type="text" name="purpose"></div>
        </div>
      </form>`;

    window.app.showModal('Schedule Trip', content, async () => {
      const form = document.getElementById('tripForm');
      const data = Object.fromEntries(new FormData(form).entries());
      try {
        await window.api.post('/fleet/trips', data);
        window.app.showToast('Trip scheduled successfully', 'success');
        this.loadTrips();
      } catch(e) {
        window.app.showToast(e.message, 'danger');
        throw e;
      }
    });
  }

  async showMaintenanceModal() {
    const vRes = await window.api.get('/fleet/vehicles?limit=100').catch(() => ({ data: { vehicles: [] } }));
    const vehicles = vRes.data?.vehicles || [];

    const content = `
      <form id="maintForm">
        <div class="form-row">
          <div class="form-group col-md-8">
            <label class="form-label">Vehicle *</label>
            <select class="form-control" name="vehicle" required>
              <option value="">Select vehicle</option>
              ${vehicles.map(v => `<option value="${v._id}">${v.registrationNo} — ${v.make} ${v.model}</option>`).join('')}
            </select>
          </div>
          <div class="form-group col-md-4">
            <label class="form-label">Type</label>
            <select class="form-control" name="maintenanceType">
              <option value="scheduled">Scheduled</option>
              <option value="breakdown">Breakdown</option>
              <option value="accident">Accident</option>
              <option value="tyre">Tyre</option>
              <option value="battery">Battery</option>
              <option value="oil_change">Oil Change</option>
              <option value="other">Other</option>
            </select>
          </div>
        </div>
        <div class="form-group"><label class="form-label">Description *</label><textarea class="form-control" name="description" rows="2" required></textarea></div>
        <div class="form-row">
          <div class="form-group col-md-4"><label class="form-label">Scheduled Date</label><input class="form-control" type="date" name="scheduledDate"></div>
          <div class="form-group col-md-4"><label class="form-label">Odometer Reading</label><input class="form-control" type="number" name="odometerReading"></div>
          <div class="form-group col-md-4"><label class="form-label">Workshop</label><input class="form-control" type="text" name="workshop"></div>
        </div>
        <div class="form-row">
          <div class="form-group col-md-4"><label class="form-label">Labor Cost (₹)</label><input class="form-control" type="number" name="laborCost" value="0"></div>
          <div class="form-group col-md-4"><label class="form-label">Parts Cost (₹)</label><input class="form-control" type="number" name="partsCost" value="0"></div>
          <div class="form-group col-md-4"><label class="form-label">Other Cost (₹)</label><input class="form-control" type="number" name="otherCost" value="0"></div>
        </div>
      </form>`;

    window.app.showModal('Log Maintenance', content, async () => {
      const form = document.getElementById('maintForm');
      const data = Object.fromEntries(new FormData(form).entries());
      try {
        await window.api.post('/fleet/maintenance', data);
        window.app.showToast('Maintenance record created', 'success');
        this.loadMaintenance();
      } catch(e) {
        window.app.showToast(e.message, 'danger');
        throw e;
      }
    });
  }

  // ─── Quick Actions ──────────────────────────────────────────────────────────
  async startTrip(id) {
    try {
      await window.api.put(`/fleet/trips/${id}`, { status: 'in_progress', actualStart: new Date().toISOString() });
      window.app.showToast('Trip started', 'success');
      this.loadTrips();
    } catch(e) { window.app.showToast(e.message, 'danger'); }
  }

  async completeTrip(id) {
    const odomEnd = prompt('Enter ending odometer reading:');
    if (!odomEnd) return;
    try {
      await window.api.put(`/fleet/trips/${id}`, { status: 'completed', actualEnd: new Date().toISOString(), odometerEnd: parseInt(odomEnd) });
      window.app.showToast('Trip completed', 'success');
      this.loadTrips();
    } catch(e) { window.app.showToast(e.message, 'danger'); }
  }

  async completeMaintenance(id) {
    try {
      await window.api.put(`/fleet/maintenance/${id}`, { status: 'completed', completedDate: new Date().toISOString() });
      window.app.showToast('Maintenance completed', 'success');
      this.loadMaintenance();
    } catch(e) { window.app.showToast(e.message, 'danger'); }
  }

  async deleteVehicle(id, name) {
    window.app.confirm(`Remove vehicle "${name}" from fleet?`, async () => {
      try {
        await window.api.delete(`/fleet/vehicles/${id}`);
        window.app.showToast('Vehicle removed', 'success');
        this.loadVehicles();
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  async deleteFuelLog(id) {
    window.app.confirm('Delete this fuel log entry?', async () => {
      try {
        await window.api.delete(`/fleet/fuel/${id}`);
        window.app.showToast('Fuel log deleted', 'success');
        this.loadFuelLogs();
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  async deleteTrip(id, no) {
    window.app.confirm(`Delete trip ${no}?`, async () => {
      try {
        await window.api.delete(`/fleet/trips/${id}`);
        window.app.showToast('Trip deleted', 'success');
        this.loadTrips();
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  async deleteMaintenance(id, no) {
    window.app.confirm(`Delete maintenance record ${no}?`, async () => {
      try {
        await window.api.delete(`/fleet/maintenance/${id}`);
        window.app.showToast('Maintenance record deleted', 'success');
        this.loadMaintenance();
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  // ─── Render Vehicle Form ─────────────────────────────────────────────────────
  async renderVehicleForm(container, vehicleId = null) {
    let vehicle = null;
    if (vehicleId) {
      try {
        const res = await window.api.get(`/fleet/vehicles/${vehicleId}`);
        vehicle = res.data?.vehicle;
      } catch(e) {}
    }

    const v = vehicle || {};
    container.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <a href="#" class="btn btn-outline btn-sm" onclick="window.app.navigate('fleet/vehicles');return false;">
            <i class="bi bi-arrow-left"></i> Back to Fleet
          </a>
          <h1 class="page-title" style="margin-top:12px;">${vehicleId ? 'Edit Vehicle' : 'Add New Vehicle'}</h1>
        </div>
        <div class="page-header-actions">
          <button class="btn btn-primary" id="saveVehicleBtn"><i class="bi bi-check-lg"></i> Save Vehicle</button>
        </div>
      </div>
      <form id="vehicleForm">
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px;">
          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Vehicle Identity</span></div>
              <div class="card-body">
                <div class="form-row">
                  <div class="form-group col-md-6"><label class="form-label">Registration Number *</label><input class="form-control" name="registrationNo" value="${v.registrationNo||''}" required></div>
                  <div class="form-group col-md-6"><label class="form-label">VIN / Chassis No</label><input class="form-control" name="vin" value="${v.vin||''}"></div>
                </div>
                <div class="form-row">
                  <div class="form-group col-md-4"><label class="form-label">Make *</label><input class="form-control" name="make" value="${v.make||''}" required></div>
                  <div class="form-group col-md-4"><label class="form-label">Model *</label><input class="form-control" name="model" value="${v.model||''}" required></div>
                  <div class="form-group col-md-4"><label class="form-label">Year</label><input class="form-control" type="number" name="year" value="${v.year||new Date().getFullYear()}"></div>
                </div>
                <div class="form-row">
                  <div class="form-group col-md-4">
                    <label class="form-label">Vehicle Type</label>
                    <select class="form-control" name="vehicleType">
                      ${['car','van','truck','motorcycle','bus','pickup','forklift','other'].map(t => `<option value="${t}" ${v.vehicleType===t?'selected':''}>${t.charAt(0).toUpperCase()+t.slice(1)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="form-group col-md-4">
                    <label class="form-label">Fuel Type</label>
                    <select class="form-control" name="fuelType">
                      ${['petrol','diesel','cng','electric','hybrid','lpg'].map(t => `<option value="${t}" ${v.fuelType===t?'selected':''}>${t.toUpperCase()}</option>`).join('')}
                    </select>
                  </div>
                  <div class="form-group col-md-4"><label class="form-label">Color</label><input class="form-control" name="color" value="${v.color||''}"></div>
                </div>
              </div>
            </div>

            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Compliance & Insurance</span></div>
              <div class="card-body">
                <div class="form-row">
                  <div class="form-group col-md-6"><label class="form-label">Insurance Policy No</label><input class="form-control" name="insurancePolicyNo" value="${v.insurancePolicyNo||''}"></div>
                  <div class="form-group col-md-6"><label class="form-label">Insurance Company</label><input class="form-control" name="insuranceCompany" value="${v.insuranceCompany||''}"></div>
                </div>
                <div class="form-row">
                  <div class="form-group col-md-3"><label class="form-label">Insurance Expiry</label><input class="form-control" type="date" name="insuranceExpiry" value="${v.insuranceExpiry ? new Date(v.insuranceExpiry).toISOString().split('T')[0] : ''}"></div>
                  <div class="form-group col-md-3"><label class="form-label">RC Expiry</label><input class="form-control" type="date" name="rcExpiry" value="${v.rcExpiry ? new Date(v.rcExpiry).toISOString().split('T')[0] : ''}"></div>
                  <div class="form-group col-md-3"><label class="form-label">Fitness Expiry</label><input class="form-control" type="date" name="fitnessExpiry" value="${v.fitnessExpiry ? new Date(v.fitnessExpiry).toISOString().split('T')[0] : ''}"></div>
                  <div class="form-group col-md-3"><label class="form-label">Pollution Expiry</label><input class="form-control" type="date" name="pollutionExpiry" value="${v.pollutionExpiry ? new Date(v.pollutionExpiry).toISOString().split('T')[0] : ''}"></div>
                </div>
              </div>
            </div>
          </div>

          <div>
            <div class="card" style="margin-bottom:16px;">
              <div class="card-header"><span class="card-title">Purchase & Value</span></div>
              <div class="card-body">
                <div class="form-group"><label class="form-label">Purchase Date</label><input class="form-control" type="date" name="purchaseDate" value="${v.purchaseDate ? new Date(v.purchaseDate).toISOString().split('T')[0] : ''}"></div>
                <div class="form-group"><label class="form-label">Purchase Price (₹)</label><input class="form-control" type="number" name="purchasePrice" value="${v.purchasePrice||0}"></div>
                <div class="form-group"><label class="form-label">Current Value (₹)</label><input class="form-control" type="number" name="currentValue" value="${v.currentValue||0}"></div>
                <div class="form-group"><label class="form-label">Fuel Tank (Litres)</label><input class="form-control" type="number" name="fuelTankLitres" value="${v.fuelTankLitres||50}"></div>
                <div class="form-group"><label class="form-label">Current Odometer (km)</label><input class="form-control" type="number" name="currentOdometer" value="${v.currentOdometer||0}"></div>
              </div>
            </div>
            <div class="card">
              <div class="card-header"><span class="card-title">Notes</span></div>
              <div class="card-body">
                <textarea class="form-control" name="notes" rows="3">${v.notes||''}</textarea>
              </div>
            </div>
          </div>
        </div>
      </form>`;

    document.getElementById('saveVehicleBtn')?.addEventListener('click', async () => {
      const form = document.getElementById('vehicleForm');
      if (!form.checkValidity()) { form.reportValidity(); return; }
      const data = Object.fromEntries(new FormData(form).entries());
      try {
        if (vehicleId) {
          await window.api.put(`/fleet/vehicles/${vehicleId}`, data);
          window.app.showToast('Vehicle updated', 'success');
        } else {
          await window.api.post('/fleet/vehicles', data);
          window.app.showToast('Vehicle added to fleet', 'success');
        }
        window.app.navigate('fleet/vehicles');
      } catch(e) { window.app.showToast(e.message, 'danger'); }
    });
  }

  editVehicle(id) { window.app.navigate('fleet/vehicles', { action: `edit:${id}` }); }
  viewVehicle(id) { window.app.navigate('fleet/vehicles', { action: `view:${id}` }); }

  // ─── Helper: Badge/UI utilities ──────────────────────────────────────────────
  _vehicleStatusBadge(status) {
    const map = { available: 'success', on_trip: 'warning', maintenance: 'danger', retired: 'secondary', out_of_service: 'danger' };
    return `<span class="badge badge-${map[status]||'secondary'}">${status?.replace('_',' ')}</span>`;
  }
  _tripStatusBadge(status) {
    const map = { scheduled: 'info', in_progress: 'warning', completed: 'success', cancelled: 'secondary' };
    return `<span class="badge badge-${map[status]||'secondary'}">${status?.replace('_',' ')}</span>`;
  }
  _maintStatusBadge(status) {
    const map = { scheduled: 'info', in_progress: 'warning', completed: 'success', cancelled: 'secondary' };
    return `<span class="badge badge-${map[status]||'secondary'}">${status?.replace('_',' ')}</span>`;
  }
  _alertIcons(alerts) {
    if (!alerts) return '—';
    const icons = [];
    if (alerts.insurance) icons.push('<span title="Insurance expiring" class="badge badge-danger" style="font-size:10px;padding:2px 6px;">INS</span>');
    if (alerts.rc) icons.push('<span title="RC expiring" class="badge badge-danger" style="font-size:10px;padding:2px 6px;">RC</span>');
    if (alerts.fitness) icons.push('<span title="Fitness expiring" class="badge badge-warning" style="font-size:10px;padding:2px 6px;">FIT</span>');
    if (alerts.pollution) icons.push('<span title="PUC expiring" class="badge badge-warning" style="font-size:10px;padding:2px 6px;">PUC</span>');
    if (alerts.service) icons.push('<span title="Service due" class="badge badge-info" style="font-size:10px;padding:2px 6px;">SVC</span>');
    return icons.length ? icons.join(' ') : '<span class="text-success" style="font-size:12px;"><i class="bi bi-check-circle-fill"></i></span>';
  }
  _kpiCard(label, value, icon, color) {
    return `
      <div class="card">
        <div class="card-body" style="padding:16px;display:flex;align-items:center;gap:12px;">
          <div style="width:44px;height:44px;border-radius:12px;background:${color}20;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
            <i class="bi ${icon}" style="font-size:20px;color:${color};"></i>
          </div>
          <div>
            <div style="font-size:22px;font-weight:700;color:var(--color-text-primary);">${value}</div>
            <div style="font-size:12px;color:var(--color-text-muted);">${label}</div>
          </div>
        </div>
      </div>`;
  }
  _kpiSkeleton(n = 4) {
    return Array(n).fill('<div class="card"><div class="card-body" style="padding:16px;"><div class="skeleton" style="height:60px;border-radius:8px;"></div></div></div>').join('');
  }
  _emptyState(msg, icon, sub) {
    return `<div class="empty-state" style="padding:60px 20px;text-align:center;">
      <i class="bi ${icon}" style="font-size:48px;color:var(--color-text-muted);margin-bottom:16px;display:block;"></i>
      <h3 style="color:var(--color-text-muted);font-size:16px;">${msg}</h3>
      <p style="color:var(--color-text-subtle);font-size:13px;">${sub}</p>
    </div>`;
  }
  _errorState(msg) {
    return `<div class="empty-state" style="padding:60px 20px;text-align:center;">
      <i class="bi bi-exclamation-triangle" style="font-size:48px;color:var(--color-danger);margin-bottom:16px;display:block;"></i>
      <p style="color:var(--color-text-muted);font-size:13px;">${msg}</p>
    </div>`;
  }
  _debounce(fn, delay) {
    let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), delay); };
  }
}

window.FleetModule = FleetModule;
window.fleetModule = new FleetModule();
