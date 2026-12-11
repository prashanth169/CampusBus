const nodemailer = require('nodemailer');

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

const isEmailConfigured = () => isGmailConfigured();

function createGmailTransporter() {
  if (!isGmailConfigured()) return null;
  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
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

/**
 * Send real email strictly through configured Gmail SMTP Nodemailer transport.
 * Never fakes success with mock delivery when SMTP is unconfigured or rejected.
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

  if (!isGmailConfigured()) {
    return {
      success: false,
      error: 'Email delivery is unavailable: configure EMAIL_USER and EMAIL_APP_PASSWORD on the server.',
      mocked: false,
    };
  }

  if (!transporter) {
    transporter = createGmailTransporter();
  }

  try {
    const sender = getSenderEmail();
    const info = await transporter.sendMail({
      from: `"CampusBus" <${sender}>`,
      to: recipientsArray.join(', '),
      subject: `[CampusBus] ${subject}`,
      text,
      html: html || `<p>${String(text || '').replace(/\n/g, '<br/>')}</p>`,
    });

    if (!info || !info.messageId) {
      return {
        success: false,
        error: 'Gmail SMTP did not confirm message submission.',
        mocked: false,
      };
    }

    console.log(`[EmailService] Sent email via Gmail SMTP (${sender}) to ${recipientsArray.join(', ')}: ${info.messageId}`);
    return {
      success: true,
      provider: 'gmail_smtp',
      messageId: info.messageId,
      mocked: false,
    };
  } catch (error) {
    console.error(`[EmailService] Gmail SMTP failed for ${recipientsArray.join(', ')}:`, error.message);
    return {
      success: false,
      error: `Gmail SMTP delivery failed: ${error.message}`,
      mocked: false,
    };
  }
}

module.exports = {
  isEmailConfigured,
  isGmailConfigured,
  sendEmail,
};
