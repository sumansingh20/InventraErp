'use strict';

const mongoose = require('mongoose');
const { ServiceTicket, SLAConfig } = require('../models/ServiceTicket');

const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { emitToCompany } = require('../socket');
const dayjs = require('dayjs');

// ─── Helper: get next ticket number ───────────────────────────────────────────
const getTicketNo = async (company) => {
  const count = await ServiceTicket.countDocuments({ company });
  return `TKT-${String(count + 1).padStart(5, '0')}`;
};

// ─── SLA Config ───────────────────────────────────────────────────────────────
exports.getSLAConfigs = asyncHandler(async (req, res) => {
  const configs = await SLAConfig.find({ company: req.companyId });
  res.json({ success: true, data: configs });
});

exports.saveSLAConfig = asyncHandler(async (req, res) => {
  const { priority } = req.body;
  const config = await SLAConfig.findOneAndUpdate(
    { company: req.companyId, priority },
    { ...req.body, company: req.companyId },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  res.json({ success: true, data: config, message: 'SLA configuration saved' });
});

// ─── Get SLA due dates for a ticket ──────────────────────────────────────────
const computeSLADates = async (companyId, priority, createdAt) => {
  const sla = await SLAConfig.findOne({ company: companyId, priority });
  if (!sla) return { slaResponseDue: null, slaResolutionDue: null };
  const base = createdAt || new Date();
  return {
    slaResponseDue: dayjs(base).add(sla.responseTimeHours, 'hour').toDate(),
    slaResolutionDue: dayjs(base).add(sla.resolutionTimeHours, 'hour').toDate()
  };
};

// ─── Service Tickets ──────────────────────────────────────────────────────────
exports.getTickets = asyncHandler(async (req, res) => {
  const { status, priority, assignedTo, customer, search, from, to, page = 1, limit = 20 } = req.query;
  const filter = { company: req.companyId, isDeleted: false };
  if (status) filter.status = status;
  if (priority) filter.priority = priority;
  if (assignedTo) filter.assignedTo = assignedTo;
  if (customer) filter.customer = customer;
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) filter.createdAt.$lte = new Date(to);
  }
  if (search) {
    filter.$or = [
      { ticketNo: { $regex: search, $options: 'i' } },
      { title: { $regex: search, $options: 'i' } },
      { customerName: { $regex: search, $options: 'i' } }
    ];
  }

  const [tickets, total] = await Promise.all([
    ServiceTicket.find(filter)
      .populate('customer', 'name phone email')
      .populate('assignedTo', 'name employeeId')
      .populate('relatedProduct', 'name sku')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .lean(),
    ServiceTicket.countDocuments(filter)
  ]);

  // Check SLA breaches
  const now = new Date();
  const ticketsWithSLA = tickets.map(t => ({
    ...t,
    slaBreached: t.slaResolutionDue && now > new Date(t.slaResolutionDue) && !['resolved', 'closed', 'cancelled'].includes(t.status),
    slaWarning: t.slaResolutionDue && dayjs(t.slaResolutionDue).diff(now, 'hour') <= 2 && !['resolved', 'closed', 'cancelled'].includes(t.status)
  }));

  res.json({ success: true, data: { tickets: ticketsWithSLA, total, page: parseInt(page), pages: Math.ceil(total / limit) } });
});

exports.getTicket = asyncHandler(async (req, res, next) => {
  const ticket = await ServiceTicket.findOne({ _id: req.params.id, company: req.companyId, isDeleted: false })
    .populate('customer', 'name phone email address')
    .populate('assignedTo', 'name employeeId phone designation')
    .populate('assignedBy', 'name')
    .populate('closedBy', 'name')
    .populate('relatedProduct', 'name sku barcode')
    .populate('relatedAsset', 'name assetCode serialNumber')
    .populate('timeline.user', 'name')
    .populate('invoice', 'invoiceNo totalAmount');

  if (!ticket) return next(new AppError('Ticket not found', 404));
  res.json({ success: true, data: ticket });
});

exports.createTicket = asyncHandler(async (req, res) => {
  const ticketNo = await getTicketNo(req.companyId);
  const slaDates = await computeSLADates(req.companyId, req.body.priority || 'medium', new Date());

  const ticket = await ServiceTicket.create({
    ...req.body,
    ticketNo,
    ...slaDates,
    company: req.companyId,
    branch: req.branchId,
    timeline: [{
      action: 'created',
      note: 'Ticket created',
      user: req.user._id,
      userName: req.user.name
    }],
    createdBy: req.user._id
  });

  const populated = await ServiceTicket.findById(ticket._id)
    .populate('customer', 'name phone')
    .populate('assignedTo', 'name employeeId');

  emitToCompany(req.companyId, 'service:ticket:created', { ticket: populated });

  res.status(201).json({ success: true, data: populated, message: `Ticket ${ticketNo} created` });
});

