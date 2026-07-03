'use strict';

const Asset = require('../models/Asset');

exports.getAssets = async (req, res) => {
  try {
    const { assetType, status, assignedTo, search, page = 1, limit = 50 } = req.query;
    const filter = { company: req.user.company, isActive: true };
    if (assetType) filter.assetType = assetType;
    if (status) filter.status = status;
    if (assignedTo) filter.assignedTo = assignedTo;
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { assetCode: { $regex: search, $options: 'i' } },
        { serialNumber: { $regex: search, $options: 'i' } }
      ];
    }

    const [assets, total] = await Promise.all([
      Asset.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(parseInt(limit))
        .populate('assignedTo', 'name employeeId'),
      Asset.countDocuments(filter)
    ]);

    res.json({ success: true, data: { assets, total, page: parseInt(page) } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.createAsset = async (req, res) => {
  try {
    const data = { ...req.body, company: req.user.company, createdBy: req.user._id };
    if (!data.currentBookValue && data.purchasePrice) {
      data.currentBookValue = data.purchasePrice;
    }
    const asset = await Asset.create(data);
    res.status(201).json({ success: true, data: asset, message: 'Asset created successfully' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

exports.getAssetById = async (req, res) => {
  try {
    const asset = await Asset.findOne({ _id: req.params.id, company: req.user.company })
      .populate('assignedTo', 'name employeeId designation');
    if (!asset) return res.status(404).json({ success: false, message: 'Asset not found' });
    res.json({ success: true, data: asset });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.updateAsset = async (req, res) => {
  try {
    const asset = await Asset.findOneAndUpdate(
      { _id: req.params.id, company: req.user.company },
      req.body,
      { new: true }
    ).populate('assignedTo', 'name employeeId');
    if (!asset) return res.status(404).json({ success: false, message: 'Asset not found' });
    res.json({ success: true, data: asset, message: 'Asset updated successfully' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

exports.assignAsset = async (req, res) => {
  try {
    const { employeeId } = req.body;
    const asset = await Asset.findOneAndUpdate(
      { _id: req.params.id, company: req.user.company },
      { assignedTo: employeeId || null, assignedAt: employeeId ? new Date() : null, status: employeeId ? 'assigned' : 'available' },
      { new: true }
    ).populate('assignedTo', 'name employeeId');
    if (!asset) return res.status(404).json({ success: false, message: 'Asset not found' });
    res.json({ success: true, data: asset, message: employeeId ? 'Asset assigned successfully' : 'Asset unassigned' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

exports.addMaintenance = async (req, res) => {
  try {
    const asset = await Asset.findOneAndUpdate(
      { _id: req.params.id, company: req.user.company },
      { $push: { maintenanceHistory: req.body }, status: req.body.status === 'scheduled' ? 'under_maintenance' : 'available' },
      { new: true }
    );
    if (!asset) return res.status(404).json({ success: false, message: 'Asset not found' });
    res.json({ success: true, data: asset, message: 'Maintenance logged' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

exports.calculateDepreciation = async (req, res) => {
  try {
    const assets = await Asset.find({ company: req.user.company, isActive: true, status: { $ne: 'retired' } });
    let totalDepreciation = 0;
    const updatedAssets = [];

    for (const asset of assets) {
      if (!asset.purchasePrice || asset.depreciationMethod === 'none' || !asset.usefulLifeYears) continue;
      
      const yearsElapsed = (new Date() - new Date(asset.purchaseDate || asset.createdAt)) / (1000 * 60 * 60 * 24 * 365.25);
      if (yearsElapsed <= 0) continue;

      let bookVal = asset.purchasePrice;
      const resVal = asset.residualValue || 0;

      if (asset.depreciationMethod === 'straight_line') {
        const annualDep = (asset.purchasePrice - resVal) / asset.usefulLifeYears;
        const totalDep = Math.min(asset.purchasePrice - resVal, annualDep * yearsElapsed);
        bookVal = Math.max(resVal, asset.purchasePrice - totalDep);
      } else if (asset.depreciationMethod === 'declining_balance') {
        const rate = 2 / asset.usefulLifeYears; // Double declining
        bookVal = Math.max(resVal, asset.purchasePrice * Math.pow(1 - rate, yearsElapsed));
      }

      const diff = (asset.currentBookValue || asset.purchasePrice) - bookVal;
      if (diff > 0) {
        totalDepreciation += diff;
        asset.currentBookValue = Math.round(bookVal * 100) / 100;
        await asset.save();
        updatedAssets.push({ assetCode: asset.assetCode, name: asset.name, bookValue: asset.currentBookValue, depExpense: Math.round(diff * 100) / 100 });
      }
    }

    res.json({ success: true, data: { totalDepreciation: Math.round(totalDepreciation * 100) / 100, updatedAssets }, message: `Depreciation calculated and updated for ${updatedAssets.length} assets` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
