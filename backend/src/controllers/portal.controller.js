'use strict';

const Invoice = require('../models/Invoice');
const { PurchaseOrder } = require('../models/PurchaseOrder');
const { ServiceTicket } = require('../models/ServiceTicket');
const Customer = require('../models/Customer');
const Supplier = require('../models/Supplier');

// ─── Customer Portal Endpoints ─────────────────────────────────────────────────
exports.getCustomerOrders = async (req, res) => {
  try {
    const { customerId } = req.query;
    const filter = { company: req.user.company, invoiceType: 'sale', status: 'active' };
    if (customerId) filter.customer = customerId;
    const orders = await Invoice.find(filter).sort({ createdAt: -1 }).limit(50).populate('customer', 'name gstin email');
    res.json({ success: true, data: orders });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getCustomerQuotes = async (req, res) => {
  try {
    const { customerId } = req.query;
    const filter = { company: req.user.company, invoiceType: 'quotation', status: 'active' };
    if (customerId) filter.customer = customerId;
    const quotes = await Invoice.find(filter).sort({ createdAt: -1 }).limit(50).populate('customer', 'name gstin email');
    res.json({ success: true, data: quotes });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getCustomerInvoices = async (req, res) => {
  try {
    const { customerId } = req.query;
    const filter = { company: req.user.company, invoiceType: 'sale', status: 'active' };
    if (customerId) filter.customer = customerId;
    const invoices = await Invoice.find(filter).sort({ createdAt: -1 }).limit(50).populate('customer', 'name gstin');
    res.json({ success: true, data: invoices });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.acceptQuotation = async (req, res) => {
  try {
    const quote = await Invoice.findOneAndUpdate(
      { _id: req.params.id, company: req.user.company, invoiceType: 'quotation' },
      { paymentStatus: 'accepted' },
      { new: true }
    );
    if (!quote) return res.status(404).json({ success: false, message: 'Quotation not found' });
    res.json({ success: true, data: quote, message: 'Quotation accepted' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

exports.payInvoice = async (req, res) => {
  try {
    const invoice = await Invoice.findOneAndUpdate(
      { _id: req.params.id, company: req.user.company },
      { paymentStatus: 'paid', paidAmount: req.body.amount || 0 },
      { new: true }
    );
    if (!invoice) return res.status(404).json({ success: false, message: 'Invoice not found' });
    res.json({ success: true, data: invoice, message: 'Invoice paid successfully' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

exports.getCustomerTickets = async (req, res) => {
  try {
    const tickets = await ServiceTicket.find({ company: req.user.company }).sort({ createdAt: -1 }).limit(50);
    res.json({ success: true, data: tickets });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.createCustomerTicket = async (req, res) => {
  try {
    const ticket = await ServiceTicket.create({
      ...req.body,
      company: req.user.company,
      reportedBy: req.user._id,
      status: 'open'
    });
    res.status(201).json({ success: true, data: ticket, message: 'Ticket created successfully' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

// ─── Supplier Portal Endpoints ─────────────────────────────────────────────────
exports.getSupplierRFQs = async (req, res) => {
  try {
    const { supplierId } = req.query;
    const filter = { company: req.user.company, isRfq: true };
    if (supplierId) filter.supplier = supplierId;
    const rfqs = await PurchaseOrder.find(filter).sort({ createdAt: -1 }).limit(50).populate('supplier', 'name gstin');
    res.json({ success: true, data: rfqs });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getSupplierPOs = async (req, res) => {
  try {
    const { supplierId } = req.query;
    const filter = { company: req.user.company, isRfq: false };
    if (supplierId) filter.supplier = supplierId;
    const pos = await PurchaseOrder.find(filter).sort({ createdAt: -1 }).limit(50).populate('supplier', 'name gstin');
    res.json({ success: true, data: pos });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.submitRFQBid = async (req, res) => {
  try {
    const rfq = await PurchaseOrder.findOneAndUpdate(
      { _id: req.params.id, company: req.user.company },
      { status: 'bid_submitted', notes: req.body.notes },
      { new: true }
    );
    if (!rfq) return res.status(404).json({ success: false, message: 'RFQ not found' });
    res.json({ success: true, data: rfq, message: 'Price bid submitted successfully' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

exports.acknowledgePO = async (req, res) => {
  try {
    const po = await PurchaseOrder.findOneAndUpdate(
      { _id: req.params.id, company: req.user.company },
      { status: 'acknowledged' },
      { new: true }
    );
    if (!po) return res.status(404).json({ success: false, message: 'PO not found' });
    res.json({ success: true, data: po, message: 'PO acknowledged' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};
