import nodemailer from 'nodemailer';
import { prisma } from '../db/prisma.js';
import { config } from '../config/env.js';
import { logger } from '../utils/logger.js';

const capturedTestEmails = [];
const STALE_LOCATION_THRESHOLD_MS = 2 * 60 * 1000;

export function getCapturedTestEmails() {
  return [...capturedTestEmails];
}

export function clearCapturedTestEmails() {
  capturedTestEmails.length = 0;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getEmailServiceStatus(cfg = config) {
  const recipientConfigured = Boolean(cfg.safetyAlertEmail && cfg.safetyAlertEmail.includes('@'));

  if (!recipientConfigured) {
    return {
      ready: false,
      mode: 'missing-recipient',
      recipientEmail: null,
      host: null,
      port: null,
      from: cfg.smtp.from,
      warning: 'SAFETY_ALERT_EMAIL is not configured. Emergency alerts cannot be addressed until SAFETY_ALERT_EMAIL is set.',
    };
  }

  if (cfg.smtp.isConfigured && !cfg.smtp.testMode) {
    return {
      ready: true,
      mode: 'smtp',
      deliveredExternally: true,
      recipientEmail: cfg.safetyAlertEmail,
      host: cfg.smtp.host,
      port: cfg.smtp.port,
      from: cfg.smtp.from,
      warning: null,
    };
  }

  if (cfg.smtp.testMode) {
    return {
      ready: true,
      mode: 'test-capture',
      deliveredExternally: false,
      recipientEmail: cfg.safetyAlertEmail,
      host: 'local-mail-capture',
      port: null,
      from: cfg.smtp.from,
      warning:
        'EMAIL_TEST_MODE=true: emails are captured locally in memory and are NOT sent to your real inbox. Configure SMTP_HOST, SMTP_USER, SMTP_PASS and set EMAIL_TEST_MODE=false in .env to send real emails.',
    };
  }

  return {
    ready: false,
    mode: 'unconfigured',
    deliveredExternally: false,
    recipientEmail: cfg.safetyAlertEmail,
    host: null,
    port: null,
    from: cfg.smtp.from,
    warning: 'SMTP is not configured. Emergency email delivery will fail until SMTP_HOST, SMTP_USER, and SMTP_PASS are set.',
  };
}

export function buildTransporter({ cfg = config, customTransport = null } = {}) {
  if (customTransport) return customTransport;

  if (cfg.smtp.isConfigured && !cfg.smtp.testMode) {
    return nodemailer.createTransport({
      host: cfg.smtp.host,
      port: cfg.smtp.port,
      secure: cfg.smtp.secure,
      auth: {
        user: cfg.smtp.user,
        pass: cfg.smtp.pass,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
    });
  }

  if (cfg.smtp.testMode) {
    return {
      sendMail: async (mailOptions) => {
        const messageId = `<test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@sheild.local>`;
        capturedTestEmails.push({
          messageId,
          from: mailOptions.from,
          to: mailOptions.to,
          subject: mailOptions.subject,
          text: mailOptions.text,
          html: mailOptions.html,
          capturedAt: new Date().toISOString(),
        });
        return { messageId };
      },
    };
  }

  return null;
}

export function evaluateLocationFreshness(lastLocation, referenceDate = new Date()) {
  const hasValidCoords =
    lastLocation &&
    Number.isFinite(lastLocation.lat) &&
    Number.isFinite(lastLocation.lng);

  if (!hasValidCoords) {
    return {
      status: 'UNAVAILABLE',
      hasValidCoords: false,
      summary: 'Location UNAVAILABLE: No GPS coordinates were received from the browser.',
      timestampText: 'No location update received',
      mapsLink: null,
    };
  }

  const recordedAt = lastLocation.recordedAt ? new Date(lastLocation.recordedAt) : null;
  const ageMs = recordedAt ? referenceDate.getTime() - recordedAt.getTime() : null;
  const isStale = ageMs === null || ageMs > STALE_LOCATION_THRESHOLD_MS;
  const mapsLink = `https://www.google.com/maps?q=${lastLocation.lat},${lastLocation.lng}`;
  const coordsText = `${lastLocation.lat.toFixed(6)}, ${lastLocation.lng.toFixed(6)}`;

  if (isStale) {
    const ageMinutes = ageMs !== null ? Math.round(ageMs / 60000) : 'unknown';
    return {
      status: 'STALE',
      hasValidCoords: true,
      summary: `STALE LOCATION (last updated ~${ageMinutes} min ago; may not reflect current position): ${coordsText}`,
      timestampText: recordedAt ? recordedAt.toISOString() : 'Unknown timestamp',
      mapsLink,
    };
  }

  return {
    status: 'CURRENT',
    hasValidCoords: true,
    summary: `CURRENT LOCATION: ${coordsText}`,
    timestampText: recordedAt.toISOString(),
    mapsLink,
  };
}

export function buildEmergencyEmailContent({
  triggerType,
  alertTimestamp,
  journey,
  lastLocation,
  reason,
}) {
  const isSos = triggerType === 'MANUAL_SOS';
  const subject = isSos
    ? 'URGENT: SHEILD Emergency SOS Alert — Immediate Assistance Requested'
    : 'URGENT: SHEILD Emergency Safety Alert — Missed Safety Check-in';

  const alertDate = new Date(alertTimestamp);
  const alertTimeIso = alertDate.toISOString();
  const locInfo = evaluateLocationFreshness(lastLocation, alertDate);

  const originText =
    journey.originLabel && Number.isFinite(journey.originLat) && Number.isFinite(journey.originLng)
      ? `${journey.originLabel} (${journey.originLat.toFixed(5)}, ${journey.originLng.toFixed(5)})`
      : journey.originLabel || 'Not specified';

  const destText =
    journey.destinationLabel && Number.isFinite(journey.destinationLat) && Number.isFinite(journey.destinationLng)
      ? `${journey.destinationLabel} (${journey.destinationLat.toFixed(5)}, ${journey.destinationLng.toFixed(5)})`
      : journey.destinationLabel || 'Not specified';

  const textBody = [
    subject,
    '='.repeat(subject.length),
    '',
    isSos
      ? 'SHEILD has recorded a manual emergency SOS trigger during an active anonymous safety session.'
      : 'SHEILD has detected a missed 5-minute safety check-in after the confirmation grace period expired.',
    '',
    `Session Reference ID: ${journey.sessionId}`,
    `Journey Reference ID: ${journey.id}`,
    `Emergency Alert Timestamp: ${alertTimeIso}`,
    `Current Journey Status: ${journey.status}`,
    `Alert Reason: ${reason}`,
    '',
    'Journey & Location Information:',
    `- Origin: ${originText}`,
    `- Destination: ${destText}`,
    `- Location Freshness Status: ${locInfo.status}`,
    `- Last Known Coordinates: ${locInfo.summary}`,
    `- Last Location Update Timestamp: ${locInfo.timestampText}`,
    locInfo.mapsLink
      ? `- Map Link (Last Known Coordinates): ${locInfo.mapsLink}`
      : '- Map Link: Unavailable (no coordinates recorded)',
    '',
    'Recommended Immediate Action:',
    'Please attempt to reach the traveler immediately or escalate to local emergency responders.',
    'National Emergency Helpline (India): 112 (Women Helpline: 1091 / 181).',
  ].join('\n');

  const htmlBody = `
<!DOCTYPE html>
<html lang="en">
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f8fafc; color:#0f172a; padding:24px; margin:0;">
  <div style="max-width:640px; margin:0 auto; background:#ffffff; border-radius:12px; border:2px solid #dc2626; overflow:hidden;">
    <div style="background:#dc2626; color:#ffffff; padding:20px 24px;">
      <p style="margin:0; font-size:12px; letter-spacing:1.5px; text-transform:uppercase; font-weight:700;">SHEILD Emergency Response</p>
      <h1 style="margin:6px 0 0; font-size:20px;">${escapeHtml(subject)}</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 16px; font-size:15px; line-height:1.5;">
        ${
          isSos
            ? 'An active safety session has triggered an <strong>Emergency SOS</strong>.'
            : '<strong>SHEILD detected a missed safety check-in</strong> after the grace period expired without confirmation.'
        }
      </p>
      <table style="width:100%; border-collapse:collapse; font-size:14px; margin-bottom:20px;">
        <tr><td style="padding:8px 0; color:#475569; width:210px;"><strong>Session Reference ID</strong></td><td style="padding:8px 0; font-family:monospace;">${escapeHtml(journey.sessionId)}</td></tr>
        <tr><td style="padding:8px 0; color:#475569;"><strong>Journey Reference ID</strong></td><td style="padding:8px 0; font-family:monospace;">${escapeHtml(journey.id)}</td></tr>
        <tr><td style="padding:8px 0; color:#475569;"><strong>Alert Timestamp</strong></td><td style="padding:8px 0;">${escapeHtml(alertTimeIso)}</td></tr>
        <tr><td style="padding:8px 0; color:#475569;"><strong>Journey Status</strong></td><td style="padding:8px 0; font-weight:700; color:#dc2626;">${escapeHtml(journey.status)}</td></tr>
        <tr><td style="padding:8px 0; color:#475569;"><strong>Alert Reason</strong></td><td style="padding:8px 0;">${escapeHtml(reason)}</td></tr>
        <tr><td style="padding:8px 0; color:#475569;"><strong>Origin</strong></td><td style="padding:8px 0;">${escapeHtml(originText)}</td></tr>
        <tr><td style="padding:8px 0; color:#475569;"><strong>Destination</strong></td><td style="padding:8px 0;">${escapeHtml(destText)}</td></tr>
        <tr><td style="padding:8px 0; color:#475569;"><strong>Location Status</strong></td><td style="padding:8px 0; font-weight:700;">${escapeHtml(locInfo.status)}</td></tr>
        <tr><td style="padding:8px 0; color:#475569;"><strong>Last Known Location</strong></td><td style="padding:8px 0;">${escapeHtml(locInfo.summary)}</td></tr>
        <tr><td style="padding:8px 0; color:#475569;"><strong>Last Location Update</strong></td><td style="padding:8px 0;">${escapeHtml(locInfo.timestampText)}</td></tr>
      </table>
      ${
        locInfo.mapsLink
          ? `<div style="margin-bottom:20px;"><a href="${escapeHtml(locInfo.mapsLink)}" style="display:inline-block; background:#0f172a; color:#ffffff; text-decoration:none; padding:12px 18px; border-radius:8px; font-weight:700;">View Last Known Coordinates on Google Maps</a></div>`
          : `<div style="margin-bottom:20px; padding:12px; background:#fef2f2; border-radius:8px; color:#991b1b;">Location unavailable: valid coordinates could not be obtained from the browser.</div>`
      }
      <div style="background:#f1f5f9; border-radius:8px; padding:16px; font-size:14px; line-height:1.5;">
        <strong>Recommended Action:</strong><br/>
        Verify the traveler's safety immediately or escalate to local emergency responders.<br/>
        <strong>Emergency Helpline (India): 112</strong>
      </div>
    </div>
  </div>
</body>
</html>`.trim();

  return { subject, textBody, htmlBody };
}

export async function createOrGetNotificationRecord(data) {
  try {
    return await prisma.notification.create({ data });
  } catch (err) {
    if (err?.code === 'P2002') {
      return prisma.notification.findUnique({ where: { idempotencyKey: data.idempotencyKey } });
    }
    throw err;
  }
}

export async function deliverNotification(notificationId, { transport = null, cfg = config } = {}) {
  const notification = await prisma.notification.findUnique({
    where: { id: notificationId },
  });

  if (!notification) return null;
  if (notification.status === 'SENT') return notification;

  const attemptNumber = notification.retryCount + 1;

  if (!notification.recipientEmail || !notification.recipientEmail.includes('@')) {
    const errorMessage = 'SAFETY_ALERT_EMAIL is missing or invalid. Cannot deliver alert email.';
    await prisma.$transaction([
      prisma.notificationDeliveryAttempt.create({
        data: {
          notificationId: notification.id,
          attemptNumber,
          status: 'FAILED',
          errorMessage,
        },
      }),
      prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: 'FAILED',
          retryCount: attemptNumber,
          nextRetryAt: null,
          lastError: errorMessage,
        },
      }),
    ]);
    return prisma.notification.findUnique({
      where: { id: notification.id },
      include: { attempts: true },
    });
  }

  const activeTransport = buildTransporter({ cfg, customTransport: transport });

  if (!activeTransport) {
    const errorMessage =
      'SMTP is not configured. Cannot send emergency email (set SMTP_HOST, SMTP_USER, SMTP_PASS).';

    await prisma.$transaction([
      prisma.notificationDeliveryAttempt.create({
        data: {
          notificationId: notification.id,
          attemptNumber,
          status: 'FAILED',
          errorMessage,
        },
      }),
      prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: 'FAILED',
          retryCount: attemptNumber,
          nextRetryAt: null,
          lastError: errorMessage,
        },
      }),
    ]);

    logger.warn('Email delivery failed: SMTP unconfigured', {
      notificationId: notification.id,
    });
    return prisma.notification.findUnique({
      where: { id: notification.id },
      include: { attempts: true },
    });
  }

  try {
    const info = await activeTransport.sendMail({
      from: cfg.smtp.from,
      to: notification.recipientEmail,
      subject: notification.subject,
      text: notification.textBody,
      html: notification.htmlBody,
    });

    await prisma.$transaction([
      prisma.notificationDeliveryAttempt.create({
        data: {
          notificationId: notification.id,
          attemptNumber,
          status: 'SENT',
          providerMessageId: info?.messageId || null,
        },
      }),
      prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: 'SENT',
          retryCount: attemptNumber,
          sentAt: new Date(),
          nextRetryAt: null,
          lastError: null,
        },
      }),
    ]);

    logger.info('Emergency notification email sent', {
      notificationId: notification.id,
      attemptNumber,
    });
  } catch (err) {
    const errorMessage = err?.message || 'SMTP send error';
    const canRetry = attemptNumber < notification.maxRetries;
    const backoffMs = cfg.scheduler.emailRetryBaseDelayMs * 2 ** (attemptNumber - 1);
    const nextRetryAt = canRetry ? new Date(Date.now() + backoffMs) : null;

    await prisma.$transaction([
      prisma.notificationDeliveryAttempt.create({
        data: {
          notificationId: notification.id,
          attemptNumber,
          status: 'FAILED',
          errorMessage,
        },
      }),
      prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: canRetry ? 'RETRYING' : 'FAILED',
          retryCount: attemptNumber,
          nextRetryAt,
          lastError: errorMessage,
        },
      }),
    ]);

    logger.error('Notification email delivery attempt failed', {
      notificationId: notification.id,
      attemptNumber,
      willRetry: canRetry,
      errorMessage,
    });
  }

  return prisma.notification.findUnique({
    where: { id: notification.id },
    include: { attempts: true },
  });
}

