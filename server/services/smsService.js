const axios = require('axios');

const isSmsConfigured = () => {
  const authKey = process.env.MSG91_AUTH_KEY;
  return (
    authKey &&
    !authKey.includes('YOUR_NEW_MSG91_AUTH_KEY') &&
    !authKey.includes('placeholder') &&
    authKey.length > 8
  );
};

/**
 * Send SMS notification via MSG91
 * @param {string|string[]} mobiles Recipient mobile number(s) (with country code or 10 digits)
 * @param {string} message SMS content
 */
async function sendSms({ mobiles, message }) {
  if (!mobiles || (Array.isArray(mobiles) && mobiles.length === 0)) {
    return { success: false, reason: 'No mobile numbers provided' };
  }

  const mobileList = Array.isArray(mobiles) ? mobiles : [mobiles];
  // Sanitize mobile numbers
  const cleanedMobiles = mobileList
    .map((m) => String(m).replace(/[^0-9]/g, ''))
    .filter((m) => m.length >= 10);

  if (cleanedMobiles.length === 0) {
    return { success: false, reason: 'No valid mobile numbers provided' };
  }

  if (isSmsConfigured()) {
    try {
      const authKey = process.env.MSG91_AUTH_KEY;
      const senderId = process.env.MSG91_SENDER_ID || 'BUSMATE';

      const response = await axios.post(
        'https://api.msg91.com/api/v2/sendsms',
        {
          sender: senderId,
          route: '4', // Transactional route
          country: '91',
          sms: [
            {
              message,
              to: cleanedMobiles,
            },
          ],
        },
        {
          headers: {
            authkey: authKey,
            'Content-Type': 'application/json',
          },
          timeout: 5000,
        }
      );

      console.log(`[SmsService] MSG91 SMS sent to ${cleanedMobiles.join(', ')}:`, response.data);
      return { success: true, data: response.data, mocked: false };
    } catch (err) {
      console.error('[SmsService] MSG91 SMS sending error:', err.response?.data || err.message);
      return { success: false, error: err.response?.data || err.message, mocked: false };
    }
  }

  // Graceful fallback logger
  console.log(`[SmsService - MOCK] To: ${cleanedMobiles.join(', ')} | MSG: ${message}`);
  return {
    success: true,
    mocked: true,
    message: 'SMS logged in mock mode. Configure MSG91_AUTH_KEY to send real SMS.',
  };
}

module.exports = {
  isSmsConfigured,
  sendSms,
};
