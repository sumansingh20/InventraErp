'use strict';

const mongoose = require('mongoose');
const Invoice = require('../models/Invoice');
const { PurchaseOrder } = require('../models/PurchaseOrder');
const { Inventory, StockMovement } = require('../models/Inventory');
const Customer = require('../models/Customer');
const Supplier = require('../models/Supplier');
const { Employee } = require('../models/Employee');
const Product = require('../models/Product');
const { AppError, asyncHandler } = require('../middleware/errorHandler');
const { set: redisSet, get: redisGet } = require('../config/redis');
const dayjs = require('dayjs');

const oid = (id) => new mongoose.Types.ObjectId(id);

// ─── SALES REPORT ─────────────────────────────────────────────────────────────────

exports.getSalesReport = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const {
    dateFrom = dayjs().startOf('month').toISOString(),
    dateTo = dayjs().endOf('month').toISOString(),
    groupBy = 'day',
    customerId,
    productId,
    branchId,
    format = 'json'
  } = req.query;

  const matchFilter = {
    company: companyId,
    invoiceType: { $in: ['sale', 'pos'] },
    status: { $ne: 'cancelled' },
    invoiceDate: { $gte: new Date(dateFrom), $lte: new Date(dateTo) }
  };
  if (customerId) matchFilter.customer = oid(customerId);
  if (branchId) matchFilter.branch = oid(branchId);

  const dateGroup = {
    day: { year: { $year: '$invoiceDate' }, month: { $month: '$invoiceDate' }, day: { $dayOfMonth: '$invoiceDate' } },
    week: { year: { $year: '$invoiceDate' }, week: { $week: '$invoiceDate' } },
    month: { year: { $year: '$invoiceDate' }, month: { $month: '$invoiceDate' } }
  }[groupBy] || { year: { $year: '$invoiceDate' }, month: { $month: '$invoiceDate' }, day: { $dayOfMonth: '$invoiceDate' } };

  const [salesTrend, customerBreakdown, productBreakdown, summary] = await Promise.all([
    Invoice.aggregate([
      { $match: matchFilter },
      { $group: { _id: dateGroup, revenue: { $sum: '$grandTotal' }, invoices: { $sum: 1 }, tax: { $sum: '$totalTax' }, discount: { $sum: '$totalDiscount' } } },
      { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1 } }
    ]),
    Invoice.aggregate([
      { $match: matchFilter },
      { $group: { _id: '$customer', revenue: { $sum: '$grandTotal' }, orders: { $sum: 1 } } },
      { $sort: { revenue: -1 } },
      { $limit: 10 },
      { $lookup: { from: 'customers', localField: '_id', foreignField: '_id', as: 'customerData' } },
      { $unwind: { path: '$customerData', preserveNullAndEmptyArrays: true } }
    ]),
    Invoice.aggregate([
      { $match: matchFilter },
      { $unwind: '$items' },
      { $group: { _id: '$items.product', qty: { $sum: '$items.quantity' }, revenue: { $sum: '$items.total' }, orders: { $sum: 1 } } },
      { $sort: { revenue: -1 } },
      { $limit: 15 },
      { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
      { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } }
    ]),
    Invoice.aggregate([
      { $match: matchFilter },
      { $group: { _id: null, totalRevenue: { $sum: '$grandTotal' }, totalTax: { $sum: '$totalTax' }, totalDiscount: { $sum: '$totalDiscount' }, invoiceCount: { $sum: 1 }, avgOrderValue: { $avg: '$grandTotal' } } }
    ])
  ]);

  const data = {
    summary: summary[0] || { totalRevenue: 0, totalTax: 0, totalDiscount: 0, invoiceCount: 0, avgOrderValue: 0 },
    salesTrend,
    customerBreakdown,
    productBreakdown,
    dateRange: { from: dateFrom, to: dateTo },
    groupBy
  };

  res.json({ success: true, data });
});

// ─── INVENTORY REPORT ─────────────────────────────────────────────────────────────

