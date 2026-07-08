'use strict';
const express = require('express');
const router = express.Router();

router.get('/', (req, res) => {
  res.json({ success: true, data: { documents: [] } });
});

router.post('/', (req, res) => {
  res.status(201).json({ success: true, message: 'Document created', data: req.body });
});

router.get('/:id', (req, res) => {
  res.json({ success: true, data: { id: req.params.id, title: 'Sample Document' } });
});

router.put('/:id', (req, res) => {
  res.json({ success: true, message: 'Document updated', data: req.body });
});

router.delete('/:id', (req, res) => {
  res.json({ success: true, message: 'Document deleted' });
});

module.exports = router;
