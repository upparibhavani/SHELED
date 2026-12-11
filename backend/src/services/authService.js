import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { prisma } from '../db/prisma.js';
import { config } from '../config/env.js';
import { ConfigurationError, UnauthorizedError } from '../utils/errors.js';
import { recordAuditLog } from './auditService.js';

export function generateOpaqueToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function timingSafeEqualString(a, b) {
  const hashA = crypto.createHash('sha256').update(String(a)).digest();
  const hashB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getJwtSecretOrThrow(cfg = config) {
  if (!cfg.jwt.secret || cfg.jwt.secret.includes('replace-with')) {
    throw new ConfigurationError(
      'JWT_SECRET environment variable is not configured. Refusing to sign or verify session tokens.'
    );
  }
  return cfg.jwt.secret;
}

export function verifyLoginCredentials(username, password, cfg = config) {
  if (!cfg.auth.isConfigured) {
    throw new ConfigurationError(
      'Login credentials (APP_LOGIN_USERNAME / APP_LOGIN_PASSWORD) are not configured on the server.'
    );
  }

  const userOk = timingSafeEqualString(username, cfg.auth.username);
  const passOk = timingSafeEqualString(password, cfg.auth.password);
  return userOk && passOk;
}

export function signSessionJwt(session, cfg = config) {
  const secret = getJwtSecretOrThrow(cfg);
  return jwt.sign(
    {
      sid: session.sessionTokenId,
      sessionId: session.id,
      ...(session.username ? { username: session.username } : { anonymous: true }),
    },
    secret,
    {
      algorithm: 'HS256',
      issuer: cfg.jwt.issuer,
      audience: cfg.jwt.audience,
      expiresIn: cfg.jwt.expiresIn,
      jwtid: session.sessionTokenId,
      subject: session.id,
    }
  );
}

export function decodeAndVerifyJwt(token, cfg = config) {
  const secret = getJwtSecretOrThrow(cfg);
  if (!token || typeof token !== 'string') {
    throw new UnauthorizedError('Missing session JWT.');
  }

  try {
    const payload = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      issuer: cfg.jwt.issuer,
      audience: cfg.jwt.audience,
    });

    if (!payload || typeof payload !== 'object' || !payload.sid || !payload.sessionId) {
      throw new UnauthorizedError('Invalid session JWT claims.');
    }

    return payload;
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof ConfigurationError) {
      throw err;
    }
    throw new UnauthorizedError(`Session authentication failed: ${err.message}`);
  }
}

export async function createAnonymousSession(
  { userAgent = null, ipAddress = null, username = null } = {},
  cfg = config
) {
  getJwtSecretOrThrow(cfg);

  const sessionTokenId = generateOpaqueToken(32);
  const csrfToken = generateOpaqueToken(24);
  const expiresAt = new Date(Date.now() + cfg.jwt.ttlMs);

  const session = await prisma.safetySession.create({
    data: {
      sessionTokenId,
      username,
      status: 'ACTIVE',
      userAgent: userAgent ? String(userAgent).slice(0, 255) : null,
      ipAddress: ipAddress ? String(ipAddress).slice(0, 64) : null,
      expiresAt,
    },
  });

  const jwtToken = signSessionJwt(session, cfg);

  await recordAuditLog({
    sessionId: session.id,
    actorType: 'SESSION',
    action: username ? 'AUTH_LOGIN_SUCCESS' : 'ANONYMOUS_SESSION_STARTED',
    resourceType: 'SafetySession',
    resourceId: session.id,
    metadata: username ? { username } : undefined,
    ipAddress,
  });

  return {
    session,
    jwtToken,
    csrfToken,
  };
}

export async function verifySessionFromToken(token, cfg = config) {
  const payload = decodeAndVerifyJwt(token, cfg);

  const session = await prisma.safetySession.findUnique({
    where: { sessionTokenId: payload.sid },
  });

  if (!session || session.id !== payload.sessionId) {
    throw new UnauthorizedError('Safety session does not exist.');
  }

  if (session.status !== 'ACTIVE') {
    throw new UnauthorizedError(`Safety session is ${session.status.toLowerCase()}.`);
  }

  if (session.expiresAt <= new Date()) {
    await prisma.safetySession.updateMany({
      where: { id: session.id, status: 'ACTIVE' },
      data: { status: 'EXPIRED' },
    });
    throw new UnauthorizedError('Safety session has expired.');
  }

  return { session, payload };
}

export async function terminateSession(sessionId, ipAddress = null) {
  if (!sessionId) return null;
  const now = new Date();

  const updated = await prisma.safetySession.updateMany({
    where: { id: sessionId, status: 'ACTIVE' },
    data: {
      status: 'TERMINATED',
      terminatedAt: now,
    },
  });

  if (updated.count > 0) {
    await recordAuditLog({
      sessionId,
      actorType: 'SESSION',
      action: 'SESSION_TERMINATED',
      resourceType: 'SafetySession',
      resourceId: sessionId,
      ipAddress,
    });
  }

  return updated;
}
