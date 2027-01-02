#!/usr/bin/env python3
"""
Onco-Ward Longitudinal Analytics & Feedback Service (zero external dependencies).

Runs TWO isolated HTTP servers in one lightweight Python 3.12 process:
  1. PUBLIC COLLECTOR (:8095, Docker-internal only, reached via Caddy /api/*):
       POST /api/event          -> anonymous session & case-milestone beacon (no cookies, no IP stored)
       POST /api/feedback       -> 30-second in-game player feedback + optional quote
       POST /api/tally-webhook  -> ingests Tally.so form webhook submissions into the same SQLite table
     (No read/dashboard routes exist on :8095.)

  2. INTERNAL DASHBOARD (:8094, LAN / Tailscale only at http://192.168.1.217:8094):
       GET  /                   -> rich longitudinal dashboard HTML
       GET  /api/summary        -> aggregated longitudinal series, channel attribution, case funnel & feedback
       GET  /api/export.csv     -> CSV export of daily channel stats (for grants / papers)
       POST /api/milestone      -> log a social post / launch event (e.g. LinkedIn, Show HN, itch.io)
       DELETE /api/milestone    -> delete a milestone marker
       POST /api/cf-config      -> save Cloudflare Zone ID + read-only Analytics API token & sync immediately
       POST /api/cf-sync        -> trigger an immediate Cloudflare GraphQL sync
"""

from __future__ import annotations

import csv
import datetime as dt
import io
import json
import os
import re
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

