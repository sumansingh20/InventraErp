'use strict';

const express  = require('express');
const router   = express.Router();
const ctrl     = require('../controllers/fleet.controller');
const { authenticate } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');

router.use(authenticate);

// ─── Stats ─────────────────────────────────────────────────────────────────────
router.get('/stats', ctrl.getFleetStats);

// ─── Vehicles ─────────────────────────────────────────────────────────────────
router.route('/vehicles')
  .get(ctrl.getVehicles)
  .post(requireRole(['admin', 'company_owner', 'fleet_manager']), ctrl.createVehicle);

router.route('/vehicles/:id')
  .get(ctrl.getVehicle)
  .put(requireRole(['admin', 'company_owner', 'fleet_manager']), ctrl.updateVehicle)
  .delete(requireRole(['admin', 'company_owner']), ctrl.deleteVehicle);

// ─── Fuel Logs ─────────────────────────────────────────────────────────────────
router.route('/fuel')
  .get(ctrl.getFuelLogs)
  .post(ctrl.createFuelLog);

router.route('/fuel/:id')
  .put(ctrl.updateFuelLog)
  .delete(requireRole(['admin', 'company_owner', 'fleet_manager']), ctrl.deleteFuelLog);

// ─── Trips ─────────────────────────────────────────────────────────────────────
router.route('/trips')
  .get(ctrl.getTrips)
  .post(ctrl.createTrip);

router.route('/trips/:id')
  .put(ctrl.updateTrip)
  .delete(requireRole(['admin', 'company_owner', 'fleet_manager']), ctrl.deleteTrip);

// ─── Maintenance ───────────────────────────────────────────────────────────────
router.route('/maintenance')
  .get(ctrl.getMaintenanceRecords)
  .post(ctrl.createMaintenance);

router.route('/maintenance/:id')
  .put(ctrl.updateMaintenance)
  .delete(requireRole(['admin', 'company_owner', 'fleet_manager']), ctrl.deleteMaintenance);

module.exports = router;
