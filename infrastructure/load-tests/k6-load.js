/*
 * k6 load test for the AI Sales Platform API (http://localhost:4000 by default).
 *
 * NEVER been executed against a live environment — this is a ready-to-run
 * script, not a measured result. See README.md in this directory.
 *
 * Run:
 *   k6 run k6-load.js
 *   BASE_URL=https://staging.example.com DEMO_EMAIL=... DEMO_PASSWORD=... \
 *     k6 run k6-load.js
 *
 * The script registers throwaway users by default, which WRITES to the target
 * database. Point it at a disposable local or staging database, not production.
 * Registration/login are throttled by the API (20 requests/minute per route),
 * so fresh-user mode can produce 429s and will count them as errors; prefer
 * DEMO_EMAIL/DEMO_PASSWORD for a clean measurement run.
 */

import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';

// ---------------------------------------------------------------------------
// Configuration (no secrets in this file; demo credentials come from env only)
// ---------------------------------------------------------------------------
const BASE_URL = (__ENV.BASE_URL || 'http://localhost:4000').replace(/\/$/, '');
const API = `${BASE_URL}/api/v1`;
const DEMO_EMAIL = __ENV.DEMO_EMAIL || '';
const DEMO_PASSWORD = __ENV.DEMO_PASSWORD || '';

// Throwaway value used ONLY for accounts created during the test. It is not a
// credential for any real system; no production secret is stored here.
const TEST_PASSWORD = 'LoadTest!Pass123';
const IMPORT_BATCH_SIZE = 10;

const sessionSuccess = new Rate('session_success');

// Authentication is carried explicitly: the access token as a Bearer header
// and the selected organisation as X-Organisation-Id. k6 v2 disallows creating
// a cookie jar in the init context, so no implicit cookie jar is used.

// ---------------------------------------------------------------------------
// Traffic shape: warmup 10 VUs / 30s -> ramp to 50 / 1m -> sustain 2m -> down.
// The four scenarios split those totals proportionally (20/20/40/20 percent),
// so the aggregate stage VU counts are exactly 10 -> 50 -> 50 -> 0.
// ---------------------------------------------------------------------------
const BASE_STAGES = [
  { duration: '30s', target: 10 },
  { duration: '1m', target: 50 },
  { duration: '2m', target: 50 },
  { duration: '30s', target: 0 },
];

function scaledStages(share) {
  return BASE_STAGES.map((stage) => ({
    duration: stage.duration,
    target: stage.target === 0 ? 0 : Math.max(1, Math.round(stage.target * share)),
  }));
}

