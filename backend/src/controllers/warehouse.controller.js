'use strict';

const Warehouse = require('../models/Warehouse');
const WarehouseZone = require('../models/WarehouseZone');
const WarehouseRack = require('../models/WarehouseRack');
const WarehouseShelf = require('../models/WarehouseShelf');
const WarehouseBin = require('../models/WarehouseBin');
const { Inventory, StockMovement } = require('../models/Inventory');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const mongoose = require('mongoose');
const { set: redisSet, get: redisGet, flush } = require('../config/redis');

const oid = (id) => new mongoose.Types.ObjectId(id);

// ─── WAREHOUSES ─────────────────────────────────────────────────────────────────

exports.getWarehouses = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const warehouses = await Warehouse.find({ company: companyId })
    .populate('manager', 'name email')
    .lean();

  // Enrich with stock stats
  const enriched = await Promise.all(warehouses.map(async (wh) => {
    const [stockCount, locationCount] = await Promise.all([
      Inventory.countDocuments({ company: companyId, warehouse: wh._id, quantity: { $gt: 0 } }),
      WarehouseBin.countDocuments({ company: companyId, warehouse: wh._id })
    ]);
    return { ...wh, stockCount, locationCount };
  }));

  res.json({ success: true, data: enriched });
});

exports.createWarehouse = asyncHandler(async (req, res) => {
  const warehouse = await Warehouse.create({ ...req.body, company: req.companyId });
  res.status(201).json({ success: true, message: 'Warehouse created', data: warehouse });
});

exports.getWarehouse = asyncHandler(async (req, res) => {
  const warehouse = await Warehouse.findOne({ _id: req.params.id, company: req.companyId })
    .populate('manager', 'name email phone')
    .lean();
  if (!warehouse) throw new AppError('Warehouse not found', 404);

  const [zones, totalItems, lowStockItems] = await Promise.all([
    WarehouseZone.find({ warehouse: warehouse._id }).lean(),
    Inventory.countDocuments({ warehouse: warehouse._id }),
    Inventory.countDocuments({ warehouse: warehouse._id, $expr: { $lte: ['$quantity', '$reorderPoint'] } })
  ]);

  res.json({ success: true, data: { ...warehouse, zones, totalItems, lowStockItems } });
});

exports.updateWarehouse = asyncHandler(async (req, res) => {
  const warehouse = await Warehouse.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    req.body,
    { new: true, runValidators: true }
  );
  if (!warehouse) throw new AppError('Warehouse not found', 404);
  res.json({ success: true, message: 'Warehouse updated', data: warehouse });
});

// ─── ZONES ──────────────────────────────────────────────────────────────────────

exports.getZones = asyncHandler(async (req, res) => {
  const { warehouseId } = req.params;
  const zones = await WarehouseZone.find({ warehouse: oid(warehouseId) }).lean();
  const enriched = await Promise.all(zones.map(async (z) => {
    const [racks, bins] = await Promise.all([
      WarehouseRack.countDocuments({ zone: z._id }),
      WarehouseBin.countDocuments({ zone: z._id })
    ]);
    return { ...z, rackCount: racks, binCount: bins };
  }));
  res.json({ success: true, data: enriched });
});

exports.createZone = asyncHandler(async (req, res) => {
  const { warehouseId } = req.params;
  const zone = await WarehouseZone.create({
    ...req.body,
    warehouse: warehouseId,
    company: req.companyId
  });
  res.status(201).json({ success: true, message: 'Zone created', data: zone });
});

exports.updateZone = asyncHandler(async (req, res) => {
  const zone = await WarehouseZone.findOneAndUpdate(
    { _id: req.params.id, company: req.companyId },
    req.body,
    { new: true }
  );
  if (!zone) throw new AppError('Zone not found', 404);
  res.json({ success: true, message: 'Zone updated', data: zone });
});

exports.deleteZone = asyncHandler(async (req, res) => {
  const hasRacks = await WarehouseRack.countDocuments({ zone: req.params.id });
  if (hasRacks) throw new AppError('Cannot delete zone with existing racks', 400);
  await WarehouseZone.findOneAndDelete({ _id: req.params.id, company: req.companyId });
  res.json({ success: true, message: 'Zone deleted' });
});

// ─── BINS / LOCATIONS ───────────────────────────────────────────────────────────

