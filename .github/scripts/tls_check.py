"""TLS verification with hostname and trust chain validation enabled."""
import datetime as dt
import json
import socket
import ssl
import time


def severity(seconds):
    return 'critical' if seconds <= 7*86400 else 'warning' if seconds <= 21*86400 else 'ok'


def inspect_tls():
    host = 'staging.aproapro.cv'
    ctx = ssl.create_default_context()
    with socket.create_connection((host, 443), timeout=10) as raw:
        with ctx.wrap_socket(raw, server_hostname=host) as conn:
            end = ssl.cert_time_to_seconds(conn.getpeercert()['notAfter'])
    left = end - time.time()
    return dict(host=host, expires_utc=dt.datetime.fromtimestamp(end, dt.timezone.utc).isoformat(),
                days=int(left // 86400), level=severity(left))


if __name__ == '__main__':
    info = inspect_tls()
    print(json.dumps(info))
    if info['level'] != 'ok':
        print(f"::warning title=Apro TLS::Chứng chỉ staging còn {info['days']} ngày. Kiểm tra gia hạn trên Caddy.")