exports.getInventoryReport = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { warehouseId, categoryId, stockStatus, dateFrom, dateTo } = req.query;

  const invFilter = { company: companyId };
  if (warehouseId) invFilter.warehouse = oid(warehouseId);

  const [stockSummary, lowStockItems, deadStock, stockValue, movementSummary, categoryBreakdown] = await Promise.all([
    // Stock summary
    Inventory.aggregate([
      { $match: invFilter },
      { $group: { _id: null, totalSKUs: { $sum: 1 }, totalQty: { $sum: '$quantity' }, avgQty: { $avg: '$quantity' } } }
    ]),
    // Low stock
    Inventory.find({ ...invFilter, $expr: { $lte: ['$quantity', '$reorderPoint'] } })
      .populate('product', 'name sku barcode category unit costPrice sellingPrice')
      .lean(),
    // Dead stock (no movement in 90 days)
    Inventory.aggregate([
      { $match: invFilter },
      { $lookup: {
        from: 'stockmovements',
        let: { prod: '$product', wh: '$warehouse' },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ['$product', '$$prod'] }, { $gte: ['$createdAt', new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)] }] } } }
        ],
        as: 'recentMovements'
      }},
      { $match: { recentMovements: { $size: 0 }, quantity: { $gt: 0 } } },
      { $limit: 50 },
      { $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'product' } },
      { $unwind: '$product' }
    ]),
    // Total stock value
    Inventory.aggregate([
      { $match: invFilter },
      { $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'product' } },
      { $unwind: '$product' },
      { $group: {
        _id: null,
        costValue: { $sum: { $multiply: ['$quantity', '$product.costPrice'] } },
        retailValue: { $sum: { $multiply: ['$quantity', '$product.sellingPrice'] } }
      }}
    ]),
    // Movement summary
    StockMovement.aggregate([
      { $match: { company: companyId, createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } },
      { $group: { _id: '$movementType', count: { $sum: 1 }, totalQty: { $sum: '$quantity' } } }
    ]),
    // Category breakdown
    Inventory.aggregate([
      { $match: invFilter },
      { $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'product' } },
      { $unwind: '$product' },
      { $lookup: { from: 'categories', localField: 'product.category', foreignField: '_id', as: 'category' } },
      { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
      { $group: { _id: '$category.name', itemCount: { $sum: 1 }, totalQty: { $sum: '$quantity' }, value: { $sum: { $multiply: ['$quantity', '$product.costPrice'] } } } },
      { $sort: { value: -1 } }
    ])
  ]);

  res.json({
    success: true,
    data: {
      summary: stockSummary[0] || {},
      stockValue: stockValue[0] || { costValue: 0, retailValue: 0 },
      lowStockItems,
      deadStock,
      movementSummary,
      categoryBreakdown
    }
  });
});

// ─── FINANCE REPORT ─────────────────────────────────────────────────────────────

exports.getFinanceReport = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const {
    dateFrom = dayjs().startOf('month').toISOString(),
    dateTo = dayjs().endOf('month').toISOString(),
    type = 'pnl'
  } = req.query;

  const dateRange = { $gte: new Date(dateFrom), $lte: new Date(dateTo) };

  const [salesRevenue, purchaseCost, unpaidReceivables, unpaidPayables, dailyCashflow] = await Promise.all([
    Invoice.aggregate([
      { $match: { company: companyId, invoiceType: { $in: ['sale', 'pos'] }, status: 'active', invoiceDate: dateRange } },
      { $group: { _id: null, revenue: { $sum: '$grandTotal' }, tax: { $sum: '$totalTax' }, subtotal: { $sum: '$subTotal' } } }
    ]),
    PurchaseOrder.aggregate([
      { $match: { company: companyId, status: { $nin: ['cancelled'] }, orderDate: dateRange } },
      { $group: { _id: null, cost: { $sum: '$grandTotal' }, tax: { $sum: '$totalTax' } } }
    ]),
    Invoice.aggregate([
      { $match: { company: companyId, invoiceType: { $in: ['sale', 'pos'] }, paymentStatus: { $in: ['pending', 'partial'] } } },
      { $group: { _id: null, total: { $sum: '$balanceDue' }, count: { $sum: 1 } } }
    ]),
    PurchaseOrder.aggregate([
      { $match: { company: companyId, paymentStatus: { $in: ['pending', 'partial'] } } },
      { $group: { _id: null, total: { $sum: '$balanceDue' }, count: { $sum: 1 } } }
    ]),
    Invoice.aggregate([
      { $match: { company: companyId, invoiceType: { $in: ['sale', 'pos'] }, status: 'active', invoiceDate: dateRange } },
      { $group: { _id: { year: { $year: '$invoiceDate' }, month: { $month: '$invoiceDate' }, day: { $dayOfMonth: '$invoiceDate' } }, inflow: { $sum: '$grandTotal' } } },
      { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1 } }
    ])
  ]);

  const revenue = salesRevenue[0]?.revenue || 0;
  const cost = purchaseCost[0]?.cost || 0;
  const grossProfit = revenue - cost;
  const grossMargin = revenue > 0 ? ((grossProfit / revenue) * 100).toFixed(2) : 0;

  res.json({
    success: true,
    data: {
      period: { from: dateFrom, to: dateTo },
      pnl: {
        revenue,
        cost,
        grossProfit,
        grossMargin: parseFloat(grossMargin),
        tax: (salesRevenue[0]?.tax || 0) + (purchaseCost[0]?.tax || 0)
      },
      receivables: unpaidReceivables[0] || { total: 0, count: 0 },
      payables: unpaidPayables[0] || { total: 0, count: 0 },
      cashflow: dailyCashflow
    }
  });
});

