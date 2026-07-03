'use strict';

const { Employee, Attendance, Leave, Payroll, PayrollRun, JobPosting, JobApplication } = require('../models/Employee');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const mongoose = require('mongoose');
const dayjs = require('dayjs');
const { set: redisSet, get: redisGet } = require('../config/redis');

const oid = (id) => new mongoose.Types.ObjectId(id);

// ─── EMPLOYEES ──────────────────────────────────────────────────────────────────

exports.getEmployees = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { page = 1, limit = 25, status, department, search, branch } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const filter = { company: companyId };
  if (status) filter.status = status;
  if (department) filter.department = { $regex: department, $options: 'i' };
  if (branch) filter.branch = oid(branch);
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: 'i' } },
      { employeeId: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
      { designation: { $regex: search, $options: 'i' } }
    ];
  }

  const [employees, total] = await Promise.all([
    Employee.find(filter)
      .populate('branch', 'name city')
      .populate('reportingTo', 'name designation')
      .select('-aadharNumber -panNumber -bankDetails')
      .sort({ name: 1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Employee.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: employees,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
  });
});

exports.createEmployee = asyncHandler(async (req, res) => {
  // Auto-generate employee ID
  const lastEmp = await Employee.findOne({ company: req.companyId }).sort({ employeeId: -1 }).lean();
  const nextNum = lastEmp
    ? parseInt(lastEmp.employeeId.replace(/\D/g, '') || '0') + 1
    : 1001;
  const employeeId = `EMP${String(nextNum).padStart(4, '0')}`;

  const employee = await Employee.create({ ...req.body, company: req.companyId, employeeId });
  res.status(201).json({ success: true, message: 'Employee created', data: employee });
});

exports.getEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findOne({ _id: req.params.id, company: req.companyId })
    .populate('branch', 'name city')
    .populate('reportingTo', 'name designation email')
    .lean();
  if (!employee) throw new AppError('Employee not found', 404);

  // Get recent attendance summary
  const startOfMonth = dayjs().startOf('month').toDate();
  const attendanceSummary = await Attendance.aggregate([
    { $match: { employee: oid(req.params.id), date: { $gte: startOfMonth } } },
    { $group: { _id: '$status', count: { $sum: 1 } } }
  ]);

  res.json({ success: true, data: { ...employee, attendanceSummary } });
});

exports.updateEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    req.body,
    { new: true, runValidators: true }
  );
  if (!employee) throw new AppError('Employee not found', 404);
  res.json({ success: true, message: 'Employee updated', data: employee });
});

exports.terminateEmployee = asyncHandler(async (req, res) => {
  const { terminationDate, terminationReason, terminationType, remarks } = req.body;
  const employee = await Employee.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    {
      status: 'terminated',
      'terminationDetails.date': terminationDate || new Date(),
      'terminationDetails.reason': terminationReason,
      'terminationDetails.type': terminationType,
      'terminationDetails.remarks': remarks
    },
    { new: true }
  );
  if (!employee) throw new AppError('Employee not found', 404);
  res.json({ success: true, message: 'Employee status updated to terminated', data: employee });
});

// ─── ATTENDANCE ─────────────────────────────────────────────────────────────────

exports.getAttendance = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { employeeId, month, year, page = 1, limit = 50 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const m = parseInt(month) || dayjs().month() + 1;
  const y = parseInt(year) || dayjs().year();
  const startDate = new Date(y, m - 1, 1);
  const endDate = new Date(y, m, 0, 23, 59, 59);

  const filter = { company: companyId, date: { $gte: startDate, $lte: endDate } };
  if (employeeId) filter.employee = oid(employeeId);

  const [attendance, total] = await Promise.all([
    Attendance.find(filter)
      .populate('employee', 'name employeeId department designation')
      .sort({ date: -1, 'employee.name': 1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Attendance.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: attendance,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
  });
});

exports.markAttendance = asyncHandler(async (req, res) => {
  const { employeeId, date, checkIn, checkOut, status, notes } = req.body;

  const existing = await Attendance.findOne({
    company: req.companyId,
    employee: employeeId,
    date: new Date(date)
  });

  if (existing) {
    await existing.set({ checkIn, checkOut, status, notes }).save();
    return res.json({ success: true, message: 'Attendance updated', data: existing });
  }

  const record = await Attendance.create({
    company: req.companyId,
    employee: employeeId,
    date: new Date(date),
    checkIn,
    checkOut,
    status: status || 'present',
    notes,
    markedBy: req.user._id
  });

  res.status(201).json({ success: true, message: 'Attendance marked', data: record });
});

exports.bulkMarkAttendance = asyncHandler(async (req, res) => {
  const { records } = req.body; // Array of { employeeId, date, status, checkIn, checkOut }
  if (!Array.isArray(records) || !records.length) throw new AppError('No records provided', 400);

  const ops = records.map(r => ({
    updateOne: {
      filter: { company: req.companyId, employee: r.employeeId, date: new Date(r.date) },
      update: { $set: { status: r.status, checkIn: r.checkIn, checkOut: r.checkOut, markedBy: req.user._id } },
      upsert: true
    }
  }));

  const result = await Attendance.bulkWrite(ops);
  res.json({ success: true, message: `${result.modifiedCount + result.upsertedCount} records processed`, data: result });
});

exports.getAttendanceSummary = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { month, year } = req.query;
  const m = parseInt(month) || dayjs().month() + 1;
  const y = parseInt(year) || dayjs().year();
  const startDate = new Date(y, m - 1, 1);
  const endDate = new Date(y, m, 0, 23, 59, 59);

  const summary = await Attendance.aggregate([
    { $match: { company: companyId, date: { $gte: startDate, $lte: endDate } } },
    {
      $group: {
        _id: '$employee',
        present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
        absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } },
        late: { $sum: { $cond: [{ $eq: ['$status', 'late'] }, 1, 0] } },
        halfDay: { $sum: { $cond: [{ $eq: ['$status', 'half_day'] }, 1, 0] } },
        leave: { $sum: { $cond: [{ $eq: ['$status', 'on_leave'] }, 1, 0] } },
        totalDays: { $sum: 1 }
      }
    },
    { $lookup: { from: 'employees', localField: '_id', foreignField: '_id', as: 'employee' } },
    { $unwind: '$employee' },
    { $project: { 'employee.name': 1, 'employee.employeeId': 1, 'employee.department': 1, present: 1, absent: 1, late: 1, halfDay: 1, leave: 1, totalDays: 1 } }
  ]);

  res.json({ success: true, data: summary });
});

