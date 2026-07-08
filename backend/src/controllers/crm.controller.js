'use strict';

const { Lead, Opportunity, Activity } = require('../models/CRM');
const Customer = require('../models/Customer');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const mongoose = require('mongoose');
const { set: redisSet, get: redisGet } = require('../config/redis');

const oid = (id) => new mongoose.Types.ObjectId(id);

// ─── LEADS ──────────────────────────────────────────────────────────────────────

exports.getLeads = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { page = 1, limit = 20, status, source, assignedTo, search, dateFrom, dateTo } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const filter = { company: companyId };
  if (status) filter.status = status;
  if (source) filter.source = source;
  if (assignedTo) filter.assignedTo = oid(assignedTo);
  if (search) {
    filter.$or = [
      { contactName: { $regex: search, $options: 'i' } },
      { contactEmail: { $regex: search, $options: 'i' } },
      { company: { $regex: search, $options: 'i' } },
      { phone: { $regex: search, $options: 'i' } }
    ];
  }
  if (dateFrom || dateTo) {
    filter.createdAt = {};
    if (dateFrom) filter.createdAt.$gte = new Date(dateFrom);
    if (dateTo) filter.createdAt.$lte = new Date(dateTo);
  }

  const [leads, total] = await Promise.all([
    Lead.find(filter)
      .populate('assignedTo', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Lead.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: leads,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
  });
});

exports.createLead = asyncHandler(async (req, res) => {
  const lead = await Lead.create({ ...req.body, company: req.companyId });
  res.status(201).json({ success: true, message: 'Lead created successfully', data: lead });
});

exports.getLead = asyncHandler(async (req, res) => {
  const lead = await Lead.findOne({ _id: req.params.id, company: req.companyId })
    .populate('assignedTo', 'name email')
    .populate('convertedCustomer')
    .lean();
  if (!lead) throw new AppError('Lead not found', 404);
  
  // Get related activities
  const activities = await Activity.find({ lead: lead._id }).sort({ scheduledAt: -1 }).limit(10).lean();
  
  res.json({ success: true, data: { ...lead, recentActivities: activities } });
});

exports.updateLead = asyncHandler(async (req, res) => {
  const lead = await Lead.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    { ...req.body, updatedAt: new Date() },
    { new: true, runValidators: true }
  );
  if (!lead) throw new AppError('Lead not found', 404);
  res.json({ success: true, message: 'Lead updated', data: lead });
});

exports.deleteLead = asyncHandler(async (req, res) => {
  const lead = await Lead.findOneAndDelete({ _id: req.params.id, company: req.companyId });
  if (!lead) throw new AppError('Lead not found', 404);
  res.json({ success: true, message: 'Lead deleted' });
});

exports.convertLead = asyncHandler(async (req, res) => {
  const lead = await Lead.findOne({ _id: req.params.id, company: req.companyId });
  if (!lead) throw new AppError('Lead not found', 404);
  if (lead.status === 'converted') throw new AppError('Lead already converted', 400);

  // Create customer from lead
  const customer = await Customer.create({
    company: req.companyId,
    name: lead.contactName,
    email: lead.contactEmail,
    phone: lead.phone,
    company: lead.companyName,
    source: lead.source,
    notes: `Converted from lead: ${lead._id}`
  });

  lead.status = 'converted';
  lead.convertedAt = new Date();
  lead.convertedCustomer = customer._id;
  await lead.save();

  res.json({ success: true, message: 'Lead converted to customer', data: { lead, customer } });
});

exports.getLeadStats = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const cacheKey = `crm:lead-stats:${req.companyId}`;
  const cached = await redisGet(cacheKey);
  if (cached) return res.json({ success: true, data: cached });

  const [statusCounts, sourceCounts, conversionRate, monthlyTrend] = await Promise.all([
    Lead.aggregate([
      { $match: { company: companyId } },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    Lead.aggregate([
      { $match: { company: companyId } },
      { $group: { _id: '$source', count: { $sum: 1 } } }
    ]),
    Lead.aggregate([
      { $match: { company: companyId } },
      { $group: { _id: null, total: { $sum: 1 }, converted: { $sum: { $cond: [{ $eq: ['$status', 'converted'] }, 1, 0] } } } }
    ]),
    Lead.aggregate([
      { $match: { company: companyId, createdAt: { $gte: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000) } } },
      { $group: { _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } }, count: { $sum: 1 } } },
      { $sort: { '_id.year': 1, '_id.month': 1 } }
    ])
  ]);

  const data = { statusCounts, sourceCounts, conversionRate: conversionRate[0] || {}, monthlyTrend };
  await redisSet(cacheKey, data, 900);
  res.json({ success: true, data });
});

