'use strict';

const mongoose = require('mongoose');
const { Schema } = mongoose;

// ─── SLA Configuration Schema ─────────────────────────────────────────────────
const slaConfigSchema = new Schema({
  company:   { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  name:      { type: String, required: true },
  priority:  { type: String, enum: ['critical', 'high', 'medium', 'low'], required: true },
  responseTimeHours:     { type: Number, required: true }, // time to first response
  resolutionTimeHours:   { type: Number, required: true }, // time to resolve
  escalationTimeHours:   Number,
  escalateTo:  { type: Schema.Types.ObjectId, ref: 'User' },
  isActive:    { type: Boolean, default: true }
}, { timestamps: true });

slaConfigSchema.index({ company: 1, priority: 1 });

// ─── Service Ticket Timeline ───────────────────────────────────────────────────
const timelineEventSchema = new Schema({
  action:     { type: String, required: true },
  note:       String,
  user:       { type: Schema.Types.ObjectId, ref: 'User' },
  userName:   String,
  attachment: String,
  isInternal: { type: Boolean, default: false } // internal note vs customer-visible
}, { timestamps: true });

// ─── Service Ticket Schema ─────────────────────────────────────────────────────
const serviceTicketSchema = new Schema({
  company:   { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  branch:    { type: Schema.Types.ObjectId, ref: 'Branch' },

  ticketNo:  { type: String, required: true },
  title:     { type: String, required: true },
  description: { type: String, required: true },

  // Customer
  customer:  { type: Schema.Types.ObjectId, ref: 'Customer' },
  customerName:  String,
  customerEmail: String,
  customerPhone: String,

  // Source
  source:    { type: String, enum: ['email', 'phone', 'walk_in', 'portal', 'whatsapp', 'other'], default: 'phone' },

  // Product / Asset being serviced
  relatedProduct: { type: Schema.Types.ObjectId, ref: 'Product' },
  relatedAsset:   { type: Schema.Types.ObjectId, ref: 'Asset' },
  serialNumber:   String,
  modelNo:        String,
  purchaseDate:   Date,
  warrantyStatus: { type: String, enum: ['in_warranty', 'out_of_warranty', 'unknown'], default: 'unknown' },

  // Classification
  category:  String, // e.g. Hardware, Software, Network, Billing
  type:      { type: String, enum: ['complaint', 'request', 'inquiry', 'maintenance', 'installation'], default: 'complaint' },

  priority: {
    type: String,
    enum: ['critical', 'high', 'medium', 'low'],
    default: 'medium'
  },

  // SLA
  slaConfig:         { type: Schema.Types.ObjectId, ref: 'SLAConfig' },
  slaResponseDue:    Date,
  slaResolutionDue:  Date,
  slaBreached:       { type: Boolean, default: false },
  firstResponseAt:   Date,
  resolvedAt:        Date,

  // Assignment
  assignedTo:    { type: Schema.Types.ObjectId, ref: 'Employee' },
  assignedBy:    { type: Schema.Types.ObjectId, ref: 'User' },
  assignedAt:    Date,
  team:          String,

  // Status
  status: {
    type: String,
    enum: ['new', 'assigned', 'in_progress', 'waiting_for_parts', 'waiting_for_customer', 'resolved', 'closed', 'cancelled'],
    default: 'new'
  },

  // Resolution
  resolution:      String,
  rootCause:       String,
  closedBy:        { type: Schema.Types.ObjectId, ref: 'User' },
  closedAt:        Date,

  // Parts used
  parts: [{
    product:    { type: Schema.Types.ObjectId, ref: 'Product' },
    name:       String,
    sku:        String,
    quantity:   { type: Number, default: 1 },
    unitCost:   { type: Number, default: 0 },
    totalCost:  { type: Number, default: 0 },
    fromInventory: { type: Boolean, default: true }
  }],

  // Billing
  laborHours:    { type: Number, default: 0 },
  laborRate:     { type: Number, default: 0 },
  laborCost:     { type: Number, default: 0 },
  partsCost:     { type: Number, default: 0 },
  otherCharges:  { type: Number, default: 0 },
  totalBill:     { type: Number, default: 0 },
  isBillable:    { type: Boolean, default: true },
  invoice:       { type: Schema.Types.ObjectId, ref: 'Invoice' },
  invoiced:      { type: Boolean, default: false },

  // Customer feedback
  rating:        { type: Number, min: 1, max: 5 },
  feedback:      String,
  feedbackAt:    Date,

  // Customer sign-off
  signedOffBy:   String,
  signedOffAt:   Date,
  signatureUrl:  String,

  timeline:      [timelineEventSchema],
  attachments:   [{ name: String, url: String, type: String }],

  tags:          [String],
  isDeleted:     { type: Boolean, default: false },
  createdBy:     { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

serviceTicketSchema.pre('save', function(next) {
  const partsCost = (this.parts || []).reduce((sum, p) => sum + (p.totalCost || 0), 0);
  this.partsCost = partsCost;
  this.laborCost = (this.laborHours || 0) * (this.laborRate || 0);
  this.totalBill = this.laborCost + this.partsCost + (this.otherCharges || 0);
  next();
});

serviceTicketSchema.index({ company: 1, ticketNo: 1 }, { unique: true, sparse: true });
serviceTicketSchema.index({ company: 1, status: 1 });
serviceTicketSchema.index({ company: 1, customer: 1 });
serviceTicketSchema.index({ company: 1, assignedTo: 1, status: 1 });
serviceTicketSchema.index({ company: 1, slaResolutionDue: 1, status: 1 });
serviceTicketSchema.index({ title: 'text', description: 'text' });

// ─── Models ───────────────────────────────────────────────────────────────────
const SLAConfig     = mongoose.models.SLAConfig || mongoose.model('SLAConfig', slaConfigSchema);
const ServiceTicket = mongoose.models.ServiceTicket || mongoose.model('ServiceTicket', serviceTicketSchema);

module.exports = { SLAConfig, ServiceTicket };
