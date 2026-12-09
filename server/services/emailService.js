const nodemailer = require('nodemailer');

const isEmailConfigured = () => {
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_APP_PASSWORD;
  return (
    user &&
    pass &&
    !user.includes('your-email') &&
    !pass.includes('YOUR_NEW_GMAIL_APP_PASSWORD') &&
    !pass.includes('placeholder')
  );
};

let transporter = null;
if (isEmailConfigured()) {
  try {
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_APP_PASSWORD,
      },
    });
    console.log('[EmailService] Gmail SMTP transport configured successfully.');
  } catch (err) {
    console.warn('[EmailService] Error initializing Gmail transporter:', err.message);
  }
} else {
  console.log('[EmailService] Gmail SMTP credentials not fully configured. Using mock email logger.');
}

/**
 * Send an email notification
 * @param {string|string[]} to Recipient email or array of emails
 * @param {string} subject Email subject
 * @param {string} text Plain text content
 * @param {string} html Optional HTML content
 */
async function sendEmail({ to, subject, text, html }) {
  if (!to || (Array.isArray(to) && to.length === 0)) {
    return { success: false, reason: 'No recipient provided' };
  }

  const recipients = Array.isArray(to) ? to.join(', ') : to;

  if (transporter && isEmailConfigured()) {
    try {
      const info = await transporter.sendMail({
        from: `"CampusBus Smart Tracking" <${process.env.EMAIL_USER}>`,
        to: recipients,
        subject: `[CampusBus] ${subject}`,
        text,
        html: html || `<p>${text.replace(/\n/g, '<br/>')}</p>`,
      });
      console.log(`[EmailService] Sent email to ${recipients}: MessageId ${info.messageId}`);
      return { success: true, messageId: info.messageId, mocked: false };
    } catch (error) {
      console.error(`[EmailService] Failed to send email to ${recipients}:`, error.message);
      return { success: false, error: error.message, mocked: false };
    }
  }

  // Graceful development/test fallback
  console.log(`[EmailService - MOCK] To: ${recipients} | Subject: [CampusBus] ${subject} | Body: ${text.slice(0, 80)}...`);
  return {
    success: true,
    mocked: true,
    message: 'Email logged in mock mode. Configure EMAIL_USER and EMAIL_APP_PASSWORD to send real emails.',
  };
}

module.exports = {
  isEmailConfigured,
  sendEmail,
};
