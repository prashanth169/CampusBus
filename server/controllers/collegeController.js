const College = require('../models/College');
const Route = require('../models/Route');
const Bus = require('../models/Bus');
const { fuzzyFilterAndRank } = require('../utils/fuzzySearch');
const { assertCollegeAccess } = require('../middleware/auth');

/**
 * List active & approved colleges (publicly accessible for registration, login, and student bus search)
 * GET /api/colleges?search=...
 */
exports.getColleges = async (req, res) => {
  try {
    const { search, includeInactive } = req.query;
    const query = {};

    if (!includeInactive || req.user?.role !== 'superadmin') {
      query.status = 'approved';
      query.isActive = { $ne: false };
    }

    let colleges = await College.find(query)
      .select('collegeName code location address city state latitude longitude status isActive')
      .sort({ collegeName: 1 })
      .lean();

    if (search && search.trim()) {
      colleges = fuzzyFilterAndRank(colleges, search.trim(), (c) => [
        c.collegeName,
        c.code,
        c.location,
        c.city,
      ]);
    }

    return res.status(200).json({
      success: true,
      count: colleges.length,
      colleges,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get single college details + public route/bus summary
 * GET /api/colleges/:id
 */
exports.getCollegeById = async (req, res) => {
  try {
    const college = await College.findById(req.params.id).select(
      'collegeName code location address city state latitude longitude status isActive'
    );
    if (!college) {
      return res.status(404).json({ success: false, message: 'College not found.' });
    }

    const [busCount, routeCount] = await Promise.all([
      Bus.countDocuments({ collegeId: college._id }),
      Route.countDocuments({ collegeId: college._id, active: true }),
    ]);

    return res.status(200).json({
      success: true,
      college,
      stats: { busCount, routeCount },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Create a new college (Superadmin backend operation only)
 * POST /api/colleges
 */
exports.createCollege = async (req, res) => {
  try {
    const { collegeName, code, location, address, city, state, latitude, longitude, contactEmail, contactPhone } =
      req.body;

    if (!collegeName || !collegeName.trim()) {
      return res.status(400).json({ success: false, message: 'College name is required.' });
    }

    const existing = await College.findOne({
      collegeName: { $regex: `^${collegeName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
    });
    if (existing) {
      return res.status(400).json({ success: false, message: 'A college with this name already exists.' });
    }

    const college = await College.create({
      collegeName: collegeName.trim(),
      code: code ? code.trim().toUpperCase() : undefined,
      location: location || '',
      address: address || '',
      city: city || 'Hyderabad',
      state: state || 'Telangana',
      latitude: latitude !== undefined && latitude !== null ? Number(latitude) : null,
      longitude: longitude !== undefined && longitude !== null ? Number(longitude) : null,
      contactEmail: contactEmail || '',
      contactPhone: contactPhone || '',
      status: 'approved',
      isActive: true,
      createdBy: req.user?._id || null,
    });

    return res.status(201).json({
      success: true,
      message: 'College created successfully.',
      college,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update college details (Assigned college admin or superadmin)
 * PUT /api/colleges/:id
 */
exports.updateCollege = async (req, res) => {
  try {
    const college = await College.findById(req.params.id);
    if (!college) {
      return res.status(404).json({ success: false, message: 'College not found.' });
    }

    if (!assertCollegeAccess(req, college._id)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You can only update your assigned college.',
      });
    }

    const { collegeName, code, location, address, city, state, latitude, longitude, contactEmail, contactPhone, isActive } =
      req.body;

    if (collegeName) college.collegeName = collegeName.trim();
    if (code !== undefined) college.code = code ? code.trim().toUpperCase() : undefined;
    if (location !== undefined) college.location = location;
    if (address !== undefined) college.address = address;
    if (city !== undefined) college.city = city;
    if (state !== undefined) college.state = state;
    if (latitude !== undefined) college.latitude = latitude !== null ? Number(latitude) : null;
    if (longitude !== undefined) college.longitude = longitude !== null ? Number(longitude) : null;
    if (contactEmail !== undefined) college.contactEmail = contactEmail;
    if (contactPhone !== undefined) college.contactPhone = contactPhone;
    if (isActive !== undefined && req.user.role === 'superadmin') college.isActive = Boolean(isActive);

    await college.save();

    return res.status(200).json({
      success: true,
      message: 'College updated successfully.',
      college,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
