'use strict';

const { DocumentFolder, Document, DocumentActivity } = require('../models/DocumentMgmt');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const path = require('path');
const crypto = require('crypto');
const dayjs = require('dayjs');

// ─── Helper: build folder path ────────────────────────────────────────────────
const buildFolderPath = async (folderId) => {
  if (!folderId) return '/';
  const parts = [];
  let current = await DocumentFolder.findById(folderId).lean();
  while (current) {
    parts.unshift(current.name);
    if (!current.parent) break;
    current = await DocumentFolder.findById(current.parent).lean();
  }
  return '/' + parts.join('/');
};

// ─── Folders ──────────────────────────────────────────────────────────────────
exports.getFolders = asyncHandler(async (req, res) => {
  const { parent } = req.query;
  const filter = { company: req.companyId, isActive: true };
  filter.parent = parent || null;

  const folders = await DocumentFolder.find(filter)
    .populate('createdBy', 'name')
    .sort({ name: 1 });

  // Get document counts per folder
  const folderIds = folders.map(f => f._id);
  const docCounts = await Document.aggregate([
    { $match: { folder: { $in: folderIds }, isDeleted: false } },
    { $group: { _id: '$folder', count: { $sum: 1 } } }
  ]);
  const countMap = Object.fromEntries(docCounts.map(d => [d._id.toString(), d.count]));

  const result = folders.map(f => ({ ...f.toObject(), documentCount: countMap[f._id.toString()] || 0 }));

  res.json({ success: true, data: result });
});

exports.createFolder = asyncHandler(async (req, res) => {
  const folderPath = await buildFolderPath(req.body.parent);
  const depth = req.body.parent ? (await DocumentFolder.findById(req.body.parent).lean())?.depth + 1 || 1 : 0;

  const folder = await DocumentFolder.create({
    ...req.body,
    path: `${folderPath === '/' ? '' : folderPath}/${req.body.name}`,
    depth,
    company: req.companyId,
    branch: req.branchId,
    createdBy: req.user._id
  });

  res.status(201).json({ success: true, data: folder, message: 'Folder created' });
});

exports.updateFolder = asyncHandler(async (req, res, next) => {
  const folder = await DocumentFolder.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId, isSystem: false },
    req.body,
    { new: true }
  );
  if (!folder) return next(new AppError('Folder not found or is a system folder', 404));
  res.json({ success: true, data: folder, message: 'Folder updated' });
});

exports.deleteFolder = asyncHandler(async (req, res, next) => {
  const folder = await DocumentFolder.findOne({ _id: req.params.id, company: req.companyId });
  if (!folder) return next(new AppError('Folder not found', 404));
  if (folder.isSystem) return next(new AppError('System folders cannot be deleted', 400));

  // Check if folder has documents or subfolders
  const [docCount, subfolderCount] = await Promise.all([
    Document.countDocuments({ folder: folder._id, isDeleted: false }),
    DocumentFolder.countDocuments({ parent: folder._id, isActive: true })
  ]);

  if (docCount > 0 || subfolderCount > 0) {
    return next(new AppError(`Cannot delete folder with ${docCount} document(s) and ${subfolderCount} subfolder(s)`, 400));
  }

  await DocumentFolder.findByIdAndUpdate(folder._id, { isActive: false });
  res.json({ success: true, message: 'Folder deleted' });
});

// ─── Documents ────────────────────────────────────────────────────────────────
exports.getDocuments = asyncHandler(async (req, res) => {
  const { folderId, search, tags, category, page = 1, limit = 20 } = req.query;
  const filter = { company: req.companyId, isDeleted: false, isLatest: true };
  if (folderId) filter.folder = folderId;
  if (category) filter.category = category;
  if (tags) filter.tags = { $in: tags.split(',') };
  if (search) filter.$text = { $search: search };

  const [documents, total] = await Promise.all([
    Document.find(filter)
      .populate('folder', 'name path')
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .lean(),
    Document.countDocuments(filter)
  ]);

  res.json({ success: true, data: { documents, total, page: parseInt(page), pages: Math.ceil(total / limit) } });
});

exports.getDocument = asyncHandler(async (req, res, next) => {
  const document = await Document.findOne({ _id: req.params.id, company: req.companyId, isDeleted: false })
    .populate('folder', 'name path')
    .populate('createdBy', 'name')
    .populate('approvedBy', 'name')
    .populate('parentDocument', 'documentNo name version');

  if (!document) return next(new AppError('Document not found', 404));

  // Log view activity
  await DocumentActivity.create({
    company: req.companyId,
    document: document._id,
    user: req.user._id,
    action: 'viewed',
    ip: req.ip
  }).catch(() => {});

  res.json({ success: true, data: document });
});

