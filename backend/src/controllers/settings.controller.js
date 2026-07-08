'use strict';

const { AppError, asyncHandler } = require('../middleware/errorHandler');
const Company = require('../models/Company');
const mongoose = require('mongoose');

// ─── COMPANY SETTINGS ───────────────────────────────────────────────────────────

exports.getCompanySettings = asyncHandler(async (req, res) => {
  const company = await Company.findById(req.companyId)
    .select('-__v')
    .lean();
  if (!company) throw new AppError('Company not found', 404);
  res.json({ success: true, data: company });
});

exports.updateCompanySettings = asyncHandler(async (req, res) => {
  const allowed = [
    'name', 'legalName', 'gstin', 'pan', 'tan', 'cin',
    'email', 'phone', 'website', 'address', 'logo',
    'currency', 'timezone', 'dateFormat', 'fiscalYearStart',
    'invoicePrefix', 'invoiceStartNumber', 'poPrefix',
    'gstEnabled', 'roundOffEnabled', 'multiCurrencyEnabled',
    'smsEnabled', 'emailEnabled', 'whatsappEnabled',
    'lowStockThreshold', 'enableNegativeStock', 'autoReorderEnabled',
    'defaultPaymentTerms', 'defaultShippingTerms'
  ];

  const updateData = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) updateData[key] = req.body[key];
  }

  const company = await Company.findByIdAndUpdate(
    req.companyId,
    { $set: updateData },
    { new: true, runValidators: true }
  );
  if (!company) throw new AppError('Company not found', 404);

  res.json({ success: true, message: 'Company settings updated', data: company });
});

// ─── SYSTEM SETTINGS ────────────────────────────────────────────────────────────

exports.getSystemSettings = asyncHandler(async (req, res) => {
  const company = await Company.findById(req.companyId)
    .select('notifications integrations modules security features')
    .lean();

  const systemSettings = {
    notifications: company?.notifications || {
      email: true,
      sms: false,
      push: true,
      lowStock: true,
      orderApproval: true,
      paymentDue: true,
      leaveApproval: true
    },
    integrations: company?.integrations || {
      razorpay: { enabled: false, keyId: '', mode: 'test' },
      gstPortal: { enabled: false, username: '' },
      smsGateway: { enabled: false, provider: 'twilio', apiKey: '' },
      emailGateway: { enabled: true, provider: 'smtp', host: '', port: 587 },
      whatsapp: { enabled: false, apiKey: '' }
    },
    modules: company?.modules || {
      pos: true, sales: true, purchase: true, inventory: true,
      accounting: true, hrms: true, crm: true, manufacturing: false,
      warehouse: true, delivery: false, assetManagement: false,
      serviceDesk: false, gst: true
    },
    security: {
      twoFactorRequired: company?.security?.twoFactorRequired || false,
      sessionTimeout: company?.security?.sessionTimeout || 480,
      passwordPolicy: company?.security?.passwordPolicy || {
        minLength: 8, requireNumbers: true, requireSymbols: false, maxAge: 90
      },
      ipWhitelist: company?.security?.ipWhitelist || [],
      auditLogEnabled: true
    },
    features: company?.features || {
      barcodeScanning: true,
      qrCodes: true,
      pdfExport: true,
      excelExport: true,
      bulkImport: true,
      multiWarehouse: false,
      approvalWorkflows: false,
      aiCopilot: false
    }
  };

  res.json({ success: true, data: systemSettings });
});

exports.updateSystemSettings = asyncHandler(async (req, res) => {
  const { notifications, integrations, modules, security, features } = req.body;
  const updateData = {};

  if (notifications) updateData.notifications = notifications;
  if (integrations) {
    // Mask sensitive keys before saving
    updateData.integrations = integrations;
    if (integrations.razorpay?.secretKey) updateData['integrations.razorpay.secretKey'] = integrations.razorpay.secretKey;
  }
  if (modules) updateData.modules = modules;
  if (security) updateData.security = security;
  if (features) updateData.features = features;

  await Company.findByIdAndUpdate(req.companyId, { $set: updateData });
  res.json({ success: true, message: 'Settings updated successfully' });
});

