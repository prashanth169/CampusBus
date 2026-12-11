const Notification = require('../models/Notification');
const User = require('../models/User');
const Student = require('../models/Student');
const { sendEmail } = require('./emailService');
const { sendSms } = require('./smsService');
const { sendWebPushAlert } = require('./pushService');

let socketIO = null;

const setSocketIO = (io) => {
  socketIO = io;
};

/**
 * Dispatch notification across channels (In-App, Email, SMS)
 */
async function createAndSendNotification({
  collegeId = null,
  title,
  message,
  type = 'announcement',
  priority = 'normal',
  targetRole = 'all',
  targetUsers = [],
  busId = null,
  routeId = null,
  dedupKey = null,
  dedupTtlMs = 180000,
  url = '/',
  channels = { inApp: true, push: true, email: false, sms: false },
}) {
  try {
    // 1. Persist notification in DB
    const notif = await Notification.create({
      collegeId: collegeId || null,
      title,
      message,
      type,
      priority,
      targetRole,
      targetUsers,
      bus: busId,
      route: routeId,
      deliveryChannels: {
        inApp: channels.inApp !== false,
        push: channels.push !== false,
        email: Boolean(channels.email),
        sms: Boolean(channels.sms),
      },
    });

    // 2. Real-time emit via Socket.IO
    if (socketIO) {
      const payload = {
        _id: notif._id,
        title,
        message,
        type,
        priority,
        targetRole,
        busId,
        routeId,
        createdAt: notif.createdAt,
      };

      if (busId) {
        socketIO.to(`bus_${busId}`).emit('new_notification', payload);
      }
      if (targetRole === 'all') {
        socketIO.emit('new_notification', payload);
      } else {
        socketIO.to(`role_${targetRole}`).emit('new_notification', payload);
      }

      for (const uid of targetUsers) {
        socketIO.to(`user_${uid}`).emit('new_notification', payload);
      }
    }

    // 3. Email Dispatch if requested
    let emailSent = false;
    if (channels.email) {
      let recipientEmails = [];
      if (targetUsers.length > 0) {
        const users = await User.find({ _id: { $in: targetUsers } }).select('email');
        recipientEmails = users.map((u) => u.email).filter(Boolean);
      } else if (busId) {
        // Find students on this bus
        const students = await Student.find({ assignedBus: busId }).populate('user', 'email');
        recipientEmails = students.map((s) => s.user?.email).filter(Boolean);
      } else if (targetRole !== 'all') {
        const users = await User.find({ role: targetRole }).select('email');
        recipientEmails = users.map((u) => u.email).filter(Boolean);
      }

      if (recipientEmails.length > 0) {
        const emailRes = await sendEmail({
          to: recipientEmails,
          subject: title,
          text: message,
        });
        emailSent = emailRes.success;
      }
    }

    // 4. Web Push Notification Dispatch
    let pushSentCount = 0;
    if (channels.push !== false) {
      const pushRes = await sendWebPushAlert({
        title,
        message,
        type,
        targetRole,
        targetUsers,
        collegeId,
        url,
        dedupKey: dedupKey || (busId ? `${type}_${busId}` : null),
        dedupTtlMs,
      });
      pushSentCount = pushRes.sent || 0;
    }

    // 5. SMS Dispatch if requested
    let smsSent = false;
    if (channels.sms) {
      let recipientMobiles = [];
      if (targetUsers.length > 0) {
        const users = await User.find({ _id: { $in: targetUsers } }).select('mobileNumber');
        recipientMobiles = users.map((u) => u.mobileNumber).filter(Boolean);
      } else if (busId) {
        const students = await Student.find({ assignedBus: busId }).populate('user', 'mobileNumber');
        recipientMobiles = students.map((s) => s.user?.mobileNumber || s.guardianPhone).filter(Boolean);
      }

      if (recipientMobiles.length > 0) {
        const smsRes = await sendSms({
          mobiles: recipientMobiles,
          message: `${title}: ${message}`,
        });
        smsSent = smsRes.success;
      }
    }

    // Update delivery status
    notif.deliveryStatus = {
      emailSent,
      smsSent,
      log: `Email: ${emailSent ? 'Sent' : 'Skipped/Failed'}, SMS: ${smsSent ? 'Sent' : 'Skipped/Failed'}, Push: ${pushSentCount}`,
    };
    await notif.save();

    return notif;
  } catch (error) {
    console.error('[NotificationService] Error creating notification:', error.message);
    return null;
  }
}

module.exports = {
  setSocketIO,
  createAndSendNotification,
};
