const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });
dotenv.config({ path: path.join(__dirname, '../../.env') });

const { connectDB } = require('../config/db');
const {
  ensureMultiCollegeCompatibility,
  HYDERABAD_STOPS,
  OFFICIAL_VCE_ROUTES,
} = require('./migrateMultiCollege');

async function seedData() {
  await ensureMultiCollegeCompatibility();
}

async function autoSeedIfEmpty() {
  await ensureMultiCollegeCompatibility();
}

if (require.main === module) {
  connectDB()
    .then(async () => {
      await ensureMultiCollegeCompatibility();
      process.exit(0);
    })
    .catch((error) => {
      console.error('Migration / import failed:', error);
      process.exit(1);
    });
}

module.exports = {
  seedData,
  autoSeedIfEmpty,
  HYDERABAD_STOPS,
  OFFICIAL_VCE_ROUTES,
};
