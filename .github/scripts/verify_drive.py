from pathlib import Path
import datetime as dt
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile


def verify(info, raw, now):
    digest = hashlib.sha256(raw).hexdigest()
    match = re.fullmatch(r'apro_staging_(\d{8}T\d{6}Z)_([a-f0-9]{12})\.dump\.age', info['name'])
    if not match or digest != info['sha256'] or info['bytes'] != len(raw) or not digest.startswith(match[2]):
        raise ValueError('metadata')
    made = dt.datetime.strptime(match[1], '%Y%m%dT%H%M%SZ').replace(tzinfo=dt.timezone.utc)
    if not 0 <= (now - made).total_seconds() <= 26 * 3600:
        raise ValueError('backup age')


def main():
    import isolated_restore
    home = Path(__file__).resolve().parent
    now = dt.datetime.now(dt.timezone.utc)
    report = {'at': now.isoformat(), 'ok': False, 'stage': 'transfer'}
    try:
        config = json.loads((home / 'connection.json').read_text())
        def read(filename):
            return subprocess.run(['ssh.exe', '-T', '-oBatchMode=yes', '-oIdentitiesOnly=yes',
                                   '-oStrictHostKeyChecking=yes', '-oConnectTimeout=10',
                                   '-p', str(config['port']), '-i', config['identity'], config['target'],
                                   'cat /var/lib/apro-check-copy/' + filename],
                                  capture_output=True, check=True, timeout=180).stdout
        info = json.loads(read('latest.json'))
        raw = read('latest.age')
        report['stage'] = 'verify'
        verify(info, raw, now)
        report['stage'] = 'restore'
        report.update(isolated_restore.run(raw))
        report.update(stage='complete', ok=True)
    except Exception as exc:
        report['error'] = type(exc).__name__
        if isinstance(exc, isolated_restore.RestoreError):
            report['detail'] = str(exc)
        if isinstance(exc, subprocess.CalledProcessError):
            report['exit_code'] = exc.returncode
    folder = home / 'results'
    folder.mkdir(exist_ok=True)
    for name in [now.strftime('%Y%m%dT%H%M%SZ'), 'latest']:
        tmp = folder / (name + '.tmp')
        tmp.write_text(json.dumps(report, indent=2))
        tmp.replace(folder / (name + '.json'))
    print(report['stage'])
    return 0 if report['ok'] else 1


if __name__ == '__main__':
    sys.exit(main())
