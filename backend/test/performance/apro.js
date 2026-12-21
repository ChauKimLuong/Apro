import http from 'k6/http';
import { sleep, check } from 'k6';
import { Trend, Rate } from 'k6/metrics';
const data = JSON.parse(open(__ENV.INPUT));
const errors = new Rate('unexpected_error');
const times = {
  list: new Trend('list_ms', true),
  submit: new Trend('submit_ms', true),
  approve: new Trend('approve_ms', true),
};
export const options = {
  scenarios: {
    mixed: {
      executor: 'constant-vus',
      vus: 10,
      duration: '10m',
      gracefulStop: '15s',
    },
  },
  systemTags: [
    'status',
    'method',
    'name',
    'scenario',
    'vu',
    'iter',
    'expected_response',
  ],
  thresholds: {
    unexpected_error: ['rate<=0.01'],
    list_ms: ['p(95)<=2000'],
    submit_ms: ['p(95)<=2000'],
    approve_ms: ['p(95)<=2000'],
  },
};
function hit(name, key, url, body, valid) {
  const r = http.request(
    body ? 'POST' : 'GET',
    data.host + url,
    body ? JSON.stringify(body) : null,
    { headers: data.auth[key], tags: { name }, timeout: '10s', redirects: 0 },
  );
  let ok = false;
  try {
    ok = r.status === (name === 'submit' ? 201 : 200) && valid(r.json());
  } catch {}
  times[name].add(r.timings.duration);
  errors.add(!ok, { name });
  check(r, { [name]: () => ok });
  if (!ok && __ITER === 0) console.error(name, r.status);
}
export default function () {
  const x = data.workload[__VU - 1],
    task = x.tasks[__ITER];
  const list = () =>
    hit(
      'list',
      x.reader,
      '/requests/submitted',
      null,
      (b) =>
        b.data.length === 50 && new Set(b.data.map((y) => y.id)).size === 50,
    );
  list();
  hit(
    'submit',
    x.sender,
    '/requests/submit',
    { ...x.body, values: { ten: 'Máy tính ' + __VU + '-' + __ITER, sl: 2 } },
    (b) => !!b.request.id && b.request.status === 'PENDING',
  );
  hit(
    'approve',
    x.actor,
    '/approval-tasks/' + task.id + '/approve',
    {},
    (b) =>
      b.request.id === task.requestId &&
      b.request.status === 'APPROVED' &&
      b.task.status === 'APPROVED',
  );
  for (let i = 0; i < 5; i++) {
    sleep(1);
    list();
  }
  sleep(1);
}
