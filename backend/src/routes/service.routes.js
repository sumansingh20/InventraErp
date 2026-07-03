'use strict';
const express = require('express');
const router = express.Router();

router.get('/', (req, res) => {
  res.json({ success: true, data: { services: [] } });
});

router.post('/', (req, res) => {
  res.status(201).json({ success: true, message: 'Service created', data: req.body });
});

router.get('/:id', (req, res) => {
  res.json({ success: true, data: { id: req.params.id, title: 'Sample Service' } });
});

router.put('/:id', (req, res) => {
  res.json({ success: true, message: 'Service updated', data: req.body });
});

router.delete('/:id', (req, res) => {
  res.json({ success: true, message: 'Service deleted' });
});

module.exports = router;
