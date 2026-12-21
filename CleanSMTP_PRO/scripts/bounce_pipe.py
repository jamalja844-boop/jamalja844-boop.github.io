#!/usr/bin/env python3
"""Stuur een bouncebericht (DSN) van stdin door naar CLEAN SMTP PRO.

Gebruik in Postfix (zie docs/VPS-MAILSERVER.md), bijvoorbeeld in /etc/aliases:
    bounces: "|/usr/bin/python3 /opt/CleanSMTP_PRO/scripts/bounce_pipe.py"
De instellingen staan in /etc/clean-smtp-bounce.conf (alleen leesbaar voor root en de Postfix-gebruiker):
    URL=https://mail-app.uwdomein.nl
    KEY=<API-sleutel met alleen het recht 'bounces'>
Alleen de standaardbibliotheek van Python wordt gebruikt. Exitcode 75 (EX_TEMPFAIL) laat Postfix het later opnieuw proberen.
"""
import os
import sys
import urllib.error
import urllib.request

CONF = os.environ.get("CLEAN_BOUNCE_CONF", "/etc/clean-smtp-bounce.conf")
MAX = 5 * 1024 * 1024


def load_conf(path):
    conf = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                conf[k.strip().upper()] = v.strip()
    return conf


def main():
    try:
        conf = load_conf(CONF)
        url, key = conf["URL"].rstrip("/"), conf["KEY"]
    except (OSError, KeyError) as e:
        print(f"bounce_pipe: configuratie {CONF} ontbreekt of is onvolledig ({e})", file=sys.stderr)
        return 75
    data = sys.stdin.buffer.read(MAX + 1)
    if not data:
        return 0
    if len(data) > MAX:
        print("bounce_pipe: bericht groter dan 5 MB, genegeerd", file=sys.stderr)
        return 0
    req = urllib.request.Request(f"{url}/api/v1/bounces", data=data, method="POST",
                                 headers={"X-API-Key": key, "Content-Type": "message/rfc822"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            r.read()
        return 0
    except urllib.error.HTTPError as e:
        print(f"bounce_pipe: server antwoordde {e.code}", file=sys.stderr)
        return 75 if e.code >= 500 else 0
    except (urllib.error.URLError, OSError) as e:
        print(f"bounce_pipe: server niet bereikbaar ({e})", file=sys.stderr)
        return 75


if __name__ == "__main__":
    sys.exit(main())
