'use strict';

const express = require('express');
const { authenticate, auditLog } = require('../middleware/auth');
const settingsCtrl = require('../controllers/settings.controller');

const router = express.Router();
router.use(authenticate);

// ─── Company Settings ──────────────────────────────────────────────────────────
router.get('/company', settingsCtrl.getCompanySettings);
router.put('/company', auditLog('UPDATE', 'Settings', () => ({ entity: 'Company', name: 'Company Settings' })), settingsCtrl.updateCompanySettings);

// ─── System Settings ──────────────────────────────────────────────────────────
router.get('/system', settingsCtrl.getSystemSettings);
router.put('/system', auditLog('UPDATE', 'Settings', () => ({ entity: 'System', name: 'System Settings' })), settingsCtrl.updateSystemSettings);

// ─── User Preferences ─────────────────────────────────────────────────────────
router.get('/preferences', settingsCtrl.getUserPreferences);
router.put('/preferences', settingsCtrl.updateUserPreferences);

// ─── Integration Management ──────────────────────────────────────────────────
router.post('/integrations/:type/test', settingsCtrl.testIntegration);

// ─── Audit Logs ──────────────────────────────────────────────────────────────
router.get('/audit-logs', settingsCtrl.getAuditLogs);

// ─── Email Templates ─────────────────────────────────────────────────────────
router.get('/email-templates', settingsCtrl.getEmailTemplates);

// ─── Backup ──────────────────────────────────────────────────────────────────
router.get('/backup/status', settingsCtrl.getBackupStatus);

module.exports = router;