export const options = {
  scenarios: {
    health_check: {
      executor: 'ramping-vus',
      exec: 'healthCheck',
      startVUs: 0,
      stages: scaledStages(0.2),
      gracefulRampDown: '10s',
    },
    session_flow: {
      executor: 'ramping-vus',
      exec: 'sessionFlow',
      startVUs: 0,
      stages: scaledStages(0.2),
      gracefulRampDown: '10s',
    },
    authenticated_reads: {
      executor: 'ramping-vus',
      exec: 'authenticatedReads',
      startVUs: 0,
      stages: scaledStages(0.4),
      gracefulRampDown: '10s',
    },
    lead_import: {
      executor: 'ramping-vus',
      exec: 'leadImport',
      startVUs: 0,
      stages: scaledStages(0.2),
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<800'],
    http_req_failed: ['rate<0.01'],
  },
};

// ---------------------------------------------------------------------------
// Session helpers. Module-level state is isolated per VU in k6, so `session`
// acts as a per-VU cache: each VU authenticates at most once per scenario run.
// ---------------------------------------------------------------------------
let session = null;
let registrationCounter = 0;

function jsonBody(response) {
  try {
    return response.json();
  } catch (_) {
    return null;
  }
}

function authHeaders() {
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

function sessionFrom(body) {
  const data = body && body.data;
  const memberships = (data && data.user && data.user.memberships) || [];
  return {
    token: data && data.accessToken,
    organisationId: memberships.length ? memberships[0].organisationId : null,
  };
}

function freshEmail() {
  registrationCounter += 1;
  const scenario = (exec.scenario && exec.scenario.name ? exec.scenario.name : 'vu').replace(
    /[^a-z0-9]/gi,
    '',
  );
  return `loadtest+${scenario}+${__VU}+${registrationCounter}@example.test`;
}

// Retry only transient failures (429 from the throttler, 5xx). Non-retryable
// responses are returned to the caller and counted by `check`.
function postWithRetry(url, payload, attempts = 3) {
  let response;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    response = http.post(url, JSON.stringify(payload), {
      headers: authHeaders(),
      tags: { endpoint: url.split('/api/v1/')[1] || 'auth' },
    });
    if (response.status !== 429 && response.status < 500) {
      return response;
    }
    if (attempt < attempts - 1) {
      sleep(attempt + 1);
    }
  }
  return response;
}

function register(email, password) {
  const response = postWithRetry(`${API}/auth/register`, {
    name: 'Load Test User',
    email,
    password,
    organisationName: 'Load Test Org',
  });
  check(response, {
    'register returns 200/201': (r) => r.status === 200 || r.status === 201,
  });
  return sessionFrom(jsonBody(response));
}

function login(email, password) {
  const response = postWithRetry(`${API}/auth/login`, { email, password });
  check(response, {
    'login returns 200': (r) => r.status === 200,
  });
  return sessionFrom(jsonBody(response));
}

function ensureSession() {
  if (!session) {
    if (DEMO_EMAIL && DEMO_PASSWORD) {
      // One shared demo account: authenticate with the supplied environment
      // credentials. No credential is written to disk or logged.
      session = login(DEMO_EMAIL, DEMO_PASSWORD);
    } else {
      const email = freshEmail();
      const registered = register(email, TEST_PASSWORD);
      // Exercise the login endpoint too, using the throwaway account we just made.
      session = login(email, TEST_PASSWORD) || registered;
    }
  }
  sessionSuccess.add(Boolean(session && session.token && session.organisationId));
  return session;
}

function authenticatedParams(session_, endpoint) {
  return {
    headers: {
      Authorization: `Bearer ${session_.token}`,
      'X-Organisation-Id': session_.organisationId,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    tags: { endpoint },
  };
}

// ---------------------------------------------------------------------------
// Scenario entry points
// ---------------------------------------------------------------------------
// Authenticate once and share the session with read/write scenarios. Without
// this, 40 VUs would hit the API's 20/min login throttle at test start.
export function setup() {
  if (DEMO_EMAIL && DEMO_PASSWORD) return login(DEMO_EMAIL, DEMO_PASSWORD);
  return null; // fresh-user mode: scenarios register their own throwaway user
}

export function healthCheck() {
  const response = http.get(`${API}/health`, {
    tags: { endpoint: 'health' },
  });
  check(response, {
    'health status is 200': (r) => r.status === 200,
    'health reports ok': (r) => {
      const body = jsonBody(r);
      return Boolean(body && body.status === 'ok');
    },
  });
  sleep(1);
}

export function sessionFlow(data) {
  // With demo credentials the shared session from setup() is already verified;
  // without them this exercises the register + login flow per VU.
  const active = data || ensureSession();
  sessionSuccess.add(Boolean(active && active.token && active.organisationId));
  sleep(1);
}

export function authenticatedReads(data) {
  const active = data || ensureSession();
  if (!active || !active.token || !active.organisationId) {
    // Always sleep — an early return with no delay makes the VU loop as fast
    // as possible and invalidates the whole measurement.
    sleep(1);
    return;
  }

  const leads = http.get(`${API}/leads?page=1&pageSize=25`, authenticatedParams(active, 'leads.list'));
  check(leads, {
    'GET /leads status is 200': (r) => r.status === 200,
  });

  const overview = http.get(
    `${API}/analytics/overview`,
    authenticatedParams(active, 'analytics.overview'),
  );
  check(overview, {
    'GET /analytics/overview status is 200': (r) => r.status === 200,
  });
  sleep(1);
}

export function leadImport(data) {
  const active = data || ensureSession();
  if (!active || !active.token || !active.organisationId) {
    sleep(1);
    return;
  }

  const rows = [];
  for (let i = 0; i < IMPORT_BATCH_SIZE; i += 1) {
    rows.push({
      companyName: `Load Test Company ${i}`,
      contactName: `Load Tester ${i}`,
      email: `load_import_${__VU}_${i}@example.test`,
      jobTitle: 'Operations Lead',
      industry: 'Logistics',
      location: 'Mumbai, India',
      companySize: 250,
    });
  }

  const response = http.post(
    `${API}/leads/import`,
    JSON.stringify({ rows, sourceLabel: 'k6-load-test' }),
    authenticatedParams(active, 'leads.import'),
  );
  check(response, {
    'POST /leads/import status is 200/201': (r) => r.status === 200 || r.status === 201,
  });
  sleep(1);
}
