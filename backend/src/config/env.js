import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../../.env');
const backendEnvPath = path.resolve(__dirname, '../../.env');

dotenv.config({ path: rootEnvPath });
dotenv.config({ path: backendEnvPath, override: false });

function parseBool(value, defaultValue = false) {
  if (value === undefined || value === null || value === '') return defaultValue;
  return String(value).toLowerCase() === 'true';
}

function parseNumber(value, defaultValue) {
  if (value === undefined || value === null || value === '') return defaultValue;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

function parseDurationToMs(expiresIn) {
  const str = String(expiresIn || '24h').trim();
  const match = str.match(/^(\d+)([smhd])$/i);
  if (!match) return 24 * 60 * 60 * 1000;
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return value * multipliers[unit];
}

export function loadConfig() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';

  const rawWeights = {
    recentVerified: parseNumber(process.env.RISK_WEIGHT_RECENT_VERIFIED, 0.30),
    historicalDensity: parseNumber(process.env.RISK_WEIGHT_HISTORICAL_DENSITY, 0.20),
    infrastructure: parseNumber(process.env.RISK_WEIGHT_INFRASTRUCTURE, 0.15),
    isolation: parseNumber(process.env.RISK_WEIGHT_ISOLATION, 0.15),
    timeOfDay: parseNumber(process.env.RISK_WEIGHT_TIME_OF_DAY, 0.10),
    publicSafety: parseNumber(process.env.RISK_WEIGHT_PUBLIC_SAFETY, 0.10),
  };

  const weightSum = Object.values(rawWeights).reduce((sum, w) => sum + w, 0) || 1;
  const riskWeights = Object.fromEntries(
    Object.entries(rawWeights).map(([k, v]) => [k, Number((v / weightSum).toFixed(4))])
  );

  const jwtSecret = process.env.JWT_SECRET || '';
  const jwtExpiresIn = process.env.JWT_EXPIRES_IN || '24h';
  const loginUsername = (process.env.APP_LOGIN_USERNAME || '').trim();
  const loginPassword = process.env.APP_LOGIN_PASSWORD || '';

  const smtpHost = process.env.SMTP_HOST || '';
  const smtpPort = parseNumber(process.env.SMTP_PORT, 587);
  const smtpSecure = parseBool(process.env.SMTP_SECURE, smtpPort === 465);
  const smtpUser = process.env.SMTP_USER || '';
  const smtpPass = process.env.SMTP_PASS || '';
  const smtpFrom =
    process.env.SMTP_FROM ||
    (smtpUser ? `SHEILD Safety Alerts <${smtpUser}>` : 'SHEILD Safety Alerts <no-reply@sheild.local>');
  const emailTestMode = !isProduction && parseBool(process.env.EMAIL_TEST_MODE, false);

  const safetyAlertEmail = (process.env.SAFETY_ALERT_EMAIL || '').trim().toLowerCase();

  return {
    nodeEnv,
    isProduction,
    isTest: nodeEnv === 'test',
    port: parseNumber(process.env.PORT, 4000),
    appBaseUrl: process.env.APP_BASE_URL || 'http://localhost:5173',
    apiBaseUrl: process.env.API_BASE_URL || 'http://localhost:4000',
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    databaseUrl: process.env.DATABASE_URL || '',
    jwt: {
      secret: jwtSecret,
      issuer: process.env.JWT_ISSUER || 'sheild-api',
      audience: process.env.JWT_AUDIENCE || 'sheild-web',
      expiresIn: jwtExpiresIn,
      ttlMs: parseDurationToMs(jwtExpiresIn),
      cookieName: process.env.SESSION_COOKIE_NAME || 'sheild_jwt',
      csrfCookieName: process.env.CSRF_COOKIE_NAME || 'sheild_csrf',
      cookieSecure: parseBool(process.env.COOKIE_SECURE, isProduction),
      isConfigured: Boolean(jwtSecret && !jwtSecret.includes('replace-with')),
    },
    auth: {
      username: loginUsername,
      password: loginPassword,
      isConfigured: Boolean(
        loginUsername &&
          loginPassword &&
          !loginPassword.includes('replace-with')
      ),
    },
    safetyAlertEmail,
    safetyAlertEmailConfigured: Boolean(safetyAlertEmail && safetyAlertEmail.includes('@')),
    checkIn: {
      intervalSeconds: Math.max(5, parseNumber(process.env.CHECK_IN_INTERVAL_SECONDS, 300)),
      gracePeriodSeconds: Math.max(5, parseNumber(process.env.CHECK_IN_GRACE_PERIOD_SECONDS, 60)),
    },
    smtp: {
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      user: smtpUser,
      pass: smtpPass,
      from: smtpFrom,
      testMode: emailTestMode,
      isConfigured: Boolean(smtpHost && smtpUser && smtpPass),
    },
    routing: {
      osrmBaseUrl: (process.env.OSRM_BASE_URL || 'https://router.project-osrm.org').replace(/\/$/, ''),
      nominatimBaseUrl: (process.env.NOMINATIM_BASE_URL || 'https://nominatim.openstreetmap.org').replace(/\/$/, ''),
      overpassBaseUrl: (process.env.OVERPASS_BASE_URL || 'https://overpass-api.de/api/interpreter').replace(/\/$/, ''),
      userAgent: process.env.GEOCODING_USER_AGENT || 'SHEILD-Safety-App/1.0',
    },
    riskWeights,
    scheduler: {
      pollIntervalMs: parseNumber(process.env.CHECKIN_SCHEDULER_POLL_MS, 5000),
      emailRetryMaxAttempts: parseNumber(process.env.EMAIL_RETRY_MAX_ATTEMPTS, 4),
      emailRetryBaseDelayMs: parseNumber(process.env.EMAIL_RETRY_BASE_DELAY_MS, 5000),
    },
    demo: {
      enableDemoSeed: !isProduction && parseBool(process.env.ENABLE_DEMO_SEED, false),
      allowShortCheckInIntervals: !isProduction && parseBool(process.env.ALLOW_SHORT_CHECKIN_INTERVALS, true),
    },
  };
}

export const config = loadConfig();
