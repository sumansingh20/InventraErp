'use strict';

/**
 * Inventra ERP X — Comprehensive Seed Script
 * Creates a full demo dataset: company, branches, users, products, customers, suppliers,
 * inventory, invoices, purchase orders, employees, and CRM data.
 * 
 * Usage: cd backend && node src/utils/seed.js
 */

require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const Company = require('../models/Company');
const Branch = require('../models/Branch');
const User = require('../models/User');
const Role = require('../models/Role');
const Product = require('../models/Product');
const { Category, Unit } = require('../models/Category');
const Customer = require('../models/Customer');
const Supplier = require('../models/Supplier');
const { Inventory } = require('../models/Inventory');
const Invoice = require('../models/Invoice');
const { PurchaseOrder } = require('../models/PurchaseOrder');
const { Employee, Attendance, Payroll } = require('../models/Employee');
const { Lead, Opportunity } = require('../models/CRM');
const Warehouse = require('../models/Warehouse');
const { BOM, WorkOrder, ProductionRun } = require('../models/Manufacturing');
const Asset = require('../models/Asset');
const Contract = require('../models/Contract');

const logger = console;

const COMPANY_NAME = 'Inventra Demo Corp';
const ADMIN_EMAIL = 'admin@inventra.demo';
const ADMIN_PASS = 'Admin@123456';

async function connectDB() {
  await mongoose.connect(process.env.MONGODB_URI, { dbName: process.env.DB_NAME || 'inventra_erp' });
  logger.log('✅ MongoDB connected');
}

async function clearData(companyId) {
  if (!companyId) return;
  logger.log('🗑  Clearing old demo data...');
  const filter = { company: companyId };
  await Promise.all([
    Product.deleteMany(filter),
    Customer.deleteMany(filter),
    Supplier.deleteMany(filter),
    Inventory.deleteMany(filter),
    Invoice.deleteMany(filter),
    PurchaseOrder.deleteMany(filter),
    Employee.deleteMany(filter),
    Attendance.deleteMany(filter),
    Payroll.deleteMany(filter),
    Lead.deleteMany(filter),
    Opportunity.deleteMany(filter),
    Warehouse.deleteMany(filter),
    BOM.deleteMany(filter),
    WorkOrder.deleteMany(filter),
    ProductionRun.deleteMany(filter),
    Asset.deleteMany(filter),
    Contract.deleteMany(filter)
  ]);
}

