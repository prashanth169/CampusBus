const nodemailer = require('nodemailer');

const isBrevoConfigured = () => {
  const key = (process.env.BREVO_API_KEY || '').trim();
  return Boolean(key && !key.includes('your-brevo') && !key.includes('placeholder'));
};

const isGmailConfigured = () => {
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_APP_PASSWORD;
  return Boolean(
    user &&
    pass &&
    !user.includes('your-email') &&
    !pass.includes('YOUR_NEW_GMAIL_APP_PASSWORD') &&
    !pass.includes('placeholder')
  );
};

const isEmailConfigured = () => isBrevoConfigured() || isGmailConfigured();

let transporter = null;
if (isGmailConfigured()) {
  try {
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_APP_PASSWORD,
      },
    });
    console.log('[EmailService] Gmail SMTP fallback transport initialized.');
  } catch (err) {
    console.warn('[EmailService] Error initializing Gmail transporter:', err.message);
  }
}

if (isBrevoConfigured()) {
  console.log('[EmailService] Brevo transactional email API configured as primary provider.');
} else if (!isGmailConfigured()) {
  console.log('[EmailService] No email provider configured. Using mock email logger.');
}

async function sendViaBrevo({ recipientsArray, subject, text, html }) {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const senderEmail = (process.env.EMAIL_USER || 'campusbusmate@gmail.com').trim();
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': apiKey,
    },
    body: JSON.stringify({
      sender: {
        name: 'Campus Bus Mate',
        email: senderEmail,
      },
      to: recipientsArray.map((email) => ({ email })),
      subject: `[CampusBus] ${subject}`,
      textContent: text,
      htmlContent: html || `<p>${String(text || '').replace(/\n/g, '<br/>')}</p>`,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg = data.message || data.code || `Brevo HTTP ${response.status}`;
    throw new Error(errMsg);
  }
  return {
    success: true,
    provider: 'brevo',
    messageId: data.messageId || data.messageIds?.[0] || 'brevo-sent',
    mocked: false,
  };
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

  const recipientsArray = (Array.isArray(to) ? to : String(to).split(','))
    .map((e) => e.trim())
    .filter(Boolean);
  if (recipientsArray.length === 0) {
    return { success: false, reason: 'No valid recipient provided' };
  }
  const recipients = recipientsArray.join(', ');

  let lastError = null;

  // 1. Primary: Brevo HTTP API (reliable even when Gmail SMTP app password fails)
  if (isBrevoConfigured()) {
    try {
      const brevoRes = await sendViaBrevo({ recipientsArray, subject, text, html });
      console.log(`[EmailService] Sent email via Brevo to ${recipients}: MessageId ${brevoRes.messageId}`);
      return brevoRes;
    } catch (error) {
      lastError = error.message;
      console.error(`[EmailService] Brevo delivery failed for ${recipients}:`, error.message);
    }
  }

  // 2. Fallback: Gmail SMTP via Nodemailer
  if (transporter && isGmailConfigured()) {
    try {
      const info = await transporter.sendMail({
        from: `"Campus Bus Mate" <${process.env.EMAIL_USER}>`,
        to: recipients,
        subject: `[CampusBus] ${subject}`,
        text,
        html: html || `<p>${String(text || '').replace(/\n/g, '<br/>')}</p>`,
      });
      console.log(`[EmailService] Sent email via Gmail SMTP to ${recipients}: MessageId ${info.messageId}`);
      return { success: true, provider: 'gmail', messageId: info.messageId, mocked: false };
    } catch (error) {
      lastError = lastError ? `${lastError}; Gmail SMTP: ${error.message}` : error.message;
      console.error(`[EmailService] Gmail SMTP failed for ${recipients}:`, error.message);
    }
  }

  if (isEmailConfigured()) {
    return { success: false, error: lastError || 'Email delivery failed', mocked: false };
  }

  // Graceful unconfigured development fallback
  console.log(`[EmailService - MOCK] To: ${recipients} | Subject: [CampusBus] ${subject}`);
  return {
    success: true,
    mocked: true,
    message: 'Email logged in mock mode. Configure BREVO_API_KEY or EMAIL_USER/EMAIL_APP_PASSWORD to send real emails.',
  };
}

module.exports = {
  isEmailConfigured,
  isBrevoConfigured,
  isGmailConfigured,
  sendEmail,
};
