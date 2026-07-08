'use strict';


const express = require('express');
const { authenticate } = require('../middleware/auth');
const { asyncHandler, AppError } = require('../middleware/errorHandler');
const { Notification } = require('../models/Notification'); // ← destructured correctly
const mongoose = require('mongoose');

const router = express.Router();
router.use(authenticate);

// ─── Get notifications for current user ─────────────────────────────────────
router.get('/', asyncHandler(async (req, res) => {
  const { page = 1, limit = 30, unread, type } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const userId = req.user._id;
  const companyId = req.companyId;

  // Match notifications addressed to this user (direct recipient OR broadcast to all/their role)
  const filter = {
    company: new mongoose.Types.ObjectId(companyId),
    $or: [
      { 'recipients.user': userId },
      { isBroadcast: true }
    ]
  };
  if (type) filter.type = type;

  const [notifications, total] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Notification.countDocuments(filter)
  ]);

  // Attach per-user read state
  const enriched = notifications.map(n => {
    const recipientEntry = n.recipients?.find(r => r.user?.toString() === userId.toString());
    return {
      ...n,
      isRead: recipientEntry ? recipientEntry.isRead : n.isBroadcast,
      readAt: recipientEntry?.readAt || null
    };
  });

  // Unread count
  const unreadCount = enriched.filter(n => !n.isRead).length;

  res.json({
    success: true,
    data: unread === 'true' ? enriched.filter(n => !n.isRead) : enriched,
    unreadCount,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / parseInt(limit))
    }
  });
}));

// ─── Mark single notification as read ────────────────────────────────────────
router.patch('/:id/read', asyncHandler(async (req, res) => {
  const userId = req.user._id;
  
  // For a broadcast notification, push recipient entry if not already there
  const notif = await Notification.findOne({ _id: req.params.id, company: req.companyId });
  if (!notif) throw new AppError('Notification not found', 404);

  const existingEntry = notif.recipients.find(r => r.user?.toString() === userId.toString());
  if (existingEntry) {
    existingEntry.isRead = true;
    existingEntry.readAt = new Date();
  } else if (notif.isBroadcast) {
    notif.recipients.push({ user: userId, isRead: true, readAt: new Date() });
  }
  await notif.save();

  res.json({ success: true, message: 'Notification marked as read' });
}));

// ─── Mark all as read (/mark-all-read and /read-all for frontend compat) ──────
router.patch(['/mark-all-read', '/read-all'], asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const companyId = req.companyId;

  // Update all direct notifications for this user
  const result = await Notification.updateMany(
    {
      company: companyId,
      'recipients.user': userId,
      'recipients.isRead': false
    },
    {
      $set: { 'recipients.$[elem].isRead': true, 'recipients.$[elem].readAt': new Date() }
    },
    {
      arrayFilters: [{ 'elem.user': userId, 'elem.isRead': false }]
    }
  );

  res.json({ success: true, message: `${result.modifiedCount} notifications marked as read` });
}));

// ─── Get unread count ─────────────────────────────────────────────────────────
router.get('/unread-count', asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const companyId = req.companyId;

  const count = await Notification.countDocuments({
    company: companyId,
    $or: [
      { 'recipients.user': userId, 'recipients.isRead': false },
      { isBroadcast: true, 'recipients.user': { $ne: userId } } // broadcast not yet ack'd
    ]
  });

  res.json({ success: true, data: { count } });
}));

// ─── Delete notification ──────────────────────────────────────────────────────
router.delete('/:id', asyncHandler(async (req, res) => {
  const userId = req.user._id;
  // Pull this user from the recipients array rather than deleting the whole doc
  await Notification.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId, 'recipients.user': userId },
    { $pull: { recipients: { user: userId } } }
  );
  res.json({ success: true, message: 'Notification dismissed' });
}));

// ─── Broadcast notification (admin) ──────────────────────────────────────────
router.post('/broadcast', asyncHandler(async (req, res) => {
  const { title, message, type, broadcastTo, priority, actionUrl } = req.body;
  if (!title || !message) throw new AppError('title and message are required', 400);

  const notif = await Notification.create({
    company: req.companyId,
    title,
    message,
    type: type || 'system',
    isBroadcast: true,
    broadcastTo: broadcastTo || [],
    priority: priority || 'normal',
    actionUrl,
    channel: ['in_app'],
    recipients: [],
    createdBy: req.user._id
  });

  // Emit via socket
  try {
    const { getIO } = require('../socket');
    const io = getIO ? getIO() : null;
    if (io) {
      io.to(`company:${req.companyId}`).emit('notification:new', notif);
    }
  } catch (_) { /* socket not critical */ }

  res.status(201).json({ success: true, message: 'Notification broadcast sent', data: notif });
}));

// ─── Create targeted notification ─────────────────────────────────────────────
router.post('/', asyncHandler(async (req, res) => {
  const { title, message, type, recipientIds, priority, actionUrl } = req.body;
  if (!title || !message) throw new AppError('title and message are required', 400);
  if (!recipientIds?.length) throw new AppError('recipientIds array is required', 400);

  const notif = await Notification.create({
    company: req.companyId,
    title,
    message,
    type: type || 'custom',
    priority: priority || 'normal',
    actionUrl,
    channel: ['in_app'],
    recipients: recipientIds.map(uid => ({ user: uid, isRead: false })),
    createdBy: req.user._id
  });

  // Emit to each recipient
  try {
    const { getIO } = require('../socket');
    const io = getIO ? getIO() : null;
    if (io) {
      recipientIds.forEach(uid => {
        io.to(`user:${uid}`).emit('notification:new', notif);
      });
    }
  } catch (_) { /* socket not critical */ }

  res.status(201).json({ success: true, message: 'Notification sent', data: notif });
}));

module.exports = router;
