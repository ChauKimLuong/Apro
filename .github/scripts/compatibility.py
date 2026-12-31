"""Require explicit review when the runtime contract changes."""
import json
from pathlib import Path
import subprocess


def runtime_lock(blob):
    lock = json.loads(subprocess.check_output(['git', 'cat-file', 'blob', blob]))
    lock['packages'] = {path: pkg for path, pkg in lock['packages'].items()
                        if pkg.get('dev') is not True}
    return lock


def validate(record, approved, current):
    if record['backend'] == record['frontend']:
        raise ValueError('Image pair must be distinct')
    if not isinstance(record['run'], int) or record['run'] < 1:
        raise ValueError('Missing source workflow run')
    changed = [name for name in approved if approved[name] != current.get(name)]
    # Pin both blobs. A later lockfile edit requires a fresh review, even for dev tools.
    lock = 'backend/package-lock.json'
    review = record.get('backendDevLockReview', {})
    if (changed == [lock] and review.get('from') == approved[lock]
            and review.get('to') and review['to'] == current.get(lock)
            and runtime_lock(approved[lock]) == runtime_lock(current[lock])):
        print('Verified reviewed dev-only lockfile change:', review['reason'])
        return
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
    print('Approved pair, runtime dependencies, Dockerfiles and Prisma verified')
