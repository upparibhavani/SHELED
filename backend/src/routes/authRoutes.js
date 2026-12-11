import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config/env.js';
import { asyncHandler, UnauthorizedError } from '../utils/errors.js';
import {
  createAnonymousSession,
  terminateSession,
  verifyLoginCredentials,
} from '../services/authService.js';
import { clearAuthCookies, requireAuth, setAuthCookies } from '../middleware/auth.js';
import { recordAuditLog } from '../services/auditService.js';

export function createAuthRouter() {
  const router = Router();

  const loginSchema = z.object({
    username: z.string().trim().min(1, 'Username is required.'),
    password: z.string().min(1, 'Password is required.'),
  });

  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const { username, password } = loginSchema.parse(req.body || {});
      const valid = verifyLoginCredentials(username, password, config);

      if (!valid) {
        await recordAuditLog({
          actorType: 'SESSION',
          action: 'AUTH_LOGIN_FAILED',
          resourceType: 'SafetySession',
          metadata: { username },
          ipAddress: req.ip,
        });
        throw new UnauthorizedError('Invalid username or password.');
      }

      const { session, jwtToken, csrfToken } = await createAnonymousSession({
        userAgent: req.get('user-agent'),
        ipAddress: req.ip,
        username: config.auth.username,
      });

      setAuthCookies(res, { jwtToken, csrfToken });

      res.status(200).json({
        session: {
          id: session.id,
          username: session.username,
          status: session.status,
          expiresAt: session.expiresAt,
          createdAt: session.createdAt,
        },
        checkInDefaults: {
          intervalSeconds: config.checkIn.intervalSeconds,
          gracePeriodSeconds: config.checkIn.gracePeriodSeconds,
        },
      });
    })
  );

  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const s = req.safetySession;
      res.json({
        session: {
          id: s.id,
          username: s.username,
          status: s.status,
          expiresAt: s.expiresAt,
          createdAt: s.createdAt,
        },
        checkInDefaults: {
          intervalSeconds: config.checkIn.intervalSeconds,
          gracePeriodSeconds: config.checkIn.gracePeriodSeconds,
        },
      });
    })
  );

  const handleTerminate = asyncHandler(async (req, res) => {
    if (req.safetySession) {
      await terminateSession(req.safetySession.id, req.ip);
    }
    clearAuthCookies(res);
    res.json({ ok: true, message: 'Signed out successfully.' });
  });

  router.post('/logout', handleTerminate);
  router.delete('/session', handleTerminate);

  return router;
}

export default createAuthRouter();