DATA_DIR = Path(os.environ.get("DATA_DIR", "/data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "oncoward_stats.db"
CF_CONF_PATH = DATA_DIR / "cloudflare_config.json"
DASHBOARD_HTML_PATH = Path(__file__).with_name("dashboard.html")

COLLECTOR_PORT = int(os.environ.get("COLLECTOR_PORT", "8095"))
DASHBOARD_PORT = int(os.environ.get("DASHBOARD_PORT", "8094"))

DB_LOCK = threading.Lock()

# Simple per-minute write rate limiter so public endpoints cannot be flooded
RATE_LOCK = threading.Lock()
RATE_WINDOW = 0
RATE_COUNT = 0
MAX_WRITES_PER_MIN = 600


def allow_write() -> bool:
    global RATE_WINDOW, RATE_COUNT
    now_min = int(time.time() // 60)
    with RATE_LOCK:
        if now_min != RATE_WINDOW:
            RATE_WINDOW = now_min
            RATE_COUNT = 0
        if RATE_COUNT >= MAX_WRITES_PER_MIN:
            return False
        RATE_COUNT += 1
        return True


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    return conn


def init_db() -> None:
    with DB_LOCK:
        conn = get_conn()
        with conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    session_id TEXT PRIMARY KEY,
                    started_at TEXT NOT NULL,
                    day TEXT NOT NULL,
                    channel TEXT NOT NULL,
                    referrer_host TEXT NOT NULL DEFAULT '',
                    utm_source TEXT NOT NULL DEFAULT '',
                    utm_campaign TEXT NOT NULL DEFAULT '',
                    host TEXT NOT NULL DEFAULT '',
                    country TEXT NOT NULL DEFAULT '',
                    device TEXT NOT NULL DEFAULT 'desktop',
                    locale TEXT NOT NULL DEFAULT 'en',
                    difficulty TEXT NOT NULL DEFAULT 'general',
                    version TEXT NOT NULL DEFAULT '',
                    cases_started INTEGER NOT NULL DEFAULT 0,
                    cases_completed INTEGER NOT NULL DEFAULT 0,
                    assists_used INTEGER NOT NULL DEFAULT 0,
                    last_seen_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_sessions_day ON sessions(day);
                CREATE INDEX IF NOT EXISTS idx_sessions_channel ON sessions(channel);

                CREATE TABLE IF NOT EXISTS events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts TEXT NOT NULL,
                    day TEXT NOT NULL,
                    session_id TEXT NOT NULL,
                    event TEXT NOT NULL,
                    case_id TEXT NOT NULL DEFAULT '',
                    room TEXT NOT NULL DEFAULT '',
                    detail TEXT NOT NULL DEFAULT ''
                );
                CREATE INDEX IF NOT EXISTS idx_events_day_event ON events(day, event);
                CREATE INDEX IF NOT EXISTS idx_events_case ON events(case_id, event);

                CREATE TABLE IF NOT EXISTS feedback (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts TEXT NOT NULL,
                    day TEXT NOT NULL,
                    source TEXT NOT NULL DEFAULT 'in_game',
                    session_id TEXT NOT NULL DEFAULT '',
                    channel TEXT NOT NULL DEFAULT 'direct',
                    role TEXT NOT NULL DEFAULT '',
                    clicked TEXT NOT NULL DEFAULT '',
                    ux TEXT NOT NULL DEFAULT '',
                    cases TEXT NOT NULL DEFAULT '',
                    mode TEXT NOT NULL DEFAULT '',
                    lang TEXT NOT NULL DEFAULT '',
                    version TEXT NOT NULL DEFAULT '',
                    comment TEXT NOT NULL DEFAULT ''
                );
                CREATE INDEX IF NOT EXISTS idx_feedback_day ON feedback(day);

                CREATE TABLE IF NOT EXISTS cloudflare_daily (
                    day TEXT PRIMARY KEY,
                    uniques INTEGER NOT NULL DEFAULT 0,
                    pageviews INTEGER NOT NULL DEFAULT 0,
                    requests INTEGER NOT NULL DEFAULT 0,
                    countries_json TEXT NOT NULL DEFAULT '{}',
                    fetched_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS milestones (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    day TEXT NOT NULL,
                    channel TEXT NOT NULL,
                    label TEXT NOT NULL,
                    url TEXT NOT NULL DEFAULT ''
                );
                """
            )
            cols = {r["name"] for r in conn.execute("PRAGMA table_info(sessions)").fetchall()}
            if "is_bot" not in cols:
                conn.execute("ALTER TABLE sessions ADD COLUMN is_bot INTEGER NOT NULL DEFAULT 0")
            if "rooms_entered" not in cols:
                conn.execute("ALTER TABLE sessions ADD COLUMN rooms_entered INTEGER NOT NULL DEFAULT 0")
            if "rooms_cleared" not in cols:
                conn.execute("ALTER TABLE sessions ADD COLUMN rooms_cleared INTEGER NOT NULL DEFAULT 0")
            if "used_quickplay" not in cols:
                conn.execute("ALTER TABLE sessions ADD COLUMN used_quickplay INTEGER NOT NULL DEFAULT 0")

            # Flag synthetic 15-min uptime/headless probes that hit www.google.com -> onco-ward.xyz with 0 interaction
            conn.execute(
                """
                UPDATE sessions
                SET is_bot = 1
                WHERE referrer_host = 'www.google.com'
                  AND country = 'US'
                  AND cases_started = 0
                  AND rooms_entered = 0
                  AND is_bot = 0
                """
            )
        conn.close()


BOT_UA_RE = re.compile(
    r"HeadlessChrome|Googlebot|bingbot|AhrefsBot|SemrushBot|Bytespider|UptimeRobot|StatusCake|Lighthouse|PTST|GPTBot|ClaudeBot|PerplexityBot|PetalBot|YandexBot",
    re.IGNORECASE,
)

ROOM_CANON = {
    "mab": "MabRoom",
    "adc": "AdcRoom",
    "car_t": "CarTRoom",
    "cart": "CarTRoom",
    "bite": "BiteRoom",
    "checkpoint": "CheckpointRoom",
    "vaccine": "VaccineRoom",
    "mrna_vaccine": "VaccineRoom",
    "chemo": "ChemoRoom",
    "rlt": "RltRoom",
    "surgery": "SurgeryRoom",
    "radiation": "RadiationRoom",
    "brachy": "BrachyRoom",
    "kinase": "KinaseRoom",
    "tki": "KinaseRoom",
    "TkiRoom": "KinaseRoom",
    "sepsis": "SepsisRoom",
    "flow": "FlowRoom",
    "pcr": "PcrRoom",
    "ihc": "IHCRoom",
    "fish": "FishRoom",
    "pdl1": "PdlRoom",
    "pdl": "PdlRoom",
    "ngs": "NgsRoom",
    "recist": "RecistRoom",
}


def clean_str(val: object, max_len: int = 80) -> str:
    if val is None:
        return ""
    s = str(val).strip()
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", s)[:max_len]


def classify_channel(utm_source: str, ref_host: str, page_host: str) -> str:
    u = utm_source.lower().strip()
    r = ref_host.lower().strip()
    h = page_host.lower().strip()

    if u in ("linkedin", "li") or "linkedin.com" in r or "lnkd.in" in r:
        return "linkedin"
    if u in ("hn", "hackernews", "ycombinator") or "ycombinator.com" in r or "hacker-news" in r or "hn." in r:
        return "hackernews"
    if u in ("itch", "itchio", "itch.io") or "itch.zone" in h or "itch.io" in r or "itch.zone" in r:
        return "itch.io"
    if u in ("github", "gh") or "github.com" in r:
        return "github"
    if u in ("reddit",) or "reddit.com" in r or "redd.it" in r:
        return "reddit"
    if u in ("bluesky", "bsky") or "bsky.app" in r or "bsky.social" in r:
        return "bluesky"
    if u in ("twitter", "x") or r == "t.co" or "twitter.com" in r or r == "x.com" or r.endswith(".x.com"):
        return "twitter"
    if u in ("krebsliga", "charity", "partner"):
        return "partner"
    if u:
        return clean_str(u, 24)
    if r and "onco-ward.xyz" not in r and "localhost" not in r:
        return "referral"
    return "direct"


# ---- Cloudflare GraphQL Daily Poller (saves history permanently beyond CF's 30d limit) ----

def load_cf_config() -> dict[str, str]:
    cfg = {
        "zone_id": os.environ.get("CF_ZONE_ID", "").strip(),
        "api_token": os.environ.get("CF_API_TOKEN", "").strip(),
    }
    if CF_CONF_PATH.exists():
        try:
            saved = json.loads(CF_CONF_PATH.read_text(encoding="utf-8"))
            if saved.get("zone_id"):
                cfg["zone_id"] = str(saved["zone_id"]).strip()
            if saved.get("api_token"):
                cfg["api_token"] = str(saved["api_token"]).strip()
        except Exception:
            pass
    return cfg


def sync_cloudflare(days_back: int = 28) -> dict[str, object]:
    cfg = load_cf_config()
    zone_id = cfg["zone_id"]
    token = cfg["api_token"]
    if not zone_id or not token:
        return {"ok": False, "error": "Cloudflare Zone ID / API Token not configured yet."}

    end_date = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=1)).strftime("%Y-%m-%d")
    start_date = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=days_back)).strftime("%Y-%m-%d")

    query = """
    query ($zoneTag: string, $since: Date, $until: Date) {
      viewer {
        zones(filter: { zoneTag: $zoneTag }) {
          httpRequests1dGroups(
            limit: 40
            orderBy: [date_ASC]
            filter: { date_geq: $since, date_lt: $until }
          ) {
            dimensions { date }
            uniq { uniques }
            sum {
              requests
              pageViews
              countryMap {
                clientCountryName
                requests
              }
            }
          }
        }
      }
    }
    """
    payload = json.dumps(
        {"query": query, "variables": {"zoneTag": zone_id, "since": start_date, "until": end_date}}
    ).encode("utf-8")

    req = urllib.request.Request(
        "https://api.cloudflare.com/client/v4/graphql",
        data=payload,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "User-Agent": "onco-ward-stats/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            body = json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        return {"ok": False, "error": f"HTTP error contacting Cloudflare: {exc}"}

    if body.get("errors"):
        return {"ok": False, "error": str(body["errors"][0].get("message", body["errors"]))}

    zones = (((body.get("data") or {}).get("viewer") or {}).get("zones")) or []
    if not zones:
        return {"ok": False, "error": "No matching zone returned (check Zone ID and Zone.Analytics permission)."}

    groups = zones[0].get("httpRequests1dGroups") or []
    now_iso = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    upserted = 0
    with DB_LOCK:
        conn = get_conn()
        with conn:
            for g in groups:
                day = (g.get("dimensions") or {}).get("date")
                if not day:
                    continue
                uniques = int((g.get("uniq") or {}).get("uniques") or 0)
                sums = g.get("sum") or {}
                reqs = int(sums.get("requests") or 0)
                pvs = int(sums.get("pageViews") or 0)
                cmap = {}
                for c in sums.get("countryMap") or []:
                    k = c.get("clientCountryName") or "XX"
                    cmap[k] = cmap.get(k, 0) + int(c.get("requests") or 0)
                top_c = dict(sorted(cmap.items(), key=lambda kv: kv[1], reverse=True)[:12])
                conn.execute(
                    """
                    INSERT INTO cloudflare_daily (day, uniques, pageviews, requests, countries_json, fetched_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT(day) DO UPDATE SET
                        uniques = MAX(cloudflare_daily.uniques, excluded.uniques),
                        pageviews = MAX(cloudflare_daily.pageviews, excluded.pageviews),
                        requests = MAX(cloudflare_daily.requests, excluded.requests),
                        countries_json = excluded.countries_json,
                        fetched_at = excluded.fetched_at
                    """,
                    (day, uniques, pvs, reqs, json.dumps(top_c), now_iso),
                )
                upserted += 1
        conn.close()
    return {"ok": True, "days_synced": upserted, "synced_at": now_iso}


def cf_background_loop() -> None:
    time.sleep(5)
    while True:
        cfg = load_cf_config()
        if cfg["zone_id"] and cfg["api_token"]:
            sync_cloudflare(days_back=28)
        time.sleep(3600)


# ---- Public Write-Only Collector Handler (:8095) ----

ALLOWED_ORIGINS = {
    "https://onco-ward.xyz",
    "https://www.onco-ward.xyz",
    "https://v2.onco-ward.xyz",
}


def cors_origin(origin: str) -> str:
    if not origin:
        return "https://onco-ward.xyz"
    if origin in ALLOWED_ORIGINS or origin.endswith(".itch.zone") or origin.endswith(".itch.io") or origin.startswith("http://localhost:"):
        return origin
    return "https://onco-ward.xyz"


class CollectorHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args: object) -> None:
        return

    def _send_json(self, status: int, obj: dict[str, object]) -> None:
        origin = cors_origin(self.headers.get("Origin", ""))
        raw = json.dumps(obj).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self) -> None:
        self._send_json(200, {"ok": True})

    def _read_body(self) -> dict[str, object] | None:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None
        if length <= 0 or length > 16384:
            return None
        try:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            return None

    def do_POST(self) -> None:
        if not allow_write():
            self._send_json(429, {"ok": False, "error": "rate_limited"})
            return

        path = self.path.split("?", 1)[0]
        data = self._read_body()
        if data is None:
            self._send_json(400, {"ok": False, "error": "invalid_json"})
            return

        now = dt.datetime.now(dt.timezone.utc)
        ts = now.isoformat(timespec="seconds")
        day = now.strftime("%Y-%m-%d")
        # Privacy-first: NEVER read or store client IP; only read Cloudflare's 2-letter country code if present
        country = clean_str(self.headers.get("CF-IPCountry", ""), 4)
        if country in ("XX", "T1"):
            country = ""

        if path == "/api/event":
            self._handle_event(data, ts, day, country)
        elif path == "/api/feedback":
            self._handle_feedback(data, ts, day, source="in_game")
        elif path == "/api/tally-webhook":
            self._handle_tally_webhook(data, ts, day)
        else:
            self._send_json(404, {"ok": False})

    def _handle_event(self, data: dict[str, object], ts: str, day: str, country: str) -> None:
        sid = clean_str(data.get("sid"), 48)
        ev = clean_str(data.get("event"), 32)
        if not sid or not ev:
            self._send_json(400, {"ok": False})
            return

        utm_source = clean_str(data.get("utm_source"), 32)
        utm_campaign = clean_str(data.get("utm_campaign"), 40)
        ref_host = clean_str(data.get("ref_host"), 64)
        page_host = clean_str(data.get("host"), 64)
        channel = classify_channel(utm_source, ref_host, page_host)

        device = "touch" if data.get("device") == "touch" else "desktop"
        locale = clean_str(data.get("locale") or "en", 8)
        difficulty = "attending" if data.get("difficulty") == "attending" else "general"
        version = clean_str(data.get("version"), 16)
        case_id = clean_str(data.get("case_id"), 32)
        room = clean_str(data.get("room"), 32)
        if ev in ("room_enter", "room_clear", "room_lose", "assist_used", "retry_calmer", "quickplay_room", "sim_room") and room:
            room = ROOM_CANON.get(room, room)
        detail = clean_str(data.get("detail"), 64)
        ua = self.headers.get("User-Agent", "") or ""
        is_bot = 1 if (data.get("bot") or BOT_UA_RE.search(ua)) else 0
        is_qp = 1 if (ev in ("click_quickplay", "quickplay_room") or room == "LibraryRoom:quickplay" or detail == "quickplay") else 0

        with DB_LOCK:
            conn = get_conn()
            with conn:
                conn.execute(
                    """
                    INSERT INTO sessions (
                        session_id, started_at, day, channel, referrer_host, utm_source, utm_campaign,
                        host, country, device, locale, difficulty, version, is_bot, used_quickplay, last_seen_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(session_id) DO UPDATE SET
                        last_seen_at = excluded.last_seen_at,
                        locale = excluded.locale,
                        difficulty = excluded.difficulty,
                        used_quickplay = MAX(sessions.used_quickplay, excluded.used_quickplay),
                        country = CASE WHEN sessions.country = '' THEN excluded.country ELSE sessions.country END
                    """,
                    (sid, ts, day, channel, ref_host, utm_source, utm_campaign, page_host, country, device, locale, difficulty, version, is_bot, is_qp, ts),
                )

                # Deduplicate case_start / case_complete / room_clear per session so replays don't inflate funnel %
                already = False
                if ev in ("case_start", "case_complete") and case_id:
                    row = conn.execute(
                        "SELECT 1 FROM events WHERE session_id = ? AND event = ? AND case_id = ? LIMIT 1",
                        (sid, ev, case_id),
                    ).fetchone()
                    already = row is not None
                elif ev == "room_clear" and room:
                    row = conn.execute(
                        "SELECT 1 FROM events WHERE session_id = ? AND event = 'room_clear' AND room = ? LIMIT 1",
                        (sid, room),
                    ).fetchone()
                    already = row is not None

                if not already:
                    conn.execute(
                        "INSERT INTO events (ts, day, session_id, event, case_id, room, detail) VALUES (?, ?, ?, ?, ?, ?, ?)",
                        (ts, day, sid, ev, case_id, room, detail),
                    )
                    if ev == "case_start":
                        conn.execute("UPDATE sessions SET cases_started = cases_started + 1 WHERE session_id = ?", (sid,))
                    elif ev == "case_complete":
                        conn.execute("UPDATE sessions SET cases_completed = cases_completed + 1 WHERE session_id = ?", (sid,))
                    elif ev == "room_enter":
                        conn.execute("UPDATE sessions SET rooms_entered = rooms_entered + 1 WHERE session_id = ?", (sid,))
                    elif ev == "room_clear":
                        conn.execute("UPDATE sessions SET rooms_cleared = rooms_cleared + 1 WHERE session_id = ?", (sid,))
                    elif ev == "assist_used":
                        conn.execute("UPDATE sessions SET assists_used = assists_used + 1 WHERE session_id = ?", (sid,))
            conn.close()

        self._send_json(200, {"ok": True})

    def _handle_feedback(self, data: dict[str, object], ts: str, day: str, source: str) -> None:
        sid = clean_str(data.get("sid"), 48)
        utm_source = clean_str(data.get("utm_source"), 32)
        ref_host = clean_str(data.get("ref_host"), 64)
        page_host = clean_str(data.get("host"), 64)
        channel = clean_str(data.get("channel"), 24) or classify_channel(utm_source, ref_host, page_host)

        role = clean_str(data.get("role"), 40)
        clicked = clean_str(data.get("clicked"), 40)
        ux = clean_str(data.get("ux"), 40)
        cases = clean_str(data.get("cases"), 16)
        mode = clean_str(data.get("mode"), 16)
        lang = clean_str(data.get("lang"), 8)
        version = clean_str(data.get("version"), 16)
        comment = clean_str(data.get("comment"), 600)

        with DB_LOCK:
            conn = get_conn()
            with conn:
                if sid:
                    row = conn.execute("SELECT channel FROM sessions WHERE session_id = ?", (sid,)).fetchone()
                    if row and row["channel"]:
                        channel = row["channel"]
                conn.execute(
                    """
                    INSERT INTO feedback (ts, day, source, session_id, channel, role, clicked, ux, cases, mode, lang, version, comment)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (ts, day, source, sid, channel, role, clicked, ux, cases, mode, lang, version, comment),
                )
            conn.close()
        self._send_json(200, {"ok": True})

    def _handle_tally_webhook(self, payload: dict[str, object], ts: str, day: str) -> None:
        # Parses Tally.so FORM_RESPONSE webhook JSON (hidden fields + open text questions)
        form_data = payload.get("data") if isinstance(payload.get("data"), dict) else {}
        fields = form_data.get("fields") if isinstance(form_data, dict) else []
        kv: dict[str, str] = {}
        comments: list[str] = []
        if isinstance(fields, list):
            for f in fields:
                if not isinstance(f, dict):
                    continue
                label = str(f.get("label") or f.get("key") or "").strip().lower()
                val = f.get("value")
                if isinstance(val, list) and f.get("options"):
                    opt_map = {o.get("id"): o.get("text") for o in f.get("options", []) if isinstance(o, dict)}
                    val = ", ".join(str(opt_map.get(v, v)) for v in val)
                if val is None:
                    continue
                sval = str(val).strip()
                if label in ("version", "cases", "mode", "lang", "role", "clicked", "ux", "channel", "sid"):
                    kv[label] = sval
                elif sval:
                    comments.append(sval)

        merged = {
            "sid": kv.get("sid", ""),
            "channel": kv.get("channel", "tally"),
            "role": kv.get("role", ""),
            "clicked": kv.get("clicked", ""),
            "ux": kv.get("ux", ""),
            "cases": kv.get("cases", ""),
            "mode": kv.get("mode", ""),
            "lang": kv.get("lang", ""),
            "version": kv.get("version", ""),
            "comment": " | ".join(comments),
        }
        self._handle_feedback(merged, ts, day, source="tally")


# ---- Internal Dashboard Handler (:8094, LAN / Tailscale ONLY) ----

class DashboardHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args: object) -> None:
        return

    def _send(self, status: int, content_type: str, raw: bytes, extra_headers: dict[str, str] | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra_headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(raw)

    def _send_json(self, status: int, obj: object) -> None:
        self._send(status, "application/json; charset=utf-8", json.dumps(obj).encode("utf-8"))

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path in ("/", "/index.html"):
            html = DASHBOARD_HTML_PATH.read_bytes()
            self._send(200, "text/html; charset=utf-8", html)
        elif parsed.path == "/api/summary":
            qs = urllib.parse.parse_qs(parsed.query)
            days = int((qs.get("days") or ["90"])[0])
            self._send_json(200, build_summary(days))
        elif parsed.path == "/api/export.csv":
            csv_bytes = build_csv_export()
            self._send(
                200,
                "text/csv; charset=utf-8",
                csv_bytes,
                {"Content-Disposition": 'attachment; filename="oncoward-longitudinal-stats.csv"'},
            )
        else:
            self._send_json(404, {"error": "not_found"})

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0") or "0")
        body = json.loads(self.rfile.read(length).decode("utf-8")) if length > 0 else {}

        if self.path == "/api/milestone":
            day = clean_str(body.get("day"), 10) or dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
            channel = clean_str(body.get("channel") or "linkedin", 24).lower()
            label = clean_str(body.get("label"), 120)
            url = clean_str(body.get("url"), 240)
            if not label:
                self._send_json(400, {"ok": False, "error": "Label required"})
                return
            with DB_LOCK:
                conn = get_conn()
                with conn:
                    conn.execute("INSERT INTO milestones (day, channel, label, url) VALUES (?, ?, ?, ?)", (day, channel, label, url))
                conn.close()
            self._send_json(200, {"ok": True})

        elif self.path == "/api/milestone/delete":
            mid = int(body.get("id") or 0)
            with DB_LOCK:
                conn = get_conn()
                with conn:
                    conn.execute("DELETE FROM milestones WHERE id = ?", (mid,))
                conn.close()
            self._send_json(200, {"ok": True})

        elif self.path == "/api/cf-config":
            zone_id = clean_str(body.get("zone_id"), 64)
            api_token = clean_str(body.get("api_token"), 128)
            existing = load_cf_config()
            saved = {
                "zone_id": zone_id or existing["zone_id"],
                "api_token": api_token or existing["api_token"],
            }
            CF_CONF_PATH.write_text(json.dumps(saved), encoding="utf-8")
            os.chmod(CF_CONF_PATH, 0o600)
            res = sync_cloudflare(days_back=28)
            self._send_json(200, res)

        elif self.path == "/api/cf-sync":
            res = sync_cloudflare(days_back=28)
            self._send_json(200, res)

        else:
            self._send_json(404, {"ok": False})


def build_summary(days: int) -> dict[str, object]:
    today = dt.datetime.now(dt.timezone.utc).date()
    since_day = (today - dt.timedelta(days=max(7, min(days, 1825)))).strftime("%Y-%m-%d")
    d7 = (today - dt.timedelta(days=7)).strftime("%Y-%m-%d")
    d30 = (today - dt.timedelta(days=30)).strftime("%Y-%m-%d")
    today_s = today.strftime("%Y-%m-%d")

    with DB_LOCK:
        conn = get_conn()

        bots_filtered = conn.execute("SELECT COUNT(*) FROM sessions WHERE is_bot = 1").fetchone()[0]
        total_sessions = conn.execute("SELECT COUNT(*) FROM sessions WHERE is_bot = 0").fetchone()[0]
        today_sessions = conn.execute("SELECT COUNT(*) FROM sessions WHERE is_bot = 0 AND day = ?", (today_s,)).fetchone()[0]
        d7_sessions = conn.execute("SELECT COUNT(*) FROM sessions WHERE is_bot = 0 AND day >= ?", (d7,)).fetchone()[0]
        d30_sessions = conn.execute("SELECT COUNT(*) FROM sessions WHERE is_bot = 0 AND day >= ?", (d30,)).fetchone()[0]

        engaged_sessions = conn.execute(
            "SELECT COUNT(*) FROM sessions WHERE is_bot = 0 AND (cases_started >= 1 OR rooms_entered >= 1 OR rooms_cleared >= 1 OR cases_completed >= 1)"
        ).fetchone()[0]
        total_case_clears = conn.execute("SELECT COALESCE(SUM(cases_completed), 0) FROM sessions WHERE is_bot = 0").fetchone()[0]
        total_room_clears = conn.execute("SELECT COALESCE(SUM(rooms_cleared), 0) FROM sessions WHERE is_bot = 0").fetchone()[0]
        quickplay_sessions = conn.execute("SELECT COUNT(*) FROM sessions WHERE is_bot = 0 AND used_quickplay = 1").fetchone()[0]

        cf_totals = conn.execute(
            "SELECT COALESCE(SUM(uniques), 0) AS u, COALESCE(SUM(pageviews), 0) AS pv, MAX(fetched_at) AS last_sync FROM cloudflare_daily"
        ).fetchone()

        # Daily series by channel (human sessions only)
        daily_rows = conn.execute(
            "SELECT day, channel, COUNT(*) AS n FROM sessions WHERE is_bot = 0 AND day >= ? GROUP BY day, channel ORDER BY day ASC",
            (since_day,),
        ).fetchall()

        cf_rows = conn.execute(
            "SELECT day, uniques, pageviews, requests FROM cloudflare_daily WHERE day >= ? ORDER BY day ASC",
            (since_day,),
        ).fetchall()

        # Channel attribution table (all-time human sessions)
        ch_rows = conn.execute(
            """
            SELECT
                channel,
                COUNT(*) AS sessions,
                SUM(CASE WHEN (cases_started >= 1 OR rooms_entered >= 1) THEN 1 ELSE 0 END) AS started_any,
                SUM(CASE WHEN (rooms_cleared >= 1 OR cases_completed >= 1) THEN 1 ELSE 0 END) AS completed_any,
                SUM(CASE WHEN used_quickplay = 1 THEN 1 ELSE 0 END) AS quickplay_any,
                ROUND(AVG(rooms_cleared + cases_completed), 2) AS avg_completed,
                SUM(CASE WHEN device = 'touch' THEN 1 ELSE 0 END) AS touch_sessions
            FROM sessions
            WHERE is_bot = 0
            GROUP BY channel
            ORDER BY sessions DESC
            """
        ).fetchall()

        # Step-by-step Player Journey & Drop-off Funnel (unique non-bot sessions at each stage)
        clicked_start = conn.execute(
            """
            SELECT COUNT(DISTINCT s.session_id)
            FROM sessions s
            LEFT JOIN events e ON e.session_id = s.session_id AND e.event != 'session_start'
            WHERE s.is_bot = 0 AND (e.id IS NOT NULL OR s.cases_started >= 1 OR s.rooms_entered >= 1)
            """
        ).fetchone()[0]
        commute_seen = conn.execute(
            "SELECT COUNT(DISTINCT e.session_id) FROM events e JOIN sessions s ON s.session_id = e.session_id WHERE s.is_bot = 0 AND e.event = 'scene_enter' AND e.room = 'Commute'"
        ).fetchone()[0]
        commute_skips = conn.execute(
            "SELECT COUNT(DISTINCT e.session_id) FROM events e JOIN sessions s ON s.session_id = e.session_id WHERE s.is_bot = 0 AND e.event = 'commute_skip'"
        ).fetchone()[0]
        reached_ward = conn.execute(
            """
            SELECT COUNT(DISTINCT s.session_id)
            FROM sessions s
            LEFT JOIN events e ON e.session_id = s.session_id AND e.event = 'scene_enter' AND (e.room LIKE 'Hub:%' OR e.room = 'TumorBoard')
            WHERE s.is_bot = 0 AND (e.id IS NOT NULL OR s.cases_started >= 1)
            """
        ).fetchone()[0]
        opened_board = conn.execute(
            """
            SELECT COUNT(DISTINCT s.session_id)
            FROM sessions s
            LEFT JOIN events e ON e.session_id = s.session_id AND e.event = 'scene_enter' AND e.room = 'TumorBoard'
            WHERE s.is_bot = 0 AND (e.id IS NOT NULL OR s.cases_started >= 1)
            """
        ).fetchone()[0]
        admitted_patient = conn.execute("SELECT COUNT(*) FROM sessions WHERE is_bot = 0 AND cases_started >= 1").fetchone()[0]
        entered_minigame = conn.execute(
            "SELECT COUNT(*) FROM sessions WHERE is_bot = 0 AND (rooms_entered >= 1 OR rooms_cleared >= 1 OR cases_completed >= 1)"
        ).fetchone()[0]
        cleared_minigame = conn.execute(
            "SELECT COUNT(*) FROM sessions WHERE is_bot = 0 AND (rooms_cleared >= 1 OR cases_completed >= 1)"
        ).fetchone()[0]
        completed_case = conn.execute("SELECT COUNT(*) FROM sessions WHERE is_bot = 0 AND cases_completed >= 1").fetchone()[0]

        journey_funnel = [
            {"stage": "1. Landed on Title Screen", "sessions": total_sessions, "note": f"Filtered {bots_filtered} automated bot pings"},
            {"stage": "2. Clicked Story or ⚡ Quick Play", "sessions": clicked_start, "note": f"⚡ Quick Play used by {quickplay_sessions} sessions"},
            {"stage": "3. Reached Hospital Ward / Lobby", "sessions": reached_ward, "note": f"Bike commute seen: {commute_seen} · skipped: {commute_skips}"},
            {"stage": "4. Opened Tumor Board", "sessions": opened_board, "note": "Clicked into case board"},
            {"stage": "5. Admitted ≥1 Patient (Workup)", "sessions": admitted_patient, "note": "Completed 4-step clinical briefing"},
            {"stage": "6. Entered a Lab or Therapy Minigame", "sessions": entered_minigame, "note": "Story bed/lab or ⚡ Quick Play"},
            {"stage": "7. Cleared ≥1 Lab / Therapy Minigame", "sessions": cleared_minigame, "note": f"{total_room_clears} total minigames cleared"},
            {"stage": "8. Completed Full Multi-Act Case", "sessions": completed_case, "note": f"{total_case_clears} full cases completed"},
        ]

        # Per-Minigame Plays / Clears / Losses / Assists
        mg_rows = conn.execute(
            """
            SELECT
                e.room,
                SUM(CASE WHEN e.event = 'room_enter' AND e.detail != 'quickplay' THEN 1 ELSE 0 END) AS story_plays,
                SUM(CASE WHEN e.event = 'room_enter' AND e.detail = 'quickplay' THEN 1 ELSE 0 END) AS quick_plays,
                SUM(CASE WHEN e.event = 'room_clear' THEN 1 ELSE 0 END) AS clears,
                SUM(CASE WHEN e.event = 'room_lose' THEN 1 ELSE 0 END) AS losses,
                SUM(CASE WHEN e.event IN ('assist_used', 'retry_calmer') THEN 1 ELSE 0 END) AS assists
            FROM events e
            JOIN sessions s ON s.session_id = e.session_id
            WHERE s.is_bot = 0
              AND e.room != ''
              AND e.event IN ('room_enter', 'room_clear', 'room_lose', 'assist_used', 'retry_calmer')
            GROUP BY e.room
            ORDER BY (story_plays + quick_plays + clears) DESC
            """
        ).fetchall()

        # Case funnel
        funnel_rows = conn.execute(
            """
            SELECT
                e.case_id,
                SUM(CASE WHEN e.event = 'case_start' THEN 1 ELSE 0 END) AS starts,
                SUM(CASE WHEN e.event = 'case_complete' THEN 1 ELSE 0 END) AS completes
            FROM events e
            JOIN sessions s ON s.session_id = e.session_id
            WHERE s.is_bot = 0 AND e.case_id != ''
            GROUP BY e.case_id
            """
        ).fetchall()

        assist_rows = conn.execute(
            """
            SELECT room, event, COUNT(*) AS n
            FROM events
            WHERE event IN ('assist_used', 'retry_calmer') AND room != ''
            GROUP BY room, event
            ORDER BY n DESC
            """
        ).fetchall()

        # Countries & Locales
        country_rows = conn.execute(
            "SELECT country, COUNT(*) AS n FROM sessions WHERE is_bot = 0 AND country != '' GROUP BY country ORDER BY n DESC LIMIT 10"
        ).fetchall()
        locale_rows = conn.execute(
            "SELECT locale, COUNT(*) AS n FROM sessions WHERE is_bot = 0 GROUP BY locale ORDER BY n DESC"
        ).fetchall()
        mode_rows = conn.execute(
            "SELECT difficulty, COUNT(*) AS n FROM sessions WHERE is_bot = 0 GROUP BY difficulty ORDER BY n DESC"
        ).fetchall()

        # Feedback aggregation & recent entries
        fb_total = conn.execute("SELECT COUNT(*) FROM feedback").fetchone()[0]
        fb_roles = conn.execute("SELECT role, COUNT(*) AS n FROM feedback WHERE role != '' GROUP BY role ORDER BY n DESC").fetchall()
        fb_clicked = conn.execute("SELECT clicked, COUNT(*) AS n FROM feedback WHERE clicked != '' GROUP BY clicked ORDER BY n DESC").fetchall()
        fb_ux = conn.execute("SELECT ux, COUNT(*) AS n FROM feedback WHERE ux != '' GROUP BY ux ORDER BY n DESC").fetchall()
        fb_recent = conn.execute(
            "SELECT id, ts, day, source, channel, role, clicked, ux, cases, mode, lang, version, comment FROM feedback ORDER BY id DESC LIMIT 40"
        ).fetchall()

        milestones = conn.execute("SELECT id, day, channel, label, url FROM milestones ORDER BY day ASC, id ASC").fetchall()
        conn.close()

    cf_cfg = load_cf_config()
    return {
        "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "kpis": {
            "total_sessions": total_sessions,
            "bots_filtered": bots_filtered,
            "today_sessions": today_sessions,
            "d7_sessions": d7_sessions,
            "d30_sessions": d30_sessions,
            "engaged_sessions": engaged_sessions,
            "quickplay_sessions": quickplay_sessions,
            "total_case_clears": total_case_clears,
            "total_room_clears": total_room_clears,
            "cf_uniques_all_time": cf_totals["u"],
            "cf_pageviews_all_time": cf_totals["pv"],
            "cf_last_sync": cf_totals["last_sync"] or "",
            "cf_configured": bool(cf_cfg["zone_id"] and cf_cfg["api_token"]),
            "cf_zone_masked": (cf_cfg["zone_id"][:6] + "…") if cf_cfg["zone_id"] else "",
            "feedback_total": fb_total,
        },
        "daily_sessions": [dict(r) for r in daily_rows],
        "cloudflare_daily": [dict(r) for r in cf_rows],
        "channels": [dict(r) for r in ch_rows],
        "journey_funnel": journey_funnel,
        "minigame_stats": [dict(r) for r in mg_rows],
        "case_funnel": [dict(r) for r in funnel_rows],
        "assists": [dict(r) for r in assist_rows],
        "countries": [dict(r) for r in country_rows],
        "locales": [dict(r) for r in locale_rows],
        "modes": [dict(r) for r in mode_rows],
        "feedback": {
            "total": fb_total,
            "roles": [dict(r) for r in fb_roles],
            "clicked": [dict(r) for r in fb_clicked],
            "ux": [dict(r) for r in fb_ux],
            "recent": [dict(r) for r in fb_recent],
        },
        "milestones": [dict(r) for r in milestones],
    }


def build_csv_export() -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["day", "cf_uniques", "cf_pageviews", "game_sessions_total", "linkedin", "hackernews", "itch.io", "github", "direct_other", "cases_completed", "feedback_count", "milestones"])
    with DB_LOCK:
        conn = get_conn()
        days = set()
        cf_map = {}
        for r in conn.execute("SELECT day, uniques, pageviews FROM cloudflare_daily"):
            days.add(r["day"])
            cf_map[r["day"]] = (r["uniques"], r["pageviews"])
        ch_map: dict[str, dict[str, int]] = {}
        clears_map: dict[str, int] = {}
        for r in conn.execute("SELECT day, channel, COUNT(*) AS n, SUM(cases_completed) AS cc FROM sessions GROUP BY day, channel"):
            d = r["day"]
            days.add(d)
            ch_map.setdefault(d, {})[r["channel"]] = r["n"]
            clears_map[d] = clears_map.get(d, 0) + int(r["cc"] or 0)
        fb_map = {r["day"]: r["n"] for r in conn.execute("SELECT day, COUNT(*) AS n FROM feedback GROUP BY day")}
        days.update(fb_map.keys())
        ms_map: dict[str, list[str]] = {}
        for r in conn.execute("SELECT day, channel, label FROM milestones"):
            days.add(r["day"])
            ms_map.setdefault(r["day"], []).append(f"[{r['channel']}] {r['label']}")
        conn.close()

    for d in sorted(days):
        cf_u, cf_pv = cf_map.get(d, (0, 0))
        chs = ch_map.get(d, {})
        tot = sum(chs.values())
        li = chs.get("linkedin", 0)
        hn = chs.get("hackernews", 0)
        itch = chs.get("itch.io", 0)
        gh = chs.get("github", 0)
        other = tot - (li + hn + itch + gh)
        writer.writerow([d, cf_u, cf_pv, tot, li, hn, itch, gh, other, clears_map.get(d, 0), fb_map.get(d, 0), " ; ".join(ms_map.get(d, []))])
    return buf.getvalue().encode("utf-8")


def main() -> None:
    init_db()
    threading.Thread(target=cf_background_loop, daemon=True).start()

    collector = ThreadingHTTPServer(("0.0.0.0", COLLECTOR_PORT), CollectorHandler)
    dashboard = ThreadingHTTPServer(("0.0.0.0", DASHBOARD_PORT), DashboardHandler)

    threading.Thread(target=collector.serve_forever, daemon=True).start()
    print(f"[onco-ward-stats] Public write-only collector listening on :{COLLECTOR_PORT}", flush=True)
    print(f"[onco-ward-stats] Internal LAN dashboard listening on :{DASHBOARD_PORT}", flush=True)
    dashboard.serve_forever()


if __name__ == "__main__":
    main()
