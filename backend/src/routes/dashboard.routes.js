'use strict';

const express = require('express');
const { authenticate } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const Invoice = require('../models/Invoice');
const { PurchaseOrder } = require('../models/PurchaseOrder');
const { Inventory, StockMovement } = require('../models/Inventory');
const Customer = require('../models/Customer');
const { Employee } = require('../models/Employee');
const Product = require('../models/Product');
const { Lead } = require('../models/CRM');
const mongoose = require('mongoose');

const router = express.Router();
router.use(authenticate);

const oid = (id) => new mongoose.Types.ObjectId(id);

// ─── Executive Dashboard ────────────────────────────────────────────────────────
router.get('/', asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const today = new Date();
  const startOfDay = new Date(today.setHours(0, 0, 0, 0));
  const endOfDay = new Date(today.setHours(23, 59, 59, 999));
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const startOfYear = new Date(today.getFullYear(), 3, 1); // April 1 (Indian FY)
  
  const [
    todaySales, monthSales, yearSales,
    todayPurchases, monthPurchases,
    totalCustomers, activeCustomers,
    totalProducts, lowStockCount,
    pendingOrders, pendingPayables,
    todayInvoices, openLeads
  ] = await Promise.all([
    // Today's sales
    Invoice.aggregate([
      { $match: { company: companyId, invoiceType: { $in: ['sale', 'pos'] }, status: 'active', invoiceDate: { $gte: startOfDay, $lte: endOfDay } } },
      { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } }
    ]),
    
    // Month sales
    Invoice.aggregate([
      { $match: { company: companyId, invoiceType: { $in: ['sale', 'pos'] }, status: 'active', invoiceDate: { $gte: startOfMonth } } },
      { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } }
    ]),
    
    // Year sales
    Invoice.aggregate([
      { $match: { company: companyId, invoiceType: { $in: ['sale', 'pos'] }, status: 'active', invoiceDate: { $gte: startOfYear } } },
      { $group: { _id: null, total: { $sum: '$grandTotal' } } }
    ]),
    
    // Today purchases
    PurchaseOrder.aggregate([
      { $match: { company: companyId, orderDate: { $gte: startOfDay, $lte: endOfDay } } },
      { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } }
    ]),
    
    // Month purchases
    PurchaseOrder.aggregate([
      { $match: { company: companyId, orderDate: { $gte: startOfMonth } } },
      { $group: { _id: null, total: { $sum: '$grandTotal' } } }
    ]),
    
    Customer.countDocuments({ company: req.companyId }),
    Customer.countDocuments({ company: req.companyId, isActive: true }),
    Product.countDocuments({ company: req.companyId, isActive: true, isDeleted: false }),
    
    // Low stock
    Product.countDocuments({
      company: req.companyId, isActive: true, isDeleted: false, trackInventory: true,
      $expr: { $lte: ['$currentStock', '$reorderLevel'] }
    }),
    
    // Pending sales orders
    Invoice.countDocuments({ company: req.companyId, paymentStatus: 'unpaid', status: 'active' }),
    
    // Payables
    PurchaseOrder.aggregate([
      { $match: { company: companyId, paymentStatus: { $in: ['unpaid', 'partial'] } } },
      { $group: { _id: null, total: { $sum: '$dueAmount' } } }
    ]),
    
    // Today invoices list
    Invoice.find({ company: req.companyId, invoiceDate: { $gte: startOfDay, $lte: endOfDay }, status: 'active' })
      .populate('customer', 'name').select('invoiceNumber customerName grandTotal paymentStatus').limit(10),
    
    Lead.countDocuments({ company: req.companyId, status: { $in: ['new', 'contacted'] } })
  ]);
  
  // Sales trend (last 7 days)
  const salesTrend = await Invoice.aggregate([
    {
      $match: {
        company: companyId,
        invoiceType: { $in: ['sale', 'pos'] },
        status: 'active',
        invoiceDate: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }
      }
    },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$invoiceDate' } },
        total: { $sum: '$grandTotal' },
        count: { $sum: 1 }
      }
    },
    { $sort: { _id: 1 } }
  ]);
  
  // Top products (by revenue this month)
  const topProducts = await StockMovement.aggregate([
    {
      $match: {
        company: companyId,
        movementType: { $in: ['sale', 'pos_sale'] },
        createdAt: { $gte: startOfMonth }
      }
    },
    { $group: { _id: '$product', revenue: { $sum: '$totalValue' }, qty: { $sum: '$quantity' } } },
    { $sort: { revenue: -1 } },
    { $limit: 5 },
    { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
    { $unwind: '$product' },
    { $project: { name: '$product.name', sku: '$product.sku', revenue: 1, qty: 1 } }
  ]);
  
  // Receivables aging
  const receivables = await Invoice.aggregate([
    {
      $match: {
        company: companyId,
        paymentStatus: { $in: ['unpaid', 'partial'] },
        status: 'active',
        invoiceType: { $in: ['sale', 'pos'] }
      }
    },
    {
      $addFields: {
        daysPending: { $divide: [{ $subtract: [new Date(), '$invoiceDate'] }, 1000 * 60 * 60 * 24] }
      }
    },
    {
      $group: {
        _id: {
          $switch: {
            branches: [
              { case: { $lte: ['$daysPending', 30] }, then: '0-30' },
              { case: { $lte: ['$daysPending', 60] }, then: '31-60' },
              { case: { $lte: ['$daysPending', 90] }, then: '61-90' }
            ],
            default: '90+'
          }
        },
        amount: { $sum: '$dueAmount' },
        count: { $sum: 1 }
      }
    }
  ]);
  
  res.json({
    success: true,
    data: {
      kpis: {
        todaySales: todaySales[0]?.total || 0,
        todaySalesCount: todaySales[0]?.count || 0,
        monthSales: monthSales[0]?.total || 0,
        monthSalesCount: monthSales[0]?.count || 0,
        yearSales: yearSales[0]?.total || 0,
        todayPurchases: todayPurchases[0]?.total || 0,
        monthPurchases: monthPurchases[0]?.total || 0,
        totalCustomers,
        activeCustomers,
        totalProducts,
        lowStockCount,
        pendingOrders,
        totalPayables: pendingPayables[0]?.total || 0,
        openLeads
      },
      salesTrend,
      topProducts,
      receivablesAging: receivables,
      recentInvoices: todayInvoices
    }
  });
}));

