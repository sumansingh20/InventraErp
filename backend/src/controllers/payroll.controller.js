'use strict';

const { SalaryComponent, EmployeeSalary, PayrollRun, PayrollEntry } = require('../models/PayrollRun');
const Employee = require('../models/Employee');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const PDFDocument = require('pdfkit');
const dayjs = require('dayjs');

// ─── Helper: generate payslip number ─────────────────────────────────────────
const getRunNo = async (company, year, month) => {
  const count = await PayrollRun.countDocuments({ company });
  return `PR-${year}-${String(month).padStart(2, '0')}-${String(count + 1).padStart(4, '0')}`;
};

// ─── Salary Components ────────────────────────────────────────────────────────
exports.getSalaryComponents = asyncHandler(async (req, res) => {
  const components = await SalaryComponent.find({ company: req.companyId, isActive: true })
    .sort({ type: 1, order: 1 });
  res.json({ success: true, data: components });
});

exports.createSalaryComponent = asyncHandler(async (req, res) => {
  const comp = await SalaryComponent.create({
    ...req.body,
    company: req.companyId,
    createdBy: req.user._id
  });
  res.status(201).json({ success: true, data: comp, message: 'Salary component created' });
});

exports.updateSalaryComponent = asyncHandler(async (req, res, next) => {
  const comp = await SalaryComponent.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    req.body,
    { new: true }
  );
  if (!comp) return next(new AppError('Salary component not found', 404));
  res.json({ success: true, data: comp, message: 'Salary component updated' });
});

exports.deleteSalaryComponent = asyncHandler(async (req, res, next) => {
  const comp = await SalaryComponent.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    { isActive: false },
    { new: true }
  );
  if (!comp) return next(new AppError('Salary component not found', 404));
  res.json({ success: true, message: 'Salary component deactivated' });
});

// ─── Employee Salary Structures ───────────────────────────────────────────────
exports.getEmployeeSalary = asyncHandler(async (req, res, next) => {
  const salary = await EmployeeSalary.findOne({
    company: req.companyId,
    employee: req.params.employeeId,
    isActive: true
  }).populate('components.component').lean();

  if (!salary) {
    return res.json({ success: true, data: null, message: 'No salary structure defined' });
  }
  res.json({ success: true, data: salary });
});

exports.saveEmployeeSalary = asyncHandler(async (req, res) => {
  // Deactivate previous structure
  await EmployeeSalary.updateMany(
    { company: req.companyId, employee: req.body.employee, isActive: true },
    { isActive: false, effectiveTo: new Date() }
  );

  const salary = await EmployeeSalary.create({
    ...req.body,
    company: req.companyId,
    createdBy: req.user._id
  });

  res.status(201).json({ success: true, data: salary, message: 'Salary structure saved' });
});

