import { config } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { AppError } from '../utils/errors.js';

export async function searchLocations(query, { limit = 5, fetchImpl = fetch } = {}) {
  const trimmed = String(query || '').trim();
  if (!trimmed) return [];

  const url = new URL('/search', config.routing.nominatimBaseUrl);
  url.searchParams.set('q', trimmed);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('limit', String(Math.min(Math.max(limit, 1), 10)));

  const res = await fetchImpl(url.toString(), {
    headers: {
      'User-Agent': config.routing.userAgent,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    logger.warn('Nominatim search failed', { status: res.status });
    throw new AppError('Location search provider is temporarily unavailable.', 502, 'GEOCODING_UNAVAILABLE');
  }

  const data = await res.json();
  return (Array.isArray(data) ? data : []).map((item) => ({
    label: item.display_name,
    lat: Number(item.lat),
    lng: Number(item.lon),
    type: item.type || item.class || 'place',
  }));
}

export async function reverseGeocode(lat, lng, { fetchImpl = fetch } = {}) {
  const url = new URL('/reverse', config.routing.nominatimBaseUrl);
  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lon', String(lng));
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');

  try {
    const res = await fetchImpl(url.toString(), {
      headers: {
        'User-Agent': config.routing.userAgent,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      return {
        label: `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`,
        lat: Number(lat),
        lng: Number(lng),
        providerUnavailable: true,
      };
    }

    const data = await res.json();
    const addr = data.address || {};
    const parts = [
      addr.road,
      addr.neighbourhood || addr.suburb,
      addr.city || addr.town || addr.village,
      addr.state,
    ].filter(Boolean);

    return {
      label: parts.slice(0, 3).join(', ') || data.display_name || `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`,
      fullDisplayName: data.display_name || null,
      lat: Number(lat),
      lng: Number(lng),
    };
  } catch (err) {
    logger.warn('Reverse geocoding failed', { err });
    return {
      label: `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`,
      lat: Number(lat),
      lng: Number(lng),
      providerUnavailable: true,
    };
  }
}