export async function sendTestEmail({ session, transport = null, cfg = config }) {
  const status = getEmailServiceStatus(cfg);
  const recipientEmail = cfg.safetyAlertEmail || '';
  const subject = 'SHEILD Safety Alert Recipient Verification Test';
  const textBody = `This is a SHEILD email delivery test for the configured SAFETY_ALERT_EMAIL (${
    recipientEmail || 'unconfigured'
  }).\nSession Reference ID: ${session.id}\nTransport mode: ${status.mode}.\n`;
  const htmlBody = `<div style="font-family:sans-serif;padding:20px;"><h2>SHEILD Email Test</h2><p>Configured recipient: <strong>${escapeHtml(
    recipientEmail || 'unconfigured'
  )}</strong></p><p>Session Reference ID: <code>${escapeHtml(
    session.id
  )}</code></p><p>Transport mode: <code>${escapeHtml(status.mode)}</code></p></div>`;

  const notification = await prisma.notification.create({
    data: {
      sessionId: session.id,
      recipientEmail: recipientEmail || 'unconfigured',
      subject,
      textBody,
      htmlBody,
      status: 'PENDING',
      maxRetries: 1,
      idempotencyKey: `test_email:${session.id}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
    },
  });

  const delivered = await deliverNotification(notification.id, { transport, cfg });
  return { notification: delivered, serviceStatus: status };
}
