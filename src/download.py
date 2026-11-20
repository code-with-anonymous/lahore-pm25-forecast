"""Download raw data into data/raw (write-once; existing files are never overwritten).

OpenAQ public S3 archive (no key needed; docs: https://docs.openaq.org/aws/about).
Usage: python -m src.download openaq_s3 8664
"""
import datetime as dt
import json
import re
import sys
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

S3 = "https://openaq-data-archive.s3.amazonaws.com/"


def list_keys(prefix):
    keys, token = [], None
    while True:
        params = {"list-type": "2", "prefix": prefix}
        if token:
            params["continuation-token"] = token
        r = requests.get(S3, params=params, timeout=60)
        r.raise_for_status()
        keys += re.findall(r"<Key>([^<]+)</Key>", r.text)
        m = re.search(r"<NextContinuationToken>([^<]+)</NextContinuationToken>", r.text)
        if not m:
            return keys
        token = m.group(1)


def fetch(key, out_dir):
    dest = out_dir / Path(key).name
    if dest.exists():
        return "skip"
    r = requests.get(S3 + urllib.parse.quote(key), timeout=60)
    r.raise_for_status()
    dest.write_bytes(r.content)
    return "ok"


def openaq_s3(location_id, raw_root="data/raw"):
    out_dir = Path(raw_root) / "openaq_s3" / f"location-{location_id}"
    out_dir.mkdir(parents=True, exist_ok=True)
    keys = list_keys(f"records/csv.gz/locationid={location_id}/")
    with ThreadPoolExecutor(8) as ex:
        res = list(ex.map(lambda k: fetch(k, out_dir), keys))
    note = {
        "source": "OpenAQ public S3 archive (openaq-data-archive)",
        "url": f"{S3}?prefix=records/csv.gz/locationid={location_id}/",
        "location_id": location_id,
        "downloaded_utc": dt.datetime.now(dt.UTC).isoformat(timespec="seconds"),
        "n_files_listed": len(keys),
        "n_new": res.count("ok"),
        "docs": "https://docs.openaq.org/aws/about",
    }
    (out_dir / "_SOURCE.json").write_text(json.dumps(note, indent=2), encoding="utf-8")
    print(f"location {location_id}: {len(keys)} files listed, {res.count('ok')} new, {res.count('skip')} existing -> {out_dir}")


def main(cfg=None):
    openaq_s3(8664)


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] != "openaq_s3":
        sys.exit("usage: python -m src.download openaq_s3 <location_id>")
    openaq_s3(int(sys.argv[2]))
