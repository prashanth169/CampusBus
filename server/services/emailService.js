const nodemailer = require('nodemailer');
const axios = require('axios');

const getSenderEmail = () => (process.env.EMAIL_USER || 'campusbusmate@gmail.com').trim();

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

const isBrevoConfigured = () => {
  const key = (process.env.BREVO_API_KEY || '').trim();
  return Boolean(key && !key.includes('your-') && !key.includes('placeholder'));
};

const isEmailConfigured = () => isGmailConfigured() || isBrevoConfigured();

function createGmailTransporter() {
  if (!isGmailConfigured()) return null;
  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 12000,
    auth: {
      user: getSenderEmail(),
      pass: String(process.env.EMAIL_APP_PASSWORD).replace(/\s+/g, ''),
    },
  });
}

let transporter = createGmailTransporter();
if (transporter) {
  console.log(`[EmailService] Gmail SMTP configured for ${getSenderEmail()}.`);
} else {
  console.warn('[EmailService] Gmail SMTP credentials missing (EMAIL_USER / EMAIL_APP_PASSWORD).');
}
if (isBrevoConfigured()) {
  console.log('[EmailService] Brevo HTTPS transactional mail relay available.');
}

async function sendViaBrevoApi({ sender, recipientsArray, subject, text, html }) {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  if (!apiKey) return { success: false, error: 'Brevo API key not configured.', mocked: false };

  const resp = await axios.post(
    'https://api.brevo.com/v3/smtp/email',
    {
      sender: { name: 'CampusBus', email: sender },
      to: recipientsArray.map((email) => ({ email })),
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

  const messageId = resp.data?.messageId;
  if (!messageId) {
    return { success: false, error: 'Brevo API did not confirm message submission.', mocked: false };
  }
  return {
    success: true,
    provider: 'brevo_api',
    messageId,
    mocked: false,
  };
}

/**
 * Send real email through Gmail SMTP Nodemailer (primary), with Brevo HTTPS transactional relay
 * if Gmail SMTP fails or outbound SMTP ports/credentials are restricted on hosting.
 * Never fakes success with mock delivery.
 */
async function sendEmail({ to, subject, text, html }) {
  if (!to || (Array.isArray(to) && to.length === 0)) {
    return { success: false, error: 'No recipient email address provided.', mocked: false };
  }

  const recipientsArray = (Array.isArray(to) ? to : String(to).split(','))
    .map((e) => e.trim())
    .filter(Boolean);
  if (recipientsArray.length === 0) {
    return { success: false, error: 'No valid recipient email address provided.', mocked: false };
  }

  if (!isEmailConfigured()) {
    return {
      success: false,
      error: 'Email delivery is unavailable: configure EMAIL_USER/EMAIL_APP_PASSWORD or BREVO_API_KEY on the server.',
      mocked: false,
    };
  }

  const sender = getSenderEmail();
  let gmailError = null;

  if (isGmailConfigured()) {
    if (!transporter) transporter = createGmailTransporter();
    try {
      const info = await transporter.sendMail({
        from: `"CampusBus" <${sender}>`,
        to: recipientsArray.join(', '),
        subject: `[CampusBus] ${subject}`,
        text,
        html: html || `<p>${String(text || '').replace(/\n/g, '<br/>')}</p>`,
      });

      if (info && info.messageId) {
        console.log(`[EmailService] Sent email via Gmail SMTP (${sender}) to ${recipientsArray.join(', ')}: ${info.messageId}`);
        return {
          success: true,
          provider: 'gmail_smtp',
          messageId: info.messageId,
          mocked: false,
        };
      }
      gmailError = 'Gmail SMTP did not confirm message submission.';
    } catch (error) {
      gmailError = error.message;
      console.error(`[EmailService] Gmail SMTP failed for ${recipientsArray.join(', ')}:`, error.message);
    }
  }

  // Real transactional HTTPS email delivery fallback via Brevo API
  if (isBrevoConfigured()) {
    try {
      const brevoRes = await sendViaBrevoApi({ sender, recipientsArray, subject, text, html });
      if (brevoRes.success) {
        console.log(`[EmailService] Sent email via Brevo API (${sender}) to ${recipientsArray.join(', ')}: ${brevoRes.messageId}`);
        return brevoRes;
      }
      return brevoRes;
    } catch (brevoErr) {
      const msg = brevoErr.response?.data?.message || brevoErr.message;
      console.error(`[EmailService] Brevo API failed for ${recipientsArray.join(', ')}:`, msg);
      return {
        success: false,
        error: `Email delivery failed (Gmail: ${gmailError || 'unconfigured'}; Brevo: ${msg})`,
        mocked: false,
      };
    }
  }

  return {
    success: false,
    error: `Gmail SMTP delivery failed: ${gmailError || 'Unconfigured'}`,
    mocked: false,
  };
}

module.exports = {
  isEmailConfigured,
  isGmailConfigured,
  isBrevoConfigured,
  sendEmail,
};
