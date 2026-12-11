-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('ACTIVE', 'TERMINATED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "JourneyStatus" AS ENUM ('ACTIVE', 'CHECK_IN_PENDING', 'ALERT_TRIGGERED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TravelMode" AS ENUM ('WALKING', 'DRIVING', 'TWO_WHEELER');

-- CreateEnum
CREATE TYPE "LocationSource" AS ENUM ('GPS', 'MANUAL', 'FALLBACK');

-- CreateEnum
CREATE TYPE "RiskClassification" AS ENUM ('GREEN', 'YELLOW', 'RED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "IncidentCategory" AS ENUM ('HARASSMENT', 'STALKING', 'SUSPICIOUS_ACTIVITY', 'POOR_STREET_LIGHTING', 'UNSAFE_ISOLATED_ROAD', 'ASSAULT', 'OTHER');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "CheckInStatus" AS ENUM ('CONFIRMED', 'MISSED');

-- CreateEnum
CREATE TYPE "AlertTriggerType" AS ENUM ('MISSED_CHECK_IN', 'MANUAL_SOS');

-- CreateEnum
CREATE TYPE "AlertStatus" AS ENUM ('ACTIVE', 'RESOLVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('PENDING', 'RETRYING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "DeliveryAttemptStatus" AS ENUM ('SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "ActorType" AS ENUM ('SESSION', 'SYSTEM');

-- CreateTable
CREATE TABLE "SafetySession" (
    "id" TEXT NOT NULL,
    "sessionTokenId" TEXT NOT NULL,
    "status" "SessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "terminatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SafetySession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Journey" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "originLabel" TEXT NOT NULL DEFAULT 'Safety Session',
    "originLat" DOUBLE PRECISION,
    "originLng" DOUBLE PRECISION,
    "destinationLabel" TEXT NOT NULL DEFAULT 'Not specified',
    "destinationLat" DOUBLE PRECISION,
    "destinationLng" DOUBLE PRECISION,
    "travelMode" "TravelMode" NOT NULL DEFAULT 'WALKING',
    "status" "JourneyStatus" NOT NULL DEFAULT 'ACTIVE',
    "selectedRouteId" TEXT,
    "checkInIntervalSeconds" INTEGER NOT NULL DEFAULT 300,
    "gracePeriodSeconds" INTEGER NOT NULL DEFAULT 60,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nextCheckInDueAt" TIMESTAMP(3),
    "checkInPendingSince" TIMESTAMP(3),
    "graceExpiresAt" TIMESTAMP(3),
    "lastCheckInAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "isSimulated" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Journey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JourneyLocation" (
    "id" TEXT NOT NULL,
    "journeyId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracyMeters" DOUBLE PRECISION,
    "speed" DOUBLE PRECISION,
    "heading" DOUBLE PRECISION,
    "source" "LocationSource" NOT NULL DEFAULT 'GPS',
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JourneyLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Route" (
    "id" TEXT NOT NULL,
    "journeyId" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'osrm',
    "routeIndex" INTEGER NOT NULL,
    "summary" TEXT NOT NULL,
    "travelMode" "TravelMode" NOT NULL DEFAULT 'WALKING',
    "distanceMeters" DOUBLE PRECISION NOT NULL,
    "durationSeconds" DOUBLE PRECISION NOT NULL,
    "geometryGeoJson" JSONB NOT NULL,
    "safetyScore" DOUBLE PRECISION,
    "riskLevel" "RiskClassification" NOT NULL DEFAULT 'UNKNOWN',
    "confidence" TEXT NOT NULL DEFAULT 'LOW',
    "highRiskSegments" INTEGER NOT NULL DEFAULT 0,
    "moderateRiskSegments" INTEGER NOT NULL DEFAULT 0,
    "lowRiskSegments" INTEGER NOT NULL DEFAULT 0,
    "unknownRiskSegments" INTEGER NOT NULL DEFAULT 0,
    "reasonsJson" JSONB NOT NULL,
    "isRecommended" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Route_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RouteSegment" (
    "id" TEXT NOT NULL,
    "routeId" TEXT NOT NULL,
    "segmentIndex" INTEGER NOT NULL,
    "startLat" DOUBLE PRECISION NOT NULL,
    "startLng" DOUBLE PRECISION NOT NULL,
    "endLat" DOUBLE PRECISION NOT NULL,
    "endLng" DOUBLE PRECISION NOT NULL,
    "distanceMeters" DOUBLE PRECISION NOT NULL,
    "safetyScore" DOUBLE PRECISION,
    "riskLevel" "RiskClassification" NOT NULL DEFAULT 'UNKNOWN',
    "confidence" TEXT NOT NULL DEFAULT 'LOW',
    "factorBreakdownJson" JSONB NOT NULL,
    "explanationsJson" JSONB NOT NULL,

    CONSTRAINT "RouteSegment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SafetyIncident" (
    "id" TEXT NOT NULL,
    "reporterSessionId" TEXT,
    "category" "IncidentCategory" NOT NULL,
    "locationLabel" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "approximateTime" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "duplicateOfId" TEXT,
    "fingerprint" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "reportPrivacyAnonymous" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SafetyIncident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SafetyCheckIn" (
    "id" TEXT NOT NULL,
    "journeyId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "status" "CheckInStatus" NOT NULL,
    "dueAt" TIMESTAMP(3),
    "respondedAt" TIMESTAMP(3),
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SafetyCheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmergencyAlert" (
    "id" TEXT NOT NULL,
    "journeyId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "checkInId" TEXT,
    "triggerType" "AlertTriggerType" NOT NULL,
    "eventKey" TEXT NOT NULL,
    "status" "AlertStatus" NOT NULL DEFAULT 'ACTIVE',
    "reason" TEXT NOT NULL,
    "triggeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolutionNotes" TEXT,
    "lastKnownLat" DOUBLE PRECISION,
    "lastKnownLng" DOUBLE PRECISION,
    "lastLocationAt" TIMESTAMP(3),
    "isSimulated" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "EmergencyAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "alertId" TEXT,
    "journeyId" TEXT,
    "sessionId" TEXT NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "htmlBody" TEXT NOT NULL,
    "textBody" TEXT NOT NULL,
    "status" "NotificationStatus" NOT NULL DEFAULT 'PENDING',
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "maxRetries" INTEGER NOT NULL DEFAULT 4,
    "nextRetryAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "lastError" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationDeliveryAttempt" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "status" "DeliveryAttemptStatus" NOT NULL,
    "providerMessageId" TEXT,
    "errorMessage" TEXT,
    "attemptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationDeliveryAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT,
    "actorType" "ActorType" NOT NULL DEFAULT 'SESSION',
    "action" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT,
    "metadataJson" JSONB,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SafetySession_sessionTokenId_key" ON "SafetySession"("sessionTokenId");

-- CreateIndex
CREATE INDEX "SafetySession_status_expiresAt_idx" ON "SafetySession"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "Journey_sessionId_status_idx" ON "Journey"("sessionId", "status");

-- CreateIndex
CREATE INDEX "Journey_status_nextCheckInDueAt_idx" ON "Journey"("status", "nextCheckInDueAt");

-- CreateIndex
CREATE INDEX "Journey_status_graceExpiresAt_idx" ON "Journey"("status", "graceExpiresAt");

-- CreateIndex
CREATE INDEX "JourneyLocation_journeyId_recordedAt_idx" ON "JourneyLocation"("journeyId", "recordedAt");

-- CreateIndex
CREATE INDEX "Route_journeyId_idx" ON "Route"("journeyId");

-- CreateIndex
CREATE INDEX "RouteSegment_routeId_segmentIndex_idx" ON "RouteSegment"("routeId", "segmentIndex");

-- CreateIndex
CREATE INDEX "SafetyIncident_lat_lng_idx" ON "SafetyIncident"("lat", "lng");

-- CreateIndex
CREATE INDEX "SafetyIncident_verificationStatus_isDemo_idx" ON "SafetyIncident"("verificationStatus", "isDemo");

-- CreateIndex
CREATE INDEX "SafetyIncident_fingerprint_idx" ON "SafetyIncident"("fingerprint");

-- CreateIndex
CREATE INDEX "SafetyIncident_createdAt_idx" ON "SafetyIncident"("createdAt");

-- CreateIndex
CREATE INDEX "SafetyCheckIn_journeyId_createdAt_idx" ON "SafetyCheckIn"("journeyId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SafetyCheckIn_journeyId_idempotencyKey_key" ON "SafetyCheckIn"("journeyId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "EmergencyAlert_eventKey_key" ON "EmergencyAlert"("eventKey");

-- CreateIndex
CREATE INDEX "EmergencyAlert_journeyId_status_idx" ON "EmergencyAlert"("journeyId", "status");

-- CreateIndex
CREATE INDEX "EmergencyAlert_sessionId_triggeredAt_idx" ON "EmergencyAlert"("sessionId", "triggeredAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_idempotencyKey_key" ON "Notification"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Notification_status_nextRetryAt_idx" ON "Notification"("status", "nextRetryAt");

-- CreateIndex
CREATE INDEX "Notification_sessionId_createdAt_idx" ON "Notification"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_alertId_idx" ON "Notification"("alertId");

-- CreateIndex
CREATE INDEX "NotificationDeliveryAttempt_notificationId_attemptNumber_idx" ON "NotificationDeliveryAttempt"("notificationId", "attemptNumber");

-- CreateIndex
CREATE INDEX "AuditLog_sessionId_createdAt_idx" ON "AuditLog"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_resourceType_resourceId_idx" ON "AuditLog"("resourceType", "resourceId");

-- AddForeignKey
ALTER TABLE "Journey" ADD CONSTRAINT "Journey_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "SafetySession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JourneyLocation" ADD CONSTRAINT "JourneyLocation_journeyId_fkey" FOREIGN KEY ("journeyId") REFERENCES "Journey"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Route" ADD CONSTRAINT "Route_journeyId_fkey" FOREIGN KEY ("journeyId") REFERENCES "Journey"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteSegment" ADD CONSTRAINT "RouteSegment_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafetyIncident" ADD CONSTRAINT "SafetyIncident_reporterSessionId_fkey" FOREIGN KEY ("reporterSessionId") REFERENCES "SafetySession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafetyIncident" ADD CONSTRAINT "SafetyIncident_duplicateOfId_fkey" FOREIGN KEY ("duplicateOfId") REFERENCES "SafetyIncident"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafetyCheckIn" ADD CONSTRAINT "SafetyCheckIn_journeyId_fkey" FOREIGN KEY ("journeyId") REFERENCES "Journey"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafetyCheckIn" ADD CONSTRAINT "SafetyCheckIn_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "SafetySession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmergencyAlert" ADD CONSTRAINT "EmergencyAlert_journeyId_fkey" FOREIGN KEY ("journeyId") REFERENCES "Journey"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmergencyAlert" ADD CONSTRAINT "EmergencyAlert_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "SafetySession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmergencyAlert" ADD CONSTRAINT "EmergencyAlert_checkInId_fkey" FOREIGN KEY ("checkInId") REFERENCES "SafetyCheckIn"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "EmergencyAlert"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_journeyId_fkey" FOREIGN KEY ("journeyId") REFERENCES "Journey"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "SafetySession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDeliveryAttempt" ADD CONSTRAINT "NotificationDeliveryAttempt_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "SafetySession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
