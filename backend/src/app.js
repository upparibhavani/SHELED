import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import { config } from './config/env.js';
import { authenticateSession, verifyCsrf } from './middleware/auth.js';
import { errorHandler, NotFoundError } from './utils/errors.js';
import healthRoutes from './routes/healthRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createRouteRouter } from './routes/routeRoutes.js';
import journeyRoutes from './routes/journeyRoutes.js';
import incidentRoutes from './routes/incidentRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import { openApiSpec } from './docs/openapi.js';

export function createApp({ routeOverrides = null } = {}) {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );

  app.use(
    cors({
      origin: config.corsOrigin,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  if (!config.isTest) {
    const apiLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
    });
    const sensitiveLimiter = rateLimit({
      windowMs: 5 * 60 * 1000,
      max: 40,
      standardHeaders: true,
      legacyHeaders: false,
    });
    app.use('/api', apiLimiter);
    app.use('/api/auth', sensitiveLimiter);
    app.use('/api/notifications/test-email', sensitiveLimiter);
  }

  app.use(authenticateSession);
  app.use('/api', verifyCsrf);

  app.get('/api/docs.json', (_req, res) => res.json(openApiSpec));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.use('/api/health', healthRoutes);
  app.use('/api/auth', createAuthRouter());
  app.use('/api/routes', routeOverrides ? createRouteRouter(routeOverrides) : createRouteRouter());
  app.use('/api/journeys', journeyRoutes);
  app.use('/api/incidents', incidentRoutes);
  app.use('/api/notifications', notificationRoutes);

  app.use((req, _res, next) => {
    next(new NotFoundError(`Endpoint not found: ${req.method} ${req.originalUrl}`));
  });

  app.use(errorHandler);

  return app;
}
