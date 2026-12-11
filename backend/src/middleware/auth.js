import { config } from '../config/env.js';
import { verifySessionFromToken } from '../services/authService.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

export function setAuthCookies(res, { jwtToken, csrfToken }) {
  const maxAgeMs = config.jwt.ttlMs;
  res.cookie(config.jwt.cookieName, jwtToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.jwt.cookieSecure,
    path: '/',
    maxAge: maxAgeMs,
  });
  res.cookie(config.jwt.csrfCookieName, csrfToken, {
    httpOnly: false,
    sameSite: 'lax',
    secure: config.jwt.cookieSecure,
    path: '/',
    maxAge: maxAgeMs,
  });
}

export function clearAuthCookies(res) {
  res.clearCookie(config.jwt.cookieName, { path: '/' });
  res.clearCookie(config.jwt.csrfCookieName, { path: '/' });
}

function extractJwtToken(req) {
  const cookieToken = req.cookies?.[config.jwt.cookieName];
  if (cookieToken) {
    return { token: cookieToken, transport: 'cookie' };
  }

  const authHeader = req.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return { token: authHeader.slice(7).trim(), transport: 'bearer' };
  }

  return { token: null, transport: null };
}

export async function authenticateSession(req, _res, next) {
  try {
    const { token, transport } = extractJwtToken(req);
    if (!token) {
      req.safetySession = null;
      req.authTransport = null;
      req.authError = null;
      return next();
    }

    try {
      const { session, payload } = await verifySessionFromToken(token);
      req.safetySession = session;
      req.jwtPayload = payload;
      req.authTransport = transport;
      req.authError = null;
    } catch (err) {
      req.safetySession = null;
      req.jwtPayload = null;
      req.authTransport = transport;
      req.authError = err;
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireAuth(req, _res, next) {
  if (!req.safetySession) {
    if (req.authError) {
      return next(req.authError);
    }
    return next(new UnauthorizedError('An active anonymous safety session is required.'));
  }
  return next();
}

export function verifyCsrf(req, _res, next) {
  const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);
  if (safeMethods.has(req.method)) {
    return next();
  }

  // Enforce double-submit CSRF whenever authenticating via cookie
  if (req.authTransport === 'cookie') {
    const csrfCookie = req.cookies?.[config.jwt.csrfCookieName];
    const csrfHeader = req.get('x-csrf-token');
    if (!csrfCookie || !csrfHeader || csrfHeader !== csrfCookie) {
      return next(new ForbiddenError('Invalid or missing CSRF token.'));
    }
  }
  return next();
}