// ─── Sales Analytics ───────────────────────────────────────────────────────────
router.get('/sales-analytics', asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { period = 'month' } = req.query;
  
  let groupBy, startDate;
  const now = new Date();
  
  if (period === 'week') {
    startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    groupBy = { $dateToString: { format: '%Y-%m-%d', date: '$invoiceDate' } };
  } else if (period === 'month') {
    startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    groupBy = { $dateToString: { format: '%Y-%m-%d', date: '$invoiceDate' } };
  } else {
    startDate = new Date(now.getFullYear(), 3, 1);
    groupBy = { $dateToString: { format: '%Y-%m', date: '$invoiceDate' } };
  }
  
  const [salesByDate, salesByPaymentMode, topCustomers] = await Promise.all([
    Invoice.aggregate([
      { $match: { company: companyId, invoiceType: { $in: ['sale', 'pos'] }, status: 'active', invoiceDate: { $gte: startDate } } },
      { $group: { _id: groupBy, revenue: { $sum: '$grandTotal' }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]),
    
    Invoice.aggregate([
      { $match: { company: companyId, invoiceType: { $in: ['sale', 'pos'] }, status: 'active', invoiceDate: { $gte: startDate } } },
      { $lookup: { from: 'payments', localField: '_id', foreignField: 'allocations.invoiceId', as: 'payments' } },
      { $unwind: { path: '$payments', preserveNullAndEmptyArrays: true } },
      { $group: { _id: '$payments.paymentMode', amount: { $sum: '$payments.amount' } } }
    ]),
    
    Invoice.aggregate([
      { $match: { company: companyId, invoiceType: { $in: ['sale', 'pos'] }, status: 'active', invoiceDate: { $gte: startDate } } },
      { $group: { _id: '$customer', totalRevenue: { $sum: '$grandTotal' }, orders: { $sum: 1 } } },
      { $sort: { totalRevenue: -1 } }, { $limit: 10 },
      { $lookup: { from: 'customers', localField: '_id', foreignField: '_id', as: 'customer' } },
      { $unwind: { path: '$customer', preserveNullAndEmptyArrays: true } },
      { $project: { name: { $ifNull: ['$customer.name', 'Walk-in'] }, totalRevenue: 1, orders: 1 } }
    ])
  ]);
  
  res.json({ success: true, data: { salesByDate, salesByPaymentMode, topCustomers } });
}));

