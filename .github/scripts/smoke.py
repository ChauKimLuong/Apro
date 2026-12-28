"""Read-only smoke checks for the fixed staging origin. No cookies or body logs."""
import http.client
import json
import re
import time


def fetch(path):
    conn = http.client.HTTPSConnection('staging.aproapro.cv', timeout=8)
    try:
        conn.request('GET', path, headers={'Accept-Encoding': 'identity'})
        response = conn.getresponse()
        return response.status, response.getheader('Content-Type', ''), response.read(2**20)
    finally:
        conn.close()


def smoke(get=fetch):
    status, kind, body = get('/login')
    script = re.search(rb'src="(/_next/static/[a-zA-Z0-9_./-]+\.js)(?:\?[^"]*)?"', body)
    if status != 200 or 'text/html' not in kind or b'Apro' not in body or not script:
        raise ValueError('login')
    path = script.group(1).decode()
    if '..' in path:
        raise ValueError('asset path')
    status, kind, body = get(path)
    if status != 200 or 'javascript' not in kind or not body.strip():
        raise ValueError('login bundle')
    status, kind, body = get('/api/auth/me')
    if status != 401 or 'json' not in kind or json.loads(body).get('code') != 'INVALID_SESSION':
        raise ValueError('anonymous session')


if __name__ == '__main__':
    for attempt in range(3):
        try:
            smoke()
            print('SMOKE PASS login=200 javascript=200 anonymous=401 INVALID_SESSION')
            break
        except (OSError, http.client.HTTPException, ValueError, AttributeError):
            if attempt == 2:
                raise SystemExit('SMOKE FAIL check login, JavaScript and anonymous session')
            time.sleep(3)
