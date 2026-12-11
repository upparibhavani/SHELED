import { Router } from 'express';
import { prisma } from '../db/prisma.js';
import { config } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, ForbiddenError, NotFoundError } from '../utils/errors.js';
import {
  getCapturedTestEmails,
  getEmailServiceStatus,
  sendTestEmail,
} from '../services/emailService.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const status = req.query.status ? String(req.query.status) : undefined;

    const where = {
      sessionId: req.safetySession.id,
      ...(status ? { status } : {}),
    };

    const [notifications, total] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          attempts: { orderBy: { attemptNumber: 'asc' } },
          alert: {
            select: { id: true, triggerType: true, status: true, triggeredAt: true },
          },
        },
      }),
      prisma.notification.count({ where }),
    ]);

    res.json({
      notifications,
      emailServiceStatus: getEmailServiceStatus(),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  })
);

if (!config.isProduction) {
  router.get(
    '/test-captured',
    asyncHandler(async (_req, res) => {
      res.json({
        mode: getEmailServiceStatus().mode,
        emails: getCapturedTestEmails(),
      });
    })
  );
}

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const notification = await prisma.notification.findUnique({
      where: { id: req.params.id },
      include: {
        attempts: { orderBy: { attemptNumber: 'asc' } },
        alert: true,
      },
    });
    if (!notification) throw new NotFoundError('Notification not found.');
    if (notification.sessionId !== req.safetySession.id) {
      throw new ForbiddenError('Cannot access another safety session’s notification.');
    }
    res.json({ notification });
  })
);

router.post(
  '/test-email',
  asyncHandler(async (req, res) => {
    const result = await sendTestEmail({ session: req.safetySession });
    const delivered = result.notification?.status === 'SENT';
    const captured =
      result.serviceStatus?.mode === 'test-capture'
        ? getCapturedTestEmails().slice(-1)[0] || null
        : null;
    res.status(delivered ? 200 : 503).json({
      ok: delivered,
      deliveredExternally: Boolean(result.serviceStatus?.deliveredExternally),
      capturedPreview: captured,
      ...result,
    });
  })
);

export default router;
