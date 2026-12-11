import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { config } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.js';
import { recordAuditLog } from '../services/auditService.js';
import { resolveAlertsForJourney, triggerManualSos } from '../services/emergencyService.js';

const router = Router();
router.use(requireAuth);

const createJourneySchema = z.object({
  originLabel: z.string().trim().min(1).max(240).optional(),
  originLat: z.number().min(-90).max(90).optional().nullable(),
  originLng: z.number().min(-180).max(180).optional().nullable(),
  destinationLabel: z.string().trim().min(1).max(240).optional(),
  destinationLat: z.number().min(-90).max(90).optional().nullable(),
  destinationLng: z.number().min(-180).max(180).optional().nullable(),
  travelMode: z.enum(['WALKING', 'DRIVING', 'TWO_WHEELER']).default('WALKING'),
  selectedRouteId: z.string().optional().nullable(),
  routeIds: z.array(z.string()).optional(),
  checkInIntervalSeconds: z.number().int().min(5).max(7200).optional(),
  gracePeriodSeconds: z.number().int().min(5).max(300).optional(),
  lat: z.number().min(-90).max(90).optional().nullable(),
  lng: z.number().min(-180).max(180).optional().nullable(),
  accuracyMeters: z.number().nonnegative().optional(),
  isSimulated: z.boolean().optional(),
});

async function getOwnedJourneyOrThrow(journeyId, sessionId) {
  const journey = await prisma.journey.findUnique({
    where: { id: journeyId },
  });
  if (!journey) throw new NotFoundError('Journey not found.');
  if (journey.sessionId !== sessionId) throw new ForbiddenError('Access denied for this safety session journey.');
  return journey;
}

function hydrateJourneyInclude() {
  return {
    routes: {
      include: { segments: { orderBy: { segmentIndex: 'asc' } } },
      orderBy: { routeIndex: 'asc' },
    },
    locations: {
      orderBy: { recordedAt: 'desc' },
      take: 25,
    },
    checkIns: {
      orderBy: { createdAt: 'desc' },
      take: 20,
    },
    emergencyAlerts: {
      orderBy: { triggeredAt: 'desc' },
      include: {
        notifications: {
          include: { attempts: { orderBy: { attemptNumber: 'asc' } } },
        },
      },
    },
  };
}

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = createJourneySchema.parse(req.body || {});

    const activeOther = await prisma.journey.findFirst({
      where: {
        sessionId: req.safetySession.id,
        status: { in: ['ACTIVE', 'CHECK_IN_PENDING', 'ALERT_TRIGGERED'] },
      },
    });
    if (activeOther) {
      throw new ConflictError('An active journey is already running for this safety session.');
    }

    const intervalSeconds =
      data.checkInIntervalSeconds !== undefined &&
      (config.demo.allowShortCheckInIntervals || data.checkInIntervalSeconds >= 60)
        ? data.checkInIntervalSeconds
        : config.checkIn.intervalSeconds;

    const gracePeriodSeconds = data.gracePeriodSeconds ?? config.checkIn.gracePeriodSeconds;
    const now = new Date();
    const nextCheckInDueAt = new Date(now.getTime() + intervalSeconds * 1000);

    const initialLat = Number.isFinite(data.lat) ? data.lat : Number.isFinite(data.originLat) ? data.originLat : null;
    const initialLng = Number.isFinite(data.lng) ? data.lng : Number.isFinite(data.originLng) ? data.originLng : null;

    const journey = await prisma.$transaction(async (tx) => {
      const created = await tx.journey.create({
        data: {
          sessionId: req.safetySession.id,
          originLabel: data.originLabel || 'Active Safety Session',
          originLat: data.originLat ?? null,
          originLng: data.originLng ?? null,
          destinationLabel: data.destinationLabel || 'Not specified',
          destinationLat: data.destinationLat ?? null,
          destinationLng: data.destinationLng ?? null,
          travelMode: data.travelMode,
          status: 'ACTIVE',
          selectedRouteId: data.selectedRouteId ?? null,
          checkInIntervalSeconds: intervalSeconds,
          gracePeriodSeconds,
          startedAt: now,
          nextCheckInDueAt,
          isSimulated: !config.isProduction && Boolean(data.isSimulated),
        },
      });

      if (Number.isFinite(initialLat) && Number.isFinite(initialLng)) {
        await tx.journeyLocation.create({
          data: {
            journeyId: created.id,
            lat: initialLat,
            lng: initialLng,
            accuracyMeters: data.accuracyMeters ?? null,
            source: 'GPS',
          },
        });
      }

      const idsToLink = new Set([...(data.routeIds || []), ...(data.selectedRouteId ? [data.selectedRouteId] : [])]);
      if (idsToLink.size > 0) {
        await tx.route.updateMany({
          where: { id: { in: [...idsToLink] }, journeyId: null },
          data: { journeyId: created.id },
        });
      }

      return tx.journey.findUnique({
        where: { id: created.id },
        include: hydrateJourneyInclude(),
      });
    });

    await recordAuditLog({
      sessionId: req.safetySession.id,
      action: 'JOURNEY_STARTED',
      resourceType: 'Journey',
      resourceId: journey.id,
      metadata: {
        checkInIntervalSeconds: intervalSeconds,
        gracePeriodSeconds,
        nextCheckInDueAt: nextCheckInDueAt.toISOString(),
      },
      ipAddress: req.ip,
    });

    res.status(201).json({
      journey,
      serverTime: now.toISOString(),
    });
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 15));
    const status = req.query.status ? String(req.query.status) : undefined;

    const where = {
      sessionId: req.safetySession.id,
      ...(status ? { status } : {}),
    };

    const [journeys, total] = await Promise.all([
      prisma.journey.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          routes: {
            where: { isRecommended: true },
            take: 1,
          },
          _count: {
            select: { checkIns: true, emergencyAlerts: true },
          },
        },
      }),
      prisma.journey.count({ where }),
    ]);

    res.json({
      journeys,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  })
);

