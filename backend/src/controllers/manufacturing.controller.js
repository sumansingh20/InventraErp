'use strict';

const { BOM, WorkOrder, ProductionRun } = require('../models/Manufacturing');
const { Inventory, StockMovement } = require('../models/Inventory');
const Product = require('../models/Product');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const mongoose = require('mongoose');

const oid = (id) => new mongoose.Types.ObjectId(id);

// ─── BILL OF MATERIALS ──────────────────────────────────────────────────────────

exports.getBOMs = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { page = 1, limit = 20, search, productId } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const filter = { company: companyId };
  if (productId) filter.product = oid(productId);
  if (search) filter.$or = [{ 'product.name': { $regex: search, $options: 'i' } }];

  const [boms, total] = await Promise.all([
    BOM.find(filter)
      .populate('product', 'name sku unit')
      .populate('components.product', 'name sku unit costPrice')
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    BOM.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: boms,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
  });
});

exports.createBOM = asyncHandler(async (req, res) => {
  // Validate no circular reference
  const { product, components } = req.body;
  if (components?.some(c => c.product?.toString() === product?.toString())) {
    throw new AppError('A product cannot be its own component', 400);
  }

  const bom = await BOM.create({ ...req.body, company: req.companyId });
  await bom.populate('product', 'name sku');
  await bom.populate('components.product', 'name sku costPrice');

  res.status(201).json({ success: true, message: 'Bill of Materials created', data: bom });
});

exports.getBOM = asyncHandler(async (req, res) => {
  const bom = await BOM.findOne({ _id: req.params.id, company: req.companyId })
    .populate('product', 'name sku unit costPrice sellingPrice')
    .populate('components.product', 'name sku unit costPrice')
    .lean();
  if (!bom) throw new AppError('BOM not found', 404);

  // Calculate total material cost
  const totalMaterialCost = bom.components.reduce(
    (sum, c) => sum + (c.quantity * (c.product?.costPrice || 0)), 0
  );

  res.json({ success: true, data: { ...bom, totalMaterialCost } });
});

exports.updateBOM = asyncHandler(async (req, res) => {
  const bom = await BOM.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    req.body,
    { new: true, runValidators: true }
  );
  if (!bom) throw new AppError('BOM not found', 404);
  res.json({ success: true, message: 'BOM updated', data: bom });
});

exports.deleteBOM = asyncHandler(async (req, res) => {
  const hasWorkOrders = await WorkOrder.countDocuments({ bom: req.params.id, status: { $in: ['planned', 'in_progress'] } });
  if (hasWorkOrders) throw new AppError('Cannot delete BOM with active work orders', 400);
  await BOM.findOneAndDelete({ _id: req.params.id, company: req.companyId });
  res.json({ success: true, message: 'BOM deleted' });
});

exports.calculateBOMCost = asyncHandler(async (req, res) => {
  const { quantity = 1 } = req.query;
  const bom = await BOM.findOne({ _id: req.params.id, company: req.companyId })
    .populate('components.product', 'name sku costPrice')
    .lean();
  if (!bom) throw new AppError('BOM not found', 404);

  const materialCost = bom.components.reduce((sum, c) => {
    return sum + (c.quantity * parseInt(quantity) * (c.product?.costPrice || 0));
  }, 0);

  const overheadCost = bom.overheadCost || 0;
  const laborCost = bom.laborCost || 0;
  const totalCost = materialCost + overheadCost + laborCost;

  res.json({
    success: true,
    data: {
      quantity: parseInt(quantity),
      materialCost,
      laborCost,
      overheadCost,
      totalCost,
      costPerUnit: totalCost / parseInt(quantity),
      components: bom.components.map(c => ({
        product: c.product,
        requiredQty: c.quantity * parseInt(quantity),
        unitCost: c.product?.costPrice || 0,
        totalCost: c.quantity * parseInt(quantity) * (c.product?.costPrice || 0)
      }))
    }
  });
});

// ─── WORK ORDERS ────────────────────────────────────────────────────────────────

exports.getWorkOrders = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { page = 1, limit = 20, status, search, dateFrom, dateTo } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const filter = { company: companyId };
  if (status) filter.status = status;
  if (search) filter.orderNumber = { $regex: search, $options: 'i' };
  if (dateFrom || dateTo) {
    filter.scheduledStart = {};
    if (dateFrom) filter.scheduledStart.$gte = new Date(dateFrom);
    if (dateTo) filter.scheduledStart.$lte = new Date(dateTo);
  }

  const [workOrders, total] = await Promise.all([
    WorkOrder.find(filter)
      .populate('product', 'name sku')
      .populate('bom', 'version')
      .populate('assignedTo', 'name')
      .sort({ scheduledStart: 1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    WorkOrder.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: workOrders,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
  });
});

exports.createWorkOrder = asyncHandler(async (req, res) => {
  // Get BOM to validate materials
  const bom = await BOM.findOne({ product: req.body.product, company: req.companyId })
    .populate('components.product', 'name sku costPrice')
    .lean();
  if (!bom) throw new AppError('No BOM found for this product', 400);

  // Generate order number
  const count = await WorkOrder.countDocuments({ company: req.companyId });
  const orderNumber = `WO-${String(count + 1001).padStart(5, '0')}`;

  const workOrder = await WorkOrder.create({
    ...req.body,
    company: req.companyId,
    bom: bom._id,
    orderNumber,
    status: 'planned',
    materialCost: bom.components.reduce((s, c) => s + (c.quantity * req.body.quantity * (c.product?.costPrice || 0)), 0)
  });

  res.status(201).json({ success: true, message: 'Work Order created', data: workOrder });
});

