import { Router } from 'express';
import { prisma } from '../db/prisma.js';
import { config } from '../config/env.js';
import { asyncHandler } from '../utils/errors.js';
import { getEmailServiceStatus } from '../services/emailService.js';

const router = Router();

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    let dbOk = false;
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbOk = true;
    } catch {
      dbOk = false;
    }

    const emailStatus = getEmailServiceStatus();

    res.status(dbOk ? 200 : 503).json({
      status: dbOk ? 'ok' : 'degraded',
      service: 'SHEILD API',
      timestamp: new Date().toISOString(),
      database: dbOk ? 'connected' : 'disconnected',
      integrations: {
        jwtConfigured: config.jwt.isConfigured,
        safetyAlertEmailConfigured: config.safetyAlertEmailConfigured,
        smtpConfigured: config.smtp.isConfigured,
        emailTestMode: config.smtp.testMode,
        emailReady: emailStatus.ready,
        emailWarning: emailStatus.warning,
        routingProvider: 'osrm',
        geocodingProvider: 'nominatim',
      },
      checkInDefaults: {
        intervalSeconds: config.checkIn.intervalSeconds,
        gracePeriodSeconds: config.checkIn.gracePeriodSeconds,
      },
      environment: {
        nodeEnv: config.nodeEnv,
        allowShortCheckInIntervals: config.demo.allowShortCheckInIntervals,
      },
    });
  })
);

export default router;
