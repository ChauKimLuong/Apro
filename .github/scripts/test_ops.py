import datetime as dt
import hashlib
import unittest
import tempfile
import json
from pathlib import Path
from unittest.mock import patch
from compatibility import validate
from report import summarize
from smoke import smoke
from tls_check import severity
from verify_drive import verify
from watch import check, notice


class Operations(unittest.TestCase):
    def test_summary_encoding(self):
        source = Path(__file__).with_name('report.py').read_text(encoding='utf-8')
        self.assertIn('Tác vụ | Kết quả', source)
        self.assertIn('Xem các tác vụ', source)

    def test_pr_and_deploy(self):
        needs = {n: {'result': 'success'} for n in ['build','lint','regression','preflight','security']}
        self.assertTrue(summarize(needs, 'pull_request')['passed'])
        self.assertFalse(summarize(needs, 'push')['passed'])
        needs['security']['result'] = 'failure'
        self.assertIn('security', notice(summarize(needs, 'push')))

    def test_smoke(self):
        routes = {'/login': (200, 'text/html', b'Apro <script src="/_next/static/app.js">'),
                  '/_next/static/app.js': (200, 'text/javascript', b'function f(){}'),
                  '/api/auth/me': (401,'application/json',b'{"code":"INVALID_SESSION"}')}
        smoke(routes.get)
        for path in routes:
            bad = dict(routes)
            bad[path] = (200, 'text/html', b'')
            with self.assertRaises(ValueError):
                smoke(bad.get)

    def test_backup(self):
        raw = b'fixture'
        digest = hashlib.sha256(raw).hexdigest()
        meta = dict(name='apro_staging_20260101T000000Z_'+digest[:12]+'.dump.age', sha256=digest, bytes=len(raw))
        now = dt.datetime(2026,1,1,tzinfo=dt.timezone.utc)
        verify(meta, raw, now)
        with self.assertRaises(ValueError):
            verify(meta, raw + b'!', now)
        with self.assertRaises(ValueError):
            verify(meta, raw, now + dt.timedelta(hours=27))

    def test_tls(self):
        self.assertEqual([severity(n*86400) for n in [22,21,7,0]], ['ok','warning','critical','critical'])

    def test_rollback(self):
        r = dict(run=1, backend='a', frontend='b')
        validate(r, {'schema':'1'}, {'schema':'1'})
        with self.assertRaises(ValueError):
            validate(r, {'lock':'1'}, {'lock':'2'})
        with self.assertRaises(ValueError):
            validate(dict(r, backend='b'), {}, {})

    @patch('compatibility.subprocess.check_output')
    def test_reviewed_dev_lock(self, blob):
        lock = 'backend/package-lock.json'
        before = {lock: 'old', 'backend/prisma': 'same'}
        after = {lock: 'new', 'backend/prisma': 'same'}
        record = dict(run=1, backend='a', frontend='b',
                      backendDevLockReview={'from': 'old', 'to': 'new', 'reason': 'test'})

        def content(dev, prod):
            return json.dumps({'packages': {'tool': {'dev': True, 'version': dev},
                                            'app': {'version': prod}}})

        blob.side_effect = [content(1, 1), content(2, 1)]
        validate(record, before, after)
        blob.side_effect = [content(1, 1), content(2, 2)]
        with self.assertRaises(ValueError):
            validate(record, before, after)
        for path in before:
            with self.assertRaises(ValueError):
                validate(record, before, {**after, path: 'unexpected'})
        with self.assertRaises(ValueError):
            validate(record, {**before, lock: 'other'}, after)

    @patch('watch.inspect_tls', return_value={'level':'warning','days':20})
    @patch('watch.urllib.request.urlopen')
    def test_notifications(self, http, tls):
        http.return_value.__enter__.return_value.read.return_value = json.dumps({
            'workflow_runs':[dict(id=1,run_attempt=1,event='push',conclusion='failure')]})
        with tempfile.TemporaryDirectory() as path:
            self.assertEqual(len(check(Path(path))), 2)
            self.assertEqual(check(Path(path)), [])


if __name__ == '__main__':
    unittest.main(verbosity=2)