// ─── LEAVE MANAGEMENT ──────────────────────────────────────────────────────────

exports.getLeaves = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { page = 1, limit = 20, status, type, employeeId } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const filter = { company: companyId };
  if (status) filter.status = status;
  if (type) filter.leaveType = type;
  if (employeeId) filter.employee = oid(employeeId);

  const [leaves, total] = await Promise.all([
    Leave.find(filter)
      .populate('employee', 'name employeeId department')
      .populate('approvedBy', 'name')
      .sort({ appliedDate: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Leave.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: leaves,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
  });
});

exports.applyLeave = asyncHandler(async (req, res) => {
  const { fromDate, toDate } = req.body;
  const days = dayjs(toDate).diff(dayjs(fromDate), 'day') + 1;

  const leave = await Leave.create({
    ...req.body,
    company: req.companyId,
    appliedDate: new Date(),
    numberOfDays: days,
    status: 'pending'
  });
  res.status(201).json({ success: true, message: 'Leave application submitted', data: leave });
});

exports.processLeave = asyncHandler(async (req, res) => {
  const { action, remarks } = req.body; // action: 'approve' | 'reject'
  if (!['approve', 'reject'].includes(action)) throw new AppError('Invalid action', 400);

  const leave = await Leave.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId, status: 'pending' },
    {
      status: action === 'approve' ? 'approved' : 'rejected',
      approvedBy: req.user._id,
      approvedDate: new Date(),
      approvalRemarks: remarks
    },
    { new: true }
  ).populate('employee', 'name email');

  if (!leave) throw new AppError('Leave application not found or already processed', 404);

  // If approved, mark attendance as on_leave
  if (action === 'approve') {
    const dates = [];
    let d = dayjs(leave.fromDate);
    const end = dayjs(leave.toDate);
    while (d.isBefore(end) || d.isSame(end, 'day')) {
      dates.push(d.toDate());
      d = d.add(1, 'day');
    }
    await Promise.all(dates.map(date =>
      Attendance.findOneAndUpdate(
        { company: req.companyId, employee: leave.employee._id, date },
        { $set: { status: 'on_leave', leaveRef: leave._id } },
        { upsert: true }
      )
    ));
  }

  res.json({ success: true, message: `Leave ${action}d successfully`, data: leave });
});

// ─── PAYROLL ────────────────────────────────────────────────────────────────────