// ─── HR REPORT ────────────────────────────────────────────────────────────────────

exports.getHRReport = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { month = dayjs().month() + 1, year = dayjs().year() } = req.query;

  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 0, 23, 59, 59);

  const { Employee: Emp, Attendance: Att, Leave: Lv, PayrollRun } = require('../models/Employee');

  const [headcount, departmentWise, attendanceSummary, leaveSummary] = await Promise.all([
    Emp.aggregate([
      { $match: { company: companyId } },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    Emp.aggregate([
      { $match: { company: companyId, status: 'active' } },
      { $group: { _id: '$department', count: { $sum: 1 }, avgSalary: { $avg: '$salary.grossSalary' } } },
      { $sort: { count: -1 } }
    ]),
    Att.aggregate([
      { $match: { company: companyId, date: { $gte: startDate, $lte: endDate } } },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    Lv.aggregate([
      { $match: { company: companyId, status: 'approved', fromDate: { $gte: startDate, $lte: endDate } } },
      { $group: { _id: '$leaveType', count: { $sum: 1 }, days: { $sum: '$numberOfDays' } } }
    ])
  ]);

  res.json({
    success: true,
    data: {
      period: { month: parseInt(month), year: parseInt(year) },
      headcount,
      departmentWise,
      attendanceSummary,
      leaveSummary
    }
  });
});

// ─── GST REPORT ──────────────────────────────────────────────────────────────────

exports.getGSTR1 = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { month, year } = req.query;
  const m = parseInt(month) || dayjs().month() + 1;
  const y = parseInt(year) || dayjs().year();
  const startDate = new Date(y, m - 1, 1);
  const endDate = new Date(y, m, 0, 23, 59, 59);

  const invoices = await Invoice.find({
    company: companyId,
    invoiceType: { $in: ['sale', 'pos'] },
    status: 'active',
    invoiceDate: { $gte: startDate, $lte: endDate }
  }).populate('customer', 'name gstin state').lean();

  // Group by tax rate for B2B/B2C
  const b2b = invoices.filter(inv => inv.customer?.gstin);
  const b2c = invoices.filter(inv => !inv.customer?.gstin);

  const summarize = (invList) => {
    const map = {};
    for (const inv of invList) {
      for (const item of inv.items || []) {
        const rate = item.taxRate || 0;
        if (!map[rate]) map[rate] = { taxRate: rate, taxableValue: 0, igst: 0, cgst: 0, sgst: 0, count: 0 };
        map[rate].taxableValue += item.amount || 0;
        map[rate].igst += item.igst || 0;
        map[rate].cgst += item.cgst || 0;
        map[rate].sgst += item.sgst || 0;
        map[rate].count += 1;
      }
    }
    return Object.values(map).sort((a, b) => a.taxRate - b.taxRate);
  };

  res.json({
    success: true,
    data: {
      period: { month: m, year: y },
      b2bSummary: summarize(b2b),
      b2cSummary: summarize(b2c),
      b2bInvoices: b2b.length,
      b2cInvoices: b2c.length,
      totalInvoices: invoices.length,
      totals: {
        taxableValue: invoices.reduce((s, i) => s + (i.subTotal || 0), 0),
        igst: invoices.reduce((s, i) => s + (i.igst || 0), 0),
        cgst: invoices.reduce((s, i) => s + (i.cgst || 0), 0),
        sgst: invoices.reduce((s, i) => s + (i.sgst || 0), 0)
      }
    }
  });
});

