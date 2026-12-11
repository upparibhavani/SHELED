import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/db/prisma.js';
import { createApp } from '../src/app.js';
import { createAnonymousSession } from '../src/services/authService.js';
import { calculateAndAnalyzeRoutes } from '../src/services/routingService.js';

describe('Route Calculation & Safety Segmentation API', () => {
  let app;

  beforeAll(() => {
    process.env.NODE_ENV = 'test';
    app = createApp({
      routeOverrides: {
        routingImpl: async (input) =>
          calculateAndAnalyzeRoutes(input, {
            fetchImpl: async () => ({
              ok: true,
              json: async () => ({
                code: 'Ok',
                routes: [
                  {
                    distance: 1400,
                    duration: 980,
                    legs: [{ summary: 'Main Avenue' }],
                    geometry: {
                      type: 'LineString',
                      coordinates: [
                        [77.209, 28.6139],
                        [77.213, 28.616],
                        [77.217, 28.619],
                      ],
                    },
                  },
                  {
                    distance: 1200,
                    duration: 860,
                    legs: [{ summary: 'Dark Alley' }],
                    geometry: {
                      type: 'LineString',
                      coordinates: [
                        [77.209, 28.6139],
                        [77.212, 28.615],
                        [77.217, 28.619],
                      ],
                    },
                  },
                ],
              }),
            }),
            osmFetcher: async () => ({
              available: true,
              highways: [
                { id: 1, highway: 'primary', lit: 'yes', lat: 28.616, lng: 77.213 },
                { id: 2, highway: 'footway', lit: 'no', lat: 28.615, lng: 77.212 },
              ],
              safetyFacilities: [{ id: 3, amenity: 'police', name: 'Central Police', lat: 28.616, lng: 77.213 }],
            }),
          }),
      },
    });
  });

  beforeEach(async () => {
    await prisma.routeSegment.deleteMany();
    await prisma.route.deleteMany();
    await prisma.safetySession.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('calculates alternative routes, persists segmented safety scores, and recommends safer option', async () => {
    const auth = await createAnonymousSession();

    const res = await request(app)
      .post('/api/routes/calculate')
      .set('Authorization', `Bearer ${auth.jwtToken}`)
      .send({
        originLat: 28.6139,
        originLng: 77.209,
        destinationLat: 28.619,
        destinationLng: 77.217,
        travelMode: 'WALKING',
      });

    expect(res.status).toBe(200);
    expect(res.body.routes.length).toBe(2);
    expect(res.body.routes[0].segments.length).toBeGreaterThanOrEqual(2);
    expect(res.body.routes.some((r) => r.isRecommended)).toBe(true);

    const routeFetch = await request(app)
      .get(`/api/routes/${res.body.routes[0].id}`)
      .set('Authorization', `Bearer ${auth.jwtToken}`);
    expect(routeFetch.status).toBe(200);
    expect(routeFetch.body.route.id).toBe(res.body.routes[0].id);
  });
});
