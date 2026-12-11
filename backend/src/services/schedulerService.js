import { prisma } from '../db/prisma.js';
import { config } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { triggerMissedCheckInAlert } from './emergencyService.js';
import { deliverNotification } from './emailService.js';
import { recordAuditLog } from './auditService.js';

let intervalHandle = null;
let tickInFlight = false;

/**
 * Persistent database-backed scheduler tick.
 * Atomic updateMany transitions guarantee idempotency across concurrent ticks and restarts.
 */
export async function runSchedulerTick({ now = new Date(), transport = null, cfg = config } = {}) {
  if (tickInFlight) return { skipped: true };
  tickInFlight = true;

  const summary = {
    movedToPending: 0,
    missedEscalated: 0,
    notificationsRetried: 0,
  };

  try {
    // 1. ACTIVE journeys past nextCheckInDueAt -> CHECK_IN_PENDING
    const dueJourneys = await prisma.journey.findMany({
      where: {
        status: 'ACTIVE',
        nextCheckInDueAt: { lte: now },
      },
      select: { id: true, gracePeriodSeconds: true, sessionId: true },
    });

    for (const j of dueJourneys) {
      const graceSeconds = j.gracePeriodSeconds || cfg.checkIn.gracePeriodSeconds;
      const graceExpiresAt = new Date(now.getTime() + graceSeconds * 1000);

      const claimed = await prisma.journey.updateMany({
        where: {
          id: j.id,
          status: 'ACTIVE',
          nextCheckInDueAt: { lte: now },
        },
        data: {
          status: 'CHECK_IN_PENDING',
          checkInPendingSince: now,
          graceExpiresAt,
        },
      });

      if (claimed.count === 1) {
        summary.movedToPending += 1;
        await recordAuditLog({
          sessionId: j.sessionId,
          actorType: 'SYSTEM',
          action: 'JOURNEY_CHECKIN_PENDING',
          resourceType: 'Journey',
          resourceId: j.id,
          metadata: { graceExpiresAt: graceExpiresAt.toISOString() },
        });
      }
    }

    // 2. CHECK_IN_PENDING journeys past graceExpiresAt -> ALERT_TRIGGERED
    const expiredGraceJourneys = await prisma.journey.findMany({
      where: {
        status: 'CHECK_IN_PENDING',
        graceExpiresAt: { lte: now },
      },
      select: {
        id: true,
        sessionId: true,
        nextCheckInDueAt: true,
        locations: { orderBy: { recordedAt: 'desc' }, take: 1 },
      },
    });

    for (const j of expiredGraceJourneys) {
      const claimed = await prisma.journey.updateMany({
        where: {
          id: j.id,
          status: 'CHECK_IN_PENDING',
          graceExpiresAt: { lte: now },
        },
        data: {
          status: 'ALERT_TRIGGERED',
        },
      });

      if (claimed.count === 1) {
        summary.missedEscalated += 1;
        const dueAt = j.nextCheckInDueAt || now;
        const idempotencyKey = `missed:${j.id}:${new Date(dueAt).toISOString()}`;

        let checkIn;
        try {
          checkIn = await prisma.safetyCheckIn.create({
            data: {
              journeyId: j.id,
              sessionId: j.sessionId,
              idempotencyKey,
              status: 'MISSED',
              dueAt,
              lat: j.locations[0]?.lat ?? null,
              lng: j.locations[0]?.lng ?? null,
              note: 'Missed safety check-in; grace period expired.',
            },
          });
        } catch (err) {
          if (err?.code === 'P2002') {
            checkIn = await prisma.safetyCheckIn.findUnique({
              where: { journeyId_idempotencyKey: { journeyId: j.id, idempotencyKey } },
            });
          } else {
            throw err;
          }
        }

        await triggerMissedCheckInAlert(j.id, {
          checkInId: checkIn?.id || null,
          dueAt,
          transport,
          cfg,
        });
      }
    }

    // 3. Retry RETRYING notifications whose nextRetryAt <= now
    const retryable = await prisma.notification.findMany({
      where: {
        status: 'RETRYING',
        nextRetryAt: { lte: now },
      },
      take: 20,
      select: { id: true },
    });

    for (const notif of retryable) {
      await deliverNotification(notif.id, { transport, cfg });
      summary.notificationsRetried += 1;
    }
  } catch (err) {
    logger.error('Scheduler tick failed', { error: err });
  } finally {
    tickInFlight = false;
  }

  return summary;
}

export function startScheduler() {
  if (intervalHandle) return;
  const pollMs = config.scheduler.pollIntervalMs;
  logger.info('Starting persistent check-in & notification scheduler', { pollMs });

  void runSchedulerTick();

  intervalHandle = setInterval(() => {
    void runSchedulerTick();
  }, pollMs);
}

export function stopScheduler() {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}