// ─── OPPORTUNITIES ──────────────────────────────────────────────────────────────

exports.getOpportunities = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { page = 1, limit = 20, stage, assignedTo, search } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const filter = { company: companyId };
  if (stage) filter.stage = stage;
  if (assignedTo) filter.assignedTo = oid(assignedTo);
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: 'i' } },
      { customerName: { $regex: search, $options: 'i' } }
    ];
  }

  const [opportunities, total] = await Promise.all([
    Opportunity.find(filter)
      .populate('assignedTo', 'name email')
      .populate('customer', 'name email phone')
      .sort({ expectedCloseDate: 1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Opportunity.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: opportunities,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
  });
});

exports.createOpportunity = asyncHandler(async (req, res) => {
  const opp = await Opportunity.create({ ...req.body, company: req.companyId });
  res.status(201).json({ success: true, message: 'Opportunity created', data: opp });
});

exports.updateOpportunity = asyncHandler(async (req, res) => {
  const opp = await Opportunity.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    req.body,
    { new: true, runValidators: true }
  );
  if (!opp) throw new AppError('Opportunity not found', 404);
  res.json({ success: true, message: 'Opportunity updated', data: opp });
});

exports.deleteOpportunity = asyncHandler(async (req, res) => {
  const opp = await Opportunity.findOneAndDelete({ _id: req.params.id, company: req.companyId });
  if (!opp) throw new AppError('Opportunity not found', 404);
  res.json({ success: true, message: 'Opportunity deleted' });
});

exports.getPipeline = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const pipeline = await Opportunity.aggregate([
    { $match: { company: companyId, stage: { $nin: ['closed_won', 'closed_lost'] } } },
    {
      $group: {
        _id: '$stage',
        count: { $sum: 1 },
        value: { $sum: '$expectedValue' },
        weightedValue: { $sum: { $multiply: ['$expectedValue', { $divide: ['$probability', 100] }] } }
      }
    },
    { $sort: { _id: 1 } }
  ]);

  const stages = ['prospecting', 'qualification', 'proposal', 'negotiation', 'closing'];
  const stageOrder = { prospecting: 0, qualification: 1, proposal: 2, negotiation: 3, closing: 4 };
  pipeline.sort((a, b) => (stageOrder[a._id] || 0) - (stageOrder[b._id] || 0));

  res.json({ success: true, data: { pipeline, stages } });
});

// ─── ACTIVITIES ─────────────────────────────────────────────────────────────────

exports.getActivities = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { page = 1, limit = 20, type, status, assignedTo } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const filter = { company: companyId };
  if (type) filter.type = type;
  if (status) filter.status = status;
  if (assignedTo) filter.assignedTo = oid(assignedTo);

  const [activities, total] = await Promise.all([
    Activity.find(filter)
      .populate('assignedTo', 'name email')
      .populate('lead', 'contactName')
      .populate('opportunity', 'name')
      .populate('customer', 'name')
      .sort({ scheduledAt: 1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Activity.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: activities,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
  });
});

exports.createActivity = asyncHandler(async (req, res) => {
  const activity = await Activity.create({ ...req.body, company: req.companyId, createdBy: req.user._id });
  res.status(201).json({ success: true, message: 'Activity scheduled', data: activity });
});

exports.updateActivity = asyncHandler(async (req, res) => {
  const activity = await Activity.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    req.body,
    { new: true, runValidators: true }
  );
  if (!activity) throw new AppError('Activity not found', 404);
  res.json({ success: true, message: 'Activity updated', data: activity });
});

exports.deleteActivity = asyncHandler(async (req, res) => {
  const activity = await Activity.findOneAndDelete({ _id: req.params.id, company: req.companyId });
  if (!activity) throw new AppError('Activity not found', 404);
  res.json({ success: true, message: 'Activity deleted' });
});

exports.completeActivity = asyncHandler(async (req, res) => {
  const activity = await Activity.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    { status: 'completed', completedAt: new Date(), outcome: req.body.outcome },
    { new: true }
  );
  if (!activity) throw new AppError('Activity not found', 404);
  res.json({ success: true, message: 'Activity marked complete', data: activity });
});
