"""서버 측 공개정보 수집 어댑터. 각 출처는 독립 모듈처럼 동작하며 실패해도 다른 출처에 영향이 없다.
- API 키는 환경변수로만 읽고 응답·로그에 절대 포함하지 않는다.
- 수집 실패 시 FAILED 상태를 기록하고, 가짜 데이터로 대체하지 않는다.
- 외부 텍스트는 신뢰할 수 없는 데이터: 제어문자 제거·길이 제한·지시문 패턴 표시만 하고 어떤 명령으로도 해석하지 않는다.
- GREYZONE_INTEL_FIXTURES 가 설정되면(테스트 전용) 네트워크 대신 해당 폴더의 저장 응답을 읽고 모드를 CACHED로 표시한다."""
from __future__ import annotations

import asyncio
import hashlib
import json
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable

import httpx
from sqlalchemy import delete, select

from .db import IntelEventRow, SessionLocal, SourceStatusRow, utcnow

UA = "GreyZone-Game/0.1 (educational simulation; contact via repository)"
TIMEOUT = httpx.Timeout(15.0, connect=8.0)
INJECTION_RE = re.compile(r"(ignore (all |the )?(previous|prior) instructions|system prompt|you are now|disregard .{0,20}instructions|이전 지시(를)? 무시|시스템 프롬프트|지금부터 너는)", re.I)
CTRL_RE = re.compile(r"[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f‪-‮⁦-⁩]")


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def untrusted(s: Any, n: int = 300) -> str:
    s = CTRL_RE.sub("", str(s or "")).replace("<", "‹").replace(">", "›").strip()
    return s[:n]


def event(**kw) -> dict:
    """클라이언트 표준 사건 객체(types.ts IntelEvent)와 같은 모양으로 만든다."""
    title = untrusted(kw.pop("title"), 240)
    e = {
        "id": kw.pop("id"), "title": title, "category": kw.pop("category", "other"),
        "location": kw.pop("location", {"latitude": None, "longitude": None, "precision": "unknown"}),
        "occurredAt": kw.pop("occurredAt", None), "publishedAt": kw.pop("publishedAt", None), "collectedAt": now_iso(),
        "sources": kw.pop("sources"), "confidence": None, "severity": kw.pop("severity", "BLUE"),
        "verificationStatus": "unverified", "relatedEvents": [], "observedFacts": [untrusted(x, 300) for x in kw.pop("facts", [])],
        "unverifiedClaims": [], "analyticalHypotheses": [], "alternativeExplanations": [], "intelligenceGaps": [],
        "economicImpact": None, "diplomaticImpact": None, "infrastructureImpact": None,
        "dataMode": kw.pop("mode", "LIVE"), "tags": kw.pop("tags", []), "externalIds": kw.pop("externalIds", []),
    }
    if INJECTION_RE.search(title) or any(INJECTION_RE.search(f) for f in e["observedFacts"]):
        e["injectionFlag"] = True
    e.update(kw)
    return e


def src(id_: str, name: str, publisher: str, url: str | None, published: str | None, origin: str, rel="A", cred=2, official=True, mode="LIVE"):
    return {"id": id_, "name": untrusted(name, 200), "publisher": publisher, "url": url if (url or "").startswith("https://") else None,
            "publishedAt": published, "retrievedAt": now_iso(), "reliability": rel, "credibility": cred, "originKey": origin,
            "official": official, "mode": mode}


class Ctx:
    def __init__(self, client: httpx.AsyncClient | None, fixtures: Path | None):
        self.client, self.fixtures = client, fixtures

    @property
    def mode(self) -> str:
        return "CACHED" if self.fixtures else "LIVE"

    async def get_json(self, name: str, url: str, **kw):
        if self.fixtures:
            p = self.fixtures / f"{name}.json"
            if not p.exists():
                raise RuntimeError("픽스처 없음")
            return json.loads(p.read_text("utf-8"))
        r = await self.client.get(url, **kw)
        r.raise_for_status()
        return r.json()

    async def get_text(self, name: str, url: str, **kw) -> str:
        if self.fixtures:
            p = self.fixtures / f"{name}.txt"
            if not p.exists():
                raise RuntimeError("픽스처 없음")
            return p.read_text("utf-8")
        r = await self.client.get(url, **kw)
        r.raise_for_status()
        return r.text


def sev_quake(m: float) -> str:
    return "RED" if m >= 7 else "ORANGE" if m >= 6.2 else "YELLOW" if m >= 5.5 else "BLUE"


