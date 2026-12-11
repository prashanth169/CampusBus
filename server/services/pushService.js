const webpush = require('web-push');
const PushSubscription = require('../models/PushSubscription');

let vapidReady = false;
const dedupCache = new Map(); // dedupKey -> timestampMs

function ensureVapidConfigured() {
  if (vapidReady) return true;
  const pub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const priv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subj = (process.env.VAPID_SUBJECT || 'mailto:campusbusmate@gmail.com').trim();
  if (!pub || !priv) return false;
  try {
    webpush.setVapidDetails(subj, pub, priv);
    vapidReady = true;
    return true;
  } catch (err) {
    console.warn('[PushService] Invalid VAPID configuration:', err.message);
    return false;
  }
}

function getVapidPublicKey() {
  return (process.env.VAPID_PUBLIC_KEY || '').trim() || null;
}

function mapNotificationTypeToPrefKey(type) {
  switch (type) {
    case 'trip_started':
      return 'tripStarted';
    case 'approaching_stop':
      return 'busApproaching';
    case 'delay':
      return 'etaDelay';
    case 'trip_cancelled':
      return 'tripCancelled';
    case 'route_change':
      return 'routeChanges';
    case 'driver_request':
      return 'driverRequests';
    default:
      return null;
  }
}

function shouldSkipDuplicate(dedupKey, ttlMs = 180000) {
  if (!dedupKey) return false;
  const now = Date.now();
  const prev = dedupCache.get(dedupKey);
  if (prev && now - prev < ttlMs) return true;
  dedupCache.set(dedupKey, now);
  if (dedupCache.size > 1000) {
    for (const [k, ts] of dedupCache.entries()) {
      if (now - ts >= ttlMs) dedupCache.delete(k);
    }
  }
  return false;
}

/**
 * Send Web Push alerts to matching active subscriptions respecting user preferences & dedup window.
 */
async function sendWebPushAlert({
  title,
  message,
  type = 'announcement',
  targetRole = 'all',
  targetUsers = [],
  collegeId = null,
  url = '/',
  dedupKey = null,
  dedupTtlMs = 180000,
}) {
  if (!ensureVapidConfigured()) {
    return { sent: 0, skipped: true, reason: 'VAPID keys not configured' };
  }
  if (shouldSkipDuplicate(dedupKey, dedupTtlMs)) {
    return { sent: 0, skipped: true, reason: 'Duplicate alert throttled' };
  }

  const query = { active: true };
  if (Array.isArray(targetUsers) && targetUsers.length > 0) {
    query.user = { $in: targetUsers };
  } else {
    if (targetRole && targetRole !== 'all') {
      query.role = targetRole;
    }
    if (collegeId) {
      query.collegeId = collegeId;
    }
  }

  const prefKey = mapNotificationTypeToPrefKey(type);
  if (prefKey) {
    query[`preferences.${prefKey}`] = { $ne: false };
  }

  const subscriptions = await PushSubscription.find(query).lean();
  if (subscriptions.length === 0) return { sent: 0 };

  const payload = JSON.stringify({
    title,
    body: message,
    type,
    url,
    tag: dedupKey || `${type}_${Date.now()}`,
    timestamp: Date.now(),
  });

  let sentCount = 0;
  for (const sub of subscriptions) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: sub.keys },
        payload,
        { TTL: 300 }
      );
      sentCount += 1;
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) {
        await PushSubscription.deleteOne({ _id: sub._id }).catch(() => {});
      }
    }
  }

  return { sent: sentCount };
}

module.exports = {
  ensureVapidConfigured,
  getVapidPublicKey,
  sendWebPushAlert,
};