exports.getPayrollRuns = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { page = 1, limit = 10 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const [runs, total] = await Promise.all([
    PayrollRun.find({ company: companyId })
      .sort({ period: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    PayrollRun.countDocuments({ company: companyId })
  ]);

  res.json({
    success: true,
    data: runs,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
  });
});

exports.generatePayroll = asyncHandler(async (req, res) => {
  const { month, year, branchId } = req.body;
  const companyId = req.companyId;

  // Check if payroll already generated
  const existing = await PayrollRun.findOne({ company: companyId, month, year });
  if (existing && existing.status !== 'draft') {
    throw new AppError(`Payroll for ${month}/${year} already ${existing.status}`, 400);
  }

  const empFilter = { company: companyId, status: 'active' };
  if (branchId) empFilter.branch = oid(branchId);
  const employees = await Employee.find(empFilter).lean();

  if (!employees.length) throw new AppError('No active employees found', 404);

  // Calculate payroll for each employee
  const payrollRecords = employees.map(emp => {
    const basic = emp.salary?.basic || 0;
    const hra = emp.salary?.hra || Math.round(basic * 0.4);
    const da = emp.salary?.da || Math.round(basic * 0.1);
    const ta = emp.salary?.ta || 0;
    const medical = emp.salary?.medicalAllowance || 0;
    const otherAllowances = emp.salary?.otherAllowances || 0;

    const grossSalary = basic + hra + da + ta + medical + otherAllowances;

    // Deductions
    const pf = emp.pfEnabled !== false ? Math.round(basic * 0.12) : 0;
    const esi = grossSalary <= 21000 ? Math.round(grossSalary * 0.0075) : 0;
    const tds = emp.tdsAmount || 0;
    const otherDeductions = emp.salary?.otherDeductions || 0;
    const totalDeductions = pf + esi + tds + otherDeductions;

    const netSalary = grossSalary - totalDeductions;

    return {
      company: companyId,
      employee: emp._id,
      month, year,
      earnings: { basic, hra, da, ta, medical, otherAllowances },
      deductions: { pf, esi, tds, otherDeductions },
      grossSalary,
      totalDeductions,
      netSalary,
      status: 'draft'
    };
  });

  // Upsert payroll records
  await Promise.all(payrollRecords.map(r =>
    Payroll.findOneAndUpdate(
      { company: companyId, employee: r.employee, month, year },
      r,
      { upsert: true, new: true }
    )
  ));

  // Create/update payroll run
  const totalGross = payrollRecords.reduce((s, r) => s + r.grossSalary, 0);
  const totalNet = payrollRecords.reduce((s, r) => s + r.netSalary, 0);

  const run = await PayrollRun.findOneAndUpdate(
    { company: companyId, month, year },
    {
      company: companyId, month, year,
      employeeCount: payrollRecords.length,
      totalGross, totalNet,
      totalDeductions: totalGross - totalNet,
      status: 'draft',
      generatedBy: req.user._id,
      generatedAt: new Date()
    },
    { upsert: true, new: true }
  );

  res.json({ success: true, message: `Payroll generated for ${payrollRecords.length} employees`, data: run });
});

exports.getPayrollSlips = asyncHandler(async (req, res) => {
  const { month, year, page = 1, limit = 25 } = req.query;
  const companyId = oid(req.companyId);
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const filter = { company: companyId };
  if (month) filter.month = parseInt(month);
  if (year) filter.year = parseInt(year);

  const [slips, total] = await Promise.all([
    Payroll.find(filter)
      .populate('employee', 'name employeeId department designation')
      .sort({ 'employee.name': 1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Payroll.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: slips,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
  });
});

exports.approvePayroll = asyncHandler(async (req, res) => {
  const run = await PayrollRun.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId, status: 'draft' },
    { status: 'approved', approvedBy: req.user._id, approvedAt: new Date() },
    { new: true }
  );
  if (!run) throw new AppError('Payroll run not found or already approved', 404);

  await Payroll.updateMany(
    { company: req.companyId, month: run.month, year: run.year, status: 'draft' },
    { status: 'approved' }
  );

  res.json({ success: true, message: 'Payroll approved', data: run });
});

// ─── DEPARTMENT SUMMARY ─────────────────────────────────────────────────────────

exports.getDepartmentSummary = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const summary = await Employee.aggregate([
    { $match: { company: companyId, status: 'active' } },
    {
      $group: {
        _id: '$department',
        count: { $sum: 1 },
        avgSalary: { $avg: '$salary.grossSalary' }
      }
    },
    { $sort: { count: -1 } }
  ]);
  res.json({ success: true, data: summary });
});

// ─── RECRUITMENT PIPELINE ───────────────────────────────────────────────────────
exports.getJobPostings = asyncHandler(async (req, res) => {
  const { status, limit = 50 } = req.query;
  const filter = { company: req.companyId };
  if (status) filter.status = status;
  const jobs = await JobPosting.find(filter).sort({ createdAt: -1 }).limit(parseInt(limit));
  res.json({ success: true, data: { jobs } });
});

exports.createJobPosting = asyncHandler(async (req, res) => {
  const job = await JobPosting.create({ ...req.body, company: req.companyId });
  res.status(201).json({ success: true, message: 'Job posting created', data: job });
});

exports.getJobApplications = asyncHandler(async (req, res) => {
  const { jobId, status } = req.query;
  const filter = { company: req.companyId };
  if (jobId) filter.job = jobId;
  if (status) filter.status = status;
  const applications = await JobApplication.find(filter).populate('job', 'title department').sort({ createdAt: -1 });
  res.json({ success: true, data: { applications } });
});

exports.createJobApplication = asyncHandler(async (req, res) => {
  const application = await JobApplication.create({ ...req.body, company: req.companyId });
  await JobPosting.findByIdAndUpdate(application.job, { $inc: { applicationsCount: 1 } });
  res.status(201).json({ success: true, message: 'Application submitted', data: application });
});

exports.updateJobApplicationStatus = asyncHandler(async (req, res) => {
  const application = await JobApplication.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    { status: req.body.status, notes: req.body.notes },
    { new: true }
  );
  if (!application) throw new AppError('Application not found', 404);
  res.json({ success: true, message: 'Application status updated', data: application });
});