async def a_usgs(c: Ctx):
    j = await c.get_json("usgs", "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson")
    out = []
    for f in j.get("features", [])[:200]:
        p, g = f["properties"], f["geometry"]["coordinates"]
        m = float(p.get("mag") or 0)
        t = datetime.fromtimestamp(p["time"] / 1000, timezone.utc).isoformat().replace("+00:00", "Z")
        out.append(event(id=f"usgs-{f['id']}", title=f"규모 {m:.1f} 지진 — {p.get('place')}", category="disaster", severity=sev_quake(m), magnitude=m,
                         location={"latitude": g[1], "longitude": g[0], "precision": "exact", "place": untrusted(p.get("place"), 120)},
                         occurredAt=t, publishedAt=t, mode=c.mode, externalIds=[f"usgs:{f['id']}"],
                         facts=[f"규모 {m:.1f}, 깊이 {g[2]:.0f} km (USGS 자동/검토 산출)"],
                         sources=[src(f"usgs-{f['id']}", p.get("title") or "", "USGS", p.get("url"), t, "usgs", mode=c.mode)]))
    return out


async def a_gdacs(c: Ctx):
    j = await c.get_json("gdacs", "https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP")
    out = []
    for f in j.get("features", [])[:150]:
        p, g = f.get("properties", {}), f.get("geometry", {}).get("coordinates", [None, None])
        lvl = (p.get("alertlevel") or "").lower()
        out.append(event(id=f"gdacs-{p.get('eventtype')}-{p.get('eventid')}", title=f"[GDACS {lvl.upper()}] {p.get('name') or p.get('eventname')}",
                         category="disaster", severity={"red": "RED", "orange": "ORANGE", "green": "BLUE"}.get(lvl, "BLUE"),
                         location={"latitude": g[1], "longitude": g[0], "precision": "region", "country": (p.get("iso3") or "")[:3]},
                         occurredAt=p.get("fromdate"), publishedAt=p.get("datemodified"), mode=c.mode, externalIds=[f"gdacs:{p.get('eventid')}"],
                         sources=[src(f"gdacs-{p.get('eventid')}", p.get("name") or "", "GDACS(EC JRC·UN OCHA)", (p.get("url") or {}).get("report") if isinstance(p.get("url"), dict) else None,
                                      p.get("datemodified"), "gdacs", mode=c.mode)]))
    return out


async def a_kev(c: Ctx):
    j = await c.get_json("kev", "https://raw.githubusercontent.com/cisagov/kev-data/develop/known_exploited_vulnerabilities.json")
    vs = sorted(j.get("vulnerabilities", []), key=lambda v: v.get("dateAdded", ""), reverse=True)[:60]
    return [event(id=f"kev-{v['cveID']}", title=f"[KEV] {v.get('vendorProject')} {v.get('product')} — {v.get('vulnerabilityName')}", category="cyber",
                  severity="ORANGE" if v.get("knownRansomwareCampaignUse") == "Known" else "YELLOW", mode=c.mode,
                  occurredAt=v.get("dateAdded"), publishedAt=v.get("dateAdded"), externalIds=[f"cve:{v['cveID']}"],
                  facts=[f"{v['cveID']} 실제 악용 확인 목록 등재(조치 기한 {v.get('dueDate')})"],
                  sources=[src(f"kev-{v['cveID']}", v.get("vulnerabilityName", ""), "CISA KEV", "https://www.cisa.gov/known-exploited-vulnerabilities-catalog", v.get("dateAdded"), "cisa-kev", mode=c.mode)])
            for v in vs]


async def a_nvd(c: Ctx):
    end = datetime.now(timezone.utc)
    start = end - timedelta(days=1)
    params = {"pubStartDate": start.isoformat()[:19] + ".000Z", "pubEndDate": end.isoformat()[:19] + ".000Z", "cvssV3Severity": "CRITICAL", "resultsPerPage": 40}
    headers = {"User-Agent": UA}
    if os.environ.get("NVD_API_KEY"):
        headers["apiKey"] = os.environ["NVD_API_KEY"]
    j = await c.get_json("nvd", "https://services.nvd.nist.gov/rest/json/cves/2.0", params=params, headers=headers)
    out = []
    for it in j.get("vulnerabilities", []):
        cve = it["cve"]
        desc = next((d["value"] for d in cve.get("descriptions", []) if d.get("lang") == "en"), "")
        out.append(event(id=f"nvd-{cve['id']}", title=f"[NVD 치명] {cve['id']} {desc[:120]}", category="cyber", severity="YELLOW", mode=c.mode,
                         publishedAt=cve.get("published"), externalIds=[f"cve:{cve['id']}"],
                         sources=[src(f"nvd-{cve['id']}", cve["id"], "NIST NVD", f"https://nvd.nist.gov/vuln/detail/{cve['id']}", cve.get("published"), "nvd", mode=c.mode)]))
    return out


