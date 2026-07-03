'use strict';

const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const assetCtrl = require('../controllers/asset.controller');

router.use(authenticate);

router.get('/', assetCtrl.getAssets);
router.post('/', requireRole(['admin', 'company_owner']), assetCtrl.createAsset);
router.post('/calculate-depreciation', requireRole(['admin', 'company_owner', 'finance_manager']), assetCtrl.calculateDepreciation);
router.get('/:id', assetCtrl.getAssetById);
router.put('/:id', requireRole(['admin', 'company_owner']), assetCtrl.updateAsset);
router.patch('/:id/assign', requireRole(['admin', 'company_owner', 'hr_manager']), assetCtrl.assignAsset);
router.post('/:id/maintenance', assetCtrl.addMaintenance);

module.exports = router;
