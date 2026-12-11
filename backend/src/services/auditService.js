import { prisma } from '../db/prisma.js';
import { logger } from '../utils/logger.js';

export async function recordAuditLog({
  sessionId = null,
  actorType = 'SESSION',
  action,
  resourceType,
  resourceId = null,
  metadata = null,
  ipAddress = null,
}) {
  try {
    return await prisma.auditLog.create({
      data: {
        sessionId,
        actorType,
        action,
        resourceType,
        resourceId,
        metadataJson: metadata ?? undefined,
        ipAddress,
      },
    });
  } catch (error) {
    logger.error('Failed to write audit log', { action, resourceType, error });
    return null;
  }
}
