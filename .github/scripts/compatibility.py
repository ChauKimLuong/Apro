"""Require explicit review when the runtime contract changes."""
import json
from pathlib import Path
import subprocess


def validate(record, approved, current):
    if record['backend'] == record['frontend']:
        raise ValueError('Image pair must be distinct')
    if not isinstance(record['run'], int) or record['run'] < 1:
        raise ValueError('Missing source workflow run')
    changed = [name for name in approved if approved[name] != current.get(name)]
    if changed:
        raise ValueError('Review rollback compatibility for ' + ', '.join(changed))


def objects(ref):
    paths = ['backend/Dockerfile', 'frontend/Dockerfile', 'backend/package-lock.json',
             'frontend/package-lock.json', 'backend/prisma']
    return {p: subprocess.check_output(['git', 'rev-parse', '--verify', ref + ':' + p],
                                       text=True).strip() for p in paths}


if __name__ == '__main__':
    record = json.loads(Path('.github/rollback.json').read_text())
    validate(record, objects(record['commit']), objects('HEAD'))
    print('Approved pair, lockfiles, Dockerfiles and Prisma match')
