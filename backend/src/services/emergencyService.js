import { prisma } from '../db/prisma.js';
import { config } from '../config/env.js';
import { recordAuditLog } from './auditService.js';
import {
  buildEmergencyEmailContent,
  createOrGetNotificationRecord,
  deliverNotification,
} from './emailService.js';

export const emergencyProviderRegistry = {
  getOfficialIntegrations() {
    return [];
  },
};

async function createAndDispatchAlert({
  journey,
  checkInId = null,
  triggerType,
  eventKey,
  reason,
  lastLocation = null,
  isSimulated = false,
  transport = null,
  cfg = config,
}) {
  let alert = await prisma.emergencyAlert.findUnique({ where: { eventKey } });
  let newlyCreated = false;

  if (!alert) {
    try {
      alert = await prisma.emergencyAlert.create({
        data: {
          journeyId: journey.id,
          sessionId: journey.sessionId,
          checkInId,
          triggerType,
          eventKey,
          status: 'ACTIVE',
          reason,
          lastKnownLat: lastLocation?.lat ?? null,
          lastKnownLng: lastLocation?.lng ?? null,
          lastLocationAt: lastLocation?.recordedAt ?? null,
          isSimulated,
        },
      });
      newlyCreated = true;
    } catch (err) {
      if (err?.code === 'P2002') {
        alert = await prisma.emergencyAlert.findUnique({ where: { eventKey } });
      } else {
        throw err;
      }
    }
  }

  if (newlyCreated) {
    await recordAuditLog({
      sessionId: journey.sessionId,
      actorType: triggerType === 'MISSED_CHECK_IN' ? 'SYSTEM' : 'SESSION',
      action:
        triggerType === 'MISSED_CHECK_IN'
          ? 'ALERT_MISSED_CHECKIN_CREATED'
          : 'ALERT_MANUAL_SOS_CREATED',
      resourceType: 'EmergencyAlert',
      resourceId: alert.id,
      metadata: { journeyId: journey.id, eventKey, isSimulated },
    });
  }

  const recipientEmail = (cfg.safetyAlertEmail || '').trim().toLowerCase();
  const { subject, textBody, htmlBody } = buildEmergencyEmailContent({
    triggerType,
    alertTimestamp: alert.triggeredAt,
    journey,
    lastLocation,
    reason,
  });

  const notification = await createOrGetNotificationRecord({
    alertId: alert.id,
    journeyId: journey.id,
    sessionId: journey.sessionId,
    recipientEmail: recipientEmail || 'unconfigured',
    subject,
    textBody,
    htmlBody,
    status: 'PENDING',
    maxRetries: cfg.scheduler.emailRetryMaxAttempts,
    idempotencyKey: `${eventKey}:FIXED:${recipientEmail || 'unconfigured'}`,
  });

  const deliveredNotification = await deliverNotification(notification.id, { transport, cfg });

  return {
    alert,
    newlyCreated,
    notification: deliveredNotification,
    officialIntegrations: emergencyProviderRegistry.getOfficialIntegrations(),
  };
}

export async function triggerMissedCheckInAlert(
  journeyId,
  { checkInId = null, dueAt, transport = null, cfg = config } = {}
) {
  const journey = await prisma.journey.findUnique({
    where: { id: journeyId },
    include: {
      locations: {
        orderBy: { recordedAt: 'desc' },
        take: 1,
      },
    },
  });

  if (!journey) return null;

  const dueKey = dueAt ? new Date(dueAt).toISOString() : new Date().toISOString();
  const eventKey = `missed_checkin:${journey.id}:${dueKey}`;
  const lastLocation = journey.locations[0] || null;

  return createAndDispatchAlert({
    journey,
    checkInId,
    triggerType: 'MISSED_CHECK_IN',
    eventKey,
    reason: `Safety confirmation due at ${dueKey} was missed after the ${journey.gracePeriodSeconds}-second grace period expired.`,
    lastLocation,
    isSimulated: journey.isSimulated,
    transport,
    cfg,
  });
}

export async function triggerManualSos(
  journeyId,
  sessionId,
  { lat = null, lng = null, note = null, transport = null, cfg = config } = {}
) {
  const journey = await prisma.journey.findUnique({
    where: { id: journeyId },
    include: {
      locations: { orderBy: { recordedAt: 'desc' }, take: 1 },
    },
  });

  if (!journey || journey.sessionId !== sessionId) {
    return null;
  }

  const updatedJourney = await prisma.$transaction(async (tx) => {
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      await tx.journeyLocation.create({
        data: {
          journeyId: journey.id,
          lat,
          lng,
          source: 'GPS',
        },
      });
    }

    return tx.journey.update({
      where: { id: journey.id },
      data: {
        status: 'ALERT_TRIGGERED',
      },
      include: {
        locations: { orderBy: { recordedAt: 'desc' }, take: 1 },
      },
    });
  });

  const lastLocation =
    Number.isFinite(lat) && Number.isFinite(lng)
      ? { lat, lng, recordedAt: new Date() }
      : updatedJourney.locations[0] || null;

  const eventKey = `manual_sos:${journey.id}:${Date.now()}`;
  return createAndDispatchAlert({
    journey: updatedJourney,
    triggerType: 'MANUAL_SOS',
    eventKey,
    reason: note
      ? `Manual SOS triggered during safety session: ${note}`
      : 'Manual SOS emergency button activated during safety session.',
    lastLocation,
    isSimulated: journey.isSimulated,
    transport,
    cfg,
  });
}

export async function resolveAlertsForJourney(journey, { notes = 'Safety confirmed' } = {}) {
  const activeAlerts = await prisma.emergencyAlert.findMany({
    where: { journeyId: journey.id, status: 'ACTIVE' },
  });

  if (activeAlerts.length === 0) return [];

  await prisma.emergencyAlert.updateMany({
    where: { journeyId: journey.id, status: 'ACTIVE' },
    data: {
      status: 'RESOLVED',
      resolvedAt: new Date(),
      resolutionNotes: notes,
    },
  });

  await recordAuditLog({
    sessionId: journey.sessionId,
    action: 'ALERTS_RESOLVED',
    resourceType: 'Journey',
    resourceId: journey.id,
    metadata: { resolvedCount: activeAlerts.length, notes },
  });

  return activeAlerts;
}