exports.uploadDocument = asyncHandler(async (req, res, next) => {
  if (!req.file && !req.body.fileUrl) {
    return next(new AppError('No file provided', 400));
  }

  const companyId = req.companyId;
  const docNo = `DOC-${Date.now().toString(36).toUpperCase()}`;

  // Handle version if re-uploading same document
  const { parentId, ...body } = req.body;
  let version = 1;
  let parentDocument = null;

  if (parentId) {
    const parent = await Document.findOne({ _id: parentId, company: companyId });
    if (!parent) return next(new AppError('Parent document not found', 404));

    // Deactivate old version as latest
    await Document.findByIdAndUpdate(parentId, { isLatest: false });
    version = parent.version + 1;
    parentDocument = parentId;
  }

  const fileUrl = req.file ? `/uploads/${req.file.filename}` : req.body.fileUrl;
  const fileName = req.file ? req.file.originalname : req.body.fileName || 'document';
  const fileSize = req.file ? req.file.size : 0;
  const mimeType = req.file ? req.file.mimetype : req.body.mimeType;
  const fileExt = path.extname(fileName).slice(1).toLowerCase();

  const document = await Document.create({
    ...body,
    documentNo: docNo,
    company: companyId,
    branch: req.branchId,
    fileUrl,
    fileName,
    fileSize,
    mimeType,
    fileExt,
    version,
    isLatest: true,
    parentDocument,
    checksum: crypto.createHash('md5').update(`${fileName}-${Date.now()}`).digest('hex'),
    createdBy: req.user._id
  });

  // Log upload activity
  await DocumentActivity.create({
    company: companyId,
    document: document._id,
    user: req.user._id,
    action: 'uploaded',
    ip: req.ip,
    details: parentId ? `Version ${version} uploaded` : 'Initial upload'
  }).catch(() => {});

  res.status(201).json({ success: true, data: document, message: `Document uploaded${parentId ? ` (v${version})` : ''}` });
});

exports.updateDocument = asyncHandler(async (req, res, next) => {
  const { name, description, tags, category, accessType, allowedRoles, expiryDate } = req.body;
  const doc = await Document.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId, isDeleted: false },
    { name, description, tags, category, accessType, allowedRoles, expiryDate },
    { new: true }
  );
  if (!doc) return next(new AppError('Document not found', 404));

  await DocumentActivity.create({
    company: req.companyId,
    document: doc._id,
    user: req.user._id,
    action: 'edited',
    ip: req.ip
  }).catch(() => {});

  res.json({ success: true, data: doc, message: 'Document updated' });
});

exports.deleteDocument = asyncHandler(async (req, res, next) => {
  const doc = await Document.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId, isDeleted: false },
    { isDeleted: true, deletedAt: new Date(), deletedBy: req.user._id },
    { new: true }
  );
  if (!doc) return next(new AppError('Document not found', 404));

  await DocumentActivity.create({
    company: req.companyId,
    document: doc._id,
    user: req.user._id,
    action: 'deleted',
    ip: req.ip
  }).catch(() => {});

  res.json({ success: true, message: 'Document deleted' });
});

exports.getDocumentVersions = asyncHandler(async (req, res, next) => {
  const doc = await Document.findOne({ _id: req.params.id, company: req.companyId, isDeleted: false });
  if (!doc) return next(new AppError('Document not found', 404));

  // Find all versions - either this is parent or has a parent
  const rootId = doc.parentDocument || doc._id;
  const versions = await Document.find({
    company: req.companyId,
    isDeleted: false,
    $or: [{ _id: rootId }, { parentDocument: rootId }]
  })
  .populate('createdBy', 'name')
  .sort({ version: -1 })
  .lean();

  res.json({ success: true, data: versions });
});

exports.generateShareLink = asyncHandler(async (req, res, next) => {
  const { expiryHours = 24 } = req.body;
  const shareToken = crypto.randomBytes(32).toString('hex');
  const shareExpiry = dayjs().add(expiryHours, 'hour').toDate();

  const doc = await Document.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId, isDeleted: false },
    { shareToken, shareExpiry },
    { new: true }
  );
  if (!doc) return next(new AppError('Document not found', 404));

  const shareUrl = `${process.env.FRONTEND_URL}/documents/shared/${shareToken}`;
  res.json({ success: true, data: { shareUrl, shareToken, shareExpiry }, message: 'Share link generated' });
});

exports.getSharedDocument = asyncHandler(async (req, res, next) => {
  const doc = await Document.findOne({
    shareToken: req.params.token,
    shareExpiry: { $gt: new Date() },
    isDeleted: false
  }).lean();

  if (!doc) return next(new AppError('Share link expired or invalid', 404));

  await Document.findByIdAndUpdate(doc._id, { $inc: { downloadCount: 1 } });

  res.json({ success: true, data: { name: doc.name, fileUrl: doc.fileUrl, mimeType: doc.mimeType, fileSize: doc.fileSize } });
});

exports.getDocumentActivity = asyncHandler(async (req, res) => {
  const activities = await DocumentActivity.find({ document: req.params.id })
    .populate('user', 'name')
    .sort({ createdAt: -1 })
    .limit(50);
  res.json({ success: true, data: activities });
});

exports.getFolderTree = asyncHandler(async (req, res) => {
  const folders = await DocumentFolder.find({
    company: req.companyId,
    isActive: true
  }).sort({ depth: 1, name: 1 }).lean();

  // Build tree structure
  const buildTree = (items, parentId = null) => {
    return items
      .filter(item => String(item.parent) === String(parentId) || (!item.parent && parentId === null))
      .map(item => ({
        ...item,
        children: buildTree(items, item._id)
      }));
  };

  res.json({ success: true, data: buildTree(folders) });
});
