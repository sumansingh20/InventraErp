'use strict';

const mongoose = require('mongoose');
const { Schema } = mongoose;

// ─── Vehicle Schema ────────────────────────────────────────────────────────────
const vehicleSchema = new Schema({
  company: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  branch:  { type: Schema.Types.ObjectId, ref: 'Branch' },

  vehicleCode:        { type: String },
  registrationNo:     { type: String },
  registrationNumber: { type: String },
  make:               { type: String },
  model:              { type: String },
  year:               { type: Number },
  color:              String,
  vin:                String,

  vehicleType: {
    type: String,
    enum: ['car', 'van', 'truck', 'motorcycle', 'bus', 'pickup', 'forklift', 'tempo', 'bike', 'auto', 'three_wheeler', 'other'],
    default: 'van'
  },
  fuelType: {
    type: String,
    enum: ['petrol', 'diesel', 'cng', 'electric', 'hybrid', 'lpg'],
    default: 'diesel'
  },

  // Capacity
  seatingCapacity:  { type: Number, default: 5 },
  loadCapacityKg:   { type: Number, default: 0 },
  fuelTankLitres:   { type: Number, default: 50 },

  // Insurance
  insurancePolicyNo:     String,
  insuranceCompany:      String,
  insuranceExpiry:       Date,
  insurancePremium:      { type: Number, default: 0 },

  // Compliance
  rcExpiry:              Date,
  fitnessExpiry:         Date,
  pollutionExpiry:       Date,
  permitExpiry:          Date,

  // Ownership
  ownershipType:   { type: String, enum: ['owned', 'leased', 'rented'], default: 'owned' },
  purchaseDate:    Date,
  purchasePrice:   { type: Number, default: 0 },
  currentValue:    { type: Number, default: 0 },

  // Tracking
  currentOdometer:   { type: Number, default: 0 },
  lastServiceDate:   Date,
  nextServiceDue:    { type: Number },  // odometer reading
  nextServiceDate:   Date,

  // Assignment
  defaultDriver: { type: Schema.Types.ObjectId, ref: 'Employee' },
  primaryDriver: { type: Schema.Types.ObjectId, ref: 'Employee' },

  capacity: { type: Number, default: 0 },
  capacityUnit: { type: String, default: 'kg' },
  insuranceNumber: String,
  gpsDeviceId: String,
  lastLocation: { lat: Number, lng: Number, address: String },
  lastLocationAt: Date,
  nextServiceOdometer: Number,
  fuelLogs: [{
    date: Date,
    quantity: Number,
    costPerUnit: Number,
    totalCost: Number,
    odometer: Number,
    filledBy: { type: Schema.Types.ObjectId, ref: 'Employee' }
  }],

  status: {
    type: String,
    enum: ['available', 'on_trip', 'in_use', 'maintenance', 'under_maintenance', 'retired', 'out_of_service'],
    default: 'available'
  },

  notes: String,
  documents: [{ name: String, url: String, type: String }],
  isActive: { type: Boolean, default: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

vehicleSchema.pre('validate', function(next) {
  if (this.registrationNumber && !this.registrationNo) this.registrationNo = this.registrationNumber;
  if (this.registrationNo && !this.registrationNumber) this.registrationNumber = this.registrationNo;
  if (!this.registrationNo && !this.registrationNumber) {
    return next(new Error('Vehicle registration number is required'));
  }
  if (!this.vehicleCode) {
    this.vehicleCode = 'VEH-' + Math.floor(1000 + Math.random() * 9000);
  }
  if (!this.make) this.make = 'Unknown';
  if (!this.model) this.model = 'Unknown';
  if (this.primaryDriver && !this.defaultDriver) this.defaultDriver = this.primaryDriver;
  if (this.defaultDriver && !this.primaryDriver) this.primaryDriver = this.defaultDriver;
  next();
});

vehicleSchema.index({ company: 1, vehicleCode: 1 }, { unique: true, sparse: true });
vehicleSchema.index({ company: 1, status: 1 });
vehicleSchema.index({ company: 1, registrationNo: 1 });
vehicleSchema.index({ company: 1, registrationNumber: 1 });

// ─── Fuel Log Schema ──────────────────────────────────────────────────────────
const fuelLogSchema = new Schema({
  company:  { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  vehicle:  { type: Schema.Types.ObjectId, ref: 'Vehicle', required: true },
  driver:   { type: Schema.Types.ObjectId, ref: 'Employee' },

  date:             { type: Date, required: true, default: Date.now },
  odometerBefore:   { type: Number, required: true },
  odometerAfter:    { type: Number, required: true },
  litresFilled:     { type: Number, required: true },
  pricePerLitre:    { type: Number, required: true },
  totalCost:        { type: Number },
  fuelStation:      String,
  billNo:           String,
  fuelType:         { type: String, enum: ['petrol', 'diesel', 'cng', 'electric', 'hybrid', 'lpg'] },
  mileage:          { type: Number }, // km/litre - auto calculated
  notes:            String,
  receiptUrl:       String,
  createdBy:        { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

fuelLogSchema.pre('save', function(next) {
  if (this.litresFilled && this.pricePerLitre) {
    this.totalCost = parseFloat((this.litresFilled * this.pricePerLitre).toFixed(2));
  }
  const dist = this.odometerAfter - this.odometerBefore;
  if (dist > 0 && this.litresFilled > 0) {
    this.mileage = parseFloat((dist / this.litresFilled).toFixed(2));
  }
  next();
});

fuelLogSchema.index({ company: 1, vehicle: 1, date: -1 });

// ─── Trip Schema ───────────────────────────────────────────────────────────────
const tripSchema = new Schema({
  company:  { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  branch:   { type: Schema.Types.ObjectId, ref: 'Branch' },
  vehicle:  { type: Schema.Types.ObjectId, ref: 'Vehicle', required: true },
  driver:   { type: Schema.Types.ObjectId, ref: 'Employee' },

  tripNo:        { type: String, required: true },
  purpose:       String,
  tripType:      { type: String, enum: ['delivery', 'pickup', 'customer_visit', 'official', 'other'], default: 'official' },

  // Related entity
  relatedTo:     String, // 'delivery', 'sales_order', 'purchase_order', etc.
  relatedId:     { type: Schema.Types.ObjectId },

  from:          { type: String, required: true },
  to:            { type: String, required: true },
  waypoints:     [String],

  scheduledStart: { type: Date, required: true },
  scheduledEnd:   Date,
  actualStart:    Date,
  actualEnd:      Date,

  odometerStart:  { type: Number },
  odometerEnd:    { type: Number },
  distanceKm:     { type: Number },

  estimatedFuel:  { type: Number },
  actualFuelCost: { type: Number, default: 0 },
  tollCharges:    { type: Number, default: 0 },
  otherExpenses:  { type: Number, default: 0 },
  totalCost:      { type: Number, default: 0 },

  status: {
    type: String,
    enum: ['scheduled', 'in_progress', 'completed', 'cancelled'],
    default: 'scheduled'
  },

  notes:          String,
  attachments:    [{ name: String, url: String }],
  createdBy:      { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

tripSchema.index({ company: 1, tripNo: 1 }, { unique: true, sparse: true });
tripSchema.index({ company: 1, vehicle: 1, scheduledStart: -1 });
tripSchema.index({ company: 1, driver: 1, scheduledStart: -1 });

// ─── Fleet Maintenance Schema ─────────────────────────────────────────────────
const fleetMaintenanceSchema = new Schema({
  company:  { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  vehicle:  { type: Schema.Types.ObjectId, ref: 'Vehicle', required: true },

  maintenanceNo:    { type: String, required: true },
  maintenanceType:  {
    type: String,
    enum: ['scheduled', 'breakdown', 'accident', 'tyre', 'battery', 'oil_change', 'other'],
    default: 'scheduled'
  },
  description:      { type: String, required: true },

  scheduledDate:    Date,
  startDate:        Date,
  completedDate:    Date,

  odometerReading:  { type: Number },
  workshop:         String,
  workshopContact:  String,

  parts: [{
    name: String, partNo: String, quantity: Number,
    unitCost: Number, totalCost: Number
  }],

  laborCost:       { type: Number, default: 0 },
  partsCost:       { type: Number, default: 0 },
  otherCost:       { type: Number, default: 0 },
  totalCost:       { type: Number, default: 0 },

  invoiceNo:       String,
  billUrl:         String,

  status: {
    type: String,
    enum: ['scheduled', 'in_progress', 'completed', 'cancelled'],
    default: 'scheduled'
  },

  notes: String,
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

fleetMaintenanceSchema.pre('save', function(next) {
  this.totalCost = (this.laborCost || 0) + (this.partsCost || 0) + (this.otherCost || 0);
  next();
});

fleetMaintenanceSchema.index({ company: 1, vehicle: 1, scheduledDate: -1 });

// ─── Models ───────────────────────────────────────────────────────────────────
const Vehicle          = mongoose.models.Vehicle || mongoose.model('Vehicle', vehicleSchema);
const FuelLog          = mongoose.models.FuelLog || mongoose.model('FuelLog', fuelLogSchema);
const Trip             = mongoose.models.Trip || mongoose.model('Trip', tripSchema);
const FleetMaintenance = mongoose.models.FleetMaintenance || mongoose.model('FleetMaintenance', fleetMaintenanceSchema);

module.exports = { Vehicle, FuelLog, Trip, FleetMaintenance };
