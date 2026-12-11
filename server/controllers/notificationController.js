const Notification = require('../models/Notification');
const PushSubscription = require('../models/PushSubscription');
const { createAndSendNotification } = require('../services/notificationService');
const { getVapidPublicKey } = require('../services/pushService');
const { resolveAdminCollegeScope } = require('../middleware/auth');

/**
 * Get notifications for current user (scoped to user's college or global broadcasts)
 * GET /api/notifications
 */
exports.getNotifications = async (req, res) => {
  try {
    const user = req.user;
    const roleClause = {
      $or: [{ targetRole: 'all' }, { targetRole: user.role }, { targetUsers: user._id }],
    };

    const query =
      user.role === 'superadmin'
        ? roleClause
        : {
            $and: [
              roleClause,
              {
                $or: [
                  { collegeId: null },
                  ...(user.collegeId ? [{ collegeId: user.collegeId }] : []),
                  { targetUsers: user._id },
                ],
              },
            ],
          };

    const notifications = await Notification.find(query)
      .populate('bus', 'busNumber')
      .populate('route', 'name')
      .sort({ createdAt: -1 })
      .limit(50);

    const unreadCount = notifications.filter(
      (n) => !n.isReadBy.some((uid) => String(uid) === String(user._id))
    ).length;

    return res.status(200).json({
      success: true,
      count: notifications.length,
      unreadCount,
      notifications,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Mark a notification as read
 * PUT /api/notifications/:id/read
 */
exports.markAsRead = async (req, res) => {
  try {
    const notif = await Notification.findById(req.params.id);
    if (!notif) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }

    if (!notif.isReadBy.includes(req.user._id)) {
      notif.isReadBy.push(req.user._id);
      await notif.save();
    }

    return res.status(200).json({
      success: true,
      message: 'Notification marked as read.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Mark all notifications as read for current user
 * PUT /api/notifications/read-all
 */
exports.markAllAsRead = async (req, res) => {
  try {
    const userId = req.user._id;
    await Notification.updateMany(
      {
        $or: [{ targetRole: 'all' }, { targetRole: req.user.role }, { targetUsers: userId }],
        isReadBy: { $ne: userId },
      },
      {
        $addToSet: { isReadBy: userId },
      }
    );

    return res.status(200).json({
      success: true,
      message: 'All notifications marked as read.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Broadcast announcement (Admin scoped to college, Superadmin can select college or global)
 * POST /api/notifications/broadcast
 */
exports.broadcastAnnouncement = async (req, res) => {
  try {
    const { title, message, priority, targetRole, busId, routeId, channels, collegeId: bodyCollegeId } = req.body;

    if (!title || !message) {
      return res.status(400).json({
        success: false,
        message: 'Title and message are required.',
      });
    }

    const collegeId = resolveAdminCollegeScope(req, bodyCollegeId);

    const notif = await createAndSendNotification({
      collegeId: collegeId || null,
      title,
      message,
      type: 'announcement',
      priority: priority || 'normal',
      targetRole: targetRole || 'all',
      busId: busId || null,
      routeId: routeId || null,
      channels: channels || { inApp: true, email: false, sms: false },
    });

    return res.status(201).json({
      success: true,
      message: 'Announcement broadcast successfully.',
      notification: notif,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.getVapidPublicKey = (req, res) => {
  const publicKey = getVapidPublicKey();
  return res.status(200).json({
    success: Boolean(publicKey),
    publicKey,
    enabled: Boolean(publicKey),
  });
};

exports.subscribePush = async (req, res) => {
  try {
    const { subscription, preferences } = req.body;
    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
      return res.status(400).json({ success: false, message: 'Valid PushSubscription object is required.' });
    }

    const updated = await PushSubscription.findOneAndUpdate(
      { endpoint: subscription.endpoint },
      {
        user: req.user._id,
        collegeId: req.user.collegeId || null,
        role: req.user.role,
        endpoint: subscription.endpoint,
        keys: subscription.keys,
        userAgent: req.headers['user-agent'] || '',
        active: true,
        ...(preferences ? { preferences } : {}),
      },
      { upsert: true, new: true }
    );

    return res.status(200).json({
      success: true,
      message: 'Push notifications enabled for this device.',
      subscription: { _id: updated._id, preferences: updated.preferences },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.updatePushPreferences = async (req, res) => {
  try {
    const { preferences } = req.body;
    if (!preferences || typeof preferences !== 'object') {
      return res.status(400).json({ success: false, message: 'Preferences object is required.' });
    }

    const allowedKeys = [
      'tripStarted',
      'busApproaching',
      'etaDelay',
      'tripCancelled',
      'routeChanges',
      'driverRequests',
    ];
    const cleanPrefs = {};
    for (const k of allowedKeys) {
      if (preferences[k] !== undefined) cleanPrefs[`preferences.${k}`] = Boolean(preferences[k]);
    }

    await PushSubscription.updateMany({ user: req.user._id }, { $set: cleanPrefs });

    const subs = await PushSubscription.find({ user: req.user._id }).select('preferences active').lean();
    return res.status(200).json({
      success: true,
      message: 'Notification preferences saved.',
      preferences: subs[0]?.preferences || preferences,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.getPushStatus = async (req, res) => {
  try {
    const subs = await PushSubscription.find({ user: req.user._id, active: true })
      .select('preferences endpoint createdAt')
      .lean();
    return res.status(200).json({
      success: true,
      subscribed: subs.length > 0,
      devicesCount: subs.length,
      preferences: subs[0]?.preferences || {
        tripStarted: true,
        busApproaching: true,
        etaDelay: true,
        tripCancelled: true,
        routeChanges: true,
        driverRequests: true,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.unsubscribePush = async (req, res) => {
  try {
    const { endpoint } = req.body || {};
    const filter = endpoint ? { user: req.user._id, endpoint } : { user: req.user._id };
    await PushSubscription.deleteMany(filter);
    return res.status(200).json({ success: true, message: 'Push notifications disabled.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
