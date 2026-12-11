import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { prisma } from '../src/db/prisma.js';
import { createApp } from '../src/app.js';
import { config } from '../src/config/env.js';
import {
  createAnonymousSession,
  decodeAndVerifyJwt,
  verifySessionFromToken,
} from '../src/services/authService.js';

describe('Anonymous JWT Session Authentication & Security Isolation', () => {
  let app;

  beforeAll(() => {
    process.env.NODE_ENV = 'test';
    app = createApp();
  });

  beforeEach(async () => {
    await prisma.auditLog.deleteMany();
    await prisma.notificationDeliveryAttempt.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.emergencyAlert.deleteMany();
    await prisma.safetyCheckIn.deleteMany();
    await prisma.journeyLocation.deleteMany();
    await prisma.routeSegment.deleteMany();
    await prisma.route.deleteMany();
    await prisma.journey.deleteMany();
    await prisma.safetyIncident.deleteMany();
    await prisma.safetySession.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('1 & 2. creates an anonymous session immediately and issues a valid signed JWT with required claims', async () => {
    const res = await request(app).post('/api/auth/session');
    expect(res.status).toBe(201);
    expect(res.body.session.anonymous).toBe(true);
    expect(res.body.session.identityVerified).toBe(false);
    expect(res.body.session.status).toBe('ACTIVE');

    const cookies = res.headers['set-cookie'] || [];
    const jwtCookie = cookies.find((c) => c.startsWith(`${config.jwt.cookieName}=`));
    expect(jwtCookie).toBeTruthy();
    expect(jwtCookie).toMatch(/HttpOnly/i);

    const rawJwt = jwtCookie.split(';')[0].split('=')[1];
    const payload = decodeAndVerifyJwt(rawJwt);
    expect(payload.sessionId).toBe(res.body.session.id);
    expect(payload.iss).toBe(config.jwt.issuer);
    expect(payload.aud).toBe(config.jwt.audience);
    expect(payload.iat).toBeTypeOf('number');
    expect(payload.exp).toBeGreaterThan(payload.iat);
  });

  it('3. rejects expired JWTs', async () => {
    const { session } = await createAnonymousSession();
    const expiredToken = jwt.sign(
      { sid: session.sessionTokenId, sessionId: session.id, anonymous: true },
      config.jwt.secret,
      {
        algorithm: 'HS256',
        issuer: config.jwt.issuer,
        audience: config.jwt.audience,
        expiresIn: -10,
      }
    );

    await expect(verifySessionFromToken(expiredToken)).rejects.toThrow(/expired/i);

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(res.status).toBe(401);
  });

  it('4. rejects invalid, tampered, wrong-issuer, or wrong-audience JWTs', async () => {
    const { session } = await createAnonymousSession();

    const wrongSecretToken = jwt.sign(
      { sid: session.sessionTokenId, sessionId: session.id },
      'wrong-secret-key-not-valid',
      { issuer: config.jwt.issuer, audience: config.jwt.audience, expiresIn: '1h' }
    );
    const wrongIssuerToken = jwt.sign(
      { sid: session.sessionTokenId, sessionId: session.id },
      config.jwt.secret,
      { issuer: 'evil-issuer', audience: config.jwt.audience, expiresIn: '1h' }
    );
    const wrongAudienceToken = jwt.sign(
      { sid: session.sessionTokenId, sessionId: session.id },
      config.jwt.secret,
      { issuer: config.jwt.issuer, audience: 'evil-audience', expiresIn: '1h' }
    );

    for (const badToken of ['not.a.jwt', wrongSecretToken, wrongIssuerToken, wrongAudienceToken]) {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${badToken}`);
      expect(res.status).toBe(401);
    }
  });

  it('5. enforces strict session isolation, CSRF checks, and session termination', async () => {
    const unauth = await request(app).get('/api/auth/me');
    expect(unauth.status).toBe(401);

    const sessionA = await createAnonymousSession();
    const sessionB = await createAnonymousSession();

    const cookieA = `${config.jwt.cookieName}=${sessionA.jwtToken}; ${config.jwt.csrfCookieName}=${sessionA.csrfToken}`;
    const cookieB = `${config.jwt.cookieName}=${sessionB.jwtToken}; ${config.jwt.csrfCookieName}=${sessionB.csrfToken}`;

    // Cookie mutation without CSRF header must fail
    const noCsrf = await request(app)
      .post('/api/journeys')
      .set('Cookie', cookieA)
      .send({ originLabel: 'Metro', destinationLabel: 'Home' });
    expect(noCsrf.status).toBe(403);

    // Session A starts a journey
    const createRes = await request(app)
      .post('/api/journeys')
      .set('Cookie', cookieA)
      .set('X-CSRF-Token', sessionA.csrfToken)
      .send({
        originLabel: 'Metro Station',
        originLat: 28.6139,
        originLng: 77.209,
        destinationLabel: 'Home',
        destinationLat: 28.62,
        destinationLng: 77.215,
      });
    expect(createRes.status).toBe(201);
    const journeyId = createRes.body.journey.id;

    // Session B must NOT access or modify Session A's journey
    const idorGet = await request(app).get(`/api/journeys/${journeyId}`).set('Cookie', cookieB);
    expect(idorGet.status).toBe(403);

    const idorCheckIn = await request(app)
      .post(`/api/journeys/${journeyId}/check-in`)
      .set('Cookie', cookieB)
      .set('X-CSRF-Token', sessionB.csrfToken)
      .send({});
    expect(idorCheckIn.status).toBe(403);

    const idorSos = await request(app)
      .post(`/api/journeys/${journeyId}/sos`)
      .set('Cookie', cookieB)
      .set('X-CSRF-Token', sessionB.csrfToken)
      .send({});
    expect(idorSos.status).toBe(403);

    // Terminating Session A immediately invalidates its JWT on subsequent calls
    const termRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', cookieA)
      .set('X-CSRF-Token', sessionA.csrfToken);
    expect(termRes.status).toBe(200);

    const afterTerm = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${sessionA.jwtToken}`);
    expect(afterTerm.status).toBe(401);
  });
});
