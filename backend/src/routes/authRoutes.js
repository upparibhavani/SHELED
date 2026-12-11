import { Router } from 'express';
import { config } from '../config/env.js';
import { asyncHandler } from '../utils/errors.js';
import { createAnonymousSession, terminateSession } from '../services/authService.js';
import { clearAuthCookies, requireAuth, setAuthCookies } from '../middleware/auth.js';

export function createAuthRouter() {
  const router = Router();

  /**
   * Starts an anonymous JWT-authenticated safety session immediately.
   * No account registration, password, or identity verification required.
   */
  router.post(
    '/session',
    asyncHandler(async (req, res) => {
      const { session, jwtToken, csrfToken } = await createAnonymousSession({
        userAgent: req.get('user-agent'),
        ipAddress: req.ip,
      });

      setAuthCookies(res, { jwtToken, csrfToken });

      res.status(201).json({
        session: {
          id: session.id,
          status: session.status,
          anonymous: true,
          identityVerified: false,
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
          status: s.status,
          anonymous: true,
          identityVerified: false,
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
    res.json({ ok: true, message: 'Safety session terminated.' });
  });

  router.post('/logout', handleTerminate);
  router.delete('/session', handleTerminate);

  return router;
}

export default createAuthRouter();
