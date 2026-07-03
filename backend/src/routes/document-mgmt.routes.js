'use strict';

const express  = require('express');
const router   = express.Router();
const ctrl     = require('../controllers/document.controller');
const { authenticate } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');
const multer   = require('multer');
const path     = require('path');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_VERSION);
    const dir = isServerless ? '/tmp/uploads' : path.join(__dirname, '../../uploads');
    try {
      const fs = require('fs');
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    } catch (err) {}
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1E9)}`;
    cb(null, `doc-${uniqueSuffix}${path.extname(file.originalname)}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: parseInt(process.env.MAX_FILE_SIZE) || 50 * 1024 * 1024 }, // 50MB
  fileFilter: (req, file, cb) => {
    const allowed = /jpg|jpeg|png|gif|pdf|xlsx|csv|docx|doc|xls|pptx|txt|zip|7z|mp4|mp3/;
    const extname = allowed.test(path.extname(file.originalname).toLowerCase());
    extname ? cb(null, true) : cb(new Error('File type not allowed'));
  }
});

// Public: shared document access (no auth)
router.get('/shared/:token', ctrl.getSharedDocument);

router.use(authenticate);

// ─── Folder Tree ───────────────────────────────────────────────────────────────
router.get('/folders/tree', ctrl.getFolderTree);

// ─── Folders ───────────────────────────────────────────────────────────────────
router.route('/folders')
  .get(ctrl.getFolders)
  .post(ctrl.createFolder);

router.route('/folders/:id')
  .put(ctrl.updateFolder)
  .delete(requireRole(['admin', 'company_owner']), ctrl.deleteFolder);

// ─── Documents ─────────────────────────────────────────────────────────────────
router.route('/')
  .get(ctrl.getDocuments)
  .post(upload.single('file'), ctrl.uploadDocument);

router.route('/:id')
  .get(ctrl.getDocument)
  .put(ctrl.updateDocument)
  .delete(requireRole(['admin', 'company_owner']), ctrl.deleteDocument);

router.get('/:id/versions', ctrl.getDocumentVersions);
router.get('/:id/activity', ctrl.getDocumentActivity);
router.post('/:id/share', ctrl.generateShareLink);

module.exports = router;