// ─── Payroll Runs ─────────────────────────────────────────────────────────────
exports.getPayrollRuns = asyncHandler(async (req, res) => {
  const { year, month, status, page = 1, limit = 20 } = req.query;
  const filter = { company: req.companyId };
  if (year) filter.year = parseInt(year);
  if (month) filter.month = parseInt(month);
  if (status) filter.status = status;

  const [runs, total] = await Promise.all([
    PayrollRun.find(filter)
      .populate('createdBy', 'name')
      .populate('approvedBy', 'name')
      .sort({ year: -1, month: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .lean(),
    PayrollRun.countDocuments(filter)
  ]);

  res.json({ success: true, data: { runs, total, page: parseInt(page), pages: Math.ceil(total / limit) } });
});

exports.createPayrollRun = asyncHandler(async (req, res, next) => {
  const { month, year } = req.body;

  // Check if payroll already processed for this month
  const existing = await PayrollRun.findOne({
    company: req.companyId,
    month,
    year,
    status: { $in: ['approved', 'paid'] }
  });
  if (existing) {
    return next(new AppError(`Payroll for ${month}/${year} already processed`, 400));
  }

  const runNo = await getRunNo(req.companyId, year, month);
  const periodStart = new Date(year, month - 1, 1);
  const periodEnd   = new Date(year, month, 0); // last day of month

  const run = await PayrollRun.create({
    ...req.body,
    runNo,
    periodStart,
    periodEnd,
    company: req.companyId,
    branch: req.branchId,
    createdBy: req.user._id,
    status: 'draft'
  });

  res.status(201).json({ success: true, data: run, message: 'Payroll run created in draft' });
});

exports.getPayrollRun = asyncHandler(async (req, res, next) => {
  const run = await PayrollRun.findOne({ _id: req.params.id, company: req.companyId })
    .populate('createdBy approvedBy paidBy', 'name email');
  if (!run) return next(new AppError('Payroll run not found', 404));

  const entries = await PayrollEntry.find({ payrollRun: run._id })
    .populate('employee', 'name employeeId designation department')
    .sort('employee.name');

  res.json({ success: true, data: { run, entries } });
});

// Process payroll — calculate all employee salaries
exports.processPayroll = asyncHandler(async (req, res, next) => {
  const run = await PayrollRun.findOne({ _id: req.params.id, company: req.companyId });
  if (!run) return next(new AppError('Payroll run not found', 404));
  if (run.status === 'paid') return next(new AppError('Payroll already paid', 400));

  // Get active employees
  const employees = await Employee.find({
    company: req.companyId,
    isActive: true,
    ...(run.branch ? { branch: run.branch } : {})
  }).lean();

  // Delete existing draft entries
  await PayrollEntry.deleteMany({ payrollRun: run._id, status: 'draft' });

  const entries = [];
  let totalGross = 0, totalDeductions = 0, totalNet = 0;
  let totalPF = 0, totalESI = 0, totalPT = 0, totalTDS = 0;

  for (const emp of employees) {
    // Get salary structure
    const salary = await EmployeeSalary.findOne({
      company: req.companyId,
      employee: emp._id,
      isActive: true
    }).lean();

    if (!salary) continue;

    const monthlyGross = salary.grossMonthly || 0;
    const basic = (monthlyGross * salary.basicPercent) / 100;
    const hra   = (basic * salary.hraPercent) / 100;

    // TODO: integrate actual attendance data
    const workingDays  = dayjs(run.periodEnd).daysInMonth();
    const presentDays  = workingDays; // All days for now; hook attendance later
    const lopDays      = 0;
    const lopAmount    = (monthlyGross / workingDays) * lopDays;

    // Statutory deductions (Indian payroll)
    const pfWage   = Math.min(basic, 15000); // PF on max ₹15,000
    const empPF    = parseFloat((pfWage * 0.12).toFixed(2)); // 12% of PF wage
    const esiWage  = monthlyGross <= 21000 ? monthlyGross : 0;
    const empESI   = esiWage > 0 ? parseFloat((esiWage * 0.0075).toFixed(2)) : 0; // 0.75%
    const pt       = basic > 15000 ? 200 : basic > 10000 ? 150 : 0; // Karnataka PT slab
    const tds      = 0; // Complex, integrate with TDS calculator later

    const grossEarnings = monthlyGross - lopAmount;
    const totalDed = empPF + empESI + pt + tds + lopAmount;
    const netPay   = parseFloat((grossEarnings - totalDed).toFixed(2));

    const payslipNo = `PS-${run.year}-${String(run.month).padStart(2, '0')}-${emp.employeeId}`;

    entries.push({
      company: req.companyId,
      payrollRun: run._id,
      employee: emp._id,
      month: run.month,
      year: run.year,
      workingDays,
      presentDays,
      lopDays,
      basicSalary: basic,
      hra,
      otherEarnings: grossEarnings - basic - hra,
      pf: empPF,
      esi: empESI,
      pt,
      tds,
      lopAmount,
      grossEarnings,
      totalDeductions: totalDed,
      netPay,
      bankName: salary.bankName,
      bankAccount: salary.bankAccount,
      ifscCode: salary.ifscCode,
      uanNumber: salary.uanNumber,
      panNumber: salary.panNumber,
      payslipNo,
      status: 'draft',
      createdBy: req.user._id
    });

    totalGross       += grossEarnings;
    totalDeductions  += totalDed;
    totalNet         += netPay;
    totalPF          += empPF;
    totalESI         += empESI;
    totalPT          += pt;
    totalTDS         += tds;
  }

  await PayrollEntry.insertMany(entries);

  await PayrollRun.findByIdAndUpdate(run._id, {
    status: 'processing',
    totalEmployees: entries.length,
    totalGross: parseFloat(totalGross.toFixed(2)),
    totalDeductions: parseFloat(totalDeductions.toFixed(2)),
    totalNet: parseFloat(totalNet.toFixed(2)),
    totalPF: parseFloat(totalPF.toFixed(2)),
    totalESI: parseFloat(totalESI.toFixed(2)),
    totalPT: parseFloat(totalPT.toFixed(2)),
    totalTDS: parseFloat(totalTDS.toFixed(2))
  });

  res.json({ success: true, message: `Payroll processed for ${entries.length} employees`, data: { totalEmployees: entries.length, totalGross, totalNet } });
});

exports.approvePayroll = asyncHandler(async (req, res, next) => {
  const run = await PayrollRun.findOne({ _id: req.params.id, company: req.companyId });
  if (!run) return next(new AppError('Payroll run not found', 404));
  if (run.status === 'draft') return next(new AppError('Process payroll before approving', 400));
  if (run.status === 'paid') return next(new AppError('Payroll already paid', 400));

  await PayrollRun.findByIdAndUpdate(run._id, {
    status: 'approved',
    approvedBy: req.user._id,
    approvedAt: new Date()
  });
  await PayrollEntry.updateMany({ payrollRun: run._id }, { status: 'approved' });

  res.json({ success: true, message: 'Payroll approved successfully' });
});

exports.markPayrollPaid = asyncHandler(async (req, res, next) => {
  const run = await PayrollRun.findOne({ _id: req.params.id, company: req.companyId });
  if (!run) return next(new AppError('Payroll run not found', 404));
  if (run.status !== 'approved') return next(new AppError('Payroll must be approved before marking as paid', 400));

  await PayrollRun.findByIdAndUpdate(run._id, {
    status: 'paid',
    paidBy: req.user._id,
    paidAt: new Date(),
    paymentDate: req.body.paymentDate || new Date()
  });
  await PayrollEntry.updateMany({ payrollRun: run._id }, { status: 'paid', paidAt: new Date() });

  res.json({ success: true, message: 'Payroll marked as paid' });
});

exports.getPayrollEntry = asyncHandler(async (req, res, next) => {
  const entry = await PayrollEntry.findOne({ _id: req.params.id, company: req.companyId })
    .populate('employee', 'name employeeId designation department branch')
    .populate('payrollRun', 'runNo month year periodStart periodEnd');
  if (!entry) return next(new AppError('Payroll entry not found', 404));
  res.json({ success: true, data: entry });
});

exports.updatePayrollEntry = asyncHandler(async (req, res, next) => {
  const entry = await PayrollEntry.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId, status: { $in: ['draft', 'approved'] } },
    req.body,
    { new: true }
  );
  if (!entry) return next(new AppError('Payroll entry not found or already paid', 404));

  // Recalculate totals on the run
  const allEntries = await PayrollEntry.find({ payrollRun: entry.payrollRun });
  const totals = allEntries.reduce((acc, e) => {
    acc.totalGross += e.grossEarnings;
    acc.totalDeductions += e.totalDeductions;
    acc.totalNet += e.netPay;
    acc.totalPF += e.pf;
    acc.totalESI += e.esi;
    acc.totalPT += e.pt;
    acc.totalTDS += e.tds;
    return acc;
  }, { totalGross: 0, totalDeductions: 0, totalNet: 0, totalPF: 0, totalESI: 0, totalPT: 0, totalTDS: 0 });

  await PayrollRun.findByIdAndUpdate(entry.payrollRun, {
    ...Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, parseFloat(v.toFixed(2))]))
  });

  res.json({ success: true, data: entry, message: 'Payroll entry updated' });
});

