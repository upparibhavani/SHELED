import { config } from '../config/env.js';
import { AppError, ValidationError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { haversineDistanceMeters, analyzeRouteSegments, selectRecommendedRoute } from './safetyEngine.js';
import { computeBBox, fetchOsmInfrastructureContext } from './overpassService.js';

const OSRM_PROFILES = {
  WALKING: 'foot',
  DRIVING: 'driving',
  TWO_WHEELER: 'driving',
};

/**
 * Splits a GeoJSON LineString coordinate array [[lng, lat], ...] into
 * manageable geographical segments (~targetSegmentMeters each).
 */
export function segmentLineString(coordinates, targetSegmentMeters = 220, maxSegments = 30) {
  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    return [];
  }

  let totalMeters = 0;
  for (let i = 1; i < coordinates.length; i += 1) {
    const [lng1, lat1] = coordinates[i - 1];
    const [lng2, lat2] = coordinates[i];
    totalMeters += haversineDistanceMeters(lat1, lng1, lat2, lng2);
  }

  const effectiveStep = Math.max(targetSegmentMeters, totalMeters / maxSegments);
  const segments = [];
  let segStart = coordinates[0];
  let accumulated = 0;

  for (let i = 1; i < coordinates.length; i += 1) {
    const prev = coordinates[i - 1];
    const curr = coordinates[i];
    const stepDist = haversineDistanceMeters(prev[1], prev[0], curr[1], curr[0]);
    accumulated += stepDist;

    const isLast = i === coordinates.length - 1;
    if (accumulated >= effectiveStep || isLast) {
      if (accumulated > 0 || segments.length === 0) {
        segments.push({
          startLat: segStart[1],
          startLng: segStart[0],
          endLat: curr[1],
          endLng: curr[0],
          distanceMeters: Math.round(accumulated),
        });
      }
      segStart = curr;
      accumulated = 0;
    }
  }

  return segments;
}

export async function fetchOsrmRoutes(
  { originLat, originLng, destinationLat, destinationLng, travelMode = 'WALKING' },
  { fetchImpl = fetch } = {}
) {
  if (
    !Number.isFinite(originLat) ||
    !Number.isFinite(originLng) ||
    !Number.isFinite(destinationLat) ||
    !Number.isFinite(destinationLng)
  ) {
    throw new ValidationError('Valid origin and destination coordinates are required.');
  }

  const profile = OSRM_PROFILES[travelMode] || 'foot';
  const coords = `${originLng},${originLat};${destinationLng},${destinationLat}`;
  const url = `${config.routing.osrmBaseUrl}/route/v1/${profile}/${coords}?alternatives=true&overview=full&geometries=geojson&steps=true`;

  const res = await fetchImpl(url, {
    headers: { 'User-Agent': config.routing.userAgent },
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    logger.warn('OSRM routing error', { status: res.status, profile });
    throw new AppError('Routing provider returned an error.', 502, 'ROUTING_UNAVAILABLE');
  }

  const data = await res.json();
  if (data.code !== 'Ok' || !Array.isArray(data.routes) || data.routes.length === 0) {
    throw new AppError('No viable routes were found between the selected locations.', 422, 'NO_ROUTES_FOUND');
  }

  return data.routes.map((route, idx) => {
    const legsSummary = Array.isArray(route.legs)
      ? route.legs.map((l) => l.summary).filter(Boolean).join(' • ')
      : '';
    const note =
      travelMode === 'TWO_WHEELER'
        ? ' (Two-wheeler estimated via OSRM road network)'
        : '';

    return {
      routeIndex: idx,
      provider: 'osrm',
      travelMode,
      summary: (legsSummary || `Route ${idx + 1}`) + note,
      distanceMeters: Math.round(route.distance),
      durationSeconds: Math.round(route.duration),
      geometryGeoJson: route.geometry,
    };
  });
}

export async function calculateAndAnalyzeRoutes(
  { originLat, originLng, destinationLat, destinationLng, travelMode = 'WALKING', incidents = [], referenceTime = new Date() },
  { fetchImpl = fetch, osmFetcher = fetchOsmInfrastructureContext } = {}
) {
  const osrmRoutes = await fetchOsrmRoutes(
    { originLat, originLng, destinationLat, destinationLng, travelMode },
    { fetchImpl }
  );

  const allCoords = osrmRoutes.flatMap((r) => r.geometryGeoJson?.coordinates || []);
  const bbox = computeBBox(allCoords.length ? allCoords : [[originLng, originLat], [destinationLng, destinationLat]]);
  const osmContext = await osmFetcher(bbox, { fetchImpl });

  const analyzed = osrmRoutes.map((route) => {
    const rawCoords = route.geometryGeoJson?.coordinates || [
      [originLng, originLat],
      [destinationLng, destinationLat],
    ];
    const segments = segmentLineString(rawCoords);
    const { segments: scoredSegments, summary } = analyzeRouteSegments(segments, {
      incidents,
      osmContext,
      referenceTime,
    });

    return {
      ...route,
      ...summary,
      segments: scoredSegments,
    };
  });

  return selectRecommendedRoute(analyzed);
}
