const REDACTED_KEYS = new Set([
  'password',
  'pass',
  'smtppass',
  'secret',
  'jwtsecret',
  'sessionsecret',
  'token',
  'jwt',
  'sheild_jwt',
  'sessiontokenid',
  'authorization',
  'cookie',
  'set-cookie',
]);

function sanitize(value, depth = 0) {
  if (depth > 5 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => sanitize(item, depth + 1));
  if (typeof value === 'object') {
    if (value instanceof Error) {
      return {
        name: value.name,
        message: value.message,
      };
    }
    const result = {};
    for (const [key, val] of Object.entries(value)) {
      if (REDACTED_KEYS.has(key.toLowerCase())) {
        result[key] = '[REDACTED]';
      } else {
        result[key] = sanitize(val, depth + 1);
      }
    }
    return result;
  }
  return value;
}

function writeLog(level, message, meta = {}) {
  if (process.env.NODE_ENV === 'test' && process.env.VERBOSE_TEST_LOGS !== 'true') {
    return;
  }
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: 'sheild-api',
    message,
    ...sanitize(meta),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (msg, meta) => writeLog('info', msg, meta),
  warn: (msg, meta) => writeLog('warn', msg, meta),
  error: (msg, meta) => writeLog('error', msg, meta),
};
