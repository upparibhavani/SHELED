# SHEILD — Five-Minute Safety Check-in & Travel Safety Platform

SHEILD is a full-stack personal safety, route risk-analysis, and automated check-in monitoring web application. Travelers start an anonymous session immediately without registration, passwords, or Google OAuth, confirm safety every five minutes via a prominent **I AM SAFE** button, and rely on a persistent backend scheduler to alert a configured emergency email recipient if a confirmation is missed.

---

## Core Architecture

- **Frontend:** React 19, Vite 8, React Router 7, Tailwind CSS 4, Leaflet / React Leaflet, `leaflet.heat`, Lucide React.
- **Backend:** Node.js, Express 5, `jsonwebtoken` (HS256), Zod validation, Helmet, CORS, CSRF double-submit protection, rate limiting, Swagger/OpenAPI 3.0 (`/api/docs`).
- **Database:** PostgreSQL 17 + Prisma ORM (`backend/prisma/schema.prisma`).
- **Email:** Nodemailer (configurable SMTP or `EMAIL_TEST_MODE=true` local mail capture).
- **Maps & Routing:** OpenStreetMap tiles, OSRM routing, Nominatim geocoding, Overpass infrastructure tags.

---

## Anonymous JWT Session Model

- Calling `POST /api/auth/session` (or clicking **Start Safety Session Now** in the UI) creates a `SafetySession` record in PostgreSQL with a cryptographically random 256-bit `sessionTokenId`.
- The backend signs a JWT containing `sid`, `sessionId`, `iat`, `exp`, `iss`, and `aud` using `JWT_SECRET` (never hardcoded).
- Tokens are delivered in an `HttpOnly` cookie (`sheild_jwt`) paired with a `sheild_csrf` double-submit CSRF cookie (or accepted via `Authorization: Bearer <token>`).
- Every journey, location update, check-in, and notification query enforces `sessionId === req.safetySession.id` to isolate sessions.
- Terminating a session (`POST /api/auth/logout` or `DELETE /api/auth/session`) marks the session `TERMINATED` in PostgreSQL so the JWT is rejected immediately.
- **Important:** Anonymous JWT sessions provide session isolation only—they do **not** verify personal identity.

---

## Five-Minute Safety Confirmation Workflow

1. Starting a journey sets `status = ACTIVE`, `checkInIntervalSeconds = 300` (5 minutes), `gracePeriodSeconds = 60` (1 minute), and `nextCheckInDueAt` strictly from server time.
2. Pressing **I AM SAFE** (`POST /api/journeys/:id/check-in`) records a `CONFIRMED` `SafetyCheckIn` idempotently and resets `nextCheckInDueAt` to `now + 300s` on the server. Clients cannot extend deadlines by changing their local clock.
3. If `nextCheckInDueAt` expires, the persistent backend scheduler (`schedulerService.js`) atomically moves the journey to `CHECK_IN_PENDING` and sets `graceExpiresAt = now + 60s`.
4. Confirming during the grace period returns the journey to `ACTIVE` and clears `graceExpiresAt`.
5. If `graceExpiresAt` expires without confirmation, the scheduler atomically transitions the journey to `ALERT_TRIGGERED`, creates a `MISSED` `SafetyCheckIn`, persists an idempotent `EmergencyAlert`, and dispatches an email alert to `SAFETY_ALERT_EMAIL`.
6. Deadlines and alert states are persisted in PostgreSQL, so monitoring survives browser closure and backend restarts, and concurrent scheduler ticks cannot generate duplicate alerts.
7. If the browser is offline, SHEILD warns the user that confirmations cannot reach the server rather than faking success.

---

## Fixed Alert Email Configuration (`SAFETY_ALERT_EMAIL`)

All missed check-in and manual SOS alerts are sent to the single predefined email address configured via:

```env
SAFETY_ALERT_EMAIL=alerts@example.com
```

Every alert email includes:
- Session Reference ID and Journey Reference ID (never JWTs or secrets)
- Alert reason and UTC timestamp
- Journey origin and destination (if set)
- Last known latitude, longitude, timestamp, and Google Maps link (if available)
- Explicit location freshness status (`CURRENT`, `STALE`, or `UNAVAILABLE`—coordinates are never invented)

For external SMTP (e.g., Gmail App Password), configure in `.env`:

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-16-char-app-password
SMTP_FROM="SHEILD Safety Alerts <your-email@gmail.com>"
EMAIL_TEST_MODE=false
```

Leave `EMAIL_TEST_MODE=true` in development to capture emails locally without sending real SMTP traffic.

---

## Browser GPS Limitations

- Browser geolocation (`navigator.geolocation.watchPosition`) requires explicit user permission and may be throttled or paused by the OS/browser if the tab is backgrounded or the device screen is locked.
- SHEILD validates all received coordinates on the server, displays when the last location update was received, and clearly distinguishes **Current**, **Stale (>2 min old)**, and **Unavailable** positions.
- The backend 5-minute check-in timer and emergency email escalation run independently of browser GPS or an open browser tab.

---

## Setup & Startup Commands

1. Copy `.env.example` to `.env` and set `JWT_SECRET`, `DATABASE_URL`, `SAFETY_ALERT_EMAIL`, and SMTP settings (or keep `EMAIL_TEST_MODE=true` for local testing).
2. Generate Prisma client and run migrations:
   ```bash
   npm run db:generate
   npm run db:migrate:deploy
   ```
3. (Optional dev demo seed):
   ```bash
   npm run db:seed
   ```
4. Start frontend (`http://localhost:5173`) and backend (`http://localhost:4000`, Swagger UI at `/api/docs`):
   ```bash
   npm run dev
   ```
5. Docker Compose:
   ```bash
   docker compose up --build
   ```

---

## Verification Commands

```bash
npm run lint
npm run build
npm test
```
