'use strict';


const express = require('express');
const { authenticate, auditLog } = require('../middleware/auth');
const { asyncHandler, AppError } = require('../middleware/errorHandler');
const mongoose = require('mongoose');
const dayjs = require('dayjs');
const { Expense } = require('../models/Notification'); // Expense lives in Notification.js
const counterService = require('../services/counter.service');

const router = express.Router();
router.use(authenticate);

// ─── List Expenses ────────────────────────────────────────────────────────────
router.get('/', asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, category, status, dateFrom, dateTo, search } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const filter = { company: req.companyId };
  if (status) filter.status = status;
  if (category) filter.category = { $regex: category, $options: 'i' };
  if (search) filter.$or = [
    { description: { $regex: search, $options: 'i' } },
    { expenseNumber: { $regex: search, $options: 'i' } },
    { paidTo: { $regex: search, $options: 'i' } }
  ];
  if (dateFrom || dateTo) {
    filter.expenseDate = {};
    if (dateFrom) filter.expenseDate.$gte = new Date(dateFrom);
    if (dateTo) filter.expenseDate.$lte = new Date(dateTo);
  }

  const [expenses, total] = await Promise.all([
    Expense.find(filter)
      .populate('createdBy', 'name')
      .populate('approvedBy', 'name')
      .populate('account', 'name code')
      .sort({ expenseDate: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Expense.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: expenses,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
  });
}));

// ─── Create Expense ───────────────────────────────────────────────────────────
router.post('/', auditLog('CREATE', 'Expense', (req) => ({ entity: 'Expense', name: req.body.description })), asyncHandler(async (req, res) => {
  const {
    category, description, amount, taxAmount = 0,
    paymentMode, paidTo, account, billable, customer,
    attachments, expenseDate
  } = req.body;

  if (!category) throw new AppError('Category is required', 400);
  if (!description) throw new AppError('Description is required', 400);
  if (!amount || amount <= 0) throw new AppError('Amount must be greater than 0', 400);

  const expenseNumber = await counterService.next(req.companyId, 'EXP');
  const totalAmount = parseFloat(amount) + parseFloat(taxAmount);

  const expense = await Expense.create({
    company: req.companyId,
    branch: req.branchId,
    expenseNumber,
    expenseDate: expenseDate ? new Date(expenseDate) : new Date(),
    category,
    description,
    amount: parseFloat(amount),
    taxAmount: parseFloat(taxAmount),
    totalAmount,
    paymentMode,
    paidTo,
    account,
    billable: billable || false,
    customer,
    attachments: attachments || [],
    status: 'paid',
    createdBy: req.user._id
  });

  res.status(201).json({ success: true, message: 'Expense recorded successfully', data: expense });
}));

// ─── Get Single Expense ───────────────────────────────────────────────────────
router.get('/:id', asyncHandler(async (req, res) => {
  const expense = await Expense.findOne({ _id: req.params.id, company: req.companyId })
    .populate('createdBy', 'name email')
    .populate('approvedBy', 'name')
    .populate('account', 'name code accountType')
    .populate('customer', 'name phone')
    .lean();
  if (!expense) throw new AppError('Expense not found', 404);
  res.json({ success: true, data: expense });
}));

// ─── Update Expense ────────────────────────────────────────────────────────────
router.put('/:id', auditLog('UPDATE', 'Expense', (req) => ({ entity: 'Expense', name: req.params.id })), asyncHandler(async (req, res) => {
  const expense = await Expense.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId, status: { $in: ['pending', 'paid'] } },
    { ...req.body, updatedAt: new Date() },
    { new: true, runValidators: true }
  );
  if (!expense) throw new AppError('Expense not found or cannot be modified', 404);
  res.json({ success: true, message: 'Expense updated', data: expense });
}));

// ─── Approve Expense ──────────────────────────────────────────────────────────
router.patch('/:id/approve', asyncHandler(async (req, res) => {
  const expense = await Expense.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId, status: 'pending' },
    { status: 'approved', approvedBy: req.user._id },
    { new: true }
  );
  if (!expense) throw new AppError('Expense not found or not in pending status', 404);
  res.json({ success: true, message: 'Expense approved', data: expense });
}));

// ─── Reject Expense ───────────────────────────────────────────────────────────
router.patch('/:id/reject', asyncHandler(async (req, res) => {
  const expense = await Expense.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId, status: 'pending' },
    { status: 'rejected', approvedBy: req.user._id },
    { new: true }
  );
  if (!expense) throw new AppError('Expense not found or not in pending status', 404);
  res.json({ success: true, message: 'Expense rejected', data: expense });
}));

// ─── Delete Expense ───────────────────────────────────────────────────────────
router.delete('/:id', auditLog('DELETE', 'Expense', (req) => ({ entity: 'Expense', name: req.params.id })), asyncHandler(async (req, res) => {
  const expense = await Expense.findOneAndDelete(
    { _id: req.params.id, company: req.companyId, status: { $in: ['pending', 'rejected'] } }
  );
  if (!expense) throw new AppError('Expense not found or cannot be deleted (only pending/rejected expenses can be deleted)', 404);
  res.json({ success: true, message: 'Expense deleted' });
}));

// ─── Monthly Summary ───────────────────────────────────────────────────────────
router.get('/summary/monthly', asyncHandler(async (req, res) => {
  const companyId = new mongoose.Types.ObjectId(req.companyId);
  const { year = dayjs().year() } = req.query;
  const startOfYear = new Date(parseInt(year), 0, 1);
  const endOfYear = new Date(parseInt(year), 11, 31, 23, 59, 59);

  const summary = await Expense.aggregate([
    {
      $match: {
        company: companyId,
        expenseDate: { $gte: startOfYear, $lte: endOfYear }
      }
    },
    {
      $group: {
        _id: { month: { $month: '$expenseDate' }, category: '$category' },
        total: { $sum: '$totalAmount' },
        count: { $sum: 1 }
      }
    },
    { $sort: { '_id.month': 1 } }
  ]);

  // Total by category
  const byCategory = await Expense.aggregate([
    { $match: { company: companyId, expenseDate: { $gte: startOfYear, $lte: endOfYear } } },
    { $group: { _id: '$category', total: { $sum: '$totalAmount' }, count: { $sum: 1 } } },
    { $sort: { total: -1 } }
  ]);

  res.json({ success: true, data: { monthly: summary, byCategory, year: parseInt(year) } });
}));

module.exports = router;
