'use strict';

const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const portalCtrl = require('../controllers/portal.controller');

router.use(authenticate);

// Customer Portal
router.get('/customer/orders', portalCtrl.getCustomerOrders);
router.get('/customer/quotes', portalCtrl.getCustomerQuotes);
router.get('/customer/invoices', portalCtrl.getCustomerInvoices);
router.post('/customer/quotes/:id/accept', portalCtrl.acceptQuotation);
router.post('/customer/invoices/:id/pay', portalCtrl.payInvoice);
router.get('/customer/tickets', portalCtrl.getCustomerTickets);
router.post('/customer/tickets', portalCtrl.createCustomerTicket);

// Supplier Portal
router.get('/supplier/rfqs', portalCtrl.getSupplierRFQs);
router.get('/supplier/pos', portalCtrl.getSupplierPOs);
router.post('/supplier/rfqs/:id/bid', portalCtrl.submitRFQBid);
router.post('/supplier/pos/:id/ack', portalCtrl.acknowledgePO);

module.exports = router;
