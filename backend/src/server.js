import { config } from './config/env.js';
import { prisma } from './db/prisma.js';
import { createApp } from './app.js';
import { startScheduler, stopScheduler } from './services/schedulerService.js';
import { logger } from './utils/logger.js';

const app = createApp();

const server = app.listen(config.port, () => {
  logger.info('SHEILD API server listening', {
    port: config.port,
    nodeEnv: config.nodeEnv,
    jwtConfigured: config.jwt.isConfigured,
    safetyAlertEmailConfigured: config.safetyAlertEmailConfigured,
    smtpConfigured: config.smtp.isConfigured,
    emailTestMode: config.smtp.testMode,
    checkInIntervalSeconds: config.checkIn.intervalSeconds,
    gracePeriodSeconds: config.checkIn.gracePeriodSeconds,
  });

  startScheduler();
});

async function shutdown(signal) {
  logger.info('Shutting down SHEILD API server', { signal });
  stopScheduler();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