async function seed() {
  await connectDB();

  // ── Company ────────────────────────────────────────────────────────────────
  logger.log('\n🏢 Creating company...');
  let company = await Company.findOne({ email: ADMIN_EMAIL });
  
  if (!company) {
    company = await Company.create({
      name: COMPANY_NAME,
      legalName: 'Inventra Demo Corporation Pvt. Ltd.',
      email: ADMIN_EMAIL,
      phone: '+91 98765 43210',
      gstin: '29AADCD0432N1Z2',
      pan: 'AADCD0432N',
      cin: 'U74999KA2020PTC123456',
      website: 'https://inventra.demo',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      dateFormat: 'DD/MM/YYYY',
      fiscalYearStart: 4, // April
      address: {
        line1: '12th Floor, Tech Park Tower B',
        line2: 'Whitefield Main Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560066',
        country: 'India'
      },
      gstEnabled: true,
      plan: 'enterprise',
      isActive: true
    });
  }
  const companyId = company._id;
  logger.log(`   ✅ Company: ${company.name} (${companyId})`);

  await clearData(companyId);

  // ── Branches ───────────────────────────────────────────────────────────────
  logger.log('\n🏪 Creating branches...');
  const branchData = [
    { name: 'Bengaluru HQ', code: 'BLR-HQ', city: 'Bengaluru', state: 'Karnataka', isHeadquarters: true, phone: '+91 80 2345 6789' },
    { name: 'Mumbai Branch', code: 'MUM-01', city: 'Mumbai', state: 'Maharashtra', phone: '+91 22 3456 7890' },
    { name: 'Delhi Branch', code: 'DEL-01', city: 'New Delhi', state: 'Delhi', phone: '+91 11 4567 8901' }
  ];
  const branches = await Promise.all(branchData.map(b => Branch.findOneAndUpdate(
    { company: companyId, name: b.name },
    { ...b, company: companyId },
    { upsert: true, new: true }
  )));
  logger.log(`   ✅ ${branches.length} branches created`);

  // ── Roles ──────────────────────────────────────────────────────────────────
  logger.log('\n🔑 Creating roles...');
  const rolesData = [
    { name: 'Super Admin', slug: 'super_admin', permissions: [] },
    { name: 'Admin', slug: 'admin', permissions: [] },
    { name: 'Manager', slug: 'manager', permissions: [] },
    { name: 'Sales Executive', slug: 'sales', permissions: [] },
    { name: 'Purchase Officer', slug: 'purchase', permissions: [] },
    { name: 'Warehouse Staff', slug: 'warehouse', permissions: [] },
    { name: 'Accountant', slug: 'accountant', permissions: [] },
    { name: 'HR Manager', slug: 'hr', permissions: [] },
    { name: 'Cashier', slug: 'cashier', permissions: [] }
  ];
  const roles = {};
  for (const r of rolesData) {
    const role = await Role.findOneAndUpdate(
      { company: companyId, slug: r.slug },
      { ...r, company: companyId },
      { upsert: true, new: true }
    );
    roles[r.slug] = role;
  }
  logger.log(`   ✅ ${Object.keys(roles).length} roles created`);

  // ── Users ──────────────────────────────────────────────────────────────────
  logger.log('\n👥 Creating demo users across domains...');
  const baseUsers = [
    { name: 'Arjun Sharma', prefix: 'admin', password: ADMIN_PASS, role: 'admin', isSuperAdmin: true },
    { name: 'Priya Nair', prefix: 'manager', password: 'Manager@123', role: 'manager' },
    { name: 'Rahul Gupta', prefix: 'sales', password: 'Sales@123', role: 'sales' },
    { name: 'Meera Iyer', prefix: 'accountant', password: 'Accountant@123', role: 'accountant' },
    { name: 'Suresh Kumar', prefix: 'warehouse', password: 'Warehouse@123', role: 'warehouse' },
    { name: 'Divya Patel', prefix: 'hr', password: 'HR@123456', role: 'hr' },
    { name: 'Kiran Reddy', prefix: 'cashier', password: 'Cashier@123', role: 'cashier' }
  ];
  const domains = ['inventra.demo', 'inventra.in', 'inventra.com', 'erp.in'];
  const usersData = [];
  for (const b of baseUsers) {
    for (const d of domains) {
      usersData.push({
        name: `${b.name} (${d})`,
        email: `${b.prefix}@${d}`,
        password: b.password,
        role: b.role,
        isSuperAdmin: b.isSuperAdmin || false
      });
    }
  }
  for (const d of domains) {
    usersData.push({
      name: `Inventra Admin (${d})`,
      email: `inventra@${d}`,
      password: ADMIN_PASS,
      role: 'admin',
      isSuperAdmin: true
    });
  }

  for (const u of usersData) {
    const hashed = await bcrypt.hash(u.password, 12);
    await User.findOneAndUpdate(
      { email: u.email },
      {
        ...u,
        password: hashed,
        company: companyId,
        branch: branches[0]._id,
        role: roles[u.role]?._id,
        isActive: true,
        isEmailVerified: true
      },
      { upsert: true, new: true }
    );
  }
  logger.log(`   ✅ ${usersData.length} demo users created across all domains`);
  logger.log(`   📧 Admin logins: admin@inventra.demo / admin@inventra.in / admin@inventra.com / admin@erp.in / inventra@... (${ADMIN_PASS})`);

  // ── Warehouses ─────────────────────────────────────────────────────────────
  logger.log('\n🏭 Creating warehouses...');
  const warehousesData = [
    { name: 'Bengaluru Central Warehouse', code: 'BLR-01', type: 'primary', city: 'Bengaluru', capacity: 10000 },
    { name: 'Mumbai Distribution Hub', code: 'MUM-01', type: 'distribution', city: 'Mumbai', capacity: 5000 },
  ];
  const warehouses = await Promise.all(warehousesData.map(w =>
    Warehouse.create({ ...w, company: companyId, branch: branches[0]._id, status: 'active' })
  ));
  logger.log(`   ✅ ${warehouses.length} warehouses created`);

  // ── Categories ─────────────────────────────────────────────────────────────
  logger.log('\n📁 Creating categories...');
  const catsData = [
    { name: 'Electronics', slug: 'electronics', hsn: '8471', gstRate: 18 },
    { name: 'Pharmaceuticals', slug: 'pharma', hsn: '3004', gstRate: 12 },
    { name: 'FMCG', slug: 'fmcg', hsn: '2106', gstRate: 5 },
    { name: 'Apparel', slug: 'apparel', hsn: '6201', gstRate: 12 },
    { name: 'Industrial Parts', slug: 'industrial', hsn: '8481', gstRate: 18 },
    { name: 'Stationery', slug: 'stationery', hsn: '4820', gstRate: 12 }
  ];
  const categories = {};
  for (const c of catsData) {
    const cat = await Category.findOneAndUpdate(
      { company: companyId, slug: c.slug },
      { ...c, company: companyId },
      { upsert: true, new: true }
    );
    categories[c.slug] = cat;
  }

  logger.log('\n📏 Creating units...');
  const unitNames = ['pcs', 'strip', 'bottle', 'box', 'kg', 'ltr', 'pair', 'unit', 'pack', 'jar', 'bag', 'ream', 'set', 'can', 'meter', 'roll', 'doz'];
  const units = {};
  for (const u of unitNames) {
    const unitDoc = await Unit.findOneAndUpdate(
      { company: companyId, shortName: u },
      { name: u.toUpperCase(), shortName: u, company: companyId, isActive: true },
      { upsert: true, new: true }
    );
    units[u] = unitDoc._id;
  }

  // ── Products ───────────────────────────────────────────────────────────────
  logger.log('\n📦 Creating 60 products...');
  const productsData = [
    // Electronics
    { name: 'Laptop Pro 15"', sku: 'ELEC-001', category: 'electronics', costPrice: 45000, sellingPrice: 59999, hsn: '8471', unit: 'pcs', gstRate: 18 },
    { name: 'Wireless Bluetooth Headset', sku: 'ELEC-002', category: 'electronics', costPrice: 1800, sellingPrice: 2999, hsn: '8518', unit: 'pcs', gstRate: 18 },
    { name: 'USB-C Hub 7-in-1', sku: 'ELEC-003', category: 'electronics', costPrice: 950, sellingPrice: 1699, hsn: '8536', unit: 'pcs', gstRate: 18 },
    { name: 'Mechanical Keyboard RGB', sku: 'ELEC-004', category: 'electronics', costPrice: 2500, sellingPrice: 3999, hsn: '8471', unit: 'pcs', gstRate: 18 },
    { name: 'Smart Watch Series X', sku: 'ELEC-005', category: 'electronics', costPrice: 8000, sellingPrice: 12999, hsn: '9102', unit: 'pcs', gstRate: 18 },
    { name: '4K Monitor 27"', sku: 'ELEC-006', category: 'electronics', costPrice: 18000, sellingPrice: 24999, hsn: '8528', unit: 'pcs', gstRate: 18 },
    { name: 'Wireless Mouse Ergonomic', sku: 'ELEC-007', category: 'electronics', costPrice: 800, sellingPrice: 1299, hsn: '8471', unit: 'pcs', gstRate: 18 },
    { name: 'Power Bank 20000mAh', sku: 'ELEC-008', category: 'electronics', costPrice: 1200, sellingPrice: 1999, hsn: '8507', unit: 'pcs', gstRate: 18 },
    { name: 'External SSD 1TB', sku: 'ELEC-009', category: 'electronics', costPrice: 5500, sellingPrice: 7999, hsn: '8471', unit: 'pcs', gstRate: 18 },
    { name: 'Webcam HD 1080p', sku: 'ELEC-010', category: 'electronics', costPrice: 2200, sellingPrice: 3499, hsn: '8525', unit: 'pcs', gstRate: 18 },
    // Pharmaceuticals
    { name: 'Paracetamol 500mg Tabs (10s)', sku: 'PHRM-001', category: 'pharma', costPrice: 8, sellingPrice: 12, hsn: '3004', unit: 'strip', gstRate: 12 },
    { name: 'Vitamin C 1000mg (30s)', sku: 'PHRM-002', category: 'pharma', costPrice: 120, sellingPrice: 180, hsn: '3004', unit: 'bottle', gstRate: 5 },
    { name: 'Omeprazole 20mg (15s)', sku: 'PHRM-003', category: 'pharma', costPrice: 45, sellingPrice: 65, hsn: '3004', unit: 'strip', gstRate: 12 },
    { name: 'Cetirizine 10mg (10s)', sku: 'PHRM-004', category: 'pharma', costPrice: 20, sellingPrice: 32, hsn: '3004', unit: 'strip', gstRate: 12 },
    { name: 'Hand Sanitizer 500ml', sku: 'PHRM-005', category: 'pharma', costPrice: 85, sellingPrice: 120, hsn: '3808', unit: 'bottle', gstRate: 18 },
    { name: 'Digital Thermometer', sku: 'PHRM-006', category: 'pharma', costPrice: 180, sellingPrice: 299, hsn: '9025', unit: 'pcs', gstRate: 12 },
    { name: 'Surgical Mask N95 (10s)', sku: 'PHRM-007', category: 'pharma', costPrice: 120, sellingPrice: 199, hsn: '6307', unit: 'pack', gstRate: 5 },
    { name: 'BP Monitor Digital', sku: 'PHRM-008', category: 'pharma', costPrice: 1200, sellingPrice: 1999, hsn: '9018', unit: 'pcs', gstRate: 12 },
    // FMCG
    { name: 'Premium Tea 500g', sku: 'FMCG-001', category: 'fmcg', costPrice: 180, sellingPrice: 250, hsn: '0902', unit: 'pack', gstRate: 5 },
    { name: 'Instant Coffee 200g', sku: 'FMCG-002', category: 'fmcg', costPrice: 220, sellingPrice: 320, hsn: '2101', unit: 'jar', gstRate: 5 },
    { name: 'Cooking Oil 1L', sku: 'FMCG-003', category: 'fmcg', costPrice: 120, sellingPrice: 160, hsn: '1511', unit: 'bottle', gstRate: 5 },
    { name: 'Basmati Rice 5kg', sku: 'FMCG-004', category: 'fmcg', costPrice: 380, sellingPrice: 520, hsn: '1006', unit: 'bag', gstRate: 5 },
    { name: 'Whole Wheat Flour 5kg', sku: 'FMCG-005', category: 'fmcg', costPrice: 200, sellingPrice: 280, hsn: '1101', unit: 'bag', gstRate: 5 },
    { name: 'Sugar 1kg', sku: 'FMCG-006', category: 'fmcg', costPrice: 42, sellingPrice: 58, hsn: '1701', unit: 'kg', gstRate: 5 },
    { name: 'Salt Iodized 1kg', sku: 'FMCG-007', category: 'fmcg', costPrice: 18, sellingPrice: 28, hsn: '2501', unit: 'pack', gstRate: 5 },
    { name: 'Detergent Powder 2kg', sku: 'FMCG-008', category: 'fmcg', costPrice: 120, sellingPrice: 175, hsn: '3401', unit: 'pack', gstRate: 18 },
    // Apparel
    { name: 'Men\'s Formal Shirt', sku: 'APP-001', category: 'apparel', costPrice: 450, sellingPrice: 799, hsn: '6205', unit: 'pcs', gstRate: 12 },
    { name: 'Women\'s Kurta Set', sku: 'APP-002', category: 'apparel', costPrice: 650, sellingPrice: 1199, hsn: '6204', unit: 'pcs', gstRate: 12 },
    { name: 'Denim Jeans', sku: 'APP-003', category: 'apparel', costPrice: 800, sellingPrice: 1499, hsn: '6203', unit: 'pcs', gstRate: 12 },
    { name: 'Cotton T-Shirt', sku: 'APP-004', category: 'apparel', costPrice: 180, sellingPrice: 349, hsn: '6109', unit: 'pcs', gstRate: 12 },
    // Industrial
    { name: 'Stainless Steel Bolt M10', sku: 'IND-001', category: 'industrial', costPrice: 8, sellingPrice: 14, hsn: '7318', unit: 'pcs', gstRate: 18 },
    { name: 'Ball Bearing 6205', sku: 'IND-002', category: 'industrial', costPrice: 120, sellingPrice: 195, hsn: '8482', unit: 'pcs', gstRate: 18 },
    { name: 'Industrial Gloves (pair)', sku: 'IND-003', category: 'industrial', costPrice: 85, sellingPrice: 140, hsn: '3926', unit: 'pair', gstRate: 18 },
    { name: 'Safety Helmet', sku: 'IND-004', category: 'industrial', costPrice: 250, sellingPrice: 399, hsn: '6506', unit: 'pcs', gstRate: 18 },
    // Stationery
    { name: 'A4 Paper Ream (500 sheets)', sku: 'STAT-001', category: 'stationery', costPrice: 180, sellingPrice: 250, hsn: '4802', unit: 'ream', gstRate: 12 },
    { name: 'Ball Point Pen (12pk)', sku: 'STAT-002', category: 'stationery', costPrice: 48, sellingPrice: 80, hsn: '9608', unit: 'pack', gstRate: 12 },
    { name: 'Sticky Notes 100pcs', sku: 'STAT-003', category: 'stationery', costPrice: 35, sellingPrice: 55, hsn: '4820', unit: 'pack', gstRate: 12 },
    { name: 'Stapler Heavy Duty', sku: 'STAT-004', category: 'stationery', costPrice: 220, sellingPrice: 350, hsn: '8305', unit: 'pcs', gstRate: 18 },
    { name: 'Whiteboard Marker Set', sku: 'STAT-005', category: 'stationery', costPrice: 120, sellingPrice: 199, hsn: '9608', unit: 'set', gstRate: 12 },
  ];

  const products = [];
  for (const p of productsData) {
    const catId = categories[p.category]?._id;
    const prod = await Product.create({
      company: companyId,
      branch: branches[0]._id,
      name: p.name,
      sku: p.sku,
      barcode: `892${String(Math.floor(Math.random() * 1000000000)).padStart(9, '0')}`,
      category: catId,
      purchasePrice: p.costPrice,
      sellingPrice: p.sellingPrice,
      mrp: Math.round(p.sellingPrice * 1.1),
      hsnCode: p.hsn,
      gstRate: p.gstRate,
      unit: units[p.unit] || units['pcs'],
      isActive: true,
      isDeleted: false,
      reorderLevel: Math.floor(Math.random() * 20) + 5,
      maxStock: 500
    });
    prod.costPrice = p.costPrice;
    prod.hsn = p.hsn;
    products.push(prod);

    // Create inventory record
    const qty = Math.floor(Math.random() * 200) + 10;
    await Inventory.create({
      company: companyId,
      product: prod._id,
      warehouse: warehouses[0]._id,
      branch: branches[0]._id,
      quantity: qty,
      reservedQuantity: 0,
      reorderLevel: prod.reorderLevel,
      maxStock: prod.maxStock,
      unit: units[p.unit] || units['pcs'],
      avgCost: p.costPrice
    });
  }
  logger.log(`   ✅ ${products.length} products with inventory created`);

  // ── Customers ──────────────────────────────────────────────────────────────
  logger.log('\n👤 Creating customers...');
  const customersData = [
    { name: 'TechCorp Solutions Pvt Ltd', email: 'purchase@techcorp.in', phone: '9876543210', gstin: '29AABCT1234F1ZT', type: 'business', city: 'Bengaluru', creditLimit: 500000 },
    { name: 'MediPlus Pharmacy', email: 'orders@mediplus.in', phone: '9765432109', gstin: '27AABCM5678G2ZA', type: 'business', city: 'Mumbai', creditLimit: 200000 },
    { name: 'FreshMart Retail', email: 'buying@freshmart.in', phone: '9654321098', type: 'business', city: 'Delhi', creditLimit: 150000 },
    { name: 'Rajesh Textile Mills', email: 'raj@rtmills.in', phone: '9543210987', gstin: '08AABCR3456H3ZB', type: 'business', city: 'Jaipur', creditLimit: 300000 },
    { name: 'BuildRight Constructions', email: 'procurement@buildright.in', phone: '9432109876', type: 'business', city: 'Hyderabad', creditLimit: 400000 },
    { name: 'Sharma Office Supplies', email: 'sharma@oss.in', phone: '9321098765', type: 'business', city: 'Pune', creditLimit: 50000 },
    { name: 'Kavitha Enterprises', email: 'kavitha.e@gmail.com', phone: '9210987654', type: 'business', city: 'Chennai', creditLimit: 100000 },
    { name: 'Walk-in Customer', email: '', phone: '', type: 'individual', city: 'Bengaluru', creditLimit: 0 }
  ];
  const customers = await Promise.all(customersData.map(c =>
    Customer.create({ ...c, company: companyId, branch: branches[0]._id, isActive: true })
  ));
  logger.log(`   ✅ ${customers.length} customers created`);

  // ── Suppliers ──────────────────────────────────────────────────────────────
  logger.log('\n🚚 Creating suppliers...');
  const suppliersData = [
    { name: 'TechDistributor India Pvt Ltd', contactPerson: 'Amit Sinha', email: 'supply@techdist.in', phone: '9111234567', gstin: '29AABCT9876A1ZE', city: 'Bengaluru', paymentTerms: 30 },
    { name: 'PharmaWholesale Corporation', contactPerson: 'Dr. Ramesh', email: 'orders@pharmawc.in', phone: '9222345678', gstin: '27AABCP1234B2ZF', city: 'Mumbai', paymentTerms: 15 },
    { name: 'National FMCG Distributors', contactPerson: 'Sunita Verma', email: 'supply@nfmcg.in', phone: '9333456789', city: 'Delhi', paymentTerms: 30 },
    { name: 'Fashion Textile Imports', contactPerson: 'Ravi Joshi', email: 'bulk@fashiontex.in', phone: '9444567890', gstin: '08AABCF5678C3ZG', city: 'Surat', paymentTerms: 45 },
    { name: 'Industrial Components Hub', contactPerson: 'Prakash Nair', email: 'parts@ichub.in', phone: '9555678901', city: 'Pune', paymentTerms: 30 },
  ];
  const suppliers = await Promise.all(suppliersData.map(s =>
    Supplier.create({ ...s, company: companyId, branch: branches[0]._id, isActive: true })
  ));
  logger.log(`   ✅ ${suppliers.length} suppliers created`);

  // ── Invoices (Sales) ────────────────────────────────────────────────────────
  logger.log('\n🧾 Creating sales invoices...');
  const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
  const randItems = (isPO = false) => {
    const count = randInt(2, 5);
    const selected = [...products].sort(() => 0.5 - Math.random()).slice(0, count);
    return selected.map(p => {
      const qty = randInt(1, 10);
      const rate = isPO ? (p.costPrice || 100) : (p.sellingPrice || 150);
      const discount = 0;
      const taxable = rate * qty - discount;
      const tax = Math.round(taxable * ((p.gstRate || 0) / 100));
      return {
        product: p._id,
        name: p.name || 'Product',
        sku: p.sku || 'SKU-001',
        hsnCode: p.hsn || '8471',
        quantity: qty,
        unit: p.unit,
        mrp: p.mrp || rate,
        sellingPrice: rate,
        purchasePrice: rate,
        discount,
        taxableAmount: taxable,
        taxRate: p.gstRate || 0,
        totalTax: tax,
        subtotal: taxable,
        total: taxable + tax
      };
    });
  };

  let invoiceCount = 0;
  for (let i = 0; i < 50; i++) {
    const items = randItems(false);
    const subTotal = items.reduce((s, it) => s + (it.subtotal || 0), 0);
    const totalTax = items.reduce((s, it) => s + (it.totalTax || 0), 0);
    const grandTotal = subTotal + totalTax;
    const daysAgo = randInt(0, 180);
    const invoiceDate = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
    const paidAmount = Math.random() > 0.3 ? grandTotal : Math.random() > 0.5 ? Math.round(grandTotal * 0.5) : 0;
    const paymentStatus = paidAmount >= grandTotal ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';

    await Invoice.create({
      company: companyId,
      branch: branches[randInt(0, branches.length - 1)]._id,
      invoiceNumber: `INV-${String(i + 1001).padStart(5, '0')}`,
      invoiceType: Math.random() > 0.3 ? 'sale' : 'pos',
      customer: customers[randInt(0, customers.length - 2)]._id,
      invoiceDate,
      dueDate: new Date(invoiceDate.getTime() + 30 * 24 * 60 * 60 * 1000),
      items,
      subtotal: Math.round(subTotal),
      totalTax: Math.round(totalTax),
      discountAmount: 0,
      grandTotal: Math.round(grandTotal),
      paidAmount: Math.round(paidAmount),
      dueAmount: Math.round(grandTotal - paidAmount),
      paymentStatus,
      eInvoiceStatus: 'not_applicable'
    });
    invoiceCount++;
  }
  logger.log(`   ✅ ${invoiceCount} sales invoices created`);

  // ── Purchase Orders ─────────────────────────────────────────────────────────
  logger.log('\n🛒 Creating purchase orders...');
  let poCount = 0;
  for (let i = 0; i < 20; i++) {
    const items = randItems(true);
    const subTotal = items.reduce((s, it) => s + (it.subtotal || 0), 0);
    const totalTax = items.reduce((s, it) => s + (it.totalTax || 0), 0);
    const grandTotal = subTotal + totalTax;
    const daysAgo = randInt(0, 90);
    const orderDate = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
    const statuses = ['draft', 'sent', 'confirmed', 'received', 'closed'];
    const status = rand(statuses);

    await PurchaseOrder.create({
      company: companyId,
      branch: branches[0]._id,
      poNumber: `PO-${String(i + 1001).padStart(5, '0')}`,
      supplier: suppliers[randInt(0, suppliers.length - 1)]._id,
      orderDate,
      expectedDelivery: new Date(orderDate.getTime() + 7 * 24 * 60 * 60 * 1000),
      items,
      subtotal: Math.round(subTotal),
      totalTax: Math.round(totalTax),
      grandTotal: Math.round(grandTotal),
      status,
      paymentStatus: status === 'closed' ? 'paid' : 'unpaid',
      dueAmount: status === 'closed' ? 0 : Math.round(grandTotal)
    });
    poCount++;
  }
  logger.log(`   ✅ ${poCount} purchase orders created`);

  // ── Employees ──────────────────────────────────────────────────────────────
  logger.log('\n👨‍💼 Creating employees...');
  const depts = ['Sales', 'Purchase', 'Warehouse', 'Finance', 'HR', 'IT', 'Operations', 'Marketing'];
  const designations = {
    Sales: ['Sales Executive', 'Senior Sales Executive', 'Sales Manager'],
    Purchase: ['Purchase Officer', 'Purchase Manager'],
    Warehouse: ['Warehouse Staff', 'Warehouse Supervisor'],
    Finance: ['Accountant', 'Senior Accountant', 'Finance Manager'],
    HR: ['HR Executive', 'HR Manager'],
    IT: ['Developer', 'System Admin', 'IT Manager'],
    Operations: ['Operations Executive', 'Operations Manager'],
    Marketing: ['Marketing Executive', 'Digital Marketing Manager']
  };
  const empNames = [
    'Ravi Shankar', 'Anita Desai', 'Vijay Kumar', 'Sunita Rao', 'Mohan Lal',
    'Deepa Menon', 'Anil Kapoor', 'Sweta Joshi', 'Naresh Patel', 'Lakshmi Devi',
    'Santosh Singh', 'Pooja Sharma', 'Ramesh Babu', 'Geeta Pillai', 'Suresh Nair',
    'Anand Krishnan', 'Radha Murthy', 'Dinesh Rao', 'Kavya Reddy', 'Harish Kumar'
  ];

  let empNum = 1001;
  const employees = [];
  for (const empName of empNames) {
    const dept = rand(depts);
    const desig = rand(designations[dept]);
    const basic = randInt(20000, 80000);
    const emp = await Employee.create({
      company: companyId,
      branch: branches[randInt(0, branches.length - 1)]._id,
      employeeId: `EMP${String(empNum++).padStart(4, '0')}`,
      name: empName,
      email: `${empName.toLowerCase().replace(/ /g, '.')}@inventra.demo`,
      phone: `9${randInt(100000000, 999999999)}`,
      department: dept,
      designation: desig,
      jobTitle: desig,
      employmentType: 'full_time',
      joiningDate: new Date(Date.now() - randInt(30, 1200) * 24 * 60 * 60 * 1000),
      status: 'active',
      salary: { basic, hra: Math.round(basic * 0.4), da: Math.round(basic * 0.1), grossSalary: Math.round(basic * 1.5) },
      gender: Math.random() > 0.5 ? 'male' : 'female'
    });
    employees.push(emp);
  }
  logger.log(`   ✅ ${empNames.length} employees created`);

  // ── Attendance & Payroll ───────────────────────────────────────────────────
  logger.log('\n📅 Creating attendance & payroll...');
  const today = new Date();
  for (const emp of employees) {
    await Attendance.create({
      company: companyId,
      employee: emp._id,
      branch: emp.branch,
      date: today,
      status: Math.random() > 0.1 ? 'present' : 'leave',
      workingHours: 8
    });
    await Payroll.create({
      company: companyId,
      employee: emp._id,
      branch: emp.branch,
      month: today.getMonth() + 1,
      year: today.getFullYear(),
      basic: emp.salary.basic,
      grossSalary: emp.salary.grossSalary,
      netSalary: Math.round(emp.salary.grossSalary * 0.9),
      paymentStatus: 'paid'
    });
  }
  logger.log(`   ✅ Attendance & payroll records created`);

  // ── Manufacturing (BOM & Work Orders) ──────────────────────────────────────
  logger.log('\n⚙️ Creating manufacturing BOMs & work orders...');
  if (products.length >= 3) {
    const bom = await BOM.create({
      company: companyId,
      bomNumber: 'BOM-1001',
      name: `Assembly BOM for ${products[0].name}`,
      product: products[0]._id,
      quantity: 1,
      components: [
        { product: products[1]._id, quantity: 2, costPrice: products[1].costPrice },
        { product: products[2]._id, quantity: 1, costPrice: products[2].costPrice }
      ],
      totalCost: (products[1].costPrice * 2) + products[2].costPrice
    });
    const wo = await WorkOrder.create({
      company: companyId,
      branch: branches[0]._id,
      woNumber: 'WO-2001',
      bom: bom._id,
      product: products[0]._id,
      plannedQty: 50,
      producedQty: 30,
      status: 'in_progress',
      priority: 'high'
    });
    await ProductionRun.create({
      company: companyId,
      workOrder: wo._id,
      quantityProduced: 30,
      wasteQuantity: 2,
      laborHours: 12
    });
  }
  logger.log(`   ✅ Manufacturing records created`);

  // ── Assets & Contracts ─────────────────────────────────────────────────────
  logger.log('\n🖥️ Creating assets & contracts...');
  const assetTypes = ['computer', 'laptop', 'printer', 'vehicle', 'machine'];
  for (let i = 1; i <= 10; i++) {
    await Asset.create({
      company: companyId,
      branch: branches[0]._id,
      assetCode: `AST-${String(i + 100).padStart(4, '0')}`,
      name: `Enterprise ${rand(assetTypes)} #${i}`,
      assetType: rand(assetTypes),
      purchasePrice: randInt(25000, 150000),
      currentBookValue: randInt(15000, 100000),
      status: 'assigned',
      assignedTo: employees[randInt(0, employees.length - 1)]?._id
    });
  }
  await Contract.create({
    company: companyId,
    branch: branches[0]._id,
    contractNumber: 'CNT-5001',
    title: 'Annual IT Maintenance & Cloud Hosting Agreement',
    contractType: 'service',
    partyType: 'supplier',
    supplier: suppliers[0]?._id,
    startDate: new Date(),
    endDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
    contractValue: 500000,
    status: 'active'
  });
  logger.log(`   ✅ Assets & contracts created`);

  // ── CRM Leads ──────────────────────────────────────────────────────────────
  logger.log('\n🎯 Creating CRM leads...');
  const leadSources = ['website', 'referral', 'call', 'social_media', 'trade_show', 'other'];
  const leadStatuses = ['new', 'contacted', 'qualified', 'unqualified', 'converted', 'lost'];
  const leadNames = [
    'Digital Factory Co', 'NextGen Retail', 'Prime Logistics', 'Alpha Healthcare',
    'Beta Manufacturing', 'Gamma Exports', 'Delta Distributors', 'Epsilon Tech',
    'Zeta Wholesale', 'Eta Trading Company'
  ];

  for (const compName of leadNames) {
    await Lead.create({
      company: companyId,
      companyName: compName,
      name: `${rand(['Arun', 'Sundar', 'Priya', 'Raj', 'Meena'])} ${rand(['Kumar', 'Sharma', 'Patel', 'Nair', 'Iyer'])}`,
      email: `${compName.toLowerCase().replace(/ /g, '')}@example.in`,
      phone: `98${randInt(10000000, 99999999)}`,
      source: rand(leadSources),
      status: rand(leadStatuses),
      estimatedValue: randInt(50000, 2000000),
      priority: rand(['low', 'medium', 'high']),
      createdAt: new Date(Date.now() - randInt(0, 120) * 24 * 60 * 60 * 1000)
    });
  }
  logger.log(`   ✅ ${leadNames.length} CRM leads created`);

  // ── Summary ────────────────────────────────────────────────────────────────
  logger.log('\n' + '═'.repeat(60));
  logger.log('🎉 SEED COMPLETE — Inventra ERP X Demo Dataset');
  logger.log('═'.repeat(60));
  logger.log(`Company   : ${COMPANY_NAME}`);
  logger.log(`Admin     : ${ADMIN_EMAIL}`);
  logger.log(`Password  : ${ADMIN_PASS}`);
  logger.log(`\nOther logins:`);
  usersData.slice(1).forEach(u => logger.log(`  ${u.email} / ${u.password}`));
  logger.log('\nBackend URL: http://localhost:5000');
  logger.log('═'.repeat(60));

  await mongoose.disconnect();
  process.exit(0);
}

seed().catch(err => {
  logger.error('Seed failed:', err);
  process.exit(1);
});