exports.getGSTR2 = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { month, year } = req.query;
  const m = parseInt(month) || dayjs().month() + 1;
  const y = parseInt(year) || dayjs().year();
  const startDate = new Date(y, m - 1, 1);
  const endDate = new Date(y, m, 0, 23, 59, 59);

  const purchases = await PurchaseOrder.find({
    company: companyId,
    status: { $nin: ['cancelled'] },
    orderDate: { $gte: startDate, $lte: endDate }
  }).populate('supplier', 'name gstin state').lean();

  const itcEligible = purchases.filter(p => p.supplier?.gstin);

  res.json({
    success: true,
    data: {
      period: { month: m, year: y },
      totalPurchases: purchases.length,
      itcEligiblePurchases: itcEligible.length,
      itcSummary: {
        igst: itcEligible.reduce((s, p) => s + (p.igst || 0), 0),
        cgst: itcEligible.reduce((s, p) => s + (p.cgst || 0), 0),
        sgst: itcEligible.reduce((s, p) => s + (p.sgst || 0), 0)
      },
      purchases: itcEligible.map(p => ({
        purchaseNumber: p.orderNumber,
        supplier: p.supplier,
        date: p.orderDate,
        taxableValue: p.subTotal,
        igst: p.igst || 0,
        cgst: p.cgst || 0,
        sgst: p.sgst || 0,
        total: p.grandTotal
      }))
    }
  });
});

exports.getHSNSummary = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { month, year } = req.query;
  const m = parseInt(month) || dayjs().month() + 1;
  const y = parseInt(year) || dayjs().year();
  const startDate = new Date(y, m - 1, 1);
  const endDate = new Date(y, m, 0, 23, 59, 59);

  const summary = await Invoice.aggregate([
    { $match: { company: companyId, invoiceType: { $in: ['sale', 'pos'] }, status: 'active', invoiceDate: { $gte: startDate, $lte: endDate } } },
    { $unwind: '$items' },
    { $lookup: { from: 'products', localField: 'items.product', foreignField: '_id', as: 'productData' } },
    { $unwind: { path: '$productData', preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: { hsn: '$productData.hsn', taxRate: '$items.taxRate' },
        description: { $first: '$productData.name' },
        qty: { $sum: '$items.quantity' },
        taxableValue: { $sum: '$items.amount' },
        igst: { $sum: '$items.igst' },
        cgst: { $sum: '$items.cgst' },
        sgst: { $sum: '$items.sgst' }
      }
    },
    { $sort: { '_id.hsn': 1 } }
  ]);

  res.json({ success: true, data: { period: { month: m, year: y }, hsnSummary: summary } });
});

// ─── PURCHASE REPORT ─────────────────────────────────────────────────────────────

exports.getPurchaseReport = asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const {
    dateFrom = dayjs().startOf('month').toISOString(),
    dateTo = dayjs().endOf('month').toISOString(),
    supplierId
  } = req.query;

  const matchFilter = {
    company: companyId,
    status: { $nin: ['cancelled'] },
    orderDate: { $gte: new Date(dateFrom), $lte: new Date(dateTo) }
  };
  if (supplierId) matchFilter.supplier = oid(supplierId);

  const [summary, supplierBreakdown, trend, topItems] = await Promise.all([
    PurchaseOrder.aggregate([
      { $match: matchFilter },
      { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 }, tax: { $sum: '$totalTax' }, avgOrder: { $avg: '$grandTotal' } } }
    ]),
    PurchaseOrder.aggregate([
      { $match: matchFilter },
      { $group: { _id: '$supplier', total: { $sum: '$grandTotal' }, orders: { $sum: 1 } } },
      { $sort: { total: -1 } },
      { $limit: 10 },
      { $lookup: { from: 'suppliers', localField: '_id', foreignField: '_id', as: 'supplier' } },
      { $unwind: { path: '$supplier', preserveNullAndEmptyArrays: true } }
    ]),
    PurchaseOrder.aggregate([
      { $match: matchFilter },
      { $group: { _id: { year: { $year: '$orderDate' }, month: { $month: '$orderDate' }, day: { $dayOfMonth: '$orderDate' } }, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } },
      { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1 } }
    ]),
    PurchaseOrder.aggregate([
      { $match: matchFilter },
      { $unwind: '$items' },
      { $group: { _id: '$items.product', qty: { $sum: '$items.quantity' }, total: { $sum: '$items.total' } } },
      { $sort: { total: -1 } },
      { $limit: 10 },
      { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
      { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } }
    ])
  ]);

  res.json({
    success: true,
    data: {
      summary: summary[0] || { total: 0, count: 0, tax: 0, avgOrder: 0 },
      supplierBreakdown,
      trend,
      topItems,
      dateRange: { from: dateFrom, to: dateTo }
    }
  });
});
