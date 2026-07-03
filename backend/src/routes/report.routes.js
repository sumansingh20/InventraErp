'use strict';

const express = require('express');
const { authenticate } = require('../middleware/auth');
const reportsCtrl = require('../controllers/reports.controller');

const router = express.Router();
router.use(authenticate);

// ─── Sales Reports ────────────────────────────────────────────────────────────
router.get('/sales', reportsCtrl.getSalesReport);

// ─── Inventory Reports ────────────────────────────────────────────────────────
router.get('/inventory', reportsCtrl.getInventoryReport);

// ─── Finance Reports ──────────────────────────────────────────────────────────
router.get('/finance', reportsCtrl.getFinanceReport);

// ─── HR Reports ──────────────────────────────────────────────────────────────
router.get('/hr', reportsCtrl.getHRReport);

// ─── GST Reports ─────────────────────────────────────────────────────────────
router.get('/gst/gstr1', reportsCtrl.getGSTR1);
router.get('/gst/gstr2', reportsCtrl.getGSTR2);
router.get('/gst/hsn', reportsCtrl.getHSNSummary);

// ─── Purchase Reports ─────────────────────────────────────────────────────────
router.get('/purchase', reportsCtrl.getPurchaseReport);

module.exports = router;
