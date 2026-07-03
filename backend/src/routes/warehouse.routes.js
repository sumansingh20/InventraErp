'use strict';


const express = require('express');
const { authenticate, authorize } = require('../middleware/auth');
const warehouseCtrl = require('../controllers/warehouse.controller');

const router = express.Router();
router.use(authenticate);

// ─── Warehouse CRUD ──────────────────────────────────────────────────────────
router.get('/', warehouseCtrl.getWarehouses);
router.post('/', warehouseCtrl.createWarehouse);
router.get('/:id', warehouseCtrl.getWarehouse);
router.put('/:id', warehouseCtrl.updateWarehouse);

// ─── Zones ───────────────────────────────────────────────────────────────────
router.get('/:warehouseId/zones', warehouseCtrl.getZones);
router.post('/:warehouseId/zones', warehouseCtrl.createZone);
router.put('/zones/:id', warehouseCtrl.updateZone);
router.delete('/zones/:id', warehouseCtrl.deleteZone);

// ─── Bins / Locations (paginated) ────────────────────────────────────────────
router.get('/:warehouseId/bins', warehouseCtrl.getBins);
router.post('/:warehouseId/bins', warehouseCtrl.createBin);

// ─── Stock Transfers ─────────────────────────────────────────────────────────
router.get('/transfers', warehouseCtrl.getTransfers);
router.post('/transfers', warehouseCtrl.createTransfer);

// ─── Stock Counting ───────────────────────────────────────────────────────────
router.post('/stock-count/initiate', warehouseCtrl.initiateStockCount);
router.post('/stock-count/submit', warehouseCtrl.submitStockCount);

// ─── Analytics ───────────────────────────────────────────────────────────────
router.get('/analytics', warehouseCtrl.getWarehouseAnalytics);
router.get('/:warehouseId/analytics', warehouseCtrl.getWarehouseAnalytics);

module.exports = router;