router.get(
  '/active',
  asyncHandler(async (req, res) => {
    const journey = await prisma.journey.findFirst({
      where: {
        sessionId: req.safetySession.id,
        status: { in: ['ACTIVE', 'CHECK_IN_PENDING', 'ALERT_TRIGGERED'] },
      },
      orderBy: { startedAt: 'desc' },
      include: hydrateJourneyInclude(),
    });

    res.json({
      journey,
      serverTime: new Date().toISOString(),
    });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    await getOwnedJourneyOrThrow(req.params.id, req.safetySession.id);
    const journey = await prisma.journey.findUnique({
      where: { id: req.params.id },
      include: hydrateJourneyInclude(),
    });
    res.json({ journey, serverTime: new Date().toISOString() });
  })
);

router.post(
  '/:id/check-in',
  asyncHandler(async (req, res) => {
    const owned = await getOwnedJourneyOrThrow(req.params.id, req.safetySession.id);

    if (['COMPLETED', 'CANCELLED'].includes(owned.status)) {
      throw new ConflictError(`Cannot confirm safety for a ${owned.status} journey.`);
    }

    const schema = z.object({
      idempotencyKey: z.string().trim().min(4).max(120).optional(),
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
      note: z.string().trim().max(300).optional(),
    });
    const body = schema.parse(req.body || {});

    // Always compute deadlines strictly using server clock
    const now = new Date();
    const intervalSec = owned.checkInIntervalSeconds || config.checkIn.intervalSeconds;
    const nextCheckInDueAt = new Date(now.getTime() + intervalSec * 1000);
    const idempotencyKey =
      body.idempotencyKey ||
      `confirm:${owned.id}:${owned.nextCheckInDueAt ? owned.nextCheckInDueAt.toISOString() : Math.floor(now.getTime() / 5000)}`;

    const existingCheckIn = await prisma.safetyCheckIn.findUnique({
      where: {
        journeyId_idempotencyKey: {
          journeyId: owned.id,
          idempotencyKey,
        },
      },
    });

    if (existingCheckIn) {
      const journey = await prisma.journey.findUnique({
        where: { id: owned.id },
        include: hydrateJourneyInclude(),
      });
      return res.json({
        checkIn: existingCheckIn,
        journey,
        serverTime: now.toISOString(),
        deduplicated: true,
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const checkIn = await tx.safetyCheckIn.create({
        data: {
          journeyId: owned.id,
          sessionId: req.safetySession.id,
          idempotencyKey,
          status: 'CONFIRMED',
          dueAt: owned.nextCheckInDueAt,
          respondedAt: now,
          lat: body.lat ?? null,
          lng: body.lng ?? null,
          note: body.note ?? 'Confirmed I AM SAFE',
        },
      });

      if (Number.isFinite(body.lat) && Number.isFinite(body.lng)) {
        await tx.journeyLocation.create({
          data: {
            journeyId: owned.id,
            lat: body.lat,
            lng: body.lng,
            source: 'GPS',
          },
        });
      }

      const journey = await tx.journey.update({
        where: { id: owned.id },
        data: {
          status: 'ACTIVE',
          lastCheckInAt: now,
          nextCheckInDueAt,
          checkInPendingSince: null,
          graceExpiresAt: null,
        },
        include: hydrateJourneyInclude(),
      });

      return { checkIn, journey };
    });

    if (owned.status === 'ALERT_TRIGGERED') {
      await resolveAlertsForJourney(result.journey, {
        notes: 'Safety confirmed via I AM SAFE check-in.',
      });
    }

    await recordAuditLog({
      sessionId: req.safetySession.id,
      action: 'JOURNEY_CHECKIN_CONFIRMED',
      resourceType: 'SafetyCheckIn',
      resourceId: result.checkIn.id,
      metadata: { journeyId: owned.id, nextCheckInDueAt: nextCheckInDueAt.toISOString() },
      ipAddress: req.ip,
    });

    res.json({
      ...result,
      serverTime: now.toISOString(),
    });
  })
);

router.post(
  '/:id/location',
  asyncHandler(async (req, res) => {
    const owned = await getOwnedJourneyOrThrow(req.params.id, req.safetySession.id);

    if (['COMPLETED', 'CANCELLED'].includes(owned.status)) {
      throw new ConflictError(`Location updates are stopped for ${owned.status} journeys.`);
    }

    const schema = z.object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      accuracyMeters: z.number().nonnegative().optional(),
      speed: z.number().nonnegative().optional(),
      heading: z.number().min(0).max(360).optional(),
      source: z.enum(['GPS', 'MANUAL', 'FALLBACK']).default('GPS'),
    });

    const data = schema.parse(req.body);
    const location = await prisma.journeyLocation.create({
      data: {
        journeyId: owned.id,
        ...data,
      },
    });

    res.status(201).json({ location });
  })
);

