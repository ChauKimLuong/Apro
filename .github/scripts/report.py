"""Store only allowlisted status fields, never raw job outputs."""
import json
import os
from watch import notice
from pathlib import Path


def summarize(needs, event):
    required = ['build', 'lint', 'regression', 'preflight', 'security']
    if event == 'push':
        required += ['publish', 'rollback-check', 'deploy']
    jobs = {k: v['result'] for k, v in needs.items()}
    missing = [key for key in required if jobs.get(key) != 'success']
    return dict(jobs=jobs, passed=not missing, incomplete=missing)


if __name__ == '__main__':
    env = os.environ
    data = summarize(json.loads(env['RESULTS']), env['GITHUB_EVENT_NAME'])
    data.update(run=env['GITHUB_RUN_ID'], attempt=env['GITHUB_RUN_ATTEMPT'],
                event=env['GITHUB_EVENT_NAME'], sha=env['GITHUB_SHA'])
    message = notice(data)
    if message:
        print(f"::error title=Apro staging Â· {data['run']}::{message}. Xem cÃ¡c tÃ¡c vá»¥ cá»§a láº§n cháº¡y nÃ y.")
    Path('metrics.json').write_text(json.dumps(data, indent=2))
    with open(env['GITHUB_STEP_SUMMARY'], 'a') as out:
        print('## Apro Ã‚Â·', data['run'], 'Ã‚Â·', data['sha'][:7], file=out)
        print('TÃƒÂ¡c vÃ¡Â»Â¥ | KÃ¡ÂºÂ¿t quÃ¡ÂºÂ£\n---|---', file=out)
        for job, result in data['jobs'].items():
            print(job, '|', result, file=out)
