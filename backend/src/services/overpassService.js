import { config } from '../config/env.js';
import { logger } from '../utils/logger.js';

export function computeBBox(points, paddingDeg = 0.008) {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const [lng, lat] of points) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }

  return {
    south: minLat - paddingDeg,
    west: minLng - paddingDeg,
    north: maxLat + paddingDeg,
    east: maxLng + paddingDeg,
  };
}

/**
 * Queries OpenStreetMap Overpass API for legitimate public infrastructure tags:
 * - highway=* and lit=* tags
 * - amenity=police / hospital / clinic
 * Never fabricates data: returns { available: false } when Overpass cannot be reached.
 */
export async function fetchOsmInfrastructureContext(bbox, { fetchImpl = fetch } = {}) {
  const { south, west, north, east } = bbox;
  const boxStr = `${south.toFixed(5)},${west.toFixed(5)},${north.toFixed(5)},${east.toFixed(5)}`;

  const query = `
[out:json][timeout:6];
(
  way["highway"](${boxStr});
  node["amenity"~"police|hospital|clinic"](${boxStr});
  way["amenity"~"police|hospital|clinic"](${boxStr});
);
out center tags 120;
`;

  try {
    const res = await fetchImpl(config.routing.overpassBaseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': config.routing.userAgent,
      },
      body: new URLSearchParams({ data: query }).toString(),
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) {
      logger.warn('Overpass API returned non-OK status', { status: res.status });
      return {
        available: false,
        reason: `OpenStreetMap Overpass returned HTTP ${res.status}`,
        highways: [],
        safetyFacilities: [],
      };
    }

    const data = await res.json();
    const elements = Array.isArray(data?.elements) ? data.elements : [];

    const highways = [];
    const safetyFacilities = [];

    for (const el of elements) {
      const center = el.center ? { lat: el.center.lat, lng: el.center.lon } : el.lat != null ? { lat: el.lat, lng: el.lon } : null;
      if (!center || !el.tags) continue;

      if (el.tags.highway) {
        highways.push({
          id: el.id,
          highway: el.tags.highway,
          lit: el.tags.lit || null,
          sidewalk: el.tags.sidewalk || null,
          lat: center.lat,
          lng: center.lng,
        });
      } else if (['police', 'hospital', 'clinic'].includes(el.tags.amenity)) {
        safetyFacilities.push({
          id: el.id,
          amenity: el.tags.amenity,
          name: el.tags.name || el.tags.amenity,
          lat: center.lat,
          lng: center.lng,
        });
      }
    }

    return {
      available: highways.length > 0 || safetyFacilities.length > 0,
      reason: highways.length === 0 && safetyFacilities.length === 0 ? 'No OSM infrastructure tags returned in bounding box' : null,
      highways,
      safetyFacilities,
    };
  } catch (err) {
    logger.warn('Overpass infrastructure lookup failed; marking infrastructure evidence unavailable', { err });
    return {
      available: false,
      reason: 'OpenStreetMap infrastructure query timed out or failed',
      highways: [],
      safetyFacilities: [],
    };
  }
}
