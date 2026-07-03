'use strict';

const express  = require('express');
const router   = express.Router();
const ctrl     = require('../controllers/payroll.controller');
const { authenticate } = require('../middleware/auth');
const { requireRole } = require('../middleware/rbac');

router.use(authenticate);

// ─── Salary Components ─────────────────────────────────────────────────────────
router.get('/components', ctrl.getSalaryComponents);
router.post('/components', requireRole(['admin', 'company_owner', 'hr_manager']), ctrl.createSalaryComponent);
router.put('/components/:id', requireRole(['admin', 'company_owner', 'hr_manager']), ctrl.updateSalaryComponent);
router.delete('/components/:id', requireRole(['admin', 'company_owner']), ctrl.deleteSalaryComponent);

// ─── Employee Salary Structures ────────────────────────────────────────────────
router.get('/salary/:employeeId', ctrl.getEmployeeSalary);
router.post('/salary', requireRole(['admin', 'company_owner', 'hr_manager']), ctrl.saveEmployeeSalary);

// ─── Payroll Runs ──────────────────────────────────────────────────────────────
router.route('/runs')
  .get(ctrl.getPayrollRuns)
  .post(requireRole(['admin', 'company_owner', 'hr_manager']), ctrl.createPayrollRun);

router.get('/runs/:id', ctrl.getPayrollRun);
router.post('/runs/:id/process', requireRole(['admin', 'company_owner', 'hr_manager']), ctrl.processPayroll);
router.post('/runs/:id/approve', requireRole(['admin', 'company_owner']), ctrl.approvePayroll);
router.post('/runs/:id/mark-paid', requireRole(['admin', 'company_owner']), ctrl.markPayrollPaid);

// ─── Payroll Entries ───────────────────────────────────────────────────────────
router.get('/entries/:id', ctrl.getPayrollEntry);
router.put('/entries/:id', requireRole(['admin', 'company_owner', 'hr_manager']), ctrl.updatePayrollEntry);
router.get('/entries/:id/payslip', ctrl.generatePayslip);

module.exports = router;
