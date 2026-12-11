# SHEILD Backend Service

Express 5 + Prisma + PostgreSQL API server for SHEILD.

## Structure

- `prisma/schema.prisma`: 11 PostgreSQL models (`SafetySession`, `Journey`, `JourneyLocation`, `Route`, `RouteSegment`, `SafetyIncident`, `SafetyCheckIn`, `EmergencyAlert`, `Notification`, `NotificationDeliveryAttempt`, `AuditLog`).
- `prisma/seed.js`: Controlled demo incident seeder (`isDemo: true`, runs only when `ENABLE_DEMO_SEED=true` and `NODE_ENV !== 'production'`).
- `src/config/env.js`: Environment configuration, JWT settings, `SAFETY_ALERT_EMAIL`, check-in interval/grace defaults, and risk weights.
- `src/services/authService.js`: Anonymous JWT session creation, HS256 verification (`iss`, `aud`, `exp`, `iat`), and session termination.
- `src/services/routingService.js`: OSRM route alternatives & coordinate segmentation.
- `src/services/overpassService.js`: OpenStreetMap Overpass infrastructure & safety facility provider.
- `src/services/safetyEngine.js`: Configurable weighted geospatial segment scoring (`GREEN`, `YELLOW`, `RED`, `UNKNOWN`).
- `src/services/emailService.js`: Nodemailer SMTP / local test-capture delivery with location freshness detection, exponential backoff, and idempotency.
- `src/services/emergencyService.js`: Fixed-recipient (`SAFETY_ALERT_EMAIL`) alert creation and dispatch.
- `src/services/schedulerService.js`: Persistent database-backed scheduler recovering across restarts.
- `src/docs/openapi.js`: OpenAPI 3.0 specification served at `/api/docs`.

## Commands

```bash
npm run db:generate
npm run db:migrate
npm run db:migrate:deploy
npm run db:seed
npm run dev
npm start
npm test
```
