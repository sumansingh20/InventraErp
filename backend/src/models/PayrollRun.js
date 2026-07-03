'use strict';

const mongoose = require('mongoose');
const { Schema } = mongoose;

// ─── Salary Component Schema ───────────────────────────────────────────────────
const salaryComponentSchema = new Schema({
  company:      { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  name:         { type: String, required: true },
  code:         { type: String, required: true },
  type:         { type: String, enum: ['earning', 'deduction', 'reimbursement'], default: 'earning' },
  calculationType: { type: String, enum: ['fixed', 'percentage_of_basic', 'percentage_of_gross', 'formula'], default: 'fixed' },
  value:        { type: Number, default: 0 }, // amount or percentage
  formula:      String, // JS expression string for formula type
  isTaxable:    { type: Boolean, default: true },
  isStatutory:  { type: Boolean, default: false }, // PF, ESI, PT, etc.
  statutoryCode: String, // 'PF', 'ESI', 'PT', 'TDS'
  isActive:     { type: Boolean, default: true },
  order:        { type: Number, default: 0 },
  createdBy:    { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

salaryComponentSchema.index({ company: 1, code: 1 }, { unique: true, sparse: true });

// ─── Employee Salary Structure Schema ─────────────────────────────────────────
const employeeSalarySchema = new Schema({
  company:    { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  employee:   { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  effectiveFrom: { type: Date, required: true },
  effectiveTo:   Date,

  ctc:            { type: Number, required: true }, // Cost to Company annually
  basicPercent:   { type: Number, default: 40 },   // % of CTC as basic
  hraPercent:     { type: Number, default: 20 },   // % of basic
  
  components: [{
    component:  { type: Schema.Types.ObjectId, ref: 'SalaryComponent' },
    name:       String,
    type:       String,
    amount:     Number,
    isActive:   { type: Boolean, default: true }
  }],

  grossMonthly:   Number,
  netMonthly:     Number,

  pfNumber:       String,
  esiNumber:      String,
  uanNumber:      String,

  bankName:       String,
  bankAccount:    String,
  ifscCode:       String,
  panNumber:      String,

  isActive:       { type: Boolean, default: true },
  createdBy:      { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

employeeSalarySchema.index({ company: 1, employee: 1, effectiveFrom: -1 });

// ─── Payroll Run Schema ────────────────────────────────────────────────────────
const payrollRunSchema = new Schema({
  company:    { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  branch:     { type: Schema.Types.ObjectId, ref: 'Branch' },

  runNo:      { type: String, required: true },
  month:      { type: Number, required: true, min: 1, max: 12 }, // 1-12
  year:       { type: Number, required: true },
  periodStart: { type: Date, required: true },
  periodEnd:   { type: Date, required: true },

  paymentDate: Date,
  paymentMode: { type: String, enum: ['bank_transfer', 'cheque', 'cash'], default: 'bank_transfer' },

  // Summary
  totalEmployees:   { type: Number, default: 0 },
  totalGross:       { type: Number, default: 0 },
  totalDeductions:  { type: Number, default: 0 },
  totalNet:         { type: Number, default: 0 },
  totalPF:          { type: Number, default: 0 },
  totalESI:         { type: Number, default: 0 },
  totalPT:          { type: Number, default: 0 },
  totalTDS:         { type: Number, default: 0 },

  status: {
    type: String,
    enum: ['draft', 'processing', 'approved', 'paid', 'cancelled'],
    default: 'draft'
  },

  approvedBy:   { type: Schema.Types.ObjectId, ref: 'User' },
  approvedAt:   Date,
  paidBy:       { type: Schema.Types.ObjectId, ref: 'User' },
  paidAt:       Date,

  notes:        String,
  createdBy:    { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

payrollRunSchema.index({ company: 1, runNo: 1 }, { unique: true, sparse: true });
payrollRunSchema.index({ company: 1, year: 1, month: 1 });

// ─── Payroll Entry (per employee per run) ─────────────────────────────────────
const payrollEntrySchema = new Schema({
  company:     { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  payrollRun:  { type: Schema.Types.ObjectId, ref: 'PayrollRun', required: true },
  employee:    { type: Schema.Types.ObjectId, ref: 'Employee', required: true },

  month:       Number,
  year:        Number,

  // Working days
  workingDays:     { type: Number, default: 0 },
  presentDays:     { type: Number, default: 0 },
  absentDays:      { type: Number, default: 0 },
  leaveDays:       { type: Number, default: 0 },
  lopDays:         { type: Number, default: 0 }, // Loss of Pay
  holidayDays:     { type: Number, default: 0 },
  overtimeHours:   { type: Number, default: 0 },

  // Earnings
  basicSalary:     { type: Number, default: 0 },
  hra:             { type: Number, default: 0 },
  conveyance:      { type: Number, default: 0 },
  medicalAllowance:{ type: Number, default: 0 },
  specialAllowance:{ type: Number, default: 0 },
  overtimePay:     { type: Number, default: 0 },
  bonus:           { type: Number, default: 0 },
  otherEarnings:   { type: Number, default: 0 },

  // Deductions
  pf:              { type: Number, default: 0 },
  esi:             { type: Number, default: 0 },
  pt:              { type: Number, default: 0 }, // Professional Tax
  tds:             { type: Number, default: 0 },
  lopAmount:       { type: Number, default: 0 },
  advance:         { type: Number, default: 0 },
  loan:            { type: Number, default: 0 },
  otherDeductions: { type: Number, default: 0 },

  // Component breakdown (detailed)
  components: [{
    name: String, type: String, amount: Number
  }],

  grossEarnings:   { type: Number, default: 0 },
  totalDeductions: { type: Number, default: 0 },
  netPay:          { type: Number, default: 0 },

  bankName:        String,
  bankAccount:     String,
  ifscCode:        String,
  uanNumber:       String,
  panNumber:       String,

  payslipNo:       String,
  payslipUrl:      String, // generated PDF URL

  status: { type: String, enum: ['draft', 'approved', 'paid'], default: 'draft' },
  paidAt: Date,
  remarks: String,

  createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

payrollEntrySchema.index({ company: 1, payrollRun: 1, employee: 1 }, { unique: true, sparse: true });
payrollEntrySchema.index({ company: 1, employee: 1, year: 1, month: 1 });

// ─── Models ───────────────────────────────────────────────────────────────────
const SalaryComponent = mongoose.models.SalaryComponent || mongoose.model('SalaryComponent', salaryComponentSchema);
const EmployeeSalary = mongoose.models.EmployeeSalary || mongoose.model('EmployeeSalary', employeeSalarySchema);
const PayrollRun = mongoose.models.PayrollRun || mongoose.model('PayrollRun', payrollRunSchema);
const PayrollEntry = mongoose.models.PayrollEntry || mongoose.model('PayrollEntry', payrollEntrySchema);

module.exports = { SalaryComponent, EmployeeSalary, PayrollRun, PayrollEntry };
