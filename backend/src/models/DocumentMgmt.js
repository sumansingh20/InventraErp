'use strict';

const mongoose = require('mongoose');
const { Schema } = mongoose;

// ─── Document Folder Schema ────────────────────────────────────────────────────
const documentFolderSchema = new Schema({
  company:    { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  branch:     { type: Schema.Types.ObjectId, ref: 'Branch' },

  name:       { type: String, required: true, trim: true },
  slug:       String,
  parent:     { type: Schema.Types.ObjectId, ref: 'DocumentFolder', default: null },
  path:       String,  // materialized path e.g. /Finance/Invoices
  depth:      { type: Number, default: 0 },

  color:      { type: String, default: '#6366f1' },
  icon:       { type: String, default: 'bi-folder2' },

  // Access Control
  accessType: { type: String, enum: ['public', 'private', 'restricted'], default: 'restricted' },
  allowedRoles: [String],
  allowedUsers: [{ type: Schema.Types.ObjectId, ref: 'User' }],

  isSystem:   { type: Boolean, default: false }, // System folders cannot be deleted
  isActive:   { type: Boolean, default: true },
  createdBy:  { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

documentFolderSchema.index({ company: 1, parent: 1 });
documentFolderSchema.index({ company: 1, path: 1 });

// ─── Document Schema ───────────────────────────────────────────────────────────
const documentSchema = new Schema({
  company:    { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  branch:     { type: Schema.Types.ObjectId, ref: 'Branch' },

  documentNo: { type: String, required: true },
  name:       { type: String, required: true, trim: true },
  description: String,

  folder:     { type: Schema.Types.ObjectId, ref: 'DocumentFolder' },
  path:       String,

  // File
  fileUrl:    { type: String, required: true },
  fileName:   { type: String, required: true },
  fileSize:   { type: Number, default: 0 }, // bytes
  mimeType:   String,
  fileExt:    String,
  checksum:   String, // MD5/SHA256 for integrity

  // Version
  version:    { type: Number, default: 1 },
  isLatest:   { type: Boolean, default: true },
  parentDocument: { type: Schema.Types.ObjectId, ref: 'Document' },

  // Metadata
  tags:       [String],
  category:   { type: String, enum: ['contract', 'invoice', 'po', 'hr', 'compliance', 'policy', 'report', 'other'], default: 'other' },

  // Related entity
  relatedTo:  String,
  relatedId:  { type: Schema.Types.ObjectId },

  // Access
  accessType: { type: String, enum: ['public', 'private', 'restricted'], default: 'restricted' },
  allowedRoles: [String],
  allowedUsers: [{ type: Schema.Types.ObjectId, ref: 'User' }],

  // Expiry
  expiryDate: Date,
  isExpired:  { type: Boolean, default: false },

  // Sharing
  shareToken: String,
  shareExpiry: Date,
  downloadCount: { type: Number, default: 0 },

  // Workflow
  requiresApproval: { type: Boolean, default: false },
  approvalStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  approvedAt: Date,

  isDeleted:  { type: Boolean, default: false },
  deletedAt:  Date,
  deletedBy:  { type: Schema.Types.ObjectId, ref: 'User' },

  createdBy:  { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

documentSchema.index({ company: 1, folder: 1, isDeleted: 1 });
documentSchema.index({ company: 1, tags: 1 });
documentSchema.index({ company: 1, relatedTo: 1, relatedId: 1 });
documentSchema.index({ shareToken: 1 }, { sparse: true });
documentSchema.index({
  name: 'text',
  description: 'text',
  tags: 'text'
}, { weights: { name: 10, tags: 5, description: 1 } });

// ─── Document Activity Schema ─────────────────────────────────────────────────
const documentActivitySchema = new Schema({
  company:   { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  document:  { type: Schema.Types.ObjectId, ref: 'Document', required: true },
  user:      { type: Schema.Types.ObjectId, ref: 'User' },
  action:    {
    type: String,
    enum: ['uploaded', 'viewed', 'downloaded', 'edited', 'deleted', 'shared', 'approved', 'rejected'],
    required: true
  },
  ip:        String,
  details:   String
}, { timestamps: true });

documentActivitySchema.index({ document: 1, createdAt: -1 });

// ─── Models ───────────────────────────────────────────────────────────────────
const DocumentFolder = mongoose.models.DocumentFolder || mongoose.model('DocumentFolder', documentFolderSchema);
const Document = mongoose.models.Document || mongoose.model('Document', documentSchema);
const DocumentActivity = mongoose.models.DocumentActivity || mongoose.model('DocumentActivity', documentActivitySchema);

module.exports = { DocumentFolder, Document, DocumentActivity };