async def a_gdelt(c: Ctx):
    q = '(sanctions OR ceasefire OR missile OR "undersea cable" OR blockade OR "strait of hormuz")'
    j = await c.get_json("gdelt", "https://api.gdeltproject.org/api/v2/doc/doc", params={"query": q, "mode": "ArtList", "format": "json", "maxrecords": 75, "timespan": "24h", "sort": "DateDesc"})
    out = []
    for a in j.get("articles", []):
        title = a.get("title") or ""
        sd = a.get("seendate") or ""
        pub = f"{sd[:4]}-{sd[4:6]}-{sd[6:8]}T{sd[9:11]}:{sd[11:13]}:{sd[13:15]}Z" if len(sd) >= 15 else None
        key = re.sub(r"\W+", " ", title.lower()).strip()[:80]
        out.append(event(id=f"gdelt-{hashlib.sha1((a.get('url') or title).encode()).hexdigest()[:16]}", title=title, category="other", severity="BLUE", mode=c.mode, publishedAt=pub,
                         location={"latitude": None, "longitude": None, "precision": "country", "country": None, "place": untrusted(a.get("sourcecountry"), 40)},
                         sources=[src(f"gdelt-{hashlib.sha1((a.get('url') or title).encode()).hexdigest()[:16]}", title, untrusted(a.get("domain"), 60), a.get("url"), pub, f"title:{key}", rel="C", cred=3, official=False, mode=c.mode)],
                         tags=["news"]))
    return out


FRED_SERIES = {"BRENT": "DCOILBRENTEU", "UST10Y": "DGS10", "VIX": "VIXCLS", "USDKRW": "DEXKOUS", "SP500": "SP500"}
MARKETS: dict[str, dict] = {}


async def a_fred(c: Ctx):
    key = os.environ.get("FRED_API_KEY")
    if not key and not c.fixtures:
        raise KeyError("FRED_API_KEY 미설정")
    for mid, sid in FRED_SERIES.items():
        j = await c.get_json(f"fred_{sid}", "https://api.stlouisfed.org/fred/series/observations",
                             params={"series_id": sid, "api_key": key, "file_type": "json", "sort_order": "desc", "limit": 10})
        obs = [o for o in j.get("observations", []) if o.get("value") not in (".", None)]
        if obs:
            MARKETS[mid] = {"id": mid, "value": float(obs[0]["value"]), "asOf": obs[0]["date"], "source": f"FRED {sid}", "mode": c.mode}
    return []


def keyed_stub(env: str, label: str):
    async def run(c: Ctx):
        if not os.environ.get(env):
            raise KeyError(f"{env} 미설정")
        raise NotImplementedError(f"{label} 정규화 어댑터는 아직 구현되지 않았습니다(키는 확인됨)")
    return run


def todo(label: str):
    async def run(c: Ctx):
        raise NotImplementedError(f"{label} 어댑터 미구현 — 로드맵")
    return run


ADAPTERS: list[tuple[str, str, str, bool, Callable[[Ctx], Awaitable[list]]]] = [
    ("usgs", "USGS 지진", "1분", False, a_usgs),
    ("gdacs", "GDACS 재난 경보", "5분", False, a_gdacs),
    ("kev_srv", "CISA KEV(서버)", "1시간", False, a_kev),
    ("nvd", "NVD 취약점", "2시간", False, a_nvd),
    ("gdelt_events", "GDELT 2.0 기사 목록", "15분", False, a_gdelt),
    ("fred", "FRED 거시·금융", "6시간", True, a_fred),
    ("eia", "EIA 에너지", "12시간", True, keyed_stub("EIA_API_KEY", "EIA")),
    ("firms", "NASA FIRMS 화재", "3시간", True, keyed_stub("FIRMS_MAP_KEY", "FIRMS")),
    ("cloudflare", "Cloudflare Radar 장애", "30분", True, keyed_stub("CLOUDFLARE_API_TOKEN", "Cloudflare Radar")),
    ("opendart", "OpenDART 공시", "24시간", True, keyed_stub("OPENDART_API_KEY", "OpenDART")),
    ("ecos", "한국은행 ECOS", "24시간", True, keyed_stub("ECOS_API_KEY", "ECOS")),
    ("acled", "ACLED 분쟁 사건", "24시간", True, keyed_stub("ACLED_KEY", "ACLED")),
    ("ucdp", "UCDP 분쟁 데이터", "24시간", True, keyed_stub("UCDP_TOKEN", "UCDP")),
    ("comtrade", "UN Comtrade", "7일", True, keyed_stub("COMTRADE_KEY", "UN Comtrade")),
    ("imf", "IMF DataMapper", "24시간", False, todo("IMF")),
    ("ofac", "OFAC 제재 목록", "24시간", False, todo("OFAC")),
    ("edgar", "SEC EDGAR 공시", "24시간", False, todo("SEC EDGAR")),
    ("unhcr", "UNHCR 난민 통계", "7일", False, todo("UNHCR")),
    ("ripe", "RIPE Atlas 연결성", "1시간", False, todo("RIPE Atlas")),
]


