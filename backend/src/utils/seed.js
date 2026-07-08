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
  logger.log('\n👥 Creating demo users...');
  
  const usersData = [
    {
      name: 'Admin User',
      email: 'admin@erp.in',
      password: 'Admin@123',
      role: 'admin',
      isSuperAdmin: true
    },
    {
      name: 'Staff User',
      email: 'staff@erp.in',
      password: 'Staff@123',
      role: 'sales',
      isSuperAdmin: false
    }
  ];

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
  logger.log(`   ✅ ${usersData.length} users created`);

  // ── Summary ────────────────────────────────────────────────────────────────
  logger.log('\n' + '═'.repeat(60));
  logger.log('🎉 SEED COMPLETE — Inventra ERP X Clean Dataset');
  logger.log('═'.repeat(60));
  logger.log(`Company   : ${COMPANY_NAME}`);
  usersData.forEach(u => logger.log(`User      : ${u.email} / ${u.password}`));
  logger.log('\nBackend URL: http://localhost:5000');
  logger.log('═'.repeat(60));

  await mongoose.disconnect();
  process.exit(0);
}

seed().catch(err => {
  logger.error('Seed failed:', err);
  process.exit(1);
});