router.post(
  '/:id/sos',
  asyncHandler(async (req, res) => {
    const owned = await getOwnedJourneyOrThrow(req.params.id, req.safetySession.id);

    if (['COMPLETED', 'CANCELLED'].includes(owned.status)) {
      throw new ConflictError(`Cannot trigger SOS on a ${owned.status} journey.`);
    }

    const schema = z.object({
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
      note: z.string().trim().max(300).optional(),
    });
    const body = schema.parse(req.body || {});

    const escalation = await triggerManualSos(owned.id, req.safetySession.id, body);
    const journey = await prisma.journey.findUnique({
      where: { id: owned.id },
      include: hydrateJourneyInclude(),
    });

    res.status(201).json({
      alert: escalation.alert,
      notification: escalation.notification,
      officialIntegrations: escalation.officialIntegrations,
      journey,
    });
  })
);

router.post(
  '/:id/complete',
  asyncHandler(async (req, res) => {
    const owned = await getOwnedJourneyOrThrow(req.params.id, req.safetySession.id);
    if (['COMPLETED', 'CANCELLED'].includes(owned.status)) {
      throw new ConflictError(`Journey is already ${owned.status}.`);
    }

    const now = new Date();
    const journey = await prisma.journey.update({
      where: { id: owned.id },
      data: {
        status: 'COMPLETED',
        completedAt: now,
        nextCheckInDueAt: null,
        checkInPendingSince: null,
        graceExpiresAt: null,
      },
      include: hydrateJourneyInclude(),
    });

    await resolveAlertsForJourney(journey, {
      notes: 'Journey marked as safely completed.',
    });

    await recordAuditLog({
      sessionId: req.safetySession.id,
      action: 'JOURNEY_COMPLETED',
      resourceType: 'Journey',
      resourceId: journey.id,
      ipAddress: req.ip,
    });

    res.json({ journey });
  })
);

router.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    const owned = await getOwnedJourneyOrThrow(req.params.id, req.safetySession.id);
    if (['COMPLETED', 'CANCELLED'].includes(owned.status)) {
      throw new ConflictError(`Journey is already ${owned.status}.`);
    }

    const journey = await prisma.journey.update({
      where: { id: owned.id },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        nextCheckInDueAt: null,
        checkInPendingSince: null,
        graceExpiresAt: null,
      },
      include: hydrateJourneyInclude(),
    });

    await resolveAlertsForJourney(journey, {
      notes: 'Journey cancelled.',
    });

    await recordAuditLog({
      sessionId: req.safetySession.id,
      action: 'JOURNEY_CANCELLED',
      resourceType: 'Journey',
      resourceId: journey.id,
      ipAddress: req.ip,
    });

    res.json({ journey });
  })
);

if (!config.isProduction) {
  router.post(
    '/:id/simulate-missed',
    asyncHandler(async (req, res) => {
      const owned = await getOwnedJourneyOrThrow(req.params.id, req.safetySession.id);
      if (!['ACTIVE', 'CHECK_IN_PENDING'].includes(owned.status)) {
        throw new ValidationError('Journey must be ACTIVE or CHECK_IN_PENDING to simulate a missed check-in.');
      }
      const past = new Date(Date.now() - 1000);
      const journey = await prisma.journey.update({
        where: { id: owned.id },
        data: {
          status: 'ACTIVE',
          nextCheckInDueAt: past,
          gracePeriodSeconds: 5,
          isSimulated: true,
        },
        include: hydrateJourneyInclude(),
      });
      res.json({
        journey,
        serverTime: new Date().toISOString(),
        message: 'Check-in deadline moved to past with 5s grace period (dev mode).',
      });
    })
  );
}

export default router;