// Generate Payslip PDF
exports.generatePayslip = asyncHandler(async (req, res, next) => {
  const entry = await PayrollEntry.findOne({ _id: req.params.id, company: req.companyId })
    .populate('employee', 'name employeeId designation department')
    .populate('payrollRun', 'month year periodStart periodEnd')
    .populate({ path: 'company', model: 'Company', select: 'name address gstin logo' });

  if (!entry) return next(new AppError('Payroll entry not found', 404));

  const monthName = dayjs(`${entry.year}-${entry.month}-01`).format('MMMM YYYY');

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="Payslip-${entry.employee.employeeId}-${entry.year}-${entry.month}.pdf"`);

  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  doc.pipe(res);

  // ─── Header ────────────────────────────────────────────────────────────────
  doc.fontSize(18).font('Helvetica-Bold').text(entry.employee.name || 'Company', { align: 'center' });
  doc.fontSize(11).font('Helvetica').text('PAYSLIP', { align: 'center' });
  doc.fontSize(10).text(`For the month of ${monthName}`, { align: 'center' });
  doc.moveDown();

  // ─── Employee Details ───────────────────────────────────────────────────────
  doc.fontSize(10).font('Helvetica-Bold').text('Employee Details');
  doc.moveTo(40, doc.y).lineTo(555, doc.y).stroke();
  doc.moveDown(0.3);
  const rows = [
    ['Employee ID:', entry.employee.employeeId || '-', 'Payslip No:', entry.payslipNo],
    ['Name:', entry.employee.name, 'Designation:', entry.employee.designation || '-'],
    ['Department:', entry.employee.department || '-', 'Period:', `${dayjs(entry.payrollRun?.periodStart).format('DD/MM/YYYY')} - ${dayjs(entry.payrollRun?.periodEnd).format('DD/MM/YYYY')}`],
    ['PAN:', entry.panNumber || '-', 'UAN:', entry.uanNumber || '-'],
    ['Bank:', entry.bankName || '-', 'Account:', entry.bankAccount ? `XXXX${entry.bankAccount.slice(-4)}` : '-'],
  ];
  doc.font('Helvetica').fontSize(9);
  rows.forEach(row => {
    doc.text(`${row[0]}`, 40, doc.y, { continued: true, width: 80 });
    doc.text(`${row[1]}`, 120, doc.y, { continued: true, width: 150 });
    doc.text(`${row[2]}`, 280, doc.y, { continued: true, width: 100 });
    doc.text(`${row[3]}`, 380, doc.y);
  });

  doc.moveDown();
  // ─── Attendance ─────────────────────────────────────────────────────────────
  doc.fontSize(10).font('Helvetica-Bold').text('Attendance Summary');
  doc.moveTo(40, doc.y).lineTo(555, doc.y).stroke();
  doc.moveDown(0.3);
  doc.font('Helvetica').fontSize(9);
  doc.text(`Working Days: ${entry.workingDays}   Present: ${entry.presentDays}   Absent: ${entry.absentDays}   LOP Days: ${entry.lopDays}   Overtime Hrs: ${entry.overtimeHours}`);

  doc.moveDown();
  // ─── Earnings & Deductions ──────────────────────────────────────────────────
  const colX = [40, 220, 380, 480];
  doc.fontSize(10).font('Helvetica-Bold');
  doc.text('Earnings', colX[0], doc.y);
  doc.text('Amount (₹)', colX[1], doc.y - 12);
  doc.text('Deductions', colX[2], doc.y - 12);
  doc.text('Amount (₹)', colX[3], doc.y - 12);
  doc.moveTo(40, doc.y + 2).lineTo(555, doc.y + 2).stroke();
  doc.moveDown(0.3);

  const earningsRows = [
    ['Basic Salary', entry.basicSalary],
    ['HRA', entry.hra],
    ['Conveyance', entry.conveyance],
    ['Medical Allowance', entry.medicalAllowance],
    ['Special Allowance', entry.specialAllowance],
    ['Overtime Pay', entry.overtimePay],
    ['Bonus', entry.bonus],
    ['Other Earnings', entry.otherEarnings]
  ].filter(r => r[1] > 0);

  const deductionRows = [
    ['PF (Employee)', entry.pf],
    ['ESI (Employee)', entry.esi],
    ['Professional Tax', entry.pt],
    ['TDS', entry.tds],
    ['LOP Amount', entry.lopAmount],
    ['Advance', entry.advance],
    ['Loan EMI', entry.loan],
    ['Other Deductions', entry.otherDeductions]
  ].filter(r => r[1] > 0);

  const maxRows = Math.max(earningsRows.length, deductionRows.length);
  doc.font('Helvetica').fontSize(9);
  for (let i = 0; i < maxRows; i++) {
    const e = earningsRows[i] || ['', ''];
    const d = deductionRows[i] || ['', ''];
    doc.text(e[0], colX[0], doc.y, { width: 170 });
    if (e[1] !== '') doc.text(`₹ ${Number(e[1]).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, colX[1], doc.y - 12);
    doc.text(d[0], colX[2], doc.y - 12, { width: 150 });
    if (d[1] !== '') doc.text(`₹ ${Number(d[1]).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, colX[3], doc.y - 12);
  }

  doc.moveTo(40, doc.y + 4).lineTo(555, doc.y + 4).stroke();
  doc.moveDown(0.3);
  doc.font('Helvetica-Bold').fontSize(10);
  doc.text('Gross Earnings', colX[0]);
  doc.text(`₹ ${Number(entry.grossEarnings).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, colX[1], doc.y - 12);
  doc.text('Total Deductions', colX[2], doc.y - 12);
  doc.text(`₹ ${Number(entry.totalDeductions).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, colX[3], doc.y - 12);

  doc.moveDown(0.5);
  doc.rect(40, doc.y, 515, 28).fill('#1e2030');
  doc.fillColor('white').fontSize(12).text(`NET PAY: ₹ ${Number(entry.netPay).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, 50, doc.y - 22);
  doc.fillColor('black');

  doc.moveDown(2);
  doc.fontSize(8).font('Helvetica').fillColor('#666');
  doc.text('This is a computer-generated payslip and does not require a signature.', { align: 'center' });
  doc.text(`Generated on ${dayjs().format('DD/MM/YYYY HH:mm')}`, { align: 'center' });

  doc.end();
});
