import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 10, duration: '30s', discardResponseBodies: false,
  thresholds: {
    checks: ['rate==1'],
    http_req_failed: ['rate<0.01'],
    'http_req_duration{endpoint:db}': ['p(95)<2000'],
    'http_req_duration{endpoint:session}': ['p(95)<2000'],
    iterations: ['count>=100'],
  },
};
const deny = http.expectedStatuses(401);

export default function () {
  const db = http.get('http://api:3002/health/db', { tags: {endpoint:'db'}, timeout:'4s' });
  check(db, {'database healthy': r => r.status === 200 && r.json('status') === 'ok'});
  const me = http.get('http://api:3002/auth/me',
    {tags:{endpoint:'session'}, timeout:'4s', responseCallback:deny});
  check(me, {'anonymous denied': r => r.status === 401 && r.json('code') === 'INVALID_SESSION'});
  sleep(0.5);
}
