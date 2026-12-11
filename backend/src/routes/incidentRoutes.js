import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, NotFoundError } from '../utils/errors.js';
import { recordAuditLog } from '../services/auditService.js';
import { haversineDistanceMeters } from '../services/safetyEngine.js';

const router = Router();
router.use(requireAuth);

const createIncidentSchema = z.object({
  category: z.enum([
    'HARASSMENT',
    'STALKING',
    'SUSPICIOUS_ACTIVITY',
    'POOR_STREET_LIGHTING',
    'UNSAFE_ISOLATED_ROAD',
    'ASSAULT',
    'OTHER',
  ]),
  locationLabel: z.string().trim().min(2).max(240),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  approximateTime: z.string().datetime(),
  description: z.string().trim().min(5).max(1000),
  reportPrivacyAnonymous: z.boolean().default(true),
});

function buildIncidentFingerprint(category, lat, lng, approximateTime) {
  const latBucket = Math.round(lat * 500) / 500;
  const lngBucket = Math.round(lng * 500) / 500;
  const dayBucket = new Date(approximateTime).toISOString().slice(0, 10);
  return crypto
    .createHash('sha256')
    .update(`${category}:${latBucket}:${lngBucket}:${dayBucket}`)
    .digest('hex')
    .slice(0, 24);
}

function sanitizeIncidentForPublic(inc, currentSessionId) {
  return {
    id: inc.id,
    category: inc.category,
    locationLabel: inc.locationLabel,
    lat: inc.lat,
    lng: inc.lng,
    approximateTime: inc.approximateTime,
    description: inc.description,
    verificationStatus: inc.verificationStatus,
    duplicateOfId: inc.duplicateOfId,
    isDemo: inc.isDemo,
    reportPrivacyAnonymous: inc.reportPrivacyAnonymous,
    isOwnReport: inc.reporterSessionId === currentSessionId,
    createdAt: inc.createdAt,
  };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
    const category = req.query.category ? String(req.query.category) : undefined;
    const verificationStatus = req.query.verificationStatus ? String(req.query.verificationStatus) : undefined;
    const includeDemo = req.query.includeDemo === 'true';

    const where = {
      ...(category ? { category } : {}),
      ...(verificationStatus ? { verificationStatus } : { verificationStatus: { not: 'REJECTED' } }),
      ...(includeDemo ? {} : { isDemo: false }),
    };

    const [incidents, total] = await Promise.all([
      prisma.safetyIncident.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.safetyIncident.count({ where }),
    ]);

    res.json({
      incidents: incidents.map((i) => sanitizeIncidentForPublic(i, req.safetySession.id)),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = createIncidentSchema.parse(req.body);
    const approxDate = new Date(data.approximateTime);
    const fingerprint = buildIncidentFingerprint(data.category, data.lat, data.lng, approxDate);

    const recentCandidates = await prisma.safetyIncident.findMany({
      where: {
        category: data.category,
        verificationStatus: { not: 'REJECTED' },
        isDemo: false,
        createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
      take: 25,
    });

    const duplicateMatch = recentCandidates.find(
      (c) => haversineDistanceMeters(data.lat, data.lng, c.lat, c.lng) <= 150
    );

    const incident = await prisma.safetyIncident.create({
      data: {
        reporterSessionId: req.safetySession.id,
        category: data.category,
        locationLabel: data.locationLabel,
        lat: data.lat,
        lng: data.lng,
        approximateTime: approxDate,
        description: data.description,
        verificationStatus: 'PENDING',
        duplicateOfId: duplicateMatch?.duplicateOfId || duplicateMatch?.id || null,
        fingerprint,
        isDemo: false,
        reportPrivacyAnonymous: data.reportPrivacyAnonymous,
      },
    });

    await recordAuditLog({
      sessionId: req.safetySession.id,
      action: 'INCIDENT_REPORTED',
      resourceType: 'SafetyIncident',
      resourceId: incident.id,
      metadata: {
        category: incident.category,
        duplicateDetected: Boolean(incident.duplicateOfId),
      },
      ipAddress: req.ip,
    });

    res.status(201).json({
      incident: sanitizeIncidentForPublic(incident, req.safetySession.id),
      duplicateDetected: Boolean(incident.duplicateOfId),
    });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const incident = await prisma.safetyIncident.findUnique({
      where: { id: req.params.id },
    });
    if (!incident) throw new NotFoundError('Incident report not found.');

    res.json({
      incident: sanitizeIncidentForPublic(incident, req.safetySession.id),
    });
  })
);

export default router;
