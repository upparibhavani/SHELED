export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'SHEILD API',
    version: '2.0.0',
    description:
      'REST API for SHEILD — Anonymous JWT Safety Sessions, Five-Minute Safety Check-in Monitoring, Geospatial Route Risk Analysis, and Fixed-Recipient Emergency Email Escalation.',
  },
  servers: [{ url: '/api', description: 'API Base Path' }],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'sheild_jwt',
      },
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  security: [{ cookieAuth: [] }, { bearerAuth: [] }],
  paths: {
    '/health': {
      get: { summary: 'Health & Integration Readiness Check', security: [], responses: { 200: { description: 'Service healthy' } } },
    },
    '/auth/login': {
      post: { summary: 'Authenticate with configured username and password to start a JWT session', security: [], responses: { 200: { description: 'Authenticated session started' }, 401: { description: 'Invalid credentials' } } },
    },
    '/auth/session': {
      delete: { summary: 'Terminate active JWT safety session', responses: { 200: { description: 'Session terminated' } } },
    },
    '/auth/me': {
      get: { summary: 'Get active anonymous session metadata & check-in defaults', responses: { 200: { description: 'Session metadata' }, 401: { description: 'Unauthorized' } } },
    },
    '/auth/logout': {
      post: { summary: 'Terminate active session and clear cookies', responses: { 200: { description: 'Session terminated' } } },
    },
    '/routes/calculate': {
      post: { summary: 'Calculate OSRM route alternatives & segment-level safety analysis', responses: { 200: { description: 'Analyzed routes with segments & recommendation' } } },
    },
    '/routes/analyze': {
      post: { summary: 'Analyze coordinate polyline segments with safety engine', responses: { 200: { description: 'Segment-level risk scores' } } },
    },
    '/routes/{id}': {
      get: { summary: 'Retrieve persisted route and segment breakdown', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Route object' } } },
    },
    '/journeys': {
      post: { summary: 'Start an ACTIVE monitored journey with 5-minute check-in deadline', responses: { 201: { description: 'Journey started' } } },
      get: { summary: 'List journeys for current anonymous session (paginated)', responses: { 200: { description: 'Paginated journeys' } } },
    },
    '/journeys/active': {
      get: { summary: 'Get active, pending check-in, or alert-triggered journey for session', responses: { 200: { description: 'Active journey or null' } } },
    },
    '/journeys/{id}': {
      get: { summary: 'Get journey details for current session', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Journey details' } } },
    },
    '/journeys/{id}/check-in': {
      post: { summary: 'Confirm I AM SAFE and reset the five-minute countdown on server', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Check-in confirmed' } } },
    },
    '/journeys/{id}/location': {
      post: { summary: 'Record GPS or fallback location update for active journey', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 201: { description: 'Location recorded' } } },
    },
    '/journeys/{id}/sos': {
      post: { summary: 'Trigger immediate manual SOS alert and fixed-recipient email delivery', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 201: { description: 'SOS alert triggered' } } },
    },
    '/journeys/{id}/complete': {
      post: { summary: 'Complete journey and stop check-in monitoring', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Journey completed' } } },
    },
    '/journeys/{id}/cancel': {
      post: { summary: 'Cancel journey and stop check-in monitoring', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Journey cancelled' } } },
    },
    '/incidents': {
      get: { summary: 'List community safety incidents (filtered & paginated, PII stripped)', responses: { 200: { description: 'Incidents list' } } },
      post: { summary: 'Submit a new community safety report (forced PENDING status)', responses: { 201: { description: 'Incident created' } } },
    },
    '/incidents/{id}': {
      get: { summary: 'Get incident details', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Incident details' } } },
    },
    '/notifications': {
      get: { summary: 'List email notifications and delivery attempts for current session', responses: { 200: { description: 'Notifications list + SMTP/recipient readiness' } } },
    },
    '/notifications/{id}': {
      get: { summary: 'Get notification delivery attempt history', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Notification details' } } },
    },
    '/notifications/test-email': {
      post: { summary: 'Send verification test email to configured SAFETY_ALERT_EMAIL', responses: { 200: { description: 'Test email attempted' } } },
    },
  },
};
