#!/usr/bin/python3
"""No SQL text, usernames, IPs or credentials are exported."""
import os
from pathlib import Path
import subprocess
import time

SQL = """
BEGIN READ ONLY;
SET LOCAL statement_timeout='3s';
SELECT count(*) FILTER (WHERE backend_type='client backend'),
       current_setting('max_connections')::int,
       pg_database_size(current_database()),
       count(*) FILTER (WHERE state='active' AND clock_timestamp()-query_start >= interval '2 seconds'),
       count(*) FILTER (WHERE wait_event_type='Lock'),
       (SELECT deadlocks FROM pg_stat_database WHERE datname=current_database())
FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid();
COMMIT;
"""
NAMES = ['connections', 'max_connections', 'database_bytes', 'long_running', 'lock_waiters', 'deadlocks_total']


def render(raw):
    values = [int(v) for v in raw.strip().split('|')]
    if len(values) != len(NAMES) or min(values) < 0 or min(values[1:3]) == 0:
        raise ValueError('invalid statistics')
    return ''.join(f'apro_pg_{k} {v}\n' for k,v in zip(NAMES, values))


def collect(container='apro-staging-db-1', db='apro_staging'):
    proc = subprocess.run(['docker','exec','-i',container,'psql','-X','-w','-U','postgres','-d',db,
                           '-qAt','-v','ON_ERROR_STOP=1'], input=SQL, text=True,
                          capture_output=True, timeout=8, check=True)
    return render(proc.stdout)


if __name__ == '__main__':
    output = Path('/opt/apro-alloy/disk/apro-pg.prom')
    tmp = output.with_suffix('.tmp')
    try:
        contents = collect() + 'apro_pg_up 1\n'
    except Exception:
        contents = 'apro_pg_up 0\n'
    tmp.write_text(contents + f'apro_pg_sample_seconds {int(time.time())}\n')
    tmp.chmod(0o644)
    os.replace(tmp,output)
    if contents.startswith('apro_pg_up 0'):
        raise SystemExit('database metrics unavailable')
