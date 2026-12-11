import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, NotFoundError } from '../utils/errors.js';
import { reverseGeocode, searchLocations } from '../services/geocodingService.js';
import { calculateAndAnalyzeRoutes, segmentLineString } from '../services/routingService.js';
import { analyzeRouteSegments } from '../services/safetyEngine.js';
import { computeBBox, fetchOsmInfrastructureContext } from '../services/overpassService.js';

export function createRouteRouter({
  routingImpl = calculateAndAnalyzeRoutes,
  searchImpl = searchLocations,
  reverseImpl = reverseGeocode,
} = {}) {
  const router = Router();
  router.use(requireAuth);

  const calculateSchema = z.object({
    originLat: z.number().min(-90).max(90),
    originLng: z.number().min(-180).max(180),
    destinationLat: z.number().min(-90).max(90),
    destinationLng: z.number().min(-180).max(180),
    travelMode: z.enum(['WALKING', 'DRIVING', 'TWO_WHEELER']).default('WALKING'),
    includeDemoIncidents: z.boolean().optional(),
  });

  router.get(
    '/geocode/search',
    asyncHandler(async (req, res) => {
      const q = String(req.query.q || '').trim();
      if (q.length < 2) {
        return res.json({ results: [] });
      }
      const results = await searchImpl(q, { limit: Number(req.query.limit) || 5 });
      res.json({ results });
    })
  );

  router.get(
    '/geocode/reverse',
    asyncHandler(async (req, res) => {
      const schema = z.object({
        lat: z.coerce.number().min(-90).max(90),
        lng: z.coerce.number().min(-180).max(180),
      });
      const { lat, lng } = schema.parse(req.query);
      const result = await reverseImpl(lat, lng);
      res.json({ result });
    })
  );

  router.post(
    '/calculate',
    asyncHandler(async (req, res) => {
      const input = calculateSchema.parse(req.body);

      const minLat = Math.min(input.originLat, input.destinationLat) - 0.03;
      const maxLat = Math.max(input.originLat, input.destinationLat) + 0.03;
      const minLng = Math.min(input.originLng, input.destinationLng) - 0.03;
      const maxLng = Math.max(input.originLng, input.destinationLng) + 0.03;

      const incidents = await prisma.safetyIncident.findMany({
        where: {
          lat: { gte: minLat, lte: maxLat },
          lng: { gte: minLng, lte: maxLng },
          verificationStatus: { not: 'REJECTED' },
          ...(input.includeDemoIncidents ? {} : { isDemo: false }),
        },
        select: {
          id: true,
          category: true,
          lat: true,
          lng: true,
          approximateTime: true,
          createdAt: true,
          verificationStatus: true,
          duplicateOfId: true,
          fingerprint: true,
          isDemo: true,
        },
      });

      const analyzedRoutes = await routingImpl({
        ...input,
        incidents,
        referenceTime: new Date(),
      });

      const savedRoutes = [];
      for (const r of analyzedRoutes) {
        const created = await prisma.route.create({
          data: {
            provider: r.provider,
            routeIndex: r.routeIndex,
            summary: r.summary,
            travelMode: r.travelMode,
            distanceMeters: r.distanceMeters,
            durationSeconds: r.durationSeconds,
            geometryGeoJson: r.geometryGeoJson,
            safetyScore: r.safetyScore,
            riskLevel: r.riskLevel,
            confidence: r.confidence,
            highRiskSegments: r.highRiskSegments,
            moderateRiskSegments: r.moderateRiskSegments,
            lowRiskSegments: r.lowRiskSegments,
            unknownRiskSegments: r.unknownRiskSegments,
            reasonsJson: r.reasons,
            isRecommended: r.isRecommended,
            segments: {
              create: r.segments.map((seg) => ({
                segmentIndex: seg.segmentIndex,
                startLat: seg.startLat,
                startLng: seg.startLng,
                endLat: seg.endLat,
                endLng: seg.endLng,
                distanceMeters: seg.distanceMeters,
                safetyScore: seg.safetyScore,
                riskLevel: seg.riskLevel,
                confidence: seg.confidence,
                factorBreakdownJson: seg.factorBreakdown,
                explanationsJson: seg.explanations,
              })),
            },
          },
          include: {
            segments: { orderBy: { segmentIndex: 'asc' } },
          },
        });
        savedRoutes.push(created);
      }

      res.json({
        routes: savedRoutes,
        incidentsEvaluated: incidents.length,
        disclaimer:
          'Risk classifications combine OpenStreetMap infrastructure tags, time-of-day factors, and community incident reports. Segments without sufficient evidence are labelled UNKNOWN.',
      });
    })
  );

  router.post(
    '/analyze',
    asyncHandler(async (req, res) => {
      const schema = z.object({
        coordinates: z.array(z.tuple([z.number(), z.number()])).min(2),
        includeDemoIncidents: z.boolean().optional(),
      });
      const { coordinates, includeDemoIncidents } = schema.parse(req.body);
      const bbox = computeBBox(coordinates);

      const [osmContext, incidents] = await Promise.all([
        fetchOsmInfrastructureContext(bbox),
        prisma.safetyIncident.findMany({
          where: {
            lat: { gte: bbox.south, lte: bbox.north },
            lng: { gte: bbox.west, lte: bbox.east },
            verificationStatus: { not: 'REJECTED' },
            ...(includeDemoIncidents ? {} : { isDemo: false }),
          },
        }),
      ]);

      const segments = segmentLineString(coordinates);
      const analysis = analyzeRouteSegments(segments, {
        incidents,
        osmContext,
        referenceTime: new Date(),
      });

      res.json(analysis);
    })
  );

  router.get(
    '/:id',
    asyncHandler(async (req, res) => {
      const route = await prisma.route.findUnique({
        where: { id: req.params.id },
        include: {
          segments: { orderBy: { segmentIndex: 'asc' } },
        },
      });
      if (!route) throw new NotFoundError('Route not found.');
      res.json({ route });
    })
  );

  return router;
}

export default createRouteRouter();