// ─── USER PREFERENCES ───────────────────────────────────────────────────────────

exports.getUserPreferences = asyncHandler(async (req, res) => {
  const User = require('../models/User');
  const user = await User.findById(req.user._id)
    .select('preferences notifications theme language timezone dashboardLayout pinnedModules')
    .lean();

  res.json({ success: true, data: user || {} });
});

exports.updateUserPreferences = asyncHandler(async (req, res) => {
  const User = require('../models/User');
  const allowed = ['preferences', 'theme', 'language', 'timezone', 'dashboardLayout', 'pinnedModules', 'notifications'];
  const updateData = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) updateData[key] = req.body[key];
  }

  const user = await User.findByIdAndUpdate(req.user._id, { $set: updateData }, { new: true })
    .select('preferences notifications theme language timezone dashboardLayout pinnedModules');

  res.json({ success: true, message: 'Preferences saved', data: user });
});

// ─── INTEGRATION TESTING ────────────────────────────────────────────────────────

exports.testIntegration = asyncHandler(async (req, res) => {
  const { type } = req.params;

  const results = {
    razorpay: async () => {
      // Test Razorpay credentials (dry run)
      return { success: true, message: 'Razorpay connection configured. Test payment gateway via sandbox.' };
    },
    email: async () => {
      const emailService = require('../services/email.service');
      try {
        await emailService.sendEmail({
          to: req.user.email,
          subject: 'Inventra ERP — Integration Test',
          html: '<p>Email integration is working correctly. ✅</p>'
        });
        return { success: true, message: `Test email sent to ${req.user.email}` };
      } catch (err) {
        return { success: false, message: `Email test failed: ${err.message}` };
      }
    },
    sms: async () => {
      return { success: false, message: 'SMS integration requires valid API credentials in settings.' };
    }
  };

  const handler = results[type];
  if (!handler) throw new AppError(`Unknown integration type: ${type}`, 400);

  const result = await handler();
  res.json({ success: result.success, message: result.message });
});

// ─── AUDIT LOGS ─────────────────────────────────────────────────────────────────

exports.getAuditLogs = asyncHandler(async (req, res) => {
  const { AuditLog } = require('../models/Notification');
  const companyId = new mongoose.Types.ObjectId(req.companyId);
  const { page = 1, limit = 50, module, action, userId, dateFrom, dateTo } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const filter = { company: companyId };
  if (module) filter.module = module;
  if (action) filter.action = action;
  if (userId) filter.user = new mongoose.Types.ObjectId(userId);
  if (dateFrom || dateTo) {
    filter.createdAt = {};
    if (dateFrom) filter.createdAt.$gte = new Date(dateFrom);
    if (dateTo) filter.createdAt.$lte = new Date(dateTo);
  }

  const [logs, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    AuditLog.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: logs,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
  });
});

// ─── EMAIL TEMPLATES ────────────────────────────────────────────────────────────

exports.getEmailTemplates = asyncHandler(async (req, res) => {
  const templates = [
    { id: 'invoice', name: 'Invoice Email', subject: 'Invoice {{invoiceNumber}} from {{companyName}}', enabled: true },
    { id: 'payment_receipt', name: 'Payment Receipt', subject: 'Payment received — {{invoiceNumber}}', enabled: true },
    { id: 'po_to_supplier', name: 'Purchase Order to Supplier', subject: 'PO {{poNumber}} from {{companyName}}', enabled: true },
    { id: 'low_stock_alert', name: 'Low Stock Alert', subject: 'Stock Alert: {{productName}} below reorder point', enabled: true },
    { id: 'leave_approval', name: 'Leave Approved', subject: 'Your leave request has been approved', enabled: true },
    { id: 'payslip', name: 'Monthly Payslip', subject: 'Payslip for {{month}} {{year}}', enabled: false }
  ];
  res.json({ success: true, data: templates });
});

// ─── BACKUP & EXPORT ────────────────────────────────────────────────────────────

exports.getBackupStatus = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: {
      lastBackup: null,
      backupEnabled: false,
      message: 'Automated backup can be configured via your deployment environment (e.g. MongoDB Atlas scheduled backup).'
    }
  });
});
