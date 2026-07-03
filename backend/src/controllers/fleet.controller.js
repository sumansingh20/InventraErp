'use strict';

const mongoose = require('mongoose');
const { Vehicle, FuelLog, Trip, FleetMaintenance } = require('../models/Fleet');

const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { emitToCompany } = require('../socket');
const dayjs = require('dayjs');

// ─── Helper: auto-increment counter ──────────────────────────────────────────
const getNextCode = async (Model, company, field, prefix) => {
  const last = await Model.findOne({ company }).sort({ createdAt: -1 }).select(field).lean();
  if (!last || !last[field]) return `${prefix}0001`;
  const num = parseInt(last[field].replace(prefix, '')) || 0;
  return `${prefix}${String(num + 1).padStart(4, '0')}`;
};

// ═══════════════════════════════════════════════════════════════════════════════
//  VEHICLES
// ═══════════════════════════════════════════════════════════════════════════════

exports.getVehicles = asyncHandler(async (req, res) => {
  const { status, vehicleType, page = 1, limit = 20, search } = req.query;
  const filter = { company: req.companyId, isActive: true };
  if (status) filter.status = status;
  if (vehicleType) filter.vehicleType = vehicleType;
  if (search) {
    filter.$or = [
      { registrationNo: { $regex: search, $options: 'i' } },
      { make: { $regex: search, $options: 'i' } },
      { model: { $regex: search, $options: 'i' } },
      { vehicleCode: { $regex: search, $options: 'i' } }
    ];
  }

  const [vehicles, total] = await Promise.all([
    Vehicle.find(filter)
      .populate('defaultDriver', 'name employeeId phone')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .lean(),
    Vehicle.countDocuments(filter)
  ]);

  // Attach compliance alerts
  const now = new Date();
  const vehicles30 = vehicles.map(v => ({
    ...v,
    alerts: {
      insurance: v.insuranceExpiry && dayjs(v.insuranceExpiry).diff(now, 'day') <= 30,
      rc: v.rcExpiry && dayjs(v.rcExpiry).diff(now, 'day') <= 30,
      fitness: v.fitnessExpiry && dayjs(v.fitnessExpiry).diff(now, 'day') <= 30,
      pollution: v.pollutionExpiry && dayjs(v.pollutionExpiry).diff(now, 'day') <= 30,
      service: v.nextServiceDate && dayjs(v.nextServiceDate).diff(now, 'day') <= 7
    }
  }));

  res.json({ success: true, data: { vehicles: vehicles30, total, page: parseInt(page), pages: Math.ceil(total / limit), limit: parseInt(limit) } });
});

exports.getVehicle = asyncHandler(async (req, res, next) => {
  const vehicle = await Vehicle.findOne({ _id: req.params.id, company: req.companyId })
    .populate('defaultDriver', 'name employeeId phone')
    .lean();
  if (!vehicle) return next(new AppError('Vehicle not found', 404));

  // Fetch recent trips and fuel logs
  const [recentTrips, recentFuel, maintenanceHistory] = await Promise.all([
    Trip.find({ vehicle: vehicle._id, company: req.companyId }).sort({ scheduledStart: -1 }).limit(5).lean(),
    FuelLog.find({ vehicle: vehicle._id, company: req.companyId }).sort({ date: -1 }).limit(5)
      .populate('driver', 'name').lean(),
    FleetMaintenance.find({ vehicle: vehicle._id, company: req.companyId }).sort({ scheduledDate: -1 }).limit(5).lean()
  ]);

  res.json({ success: true, data: { vehicle, recentTrips, recentFuel, maintenanceHistory } });
});

exports.createVehicle = asyncHandler(async (req, res) => {
  const vehicleCode = await getNextCode(Vehicle, req.companyId, 'vehicleCode', 'VH');
  const vehicle = await Vehicle.create({
    ...req.body,
    vehicleCode,
    company: req.companyId,
    branch: req.branchId,
    createdBy: req.user._id
  });
  emitToCompany(req.companyId, 'fleet:vehicle:created', { vehicle });
  res.status(201).json({ success: true, data: vehicle, message: 'Vehicle added to fleet' });
});