// ─── Inventory Analytics ────────────────────────────────────────────────────────
router.get('/inventory-analytics', asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  
  const [valueByCategory, movementSummary, stockValue] = await Promise.all([
    Product.aggregate([
      { $match: { company: companyId, isActive: true, isDeleted: false } },
      { $lookup: { from: 'categories', localField: 'category', foreignField: '_id', as: 'cat' } },
      { $unwind: { path: '$cat', preserveNullAndEmptyArrays: true } },
      { $group: { _id: { $ifNull: ['$cat.name', 'Uncategorized'] }, count: { $sum: 1 }, totalValue: { $sum: { $multiply: ['$currentStock', '$purchasePrice'] } } } },
      { $sort: { totalValue: -1 } }
    ]),
    
    StockMovement.aggregate([
      { $match: { company: companyId, createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } },
      { $group: { _id: '$movementType', qty: { $sum: '$quantity' }, value: { $sum: '$totalValue' } } }
    ]),
    
    Inventory.aggregate([
      { $match: { company: companyId } },
      { $group: { _id: null, totalQty: { $sum: '$quantity' }, totalValue: { $sum: '$totalValue' } } }
    ])
  ]);
  
  res.json({ success: true, data: { valueByCategory, movementSummary, stockValue: stockValue[0] } });
}));

// ─── Finance Dashboard ──────────────────────────────────────────────────────────
router.get('/finance', asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const cacheKey = `dash:finance:${req.companyId}`;
  const cached = await (require('../config/redis').get)(cacheKey);
  if (cached) return res.json({ success: true, data: cached, cached: true });

  const today = new Date();
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const startOfYear = new Date(today.getFullYear(), 3, 1); // April 1 Indian FY

  const Accounting = require('../models/Accounting');

  const [monthRevenue, monthCost, unpaidReceivables, unpaidPayables, monthlyPnl, cashBalance] = await Promise.all([
    Invoice.aggregate([
      { $match: { company: companyId, invoiceType: { $in: ['sale','pos'] }, status: 'active', invoiceDate: { $gte: startOfMonth } } },
      { $group: { _id: null, total: { $sum: '$grandTotal' }, tax: { $sum: '$totalTax' } } }
    ]),
    PurchaseOrder.aggregate([
      { $match: { company: companyId, status: { $nin: ['cancelled'] }, orderDate: { $gte: startOfMonth } } },
      { $group: { _id: null, total: { $sum: '$grandTotal' } } }
    ]),
    Invoice.aggregate([
      { $match: { company: companyId, invoiceType: { $in: ['sale','pos'] }, paymentStatus: { $in: ['pending','partial'] } } },
      { $group: { _id: null, total: { $sum: '$balanceDue' }, count: { $sum: 1 } } }
    ]),
    PurchaseOrder.aggregate([
      { $match: { company: companyId, paymentStatus: { $in: ['pending','partial'] } } },
      { $group: { _id: null, total: { $sum: '$balanceDue' }, count: { $sum: 1 } } }
    ]),
    Invoice.aggregate([
      { $match: { company: companyId, invoiceType: { $in: ['sale','pos'] }, status: 'active', invoiceDate: { $gte: startOfYear } } },
      { $group: { _id: { month: { $month: '$invoiceDate' } }, revenue: { $sum: '$grandTotal' } } },
      { $sort: { '_id.month': 1 } }
    ]),
    // Placeholder cash balance
    Promise.resolve([{ balance: 0 }])
  ]);

  const revenue = monthRevenue[0]?.total || 0;
  const cost = monthCost[0]?.total || 0;
  const data = {
    kpis: {
      monthRevenue: revenue,
      monthCost: cost,
      grossProfit: revenue - cost,
      grossMargin: revenue > 0 ? (((revenue - cost) / revenue) * 100).toFixed(1) : 0,
      unpaidReceivables: unpaidReceivables[0]?.total || 0,
      receivableCount: unpaidReceivables[0]?.count || 0,
      unpaidPayables: unpaidPayables[0]?.total || 0,
      payableCount: unpaidPayables[0]?.count || 0,
    },
    monthlyPnl
  };

  await (require('../config/redis').set)(cacheKey, data, 900);
  res.json({ success: true, data });
}));