exports.getBins = asyncHandler(async (req, res) => {
  const { warehouseId } = req.params;
  const { zone, rack, shelf, occupied, page = 1, limit = 50 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const filter = { warehouse: oid(warehouseId), company: oid(req.companyId) };
  if (zone) filter.zone = oid(zone);
  if (rack) filter.rack = oid(rack);
  if (shelf) filter.shelf = oid(shelf);
  if (occupied !== undefined) filter.isOccupied = occupied === 'true';

  const [bins, total] = await Promise.all([
    WarehouseBin.find(filter)
      .populate('zone', 'code name')
      .populate('rack', 'code')
      .populate('shelf', 'code')
      .sort({ binCode: 1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    WarehouseBin.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: bins,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
  });
});

exports.createBin = asyncHandler(async (req, res) => {
  const { warehouseId } = req.params;
  const bin = await WarehouseBin.create({ ...req.body, warehouse: warehouseId, company: req.companyId });
  res.status(201).json({ success: true, message: 'Bin/location created', data: bin });
});

// ─── STOCK TRANSFERS ────────────────────────────────────────────────────────────

exports.getTransfers = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { page = 1, limit = 20, status, fromWarehouse, toWarehouse } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const filter = {
    company: companyId,
    movementType: 'transfer'
  };
  if (status) filter.status = status;
  if (fromWarehouse) filter.fromWarehouse = oid(fromWarehouse);
  if (toWarehouse) filter.toWarehouse = oid(toWarehouse);

  const [transfers, total] = await Promise.all([
    StockMovement.find(filter)
      .populate('fromWarehouse', 'name')
      .populate('toWarehouse', 'name')
      .populate('product', 'name sku')
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    StockMovement.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: transfers,
    pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
  });
});

exports.createTransfer = asyncHandler(async (req, res) => {
  const { fromWarehouseId, toWarehouseId, items, notes } = req.body;
  if (!items?.length) throw new AppError('No items specified for transfer', 400);

  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const transfers = [];
    for (const item of items) {
      // Check source inventory
      const sourceInv = await Inventory.findOne({
        company: req.companyId,
        product: item.product,
        warehouse: fromWarehouseId,
      }).session(session);

      if (!sourceInv || sourceInv.quantity < item.quantity) {
        throw new AppError(`Insufficient stock for product ${item.product} in source warehouse`, 400);
      }

      // Deduct from source
      sourceInv.quantity -= item.quantity;
      await sourceInv.save({ session });

      // Add to destination
      await Inventory.findOneAndUpdate(
        { company: req.companyId, product: item.product, warehouse: toWarehouseId },
        { $inc: { quantity: item.quantity } },
        { upsert: true, session }
      );

      // Create movement record
      const movement = await StockMovement.create([{
        company: req.companyId,
        product: item.product,
        movementType: 'transfer',
        fromWarehouse: fromWarehouseId,
        toWarehouse: toWarehouseId,
        quantity: item.quantity,
        unit: item.unit,
        notes,
        createdBy: req.user._id,
        status: 'completed'
      }], { session });

      transfers.push(movement[0]);
    }

    await session.commitTransaction();
    await flush(`inv:stock:*`);

    res.status(201).json({ success: true, message: `Transfer completed for ${transfers.length} items`, data: transfers });
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
});

// ─── STOCK COUNTING ─────────────────────────────────────────────────────────────

exports.initiateStockCount = asyncHandler(async (req, res) => {
  const { warehouseId, zone, countType = 'full' } = req.body;

  const filter = { company: req.companyId, warehouse: oid(warehouseId) };
  if (zone) filter.zone = oid(zone);

  const inventory = await Inventory.find(filter)
    .populate('product', 'name sku barcode unit')
    .lean();

  const countSheet = inventory.map(item => ({
    product: item.product,
    warehouse: item.warehouse,
    bin: item.bin,
    systemQuantity: item.quantity,
    countedQuantity: null,
    variance: null
  }));

  res.json({
    success: true,
    message: `Stock count sheet prepared for ${countSheet.length} items`,
    data: { warehouseId, countType, zone, items: countSheet, initiatedAt: new Date(), initiatedBy: req.user._id }
  });
});

exports.submitStockCount = asyncHandler(async (req, res) => {
  const { warehouseId, items, notes } = req.body;
  // items: [{ product, countedQuantity, bin }]
  if (!items?.length) throw new AppError('No count data provided', 400);

  const adjustments = [];
  for (const item of items) {
    const inv = await Inventory.findOne({ company: req.companyId, product: item.product, warehouse: warehouseId });
    if (!inv) continue;

    const variance = item.countedQuantity - inv.quantity;
    if (variance !== 0) {
      inv.quantity = item.countedQuantity;
      await inv.save();

      // Record adjustment movement
      const movement = await StockMovement.create({
        company: req.companyId,
        product: item.product,
        warehouse: warehouseId,
        movementType: 'adjustment',
        quantity: Math.abs(variance),
        direction: variance > 0 ? 'in' : 'out',
        reason: 'stock_count',
        notes,
        createdBy: req.user._id
      });
      adjustments.push({ product: item.product, variance, movement: movement._id });
    }
  }

  await flush(`inv:stock:*`);
  res.json({ success: true, message: `Stock count applied. ${adjustments.length} variances adjusted`, data: adjustments });
});

// ─── WAREHOUSE ANALYTICS ─────────────────────────────────────────────────────────

exports.getWarehouseAnalytics = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { warehouseId } = req.params;
  const whFilter = warehouseId ? { warehouse: oid(warehouseId) } : {};

  const [stockValue, movementSummary, topProducts, utilizationRate] = await Promise.all([
    // Total stock value
    Inventory.aggregate([
      { $match: { company: companyId, ...whFilter } },
      { $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'productData' } },
      { $unwind: '$productData' },
      { $group: { _id: null, totalValue: { $sum: { $multiply: ['$quantity', '$productData.costPrice'] } }, totalItems: { $sum: 1 }, totalQty: { $sum: '$quantity' } } }
    ]),
    // Movement summary last 30 days
    StockMovement.aggregate([
      { $match: { company: companyId, ...whFilter, createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } },
      { $group: { _id: '$movementType', count: { $sum: 1 }, totalQty: { $sum: '$quantity' } } }
    ]),
    // Top moving products
    StockMovement.aggregate([
      { $match: { company: companyId, ...whFilter, createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } },
      { $group: { _id: '$product', movements: { $sum: 1 }, totalQty: { $sum: '$quantity' } } },
      { $sort: { movements: -1 } },
      { $limit: 10 },
      { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
      { $unwind: '$product' }
    ]),
    // Bin utilization
    warehouseId ? WarehouseBin.aggregate([
      { $match: { warehouse: oid(warehouseId) } },
      { $group: { _id: null, total: { $sum: 1 }, occupied: { $sum: { $cond: ['$isOccupied', 1, 0] } } } }
    ]) : Promise.resolve([])
  ]);

  res.json({
    success: true,
    data: {
      stockValue: stockValue[0] || { totalValue: 0, totalItems: 0, totalQty: 0 },
      movementSummary,
      topProducts,
      utilization: utilizationRate[0] || null
    }
  });
});
