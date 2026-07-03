'use strict';

const express  = require('express');
const router   = express.Router();
const ctrl     = require('../controllers/service.controller');
const { authenticate } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');

router.use(authenticate);

// ─── SLA Configuration ─────────────────────────────────────────────────────────
router.get('/sla', ctrl.getSLAConfigs);
router.post('/sla', requireRole(['admin', 'company_owner']), ctrl.saveSLAConfig);

// ─── Ticket Stats ──────────────────────────────────────────────────────────────
router.get('/stats', ctrl.getTicketStats);

// ─── Tickets ───────────────────────────────────────────────────────────────────
router.route('/tickets')
  .get(ctrl.getTickets)
  .post(ctrl.createTicket);

router.route('/tickets/:id')
  .get(ctrl.getTicket)
  .put(ctrl.updateTicket)
  .delete(requireRole(['admin', 'company_owner', 'service_manager']), ctrl.deleteTicket);

router.post('/tickets/:id/timeline', ctrl.addTimeline);
router.post('/tickets/:id/rate', ctrl.submitRating);

module.exports = router;