exports.updateTicket = asyncHandler(async (req, res, next) => {
  const existing = await ServiceTicket.findOne({ _id: req.params.id, company: req.companyId });
  if (!existing) return next(new AppError('Ticket not found', 404));

  const update = { ...req.body };
  const timelineEntry = {
    user: req.user._id,
    userName: req.user.name
  };

  // Status transitions with auto-fields
  if (req.body.status && req.body.status !== existing.status) {
    switch (req.body.status) {
      case 'assigned':
        update.assignedBy = req.user._id;
        update.assignedAt = new Date();
        timelineEntry.action = 'assigned';
        timelineEntry.note = `Assigned to technician`;
        break;
      case 'in_progress':
        if (!existing.firstResponseAt) update.firstResponseAt = new Date();
        timelineEntry.action = 'started';
        timelineEntry.note = 'Work started';
        break;
      case 'resolved':
        update.resolvedAt = new Date();
        timelineEntry.action = 'resolved';
        timelineEntry.note = req.body.resolution || 'Issue resolved';
        break;
      case 'closed':
        update.closedBy = req.user._id;
        update.closedAt = new Date();
        timelineEntry.action = 'closed';
        timelineEntry.note = 'Ticket closed';
        break;
      case 'cancelled':
        timelineEntry.action = 'cancelled';
        timelineEntry.note = req.body.cancellationReason || 'Cancelled';
        break;
      default:
        timelineEntry.action = 'updated';
        timelineEntry.note = `Status changed to ${req.body.status}`;
    }
    // Check SLA breach
    if (!['resolved', 'closed', 'cancelled'].includes(req.body.status)) {
      const now = new Date();
      if (existing.slaResolutionDue && now > new Date(existing.slaResolutionDue)) {
        update.slaBreached = true;
      }
    }
  } else if (req.body.note) {
    timelineEntry.action = 'commented';
    timelineEntry.note = req.body.note;
    timelineEntry.isInternal = req.body.isInternal || false;
  } else {
    timelineEntry.action = 'updated';
    timelineEntry.note = 'Ticket details updated';
  }

  const ticket = await ServiceTicket.findByIdAndUpdate(
    req.params.id,
    {
      ...update,
      $push: { timeline: timelineEntry }
    },
    { new: true, runValidators: true }
  )
  .populate('customer', 'name phone')
  .populate('assignedTo', 'name employeeId');

  emitToCompany(req.companyId, 'service:ticket:updated', { ticketId: ticket._id, status: ticket.status });

  res.json({ success: true, data: ticket, message: 'Ticket updated' });
});

exports.addTimeline = asyncHandler(async (req, res, next) => {
  const ticket = await ServiceTicket.findOne({ _id: req.params.id, company: req.companyId });
  if (!ticket) return next(new AppError('Ticket not found', 404));

  await ServiceTicket.findByIdAndUpdate(req.params.id, {
    $push: {
      timeline: {
        action: req.body.action || 'commented',
        note: req.body.note,
        user: req.user._id,
        userName: req.user.name,
        attachment: req.body.attachment,
        isInternal: req.body.isInternal || false
      }
    }
  });

  res.json({ success: true, message: 'Note added to timeline' });
});

exports.deleteTicket = asyncHandler(async (req, res, next) => {
  const ticket = await ServiceTicket.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    { isDeleted: true },
    { new: true }
  );
  if (!ticket) return next(new AppError('Ticket not found', 404));
  res.json({ success: true, message: 'Ticket deleted' });
});

exports.getTicketStats = asyncHandler(async (req, res) => {
  const companyId = req.companyId;
  const now = new Date();
  const monthStart = dayjs().startOf('month').toDate();

  const [statusCounts, priorityCounts, avgResolution, slaBreaches, monthlyNew] = await Promise.all([
    ServiceTicket.aggregate([
      { $match: { company: mongoose.Types.ObjectId(companyId), isDeleted: false } },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    ServiceTicket.aggregate([
      { $match: { company: mongoose.Types.ObjectId(companyId), isDeleted: false, status: { $nin: ['closed', 'cancelled'] } } },
      { $group: { _id: '$priority', count: { $sum: 1 } } }
    ]),
    ServiceTicket.aggregate([
      {
        $match: {
          company: mongoose.Types.ObjectId(companyId),
          isDeleted: false,
          status: 'closed',
          resolvedAt: { $exists: true }
        }
      },
      {
        $project: {
          resolutionHours: {
            $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 3600000]
          }
        }
      },
      { $group: { _id: null, avgHours: { $avg: '$resolutionHours' } } }
    ]),
    ServiceTicket.countDocuments({
      company: companyId,
      slaBreached: true,
      status: { $nin: ['closed', 'cancelled'] }
    }),
    ServiceTicket.countDocuments({
      company: companyId,
      createdAt: { $gte: monthStart },
      isDeleted: false
    })
  ]);

  res.json({
    success: true,
    data: {
      statusCounts: Object.fromEntries(statusCounts.map(s => [s._id, s.count])),
      priorityCounts: Object.fromEntries(priorityCounts.map(p => [p._id, p.count])),
      avgResolutionHours: avgResolution[0]?.avgHours ? Math.round(avgResolution[0].avgHours) : 0,
      slaBreaches,
      monthlyNew
    }
  });
});

// Rating/feedback from customer
exports.submitRating = asyncHandler(async (req, res, next) => {
  const { rating, feedback } = req.body;
  if (!rating || rating < 1 || rating > 5) return next(new AppError('Rating must be between 1 and 5', 400));

  const ticket = await ServiceTicket.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId, status: { $in: ['resolved', 'closed'] } },
    { rating, feedback, feedbackAt: new Date() },
    { new: true }
  );
  if (!ticket) return next(new AppError('Ticket not found or not in resolved/closed state', 404));
  res.json({ success: true, message: 'Thank you for your feedback!' });
});

