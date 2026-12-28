#!/usr/bin/python3
"""Aggregate staging.yml history using the public API. Cache completed attempts only."""
from datetime import datetime
import json
import os
from pathlib import Path
import time
import urllib.request


def get(path):
    url = 'https://api.github.com/repos/ChauKimLuong/Apro/actions/' + path
    with urllib.request.urlopen(url, timeout=12) as response:
        return json.load(response)


def attempts(cache):
    page = 1
    runs = {}
    while True:
        payload = get(f'workflows/staging.yml/runs?per_page=100&page={page}')
        items = payload['workflow_runs']
        runs.update({r['id']: r for r in items})
        if len(items) < 100:
            break
        page += 1
    if len(runs) != payload['total_count']:
        raise RuntimeError('incomplete run list')
    for rid, last in runs.items():
        for attempt in range(1, last['run_attempt']+1):
            key = f'{rid}/{attempt}'
            if key not in cache:
                path = f'runs/{rid}/attempts/{attempt}'
                run = last if attempt == last['run_attempt'] else get(path)
                if run['status'] != 'completed':
                    continue
                if not run.get('conclusion'):
                    raise ValueError('incomplete attempt')
                seconds = None
                if (run['event'] == 'push' and run['head_branch'] == 'staging'
                        and run['conclusion'] == 'success'):
                    jobs = get(path + '/jobs?per_page=100')
                    if len(jobs['jobs']) != jobs['total_count']:
                        raise ValueError('invalid jobs page')
                    step, = [s for j in jobs['jobs'] if j['conclusion'] == 'success'
                             for s in j.get('steps', []) if s['name'] == 'Deploy pinned images to staging'
                             and s['conclusion'] == 'success']
                    start = datetime.fromisoformat(run['head_commit']['timestamp'])
                    seconds = int((datetime.fromisoformat(step['completed_at']) - start).total_seconds())
                    if seconds < 0:
                        raise ValueError('invalid time')
                cache[key] = dict(result=run['conclusion'], seconds=seconds)
            yield cache[key]


def aggregate(rows):
    durations = [r['seconds'] for r in rows if r['seconds'] is not None]
    successes = sum(r['result']=='success' for r in rows)
    stats = dict(completed=len(rows), success=successes, deployments=len(durations),
                 failures=sum(r['result']=='failure' for r in rows),
                 cancelled=sum(r['result']=='cancelled' for r in rows))
    if rows:
        stats['percent'] = round(100*successes/len(rows), 4)
    if durations:
        stats.update(mean_seconds=round(sum(durations)/len(durations), 3),
                     max_seconds=max(durations), over_budget=sum(v>900 for v in durations))
    return stats


def atomic(path, data):
    temp = path.with_suffix('.tmp')
    temp.write_text(data)
    temp.chmod(0o644)
    os.replace(temp, path)


if __name__ == '__main__':
    cache_path = Path('/var/lib/apro-ci-stats/cache.json')
    cache = json.loads(cache_path.read_text()) if cache_path.exists() else {}
    rows = list(attempts(cache))
    stats = aggregate(rows)
    stats['sample_seconds'] = int(time.time())
    atomic(cache_path, json.dumps(cache))
    atomic(Path('/opt/apro-alloy/disk/apro-ci.prom'),
           ''.join(f'apro_ci_{key} {value}\n' for key, value in stats.items()))
