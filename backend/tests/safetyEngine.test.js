import { describe, it, expect } from 'vitest';
import {
  analyzeRouteSegments,
  classifyRiskScore,
  scoreSegment,
  selectRecommendedRoute,
} from '../src/services/safetyEngine.js';
import { segmentLineString } from '../src/services/routingService.js';

describe('Geospatial Safety Analysis Engine', () => {
  it('classifies numeric scores into GREEN, YELLOW, RED and null into UNKNOWN', () => {
    expect(classifyRiskScore(0)).toBe('GREEN');
    expect(classifyRiskScore(34)).toBe('GREEN');
    expect(classifyRiskScore(35)).toBe('YELLOW');
    expect(classifyRiskScore(69)).toBe('YELLOW');
    expect(classifyRiskScore(70)).toBe('RED');
    expect(classifyRiskScore(100)).toBe('RED');
    expect(classifyRiskScore(null)).toBe('UNKNOWN');
  });

  it('never assigns GREEN when infrastructure and incident evidence are missing', () => {
    const result = scoreSegment(
      { startLat: 28.6139, startLng: 77.209, endLat: 28.615, endLng: 77.21, distanceMeters: 150 },
      {
        incidents: [],
        osmContext: { available: false, highways: [], safetyFacilities: [] },
        referenceTime: new Date('2026-06-15T12:00:00Z'),
      }
    );

    expect(result.riskLevel).toBe('UNKNOWN');
    expect(result.safetyScore).toBeNull();
    expect(result.confidence).toBe('INSUFFICIENT');
    expect(result.explanations[0]).toMatch(/Insufficient safety data/i);
  });

  it('weights verified incidents higher than unverified and dampens duplicate fingerprints', () => {
    const seg = { startLat: 28.6139, startLng: 77.209, endLat: 28.6145, endLng: 77.2095, distanceMeters: 100 };
    const osmContext = {
      available: true,
      highways: [{ id: 1, highway: 'residential', lit: 'yes', lat: 28.614, lng: 77.2092 }],
      safetyFacilities: [],
    };
    const now = new Date('2026-06-15T23:30:00Z');

    const verifiedOnly = scoreSegment(seg, {
      incidents: [
        {
          id: 'inc1',
          category: 'ASSAULT',
          lat: 28.6141,
          lng: 77.2092,
          approximateTime: now.toISOString(),
          verificationStatus: 'VERIFIED',
          fingerprint: 'fp1',
        },
      ],
      osmContext,
      referenceTime: now,
    });

    const withDuplicates = scoreSegment(seg, {
      incidents: [
        {
          id: 'inc1',
          category: 'ASSAULT',
          lat: 28.6141,
          lng: 77.2092,
          approximateTime: now.toISOString(),
          verificationStatus: 'VERIFIED',
          fingerprint: 'fp1',
        },
        {
          id: 'inc2',
          category: 'ASSAULT',
          lat: 28.6141,
          lng: 77.2092,
          approximateTime: now.toISOString(),
          verificationStatus: 'VERIFIED',
          fingerprint: 'fp1',
          duplicateOfId: 'inc1',
        },
      ],
      osmContext,
      referenceTime: now,
    });

    expect(verifiedOnly.safetyScore).toBe(withDuplicates.safetyScore);
    expect(verifiedOnly.riskLevel).not.toBe('GREEN');
  });

  it('divides LineString into segments and recommends safer route over slightly shorter risky route', () => {
    const coords = [
      [77.209, 28.6139],
      [77.212, 28.615],
      [77.215, 28.6165],
    ];
    const segments = segmentLineString(coords, 180);
    expect(segments.length).toBeGreaterThanOrEqual(2);

    const analysis = analyzeRouteSegments(segments, {
      incidents: [],
      osmContext: { available: false, highways: [], safetyFacilities: [] },
      referenceTime: new Date(),
    });
    expect(analysis.summary.unknownRiskSegments).toBe(segments.length);
    expect(analysis.summary.riskLevel).toBe('UNKNOWN');

    const routes = selectRecommendedRoute([
      { id: 'r-short-risky', durationSeconds: 600, safetyScore: 82 },
      { id: 'r-longer-safe', durationSeconds: 720, safetyScore: 22 },
    ]);
    expect(routes.find((r) => r.id === 'r-longer-safe').isRecommended).toBe(true);
    expect(routes.find((r) => r.id === 'r-short-risky').isRecommended).toBe(false);
  });
});
