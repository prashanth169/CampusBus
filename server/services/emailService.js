const nodemailer = require('nodemailer');
const axios = require('axios');

const getSenderAddress = () =>
  (process.env.EMAIL_FROM || process.env.EMAIL_USER || 'campusbusmate@gmail.com').trim();

const getSmtpUser = () => (process.env.EMAIL_USER || '').trim();
const getSmtpPass = () => String(process.env.EMAIL_APP_PASSWORD || '').replace(/\s+/g, '');

const isSmtpConfigured = () => {
  const user = getSmtpUser();
  const pass = getSmtpPass();
  return Boolean(
    user &&
      pass &&
      !user.includes('your-email') &&
      !pass.includes('YOUR_') &&
      !pass.includes('placeholder')
  );
};

const isBrevoConfigured = () => {
  const key = (process.env.BREVO_API_KEY || '').trim();
  return Boolean(key && !key.includes('your-') && !key.includes('YOUR_') && !key.includes('placeholder'));
};

const isEmailConfigured = () => isSmtpConfigured() || isBrevoConfigured();

function createSmtpTransporter() {
  if (!isSmtpConfigured()) return null;
  const host = (process.env.EMAIL_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.EMAIL_PORT) || 465;
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 12000,
    auth: {
      user: getSmtpUser(),
      pass: getSmtpPass(),
    },
  });
}

let transporter = createSmtpTransporter();

async function sendViaBrevo({ sender, recipients, subject, text, html }) {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const response = await axios.post(
    'https://api.brevo.com/v3/smtp/email',
    {
      sender: { name: 'CampusBus', email: sender },
      to: recipients.map((email) => ({ email })),
      subject: `[CampusBus] ${subject}`,
      textContent: text,
      htmlContent: html || `<p>${String(text || '').replace(/\n/g, '<br/>')}</p>`,
    },
    {
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
      },
      timeout: 12000,
    }
  );

  const messageId = response.data?.messageId;
  if (!messageId) {
    return { success: false, error: 'Transactional mail relay did not confirm delivery.', mocked: false };
  }
  return { success: true, provider: 'brevo_api', messageId, mocked: false };
}

/**
 * Send real email via Nodemailer SMTP (EMAIL_USER / EMAIL_APP_PASSWORD),
 * with transactional HTTPS relay fallback (BREVO_API_KEY) for hosting compatibility.
 * Never logs credentials or OTPs and never fakes success.
 */
async function sendEmail({ to, subject, text, html }) {
  if (!to || (Array.isArray(to) && to.length === 0)) {
    return { success: false, error: 'Recipient email address is required.', mocked: false };
  }

  const recipients = (Array.isArray(to) ? to : String(to).split(','))
    .map((e) => e.trim())
    .filter(Boolean);
  if (recipients.length === 0) {
    return { success: false, error: 'Valid recipient email address is required.', mocked: false };
  }

  if (!isEmailConfigured()) {
    return {
      success: false,
      error: 'Email service not configured. Set EMAIL_USER/EMAIL_APP_PASSWORD or BREVO_API_KEY on the server.',
      mocked: false,
    };
  }

  const sender = getSenderAddress();
  let smtpError = null;

  if (isSmtpConfigured()) {
    if (!transporter) transporter = createSmtpTransporter();
    try {
      const info = await transporter.sendMail({
        from: `"CampusBus" <${sender}>`,
        to: recipients.join(', '),
        subject: `[CampusBus] ${subject}`,
        text,
        html: html || `<p>${String(text || '').replace(/\n/g, '<br/>')}</p>`,
      });
      if (info && info.messageId) {
        return { success: true, provider: 'smtp', messageId: info.messageId, mocked: false };
      }
      smtpError = 'SMTP server did not return a message ID.';
    } catch (err) {
      smtpError = err.message;
      console.error(`[EmailService] SMTP delivery error for ${recipients[0]}: ${err.message}`);
    }
  }

  if (isBrevoConfigured()) {
    try {
      return await sendViaBrevo({ sender, recipients, subject, text, html });
    } catch (err) {
      const relayErr = err.response?.data?.message || err.message;
      console.error(`[EmailService] Relay delivery error for ${recipients[0]}: ${relayErr}`);
      return {
        success: false,
        error: `Email delivery failed (${smtpError ? `SMTP: ${smtpError}; ` : ''}Relay: ${relayErr}).`,
        mocked: false,
      };
    }
  }

  return {
    success: false,
    error: `SMTP email delivery failed: ${smtpError || 'Invalid SMTP configuration.'}`,
    mocked: false,
  };
}

module.exports = {
  isEmailConfigured,
  isGmailConfigured: isSmtpConfigured,
  isSmtpConfigured,
  isBrevoConfigured,
  sendEmail,
};
