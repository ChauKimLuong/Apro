"""User-session monitoring with state transitions, no SMTP or stored PAT."""
import ctypes
import datetime as dt
import json
from pathlib import Path
import urllib.request
from tls_check import inspect_tls


def notice(data):
    if data['passed']:
        return ''
    failed = [k for k, v in data['jobs'].items() if v in ('failure', 'cancelled')]
    return 'Kiểm tra ' + ', '.join(failed or data['incomplete'])


def check(home):
    state = home / 'watch.json'
    prev = json.loads(state.read_text()) if state.exists() else {}
    result = {'at': dt.datetime.now(dt.timezone.utc).isoformat()}
    issues = {}
    try:
        tls = result['tls'] = inspect_tls()
        if tls['level'] != 'ok':
            issues['tls'] = "Chứng chỉ staging còn %d ngày. Kiểm tra Caddy." % tls['days']
    except OSError:
        issues['tls'] = 'Không xác minh được TLS. Kiểm tra kết nối và chứng chỉ.'
    try:
        url = 'https://api.github.com/repos/ChauKimLuong/Apro/actions/workflows/staging.yml/runs?status=completed&per_page=20'
        with urllib.request.urlopen(url, timeout=15) as res:
            runs = json.load(res)['workflow_runs']
        result['last'] = runs[0]['id']
        seen = set(prev.get('seen', []))
        current = [f"{r['id']}/{r['run_attempt']}" for r in runs]
        result['seen'] = current
        for idx, run in enumerate(runs):
            if (idx == 0 or (seen and current[idx] not in seen)) and run['conclusion'] in ('failure', 'cancelled'):
                issues[current[idx]] = f"Apro {run['event']} #{run['id']} · {run['conclusion']}. Xem GitHub Actions."
    except (OSError, ValueError, IndexError, KeyError):
        result['seen'] = prev.get('seen', [])
        result['poll_errors'] = prev.get('poll_errors', 0) + 1
        if result['poll_errors'] >= 3:
            issues['poll'] = 'Ba lần liên tiếp không đọc được GitHub Actions.'
    last = home / 'results' / 'latest.json'
    if last.exists():
        backup = json.loads(last.read_text())
        age = dt.datetime.now(dt.timezone.utc) - dt.datetime.fromisoformat(backup['at'])
        if not backup.get('ok') or age.total_seconds() > 36*3600:
            issues['restore'] = 'Kiểm tra lần khôi phục gần nhất và trạng thái Docker.'
    result['issues'] = issues
    tmp = state.with_suffix('.tmp')
    tmp.write_text(json.dumps(result, indent=2))
    tmp.replace(state)
    return [v for k, v in issues.items() if prev.get('issues', {}).get(k) != v]


if __name__ == '__main__':
    alerts = check(Path(__file__).resolve().parent)
    if alerts:
        ctypes.windll.user32.MessageBoxTimeoutW(0, '\n'.join(alerts), 'Apro staging', 0x30, 0, 60000)