exports.updateVehicle = asyncHandler(async (req, res, next) => {
  const vehicle = await Vehicle.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    { ...req.body, updatedAt: new Date() },
    { new: true, runValidators: true }
  );
  if (!vehicle) return next(new AppError('Vehicle not found', 404));
  res.json({ success: true, data: vehicle, message: 'Vehicle updated' });
});

exports.deleteVehicle = asyncHandler(async (req, res, next) => {
  const vehicle = await Vehicle.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    { isActive: false },
    { new: true }
  );
  if (!vehicle) return next(new AppError('Vehicle not found', 404));
  res.json({ success: true, message: 'Vehicle removed from fleet' });
});

exports.getFleetStats = asyncHandler(async (req, res) => {
  const companyId = req.companyId;

  const [statusCounts, vehicleTypes, monthlyFuel, monthlyTrips] = await Promise.all([
    Vehicle.aggregate([
      { $match: { company: mongoose.Types.ObjectId(companyId), isActive: true } },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    Vehicle.aggregate([
      { $match: { company: mongoose.Types.ObjectId(companyId), isActive: true } },
      { $group: { _id: '$vehicleType', count: { $sum: 1 } } }
    ]),
    FuelLog.aggregate([
      {
        $match: {
          company: mongoose.Types.ObjectId(companyId),
          date: { $gte: dayjs().startOf('month').toDate() }
        }
      },
      { $group: { _id: null, totalCost: { $sum: '$totalCost' }, totalLitres: { $sum: '$litresFilled' } } }
    ]),
    Trip.aggregate([
      {
        $match: {
          company: mongoose.Types.ObjectId(companyId),
          scheduledStart: { $gte: dayjs().startOf('month').toDate() }
        }
      },
      { $group: { _id: '$status', count: { $sum: 1 }, totalDistance: { $sum: '$distanceKm' } } }
    ])
  ]);

  res.json({
    success: true,
    data: {
      statusCounts: Object.fromEntries(statusCounts.map(s => [s._id, s.count])),
      vehicleTypes: Object.fromEntries(vehicleTypes.map(t => [t._id, t.count])),
      monthlyFuel: monthlyFuel[0] || { totalCost: 0, totalLitres: 0 },
      monthlyTrips
    }
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
//  FUEL LOGS
// ═══════════════════════════════════════════════════════════════════════════════

exports.getFuelLogs = asyncHandler(async (req, res) => {
  const { vehicleId, from, to, page = 1, limit = 20 } = req.query;
  const filter = { company: req.companyId };
  if (vehicleId) filter.vehicle = vehicleId;
  if (from || to) {
    filter.date = {};
    if (from) filter.date.$gte = new Date(from);
    if (to) filter.date.$lte = new Date(to);
  }

  const [logs, total] = await Promise.all([
    FuelLog.find(filter)
      .populate('vehicle', 'registrationNo make model vehicleCode')
      .populate('driver', 'name employeeId')
      .sort({ date: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .lean(),
    FuelLog.countDocuments(filter)
  ]);

  res.json({ success: true, data: { logs, total, page: parseInt(page), pages: Math.ceil(total / limit) } });
});

exports.createFuelLog = asyncHandler(async (req, res) => {
  const log = await FuelLog.create({
    ...req.body,
    company: req.companyId,
    createdBy: req.user._id
  });

  // Update vehicle odometer
  if (req.body.vehicle && req.body.odometerAfter) {
    await Vehicle.findByIdAndUpdate(req.body.vehicle, {
      $set: { currentOdometer: req.body.odometerAfter }
    });
  }

  const populated = await FuelLog.findById(log._id)
    .populate('vehicle', 'registrationNo make model')
    .populate('driver', 'name employeeId')
    .lean();

  res.status(201).json({ success: true, data: populated, message: 'Fuel log recorded' });
});

exports.updateFuelLog = asyncHandler(async (req, res, next) => {
  const log = await FuelLog.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    req.body,
    { new: true, runValidators: true }
  );
  if (!log) return next(new AppError('Fuel log not found', 404));
  res.json({ success: true, data: log, message: 'Fuel log updated' });
});

exports.deleteFuelLog = asyncHandler(async (req, res, next) => {
  const log = await FuelLog.findOneAndDelete({ _id: req.params.id, company: req.companyId });
  if (!log) return next(new AppError('Fuel log not found', 404));
  res.json({ success: true, message: 'Fuel log deleted' });
});

// ═══════════════════════════════════════════════════════════════════════════════
//  TRIPS
// ═══════════════════════════════════════════════════════════════════════════════

exports.getTrips = asyncHandler(async (req, res) => {
  const { vehicleId, driverId, status, from, to, page = 1, limit = 20 } = req.query;
  const filter = { company: req.companyId };
  if (vehicleId) filter.vehicle = vehicleId;
  if (driverId) filter.driver = driverId;
  if (status) filter.status = status;
  if (from || to) {
    filter.scheduledStart = {};
    if (from) filter.scheduledStart.$gte = new Date(from);
    if (to) filter.scheduledStart.$lte = new Date(to);
  }

  const [trips, total] = await Promise.all([
    Trip.find(filter)
      .populate('vehicle', 'registrationNo make model vehicleCode')
      .populate('driver', 'name employeeId phone')
      .sort({ scheduledStart: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .lean(),
    Trip.countDocuments(filter)
  ]);

  res.json({ success: true, data: { trips, total, page: parseInt(page), pages: Math.ceil(total / limit) } });
});

exports.createTrip = asyncHandler(async (req, res, next) => {
  // Check vehicle availability
  const vehicle = await Vehicle.findOne({ _id: req.body.vehicle, company: req.companyId });
  if (!vehicle) return next(new AppError('Vehicle not found', 404));
  if (vehicle.status === 'on_trip') return next(new AppError('Vehicle is already on a trip', 400));
  if (vehicle.status === 'maintenance') return next(new AppError('Vehicle is under maintenance', 400));

  const tripNo = await getNextCode(Trip, req.companyId, 'tripNo', 'TR');

  const trip = await Trip.create({
    ...req.body,
    tripNo,
    company: req.companyId,
    branch: req.branchId,
    createdBy: req.user._id
  });

  // Update vehicle status
  if (req.body.status === 'in_progress') {
    await Vehicle.findByIdAndUpdate(req.body.vehicle, { status: 'on_trip' });
  }

  emitToCompany(req.companyId, 'fleet:trip:created', { trip });
  res.status(201).json({ success: true, data: trip, message: 'Trip scheduled' });
});

exports.updateTrip = asyncHandler(async (req, res, next) => {
  const existingTrip = await Trip.findOne({ _id: req.params.id, company: req.companyId });
  if (!existingTrip) return next(new AppError('Trip not found', 404));

  const trip = await Trip.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true })
    .populate('vehicle', 'registrationNo make model')
    .populate('driver', 'name employeeId');

  // Handle status changes → vehicle status
  if (req.body.status === 'in_progress' && existingTrip.status !== 'in_progress') {
    await Vehicle.findByIdAndUpdate(trip.vehicle._id, { status: 'on_trip', actualStart: new Date() });
  } else if (['completed', 'cancelled'].includes(req.body.status)) {
    await Vehicle.findByIdAndUpdate(trip.vehicle._id, { status: 'available' });
    if (req.body.status === 'completed' && req.body.odometerEnd && req.body.odometerStart) {
      const distance = req.body.odometerEnd - req.body.odometerStart;
      await Vehicle.findByIdAndUpdate(trip.vehicle._id, {
        currentOdometer: req.body.odometerEnd,
        $inc: {}
      });
      await Trip.findByIdAndUpdate(req.params.id, { distanceKm: distance });
    }
  }

  emitToCompany(req.companyId, 'fleet:trip:updated', { tripId: trip._id, status: req.body.status });
  res.json({ success: true, data: trip, message: 'Trip updated' });
});

exports.deleteTrip = asyncHandler(async (req, res, next) => {
  const trip = await Trip.findOne({ _id: req.params.id, company: req.companyId });
  if (!trip) return next(new AppError('Trip not found', 404));
  if (trip.status === 'in_progress') return next(new AppError('Cannot delete an in-progress trip', 400));
  await trip.deleteOne();
  res.json({ success: true, message: 'Trip deleted' });
});

// ═══════════════════════════════════════════════════════════════════════════════
//  FLEET MAINTENANCE
// ═══════════════════════════════════════════════════════════════════════════════

exports.getMaintenanceRecords = asyncHandler(async (req, res) => {
  const { vehicleId, status, type, page = 1, limit = 20 } = req.query;
  const filter = { company: req.companyId };
  if (vehicleId) filter.vehicle = vehicleId;
  if (status) filter.status = status;
  if (type) filter.maintenanceType = type;

  const [records, total] = await Promise.all([
    FleetMaintenance.find(filter)
      .populate('vehicle', 'registrationNo make model vehicleCode')
      .sort({ scheduledDate: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .lean(),
    FleetMaintenance.countDocuments(filter)
  ]);

  res.json({ success: true, data: { records, total, page: parseInt(page), pages: Math.ceil(total / limit) } });
});

exports.createMaintenance = asyncHandler(async (req, res, next) => {
  const vehicle = await Vehicle.findOne({ _id: req.body.vehicle, company: req.companyId });
  if (!vehicle) return next(new AppError('Vehicle not found', 404));

  const maintenanceNo = await getNextCode(FleetMaintenance, req.companyId, 'maintenanceNo', 'FM');

  const record = await FleetMaintenance.create({
    ...req.body,
    maintenanceNo,
    company: req.companyId,
    createdBy: req.user._id
  });

  // If status is in_progress, set vehicle to maintenance
  if (req.body.status === 'in_progress' || req.body.status === 'scheduled') {
    if (req.body.status === 'in_progress') {
      await Vehicle.findByIdAndUpdate(req.body.vehicle, { status: 'maintenance' });
    }
    // Update next service date
    if (req.body.nextServiceDate) {
      await Vehicle.findByIdAndUpdate(req.body.vehicle, {
        nextServiceDate: req.body.nextServiceDate,
        lastServiceDate: new Date()
      });
    }
  }

  emitToCompany(req.companyId, 'fleet:maintenance:created', { record });
  res.status(201).json({ success: true, data: record, message: 'Maintenance record created' });
});

exports.updateMaintenance = asyncHandler(async (req, res, next) => {
  const record = await FleetMaintenance.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    req.body,
    { new: true, runValidators: true }
  ).populate('vehicle', 'registrationNo make model');

  if (!record) return next(new AppError('Maintenance record not found', 404));

  // If completed, set vehicle back to available
  if (req.body.status === 'completed') {
    await Vehicle.findByIdAndUpdate(record.vehicle._id, {
      status: 'available',
      lastServiceDate: new Date()
    });
  }

  res.json({ success: true, data: record, message: 'Maintenance record updated' });
});

exports.deleteMaintenance = asyncHandler(async (req, res, next) => {
  const record = await FleetMaintenance.findOneAndDelete({ _id: req.params.id, company: req.companyId });
  if (!record) return next(new AppError('Maintenance record not found', 404));
  res.json({ success: true, message: 'Maintenance record deleted' });
});