// ─── HR Dashboard ─────────────────────────────────────────────────────────────
router.get('/hr', asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { Employee: Emp, Attendance: Att, Leave: Lv } = require('../models/Employee');
  const today = new Date();
  const startOfToday = new Date(today.setHours(0,0,0,0));
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

  const [totalEmp, presentToday, onLeave, pendingLeaves, newHires, departmentWise] = await Promise.all([
    Emp.countDocuments({ company: companyId, status: 'active' }),
    Att.countDocuments({ company: companyId, date: { $gte: startOfToday }, status: { $in: ['present', 'late'] } }),
    Att.countDocuments({ company: companyId, date: { $gte: startOfToday }, status: 'on_leave' }),
    Lv.countDocuments({ company: companyId, status: 'pending' }),
    Emp.countDocuments({ company: companyId, joiningDate: { $gte: startOfMonth } }),
    Emp.aggregate([
      { $match: { company: companyId, status: 'active' } },
      { $group: { _id: '$department', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 8 }
    ])
  ]);

  res.json({
    success: true,
    data: {
      kpis: { totalEmp, presentToday, onLeave, pendingLeaves, newHires, attendanceRate: totalEmp > 0 ? Math.round((presentToday / totalEmp) * 100) : 0 },
      departmentWise
    }
  });
}));

// ─── Warehouse Dashboard ──────────────────────────────────────────────────────
router.get('/warehouse', asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const Warehouse = require('../models/Warehouse');

  const [warehouseCount, totalSKUs, lowStockCount, recentTransfers, valueByWarehouse] = await Promise.all([
    Warehouse.countDocuments({ company: companyId }),
    Inventory.countDocuments({ company: companyId }),
    Inventory.countDocuments({ company: companyId, $expr: { $lte: ['$quantity', '$reorderPoint'] } }),
    StockMovement.find({ company: companyId, movementType: 'transfer' })
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('fromWarehouse', 'name')
      .populate('toWarehouse', 'name')
      .populate('product', 'name sku')
      .lean(),
    Inventory.aggregate([
      { $match: { company: companyId } },
      { $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'product' } },
      { $unwind: '$product' },
      { $group: { _id: '$warehouse', totalQty: { $sum: '$quantity' }, totalValue: { $sum: { $multiply: ['$quantity', '$product.costPrice'] } } } },
      { $lookup: { from: 'warehouses', localField: '_id', foreignField: '_id', as: 'warehouse' } },
      { $unwind: { path: '$warehouse', preserveNullAndEmptyArrays: true } }
    ])
  ]);

  res.json({
    success: true,
    data: { kpis: { warehouseCount, totalSKUs, lowStockCount }, recentTransfers, valueByWarehouse }
  });
}));

// ─── Manufacturing Dashboard ──────────────────────────────────────────────────
router.get('/manufacturing', asyncHandler(async (req, res) => {
  const companyId = oid(req.companyId);
  const { WorkOrder, ProductionRun } = require('../models/Manufacturing');

  const [woCounts, productionToday, efficiency] = await Promise.all([
    WorkOrder.aggregate([
      { $match: { company: companyId } },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    ProductionRun.aggregate([
      { $match: { company: companyId, date: { $gte: new Date(new Date().setHours(0,0,0,0)) } } },
      { $group: { _id: null, produced: { $sum: '$quantityProduced' }, waste: { $sum: '$wasteQuantity' } } }
    ]),
    ProductionRun.aggregate([
      { $match: { company: companyId, date: { $gte: new Date(Date.now() - 30*24*60*60*1000) } } },
      { $group: { _id: null, produced: { $sum: '$quantityProduced' }, waste: { $sum: '$wasteQuantity' } } }
    ])
  ]);

  const eff = efficiency[0] || { produced: 0, waste: 0 };
  const yieldRate = eff.produced + eff.waste > 0
    ? Math.round((eff.produced / (eff.produced + eff.waste)) * 100)
    : 100;

  res.json({
    success: true,
    data: {
      kpis: { woCounts, todayProduction: productionToday[0] || { produced: 0, waste: 0 }, yieldRate },
    }
  });
}));

module.exports = router;

