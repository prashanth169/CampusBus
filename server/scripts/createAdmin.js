const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.join(__dirname, '../.env') });
dotenv.config({ path: path.join(__dirname, '../../.env') });

const User = require('../models/User');
const College = require('../models/College');
const { validateEmail, validatePasswordStrength } = require('../utils/validators');

function parseArgs(argv) {
  const args = {};
  for (const arg of argv.slice(2)) {
    if (arg.startsWith('--')) {
      const [key, ...rest] = arg.slice(2).split('=');
      args[key] = rest.join('=');
    }
  }
  return args;
}

/**
 * Backend-only College Administrator Creation Script
 * Usage:
 *   node scripts/createAdmin.js --name="Admin Name" --email="admin@college.edu" --password="StrongPassword@123" --college="CBIT" --mobile="+919848000000"
 */
async function createAdmin() {
  try {
    const args = parseArgs(process.argv);
    const email = (args.email || process.env.ADMIN_EMAIL || '').toLowerCase().trim();
    const fullName = (args.name || process.env.ADMIN_NAME || '').trim();
    const password = args.password || process.env.ADMIN_PASSWORD || '';
    const collegeQuery = (args.college || process.env.ADMIN_COLLEGE || '').trim();
    const mobileNumber = (args.mobile || process.env.ADMIN_MOBILE || '').trim();

    if (!email || !fullName || !password || !collegeQuery) {
      console.error(
        'Usage: node scripts/createAdmin.js --name="Full Name" --email="admin@college.edu" --password="Strong@Password1" --college="College Name" [--mobile="+91..."]'
      );
      process.exit(1);
    }

    if (!validateEmail(email)) {
      console.error('Error: Invalid email address.');
      process.exit(1);
    }

    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      console.error('Error:', strength.message);
      process.exit(1);
    }

    await mongoose.connect(process.env.MONGODB_URI);

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      console.log(`Account already exists for ${email} (role: ${existingUser.role}). Preserving existing account.`);
      return;
    }

    // Find existing college (case-insensitive) or create new approved college record
    const escaped = collegeQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let college = await College.findOne({
      $or: [
        { collegeName: { $regex: `^${escaped}$`, $options: 'i' } },
        { code: { $regex: `^${escaped}$`, $options: 'i' } },
      ],
    });

    if (!college) {
      college = await College.create({
        collegeName: collegeQuery,
        location: args.location || 'Hyderabad',
        city: args.city || 'Hyderabad',
        state: args.state || 'Telangana',
        contactEmail: email,
        status: 'approved',
        isActive: true,
      });
      console.log(`Created new college record: ${college.collegeName} (${college._id})`);
    }

    const adminUser = await User.create({
      fullName,
      email,
      password,
      role: 'admin',
      mobileNumber: mobileNumber || undefined,
      collegeId: college._id,
      collegeName: college.collegeName,
      emailVerified: true,
      approvalStatus: 'approved',
      approvalReason: 'Created via backend createAdmin script',
      approvedAt: new Date(),
      isActive: true,
    });

    if (!college.adminId) {
      college.adminId = adminUser._id;
      await college.save();
    }

    console.log(`Administrator account created successfully for ${college.collegeName}: ${adminUser.email}`);
  } catch (error) {
    console.error('Error creating administrator:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  createAdmin();
}

module.exports = { createAdmin };