exports.getWorkOrder = asyncHandler(async (req, res) => {
  const wo = await WorkOrder.findOne({ _id: req.params.id, company: req.companyId })
    .populate('product', 'name sku unit')
    .populate('bom')
    .populate('bom.components.product', 'name sku unit costPrice')
    .populate('assignedTo', 'name email')
    .populate('productionRuns')
    .lean();
  if (!wo) throw new AppError('Work order not found', 404);
  res.json({ success: true, data: wo });
});

exports.updateWorkOrderStatus = asyncHandler(async (req, res) => {
  const { status, notes } = req.body;
  const validTransitions = {
    planned: ['released', 'cancelled'],
    released: ['in_progress', 'on_hold', 'cancelled'],
    in_progress: ['completed', 'on_hold'],
    on_hold: ['in_progress', 'cancelled'],
    completed: [],
    cancelled: []
  };

  const wo = await WorkOrder.findOne({ _id: req.params.id, company: req.companyId });
  if (!wo) throw new AppError('Work order not found', 404);

  if (!validTransitions[wo.status]?.includes(status)) {
    throw new AppError(`Cannot transition from ${wo.status} to ${status}`, 400);
  }

  wo.status = status;
  wo.notes = notes || wo.notes;
  if (status === 'in_progress' && !wo.actualStart) wo.actualStart = new Date();
  if (status === 'completed') wo.actualEnd = new Date();
  await wo.save();

  res.json({ success: true, message: `Work order ${status}`, data: wo });
});

exports.recordProduction = asyncHandler(async (req, res) => {
  const { quantityProduced, wasteQuantity, notes, laborHours } = req.body;

  const wo = await WorkOrder.findOne({ _id: req.params.id, company: req.companyId });
  if (!wo) throw new AppError('Work order not found', 404);
  if (wo.status !== 'in_progress') throw new AppError('Work order must be in_progress to record production', 400);

  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    // Deduct components from inventory
    const bom = await BOM.findById(wo.bom).populate('components.product').lean();
    for (const comp of bom?.components || []) {
      const needed = comp.quantity * quantityProduced;
      const inv = await Inventory.findOne({ company: req.companyId, product: comp.product._id }).session(session);
      if (!inv || inv.quantity < needed) {
        throw new AppError(`Insufficient stock for component: ${comp.product.name}`, 400);
      }
      inv.quantity -= needed;
      await inv.save({ session });
    }

    // Add finished goods to inventory
    await Inventory.findOneAndUpdate(
      { company: req.companyId, product: wo.product, warehouse: wo.warehouse || req.body.warehouse },
      { $inc: { quantity: quantityProduced } },
      { upsert: true, session }
    );

    // Record production run
    const run = await ProductionRun.create([{
      workOrder: wo._id,
      company: req.companyId,
      quantityProduced,
      wasteQuantity: wasteQuantity || 0,
      laborHours: laborHours || 0,
      notes,
      recordedBy: req.user._id,
      date: new Date()
    }], { session });

    wo.quantityProduced = (wo.quantityProduced || 0) + quantityProduced;
    await wo.save({ session });

    await session.commitTransaction();
    res.json({ success: true, message: `${quantityProduced} units recorded`, data: run[0] });
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
});

// ─── MANUFACTURING ANALYTICS ─────────────────────────────────────────────────────

exports.getManufacturingStats = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);

  const [workOrderStats, productionEfficiency, materialUsage] = await Promise.all([
    WorkOrder.aggregate([
      { $match: { company: companyId } },
      { $group: { _id: '$status', count: { $sum: 1 }, totalQty: { $sum: '$quantity' } } }
    ]),
    ProductionRun.aggregate([
      { $match: { company: companyId, date: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } },
      { $group: { _id: null, totalProduced: { $sum: '$quantityProduced' }, totalWaste: { $sum: '$wasteQuantity' }, totalLaborHours: { $sum: '$laborHours' } } }
    ]),
    WorkOrder.aggregate([
      { $match: { company: companyId, status: 'completed' } },
      { $group: { _id: null, avgLeadTime: { $avg: { $subtract: ['$actualEnd', '$actualStart'] } } } }
    ])
  ]);

  const eff = productionEfficiency[0] || { totalProduced: 0, totalWaste: 0, totalLaborHours: 0 };
  const yieldRate = eff.totalProduced > 0
    ? ((eff.totalProduced / (eff.totalProduced + eff.totalWaste)) * 100).toFixed(2)
    : 100;

  res.json({
    success: true,
    data: {
      workOrderStats,
      efficiency: {
        ...eff,
        yieldRate: parseFloat(yieldRate),
        avgLeadTimeDays: materialUsage[0]?.avgLeadTime
          ? Math.round(materialUsage[0].avgLeadTime / (1000 * 60 * 60 * 24))
          : null
      }
    }
  });
});
