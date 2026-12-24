#!/usr/bin/env python3
"""Nährwertliste von McDonald's Österreich (mcdonalds.at) als JSON für die Kilocoach-App.

Quelle: https://www.mcdonalds.at/unsere-produkte → Produktseiten (Kilokalorien je Portion
und je 100 g). Ergebnis: data/mcdonalds_at.json  {source, stand, count, items:[{name,kcal,kcal100,url}]}

Aufruf:  python3 scripts/scrape_mcdonalds_at.py   (braucht requests)
"""
import concurrent.futures
import html as H
import json
import os
import re
import time

import requests

UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/122 Safari/537.36"}
BASE = "https://www.mcdonalds.at"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "mcdonalds_at.json")


def clean_name(raw):
    n = H.unescape(re.sub(r"<[^>]+>", " ", raw))
    n = n.replace("\xad", "").replace("\u200b", "")
    return re.sub(r"\s+", " ", n).strip()


def main():
    s = requests.Session()
    s.headers.update(UA)
    page = s.get(BASE + "/unsere-produkte", timeout=60).text
    links = re.findall(r'href="(https://www\.mcdonalds\.at/produkt/[^"]+)"[^>]*aria-label="zum Produkt ([^"]+)"', page)
    seen = {}
    for u, n in links:
        if u not in seen:
            seen[u] = clean_name(n)

    def fetch(item):
        u, n = item
        try:
            r = s.get(u, timeout=40)
            ks = re.findall(r'wso-kcal">[\s\S]{0,200}?<p><b>([\d.,]+)<span[^>]*>kcal', r.text)
            ks = [int(re.sub(r"[^\d]", "", k)) for k in ks if re.sub(r"[^\d]", "", k)]
            return u, n, ks[:3]
        except Exception:
            return u, n, []

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        res = list(ex.map(fetch, list(seen.items())))

    items, names = [], set()
    for u, n, ks in res:
        if not ks:
            continue
        key = (n, ks[0])
        if key in names:
            continue
        names.add(key)
        items.append({"name": n, "kcal": ks[0], "kcal100": ks[1] if len(ks) > 1 else None, "url": u})
    items.sort(key=lambda x: x["name"].lower())
    out = {"source": BASE + "/unsere-produkte", "stand": time.strftime("%Y-%m-%d"), "count": len(items), "items": items}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=0)
    print(f"{len(items)} Produkte → {os.path.normpath(OUT)}")


if __name__ == "__main__":
    main()
