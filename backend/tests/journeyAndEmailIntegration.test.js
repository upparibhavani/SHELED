import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/db/prisma.js';
import { createApp } from '../src/app.js';
import { createAnonymousSession } from '../src/services/authService.js';
import { runSchedulerTick } from '../src/services/schedulerService.js';
import {
  clearCapturedTestEmails,
  getCapturedTestEmails,
} from '../src/services/emailService.js';
import { config } from '../src/config/env.js';

describe('Five-Minute Safety Check-in, Escalation & Fixed-Recipient Email Tests', () => {
  let app;

  beforeAll(() => {
    process.env.NODE_ENV = 'test';
    config.smtp.isConfigured = false;
    config.smtp.testMode = true;
    config.safetyAlertEmail = 'safety-alerts@sheild.local';
    config.checkIn.intervalSeconds = 300;
    config.checkIn.gracePeriodSeconds = 60;
    app = createApp();
  });

  beforeEach(async () => {
    clearCapturedTestEmails();
    await prisma.auditLog.deleteMany();
    await prisma.notificationDeliveryAttempt.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.emergencyAlert.deleteMany();
    await prisma.safetyCheckIn.deleteMany();
    await prisma.journeyLocation.deleteMany();
    await prisma.routeSegment.deleteMany();
    await prisma.route.deleteMany();
    await prisma.journey.deleteMany();
    await prisma.safetySession.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('6 & 7. records successful I AM SAFE confirmation and resets the 5-minute deadline from server time', async () => {
    const auth = await createAnonymousSession();
    const createRes = await request(app)
      .post('/api/journeys')
      .set('Authorization', `Bearer ${auth.jwtToken}`)
      .send({
        originLabel: 'Office Gate',
        originLat: 28.6139,
        originLng: 77.209,
        destinationLabel: 'Home',
        destinationLat: 28.625,
        destinationLng: 77.22,
      });

    expect(createRes.status).toBe(201);
    const journey = createRes.body.journey;
    expect(journey.status).toBe('ACTIVE');
    expect(journey.checkInIntervalSeconds).toBe(300);
    expect(journey.gracePeriodSeconds).toBe(60);

    const firstDue = new Date(journey.nextCheckInDueAt).getTime();
    const startedAt = new Date(journey.startedAt).getTime();
    expect(Math.round((firstDue - startedAt) / 1000)).toBe(300);

    // Wait briefly so the new deadline is strictly later than firstDue
    await new Promise((r) => setTimeout(r, 25));

    const confirmRes = await request(app)
      .post(`/api/journeys/${journey.id}/check-in`)
      .set('Authorization', `Bearer ${auth.jwtToken}`)
      .send({ idempotencyKey: 'safe-1', lat: 28.615, lng: 77.211 });

    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.checkIn.status).toBe('CONFIRMED');
    expect(confirmRes.body.journey.status).toBe('ACTIVE');
    const resetDue = new Date(confirmRes.body.journey.nextCheckInDueAt).getTime();
    expect(resetDue).toBeGreaterThan(firstDue);

    // Idempotent duplicate confirmation
    const dupRes = await request(app)
      .post(`/api/journeys/${journey.id}/check-in`)
      .set('Authorization', `Bearer ${auth.jwtToken}`)
      .send({ idempotencyKey: 'safe-1' });
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.deduplicated).toBe(true);
  });

  it('8, 9 & 10. transitions ACTIVE -> CHECK_IN_PENDING on 5-minute expiry and returns to ACTIVE when confirmed during grace period', async () => {
    const auth = await createAnonymousSession();
    const startedAt = new Date(Date.now() - 310 * 1000);
    const dueAt = new Date(startedAt.getTime() + 300 * 1000);

    const journey = await prisma.journey.create({
      data: {
        sessionId: auth.session.id,
        originLabel: 'Station',
        destinationLabel: 'Apartment',
        status: 'ACTIVE',
        checkInIntervalSeconds: 300,
        gracePeriodSeconds: 60,
        startedAt,
        nextCheckInDueAt: dueAt,
      },
    });

    // Scheduler moves journey to CHECK_IN_PENDING and sets 60s grace period
    const tick1 = await runSchedulerTick({ now: new Date(dueAt.getTime() + 1000) });
    expect(tick1.movedToPending).toBe(1);

    const pending = await prisma.journey.findUnique({ where: { id: journey.id } });
    expect(pending.status).toBe('CHECK_IN_PENDING');
    expect(Math.round((pending.graceExpiresAt.getTime() - pending.checkInPendingSince.getTime()) / 1000)).toBe(60);

    // User confirms safety during the grace period
    const confirmRes = await request(app)
      .post(`/api/journeys/${journey.id}/check-in`)
      .set('Authorization', `Bearer ${auth.jwtToken}`)
      .send({});
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.journey.status).toBe('ACTIVE');
    expect(confirmRes.body.journey.graceExpiresAt).toBeNull();
    expect(getCapturedTestEmails().length).toBe(0);
  });

  it('11, 12, 13, 14, 15 & 16. expires grace period, sends fixed-recipient alert email, recovers after restart, and prevents duplicates under concurrent ticks', async () => {
    const auth = await createAnonymousSession();
    const dueAt = new Date(Date.now() - 120 * 1000);
    const graceExpiresAt = new Date(Date.now() - 5000);

    // Persisted in DB (simulating state surviving a backend restart)
    const journey = await prisma.journey.create({
      data: {
        sessionId: auth.session.id,
        originLabel: 'Connaught Place',
        originLat: 28.6315,
        originLng: 77.2167,
        destinationLabel: 'Hauz Khas',
        destinationLat: 28.5494,
        destinationLng: 77.2001,
        status: 'CHECK_IN_PENDING',
        checkInIntervalSeconds: 300,
        gracePeriodSeconds: 60,
        nextCheckInDueAt: dueAt,
        checkInPendingSince: dueAt,
        graceExpiresAt,
      },
    });

    await prisma.journeyLocation.create({
      data: {
        journeyId: journey.id,
        lat: 28.6201,
        lng: 77.2145,
        recordedAt: new Date(),
      },
    });

    // Run two concurrent scheduler ticks to verify atomic idempotency
    await Promise.all([
      runSchedulerTick({ now: new Date() }),
      runSchedulerTick({ now: new Date() }),
    ]);

    const updated = await prisma.journey.findUnique({ where: { id: journey.id } });
    expect(updated.status).toBe('ALERT_TRIGGERED');

    const alerts = await prisma.emergencyAlert.findMany({ where: { journeyId: journey.id } });
    expect(alerts.length).toBe(1);
    expect(alerts[0].triggerType).toBe('MISSED_CHECK_IN');

    // Run another tick after escalation -> must remain 1 alert and 1 email
    await runSchedulerTick({ now: new Date(Date.now() + 5000) });

    const emails = getCapturedTestEmails();
    expect(emails.length).toBe(1);
    expect(emails[0].to).toBe('safety-alerts@sheild.local');
    expect(emails[0].subject).toContain('URGENT: SHEILD Emergency Safety Alert');
    expect(emails[0].text).toContain(auth.session.id);
    expect(emails[0].text).toContain('Connaught Place');
    expect(emails[0].text).toContain('Hauz Khas');
    expect(emails[0].text).toContain('28.620100, 77.214500');
    expect(emails[0].text).toContain('https://www.google.com/maps?q=28.6201,77.2145');
    expect(emails[0].text).toContain('CURRENT');
    expect(emails[0].text).not.toContain(auth.jwtToken);
  });

  it('17 & 18. explicitly distinguishes missing location and stale location in emergency alert emails', async () => {
    const auth = await createAnonymousSession();

    // Missing location case
    const noLocJourney = await prisma.journey.create({
      data: {
        sessionId: auth.session.id,
        originLabel: 'Transit Stop A',
        destinationLabel: 'Home B',
        status: 'CHECK_IN_PENDING',
        nextCheckInDueAt: new Date(Date.now() - 120000),
        graceExpiresAt: new Date(Date.now() - 5000),
      },
    });

    await runSchedulerTick({ now: new Date() });

    // Stale location case (> 2 minutes old)
    const staleJourney = await prisma.journey.create({
      data: {
        sessionId: auth.session.id,
        originLabel: 'Transit Stop C',
        destinationLabel: 'Home D',
        status: 'CHECK_IN_PENDING',
        nextCheckInDueAt: new Date(Date.now() - 120000),
        graceExpiresAt: new Date(Date.now() - 5000),
      },
    });
    await prisma.journeyLocation.create({
      data: {
        journeyId: staleJourney.id,
        lat: 19.076,
        lng: 72.8777,
        recordedAt: new Date(Date.now() - 10 * 60 * 1000),
      },
    });

    await runSchedulerTick({ now: new Date() });

    const emails = getCapturedTestEmails();
    expect(emails.length).toBe(2);

    const missingEmail = emails.find((e) => e.text.includes(noLocJourney.id));
    expect(missingEmail.text).toContain('UNAVAILABLE');
    expect(missingEmail.text).toContain('No GPS coordinates were received');

    const staleEmail = emails.find((e) => e.text.includes(staleJourney.id));
    expect(staleEmail.text).toContain('STALE');
    expect(staleEmail.text).toContain('19.076000, 72.877700');
  });

  it('19. cancels journey cleanly, stops monitoring, and rejects subsequent check-ins or location updates', async () => {
    const auth = await createAnonymousSession();
    const createRes = await request(app)
      .post('/api/journeys')
      .set('Authorization', `Bearer ${auth.jwtToken}`)
      .send({ originLabel: 'Gate 1', destinationLabel: 'Gate 2' });
    const journeyId = createRes.body.journey.id;

    const cancelRes = await request(app)
      .post(`/api/journeys/${journeyId}/cancel`)
      .set('Authorization', `Bearer ${auth.jwtToken}`)
      .send({});
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.journey.status).toBe('CANCELLED');
    expect(cancelRes.body.journey.nextCheckInDueAt).toBeNull();

    const postCancelCheckIn = await request(app)
      .post(`/api/journeys/${journeyId}/check-in`)
      .set('Authorization', `Bearer ${auth.jwtToken}`)
      .send({});
    expect(postCancelCheckIn.status).toBe(409);

    const postCancelLoc = await request(app)
      .post(`/api/journeys/${journeyId}/location`)
      .set('Authorization', `Bearer ${auth.jwtToken}`)
      .send({ lat: 28.6, lng: 77.2 });
    expect(postCancelLoc.status).toBe(409);
  });

  it('20. retries failed SMTP delivery with exponential backoff and succeeds on retry', async () => {
    const auth = await createAnonymousSession();

    const journey = await prisma.journey.create({
      data: {
        sessionId: auth.session.id,
        originLabel: 'Start',
        destinationLabel: 'End',
        status: 'CHECK_IN_PENDING',
        nextCheckInDueAt: new Date(Date.now() - 120000),
        graceExpiresAt: new Date(Date.now() - 5000),
      },
    });

    let attempt = 0;
    const flakyTransport = {
      sendMail: async () => {
        attempt += 1;
        if (attempt === 1) {
          throw new Error('421 Temporary SMTP failure');
        }
        return { messageId: '<retry-success@sheild.local>' };
      },
    };

    await runSchedulerTick({ now: new Date(), transport: flakyTransport });

    const afterFail = await prisma.notification.findFirst({
      where: { journeyId: journey.id },
      include: { attempts: true },
    });
    expect(afterFail.status).toBe('RETRYING');
    expect(afterFail.retryCount).toBe(1);
    expect(afterFail.attempts[0].status).toBe('FAILED');

    await runSchedulerTick({
      now: new Date(afterFail.nextRetryAt.getTime() + 1000),
      transport: flakyTransport,
    });

    const afterSuccess = await prisma.notification.findUnique({
      where: { id: afterFail.id },
      include: { attempts: true },
    });
    expect(afterSuccess.status).toBe('SENT');
    expect(afterSuccess.retryCount).toBe(2);
    expect(afterSuccess.attempts.length).toBe(2);
    expect(afterSuccess.attempts[1].status).toBe('SENT');
  });
});
