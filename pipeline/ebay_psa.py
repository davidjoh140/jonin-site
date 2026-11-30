"""eBay and PSA helpers shared by the price, sealed-photo and (future) PSA jobs.

Moved here from find_scans.py on 2026-11-30 when the scan finder was retired (its hunt stopped Nov 27).
ebay_cert / psa_cert / PsaBudget are kept for the planned PSA slab-scan job; PSA calls go through psa_take
so jonin.cards members' cert lookups keep their reserve.
"""
import base64
import io
import os
import re

import requests
from PIL import Image

import settings as cfg
import supa

EBAY = "https://api.ebay.com"
PSA = "https://api.psacard.com/publicapi"


class OutOfCalls(Exception):
    pass


class Budget:
    def __init__(self, n):
        self.left = n

    def spend(self):
        if self.left <= 0:
            raise OutOfCalls
        self.left -= 1


class PsaBudget(Budget):
    """PSA calls also come out of the shared daily count in Supabase (psa_take), leaving
    PSA_MEMBER_RESERVE calls for jonin.cards members' cert lookups."""

    def spend(self):
        super().spend()
        try:
            ok = supa.rpc("psa_take", {"p_calls": 1, "p_reserve": cfg.PSA_MEMBER_RESERVE})
        except (Exception, SystemExit):
            ok = True   # counter unreachable: fall back to the per-run cap only
        if ok is False:
            self.left = 0
            raise OutOfCalls


def ebay_token():
    r = requests.post(f"{EBAY}/identity/v1/oauth2/token",
                      auth=(os.environ["EBAY_CLIENT_ID"], os.environ["EBAY_CLIENT_SECRET"]),
                      data={"grant_type": "client_credentials", "scope": "https://api.ebay.com/oauth/api_scope"},
                      timeout=30)
    r.raise_for_status()
    return r.json()["access_token"]


def ebay_search(tok, q, pages, budget):
    for p in range(pages):
        budget.spend()
        r = requests.get(f"{EBAY}/buy/browse/v1/item_summary/search",
                         params={"q": q, "limit": 200, "offset": p * 200},
                         headers={"Authorization": f"Bearer {tok}", "X-EBAY-C-MARKETPLACE-ID": "EBAY_US"}, timeout=60)
        r.raise_for_status()
        items = r.json().get("itemSummaries", [])
        yield from items
        if len(items) < 200:
            return


def ebay_cert(tok, item_id, budget):
    """PSA cert number from a graded listing's item specifics, if the seller filled it in."""
    budget.spend()
    r = requests.get(f"{EBAY}/buy/browse/v1/item/{item_id}",
                     headers={"Authorization": f"Bearer {tok}", "X-EBAY-C-MARKETPLACE-ID": "EBAY_US"}, timeout=60)
    if r.status_code != 200:
        return None
    asp = {a.get("name", "").lower(): a.get("value", "") for a in r.json().get("localizedAspects", [])}
    if "psa" not in asp.get("professional grader", "").lower():
        return None
    m = re.search(r"\d{8,10}", asp.get("certification number", ""))
    return m.group(0) if m else None


def psa_cert(cert, budget):
    """Card details and front image URL for a PSA cert (2 API calls)."""
    h = {"Authorization": f"bearer {os.environ['PSA_TOKEN']}"}
    budget.spend()
    r = requests.get(f"{PSA}/cert/GetByCertNumber/{cert}", headers=h, timeout=30)
    if r.status_code != 200:
        return None, None
    info = r.json().get("PSACert") or {}
    budget.spend()
    r = requests.get(f"{PSA}/cert/GetImagesByCertNumber/{cert}", headers=h, timeout=30)
    imgs = r.json() if r.status_code == 200 else []
    front = next((i.get("ImageURL") for i in imgs if i.get("IsFrontImage")), None)
    return info, front


def fetch_image(url):
    r = requests.get(url, timeout=60)
    r.raise_for_status()
    im = Image.open(io.BytesIO(r.content)).convert("RGB")
    full = io.BytesIO()
    im.save(full, "JPEG", quality=90)
    th = im.copy()
    th.thumbnail((cfg.THUMB_WIDTH, cfg.THUMB_WIDTH * 2))
    small = io.BytesIO()
    th.save(small, "JPEG", quality=78)
    return full.getvalue(), base64.b64encode(small.getvalue()).decode()


def big(url):
    return re.sub(r"/s-l\d+\.", "/s-l1600.", url or "")