async def collect_all(only: list[str] | None = None) -> dict:
    fx = os.environ.get("GREYZONE_INTEL_FIXTURES")
    fixtures = Path(fx) if fx else None
    async with httpx.AsyncClient(timeout=TIMEOUT, headers={"User-Agent": UA}, follow_redirects=True) as client:
        ctx = Ctx(client, fixtures)

        async def one(a):
            sid, name, cad, needs_key, fn = a
            st = {"id": sid, "name": name, "cadence": cad, "needsKey": needs_key, "lastTry": now_iso(), "viaServer": True}
            try:
                evs = await fn(ctx)
                st.update(mode=ctx.mode, lastOk=now_iso(), count=len(evs) if evs else (len(MARKETS) if sid == "fred" else 0),
                          note="테스트 픽스처(저장된 과거 응답)" if fixtures else None)
                return st, evs
            except KeyError as e:
                st.update(mode="FAILED", error=str(e).strip("'"))
            except NotImplementedError as e:
                st.update(mode="FAILED", error=str(e))
            except httpx.HTTPStatusError as e:
                st.update(mode="FAILED", error=f"HTTP {e.response.status_code}")
            except Exception as e:  # noqa: BLE001 — 출처 하나의 실패가 전체를 멈추지 않게
                st.update(mode="FAILED", error=f"{type(e).__name__}: {str(e)[:120]}")
            return st, []

        results = await asyncio.gather(*[one(a) for a in ADAPTERS if not only or a[0] in only])
    n = 0
    from .core import _write_lock
    with _write_lock, SessionLocal() as db:
        for st, evs in results:
            prev = db.get(SourceStatusRow, st["id"])
            if st["mode"] == "FAILED" and prev and prev.data.get("lastOk"):
                st["lastOk"] = prev.data["lastOk"]
            if prev:
                prev.data = st
            else:
                db.add(SourceStatusRow(id=st["id"], data=st))
            for e in evs:
                row = db.get(IntelEventRow, e["id"])
                if row:
                    row.data = e
                else:
                    db.add(IntelEventRow(id=e["id"], source=st["id"], data=e))
                    n += 1
        db.execute(delete(IntelEventRow).where(IntelEventRow.collected_at < utcnow() - timedelta(days=30)))
        db.commit()
    return {"new_events": n, "statuses": [r[0] for r in results]}


def list_events(limit: int = 300) -> list[dict]:
    with SessionLocal() as db:
        rows = db.scalars(select(IntelEventRow).order_by(IntelEventRow.collected_at.desc()).limit(limit)).all()
        return [r.data for r in rows]


def list_statuses() -> list[dict]:
    with SessionLocal() as db:
        known = {r.id: r.data for r in db.scalars(select(SourceStatusRow)).all()}
    out = []
    for sid, name, cad, needs_key, _ in ADAPTERS:
        out.append(known.get(sid) or {"id": sid, "name": name, "cadence": cad, "needsKey": needs_key, "mode": "FAILED", "viaServer": True, "error": "아직 수집하지 않음"})
    return out


def cadence_seconds(cad: str) -> int:
    """'1분'·'15분'·'6시간'·'24시간'·'7일' → 초. 출처별 수집 주기(서버 스케줄러용)."""
    m = re.match(r"(\d+)\s*(분|시간|일)", cad)
    if not m:
        return 900
    n, u = int(m.group(1)), m.group(2)
    return n * {"분": 60, "시간": 3600, "일": 86400}[u]
