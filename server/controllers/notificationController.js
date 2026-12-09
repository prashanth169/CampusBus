const Notification = require('../models/Notification');
const { createAndSendNotification } = require('../services/notificationService');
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
