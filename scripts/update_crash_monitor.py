import csv
import hashlib
import io
import json
import math
import os
import tempfile
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_FILE = ROOT_DIR / "crash_monitor.json"
VOO_CACHE_FILE = ROOT_DIR / "data" / "voo_history.json"
BJ_TZ = timezone(timedelta(hours=8))

MODEL_VERSION = "v1.4-voo-aligned"
SCORING_口径 = "0-100崩盘脆弱度·VOO单标的·零权重剔除·Midrank分位·同口径历史隔离"

# API keys come from the environment only (GitHub Actions Secrets).
# Never hardcode keys here: this repository is public, and keys that
# were committed before must be rotated, not just deleted.
FRED_API_KEY = os.environ.get("FRED_API_KEY", "").strip()
FINNHUB_API_KEY = os.environ.get("FINNHUB_API_KEY", "").strip()

DEFAULT_WEIGHTS = {
    "buffett": 0.20,
    "cape": 0.18,
    "credit": 0.16,
    "curve": 0.14,
    "ma_dev": 0.16,
    "fg": 0.16,
}

FRED_URLS = {
    "hy_oas": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=BAMLH0A0HYM2",
    "t10y2y": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=T10Y2Y",
    "sp500": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=SP500",
    "gdp": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=GDP",
    "vix": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=VIXCLS",
}

CAPE_CSV_URL = "https://eco3min.fr/dataset/sp500-cape-ratio.csv"
VOO_STOOQ_URL = "https://stooq.com/q/d/l/?s=voo.us&i=d"
VOO_YAHOO_URL = "https://query1.finance.yahoo.com/v8/finance/chart/VOO?range=2y&interval=1d"


def http_get_text(url: str, timeout: int = 15, headers: dict | None = None) -> str:
    base_headers = {
        "User-Agent": (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        ),
        "Accept": "text/csv,application/json,text/plain,*/*",
    }
    if headers:
        base_headers.update(headers)
    req = urllib.request.Request(url, headers=base_headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="ignore")


FRED_CACHE_FILE = ROOT_DIR / "data" / "fred_cache.json"
_fred_cache: dict | None = None


def _load_fred_cache() -> dict:
    global _fred_cache
    if _fred_cache is None:
        try:
            data = json.loads(FRED_CACHE_FILE.read_text(encoding="utf-8"))
            _fred_cache = data if isinstance(data, dict) else {}
        except Exception:
            _fred_cache = {}
    return _fred_cache


def _save_fred_cache() -> None:
    try:
        FRED_CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        FRED_CACHE_FILE.write_text(
            json.dumps(_load_fred_cache(), ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
    except Exception as exc:
        print(f"[FRED CACHE SAVE WARN] {exc}")


def _parse_fred_csv(text: str) -> list[tuple[str, float]]:
    if text.lstrip().startswith("{") or "<html" in text[:200].lower():
        raise ValueError("Non-CSV response received from FRED")
    out: list[tuple[str, float]] = []
    for row in csv.reader(io.StringIO(text)):
        if len(row) >= 2:
            dt, val_s = row[0].strip(), row[1].strip()
            if val_s not in ("", ".", "NA", "None", "null", "N/D"):
                try:
                    val = float(val_s)
                    if not math.isnan(val) and not math.isinf(val):
                        out.append((dt, val))
                except ValueError:
                    continue
    return out


def fetch_fred_series(url: str) -> list[tuple[str, float]]:
    """FRED series with API-first, CSV fallback, and last-good cache.

    Why: fredgraph.csv frequently times out from datacenter IPs
    (15s timeout, every series). Previously the hardcoded API key
    rescued those runs; with the key removed from code, a missing
    FRED_API_KEY secret makes Buffett/credit/curve/VIX all go missing.
    So: use the official API first when a key is configured, fall back
    to a date-limited CSV, and finally to data/fred_cache.json (the
    last successful series) instead of publishing blank factors.
    """
    parsed = urllib.parse.urlparse(url)
    series_id = (urllib.parse.parse_qs(parsed.query).get("id") or [""])[0].strip()
    out: list[tuple[str, float]] = []

    # 1) Official API (fast, reliable) when a key is configured.
    if FRED_API_KEY and series_id:
        api_url = (
            "https://api.stlouisfed.org/fred/series/observations"
            f"?series_id={urllib.parse.quote(series_id)}"
            f"&api_key={urllib.parse.quote(FRED_API_KEY)}"
            "&file_type=json&sort_order=desc&limit=1500"
        )
        try:
            raw_json = json.loads(http_get_text(api_url, timeout=30))
            obs = raw_json.get("observations") or []
            for item in reversed(obs):
                dt = (item.get("date") or "").strip()
                val_s = str(item.get("value") or "").strip()
                if dt and val_s not in ("", ".", "NA", "None", "null"):
                    try:
                        val = float(val_s)
                        if not math.isnan(val) and not math.isinf(val):
                            out.append((dt, val))
                    except ValueError:
                        continue
            if out:
                print(f"[FRED API OK] {series_id} -> {len(out)} rows, latest {out[-1][0]}")
        except Exception as exc:
            print(f"[FRED API WARN] {series_id} -> {exc}")

    # 2) Public CSV, date-limited so the payload stays small.
    if not out:
        csv_url = url + "&cosd=2022-01-01"
        for attempt in range(2):
            try:
                out = _parse_fred_csv(http_get_text(csv_url, timeout=45))
                if out:
                    print(f"[FRED CSV OK] {series_id} -> {len(out)} rows, latest {out[-1][0]}")
                    break
            except Exception as exc:
                print(f"[FRED CSV WARN] {series_id} attempt {attempt + 1} -> {exc}")
                if attempt == 0:
                    time.sleep(3)

    # 3) Cache: save on success, reuse last good series on failure.
    cache = _load_fred_cache()
    if out and series_id:
        cache[series_id] = {
            "updatedAt": datetime.now(timezone.utc).astimezone(BJ_TZ).strftime("%Y-%m-%d %H:%M 北京时间"),
            "observations": [[dt, val] for dt, val in out[-1500:]],
        }
        _save_fred_cache()
        return out

    cached = (cache.get(series_id) or {}).get("observations") or []
    cached_out = [(str(dt), float(val)) for dt, val in cached if dt and val is not None]
    if cached_out:
        print(
            f"::warning::FRED {series_id} 本次拉取失败，使用缓存 "
            f"{len(cached_out)} 条，最新 {cached_out[-1][0]}"
            + ("" if FRED_API_KEY else "。未配置 FRED_API_KEY secret，这是最可能的原因。")
        )
        return cached_out

    if not FRED_API_KEY:
        print(
            f"::warning::FRED {series_id} 缺失且无缓存：未配置 FRED_API_KEY secret，"
            "公开 CSV 又超时。请在仓库 Settings -> Secrets and variables -> Actions "
            "添加 FRED_API_KEY 后重跑。"
        )
    return out


def fetch_latest_cape_csv() -> tuple[float | None, str | None]:
    """尝试从公开 CAPE CSV 拉取最新 cape_ratio；失败返回 (None, None)"""
    try:
        text = http_get_text(CAPE_CSV_URL, timeout=12)
        if not text.strip() or "<html" in text[:200].lower():
            return None, None
        reader = csv.DictReader(io.StringIO(text))
        latest_dt = None
        latest_val = None
        for row in reader:
            norm_row = {(k or "").strip().lower(): (v or "").strip() for k, v in row.items()}
            dt = norm_row.get("date") or ""
            val_s = norm_row.get("cape_ratio") or norm_row.get("cape") or ""
            if not val_s or val_s.lower() in ("na", "nan", "null", "none", ""):
                continue
            try:
                val = float(val_s)
                if math.isnan(val) or math.isinf(val) or val <= 0:
                    continue
                if latest_dt is None or dt >= latest_dt:
                    latest_dt = dt
                    latest_val = round(val, 1)
            except ValueError:
                continue
        if latest_val is not None:
            print(f"[CAPE CSV OK] {latest_dt} -> {latest_val}")
            return latest_val, latest_dt or None
    except Exception as exc:
        print(f"[CAPE CSV WARN] {exc}")
    return None, None


def midrank_percentile(series_vals: list[float], target: float | None) -> tuple[float | None, int]:
    """并列中位秩（Midrank）历史分位数：((count(<x) + 0.5 * count(==x)) / N) * 100"""
    n = len(series_vals)
    if target is None or math.isnan(target) or n == 0:
        return None, n
    strictly_less = sum(1 for v in series_vals if v < target)
    equal_cnt = sum(1 for v in series_vals if v == target)
    pct = ((strictly_less + 0.5 * equal_cnt) / n) * 100.0
    return round(pct, 1), n


def load_voo_cache() -> list[dict]:
    if not VOO_CACHE_FILE.exists():
        return []
    try:
        data = json.loads(VOO_CACHE_FILE.read_text(encoding="utf-8"))
        bars = data.get("bars") if isinstance(data, dict) else data
        if not isinstance(bars, list):
            return []
        clean = []
        for b in bars:
            if isinstance(b, dict) and b.get("date") and isinstance(b.get("close"), (int, float)) and b["close"] > 0:
                clean.append({
                    "date": str(b["date"])[:10],
                    "close": float(b["close"]),
                    "volume": float(b["volume"]) if isinstance(b.get("volume"), (int, float)) and b["volume"] >= 0 else None,
                })
        clean.sort(key=lambda x: x["date"])
        return clean[-450:]
    except Exception as exc:
        print(f"[VOO CACHE WARN] {exc}")
        return []


def save_voo_cache(bars: list[dict]) -> None:
    try:
        VOO_CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        clean_bars = [
            {
                "date": b["date"],
                "close": round(float(b["close"]), 2),
                "volume": int(round(b["volume"])) if b.get("volume") is not None else None,
            }
            for b in bars[-450:]
        ]
        payload = {
            "symbol": "VOO",
            "updatedAt": datetime.now(timezone.utc).astimezone(BJ_TZ).strftime("%Y-%m-%d %H:%M 北京时间"),
            "bars": clean_bars,
        }
        fd, tmp_path = tempfile.mkstemp(prefix=".voo_cache_", suffix=".tmp", dir=str(VOO_CACHE_FILE.parent))
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
            f.write("\n")
        os.replace(tmp_path, VOO_CACHE_FILE)
    except Exception as exc:
        print(f"[VOO CACHE SAVE WARN] {exc}")


def merge_voo_bars(cached_bars: list[dict], fresh_bars: list[dict]) -> list[dict]:
    by_date: dict[str, dict] = {}
    for b in cached_bars:
        by_date[b["date"]] = b
    for b in fresh_bars:
        by_date[b["date"]] = b
    merged = [by_date[k] for k in sorted(by_date.keys())]
    return merged[-450:]


def _bars_to_voo_payload(bars: list[dict], source_label: str, has_fresh: bool) -> dict:
    last_b = bars[-1]
    prev_b = bars[-2] if len(bars) >= 2 else None
    chg_pct = (
        round(((last_b["close"] - prev_b["close"]) / prev_b["close"]) * 100.0, 2)
        if (prev_b and prev_b["close"] > 0)
        else None
    )

    ma50 = round(sum(b["close"] for b in bars[-50:]) / 50.0, 2) if len(bars) >= 50 else None
    has_200 = len(bars) >= 200
    ma200 = round(sum(b["close"] for b in bars[-200:]) / 200.0, 2) if has_200 else None
    dev200 = (
        round(((last_b["close"] - ma200) / ma200) * 100.0, 2)
        if (has_200 and ma200 and ma200 > 0)
        else None
    )

    vols_20 = [b["volume"] for b in bars[-20:] if b["volume"] is not None and b["volume"] > 0]
    # Require a full 20 sessions; averaging 2 bars and calling it a
    # 20-day average produced a misleading ratio when history was short.
    avg_vol20 = (sum(vols_20) / len(vols_20)) if len(vols_20) >= 20 else None
    vol_ratio = (
        round(last_b["volume"] / avg_vol20, 2)
        if (last_b["volume"] is not None and avg_vol20 and avg_vol20 > 0)
        else None
    )

    series_15d = [
        {
            "date": b["date"][5:],
            "close": round(b["close"], 2),
            "volume": int(b["volume"]) if b["volume"] is not None else None,
        }
        for b in bars[-15:]
    ]

    return {
        "symbol": "VOO",
        "source": source_label,
        "hasFreshData": has_fresh,
        "asOfDate": last_b["date"],
        "barCount": len(bars),
        "has200Dma": has_200,
        "close": round(last_b["close"], 2),
        "changePct": chg_pct,
        "ma50": ma50,
        "ma200": ma200,
        "dev200Pct": dev200,
        "volume": int(last_b["volume"]) if last_b["volume"] is not None else None,
        "vol20Avg": int(round(avg_vol20)) if avg_vol20 else None,
        "volRatio": vol_ratio,
        "series15d": series_15d,
        # True when the latest bar has no volume: it is a provisional
        # close from the Finnhub /quote top-up, not an official daily bar.
        "provisional": last_b["volume"] is None,
    }


def _clean_bars(raw_bars: list[dict]) -> list[dict]:
    by_date: dict[str, dict] = {}
    for b in raw_bars:
        dt = str(b.get("date") or "").strip()[:10]
        if len(dt) != 10:
            continue
        try:
            c_val = float(str(b.get("close")).replace(",", "").replace("$", ""))
        except (TypeError, ValueError):
            continue
        if c_val <= 0 or math.isnan(c_val) or math.isinf(c_val):
            continue
        v_val = None
        if b.get("volume") is not None:
            try:
                v_p = float(str(b.get("volume")).replace(",", ""))
                if v_p >= 0 and not math.isnan(v_p) and not math.isinf(v_p):
                    v_val = v_p
            except (TypeError, ValueError):
                v_val = None
        by_date[dt] = {"date": dt, "close": c_val, "volume": v_val}
    return [by_date[k] for k in sorted(by_date.keys())][-450:]


def _fetch_voo_nasdaq() -> list[dict]:
    """Nasdaq official historical API: no key, includes volume."""
    from_date = (datetime.now(timezone.utc) - timedelta(days=800)).strftime("%Y-%m-%d")
    url = (
        "https://api.nasdaq.com/api/quote/VOO/historical"
        f"?assetclass=etf&fromdate={from_date}&limit=9999"
    )
    raw = json.loads(
        http_get_text(
            url,
            timeout=25,
            headers={"Origin": "https://www.nasdaq.com", "Referer": "https://www.nasdaq.com/"},
        )
    )
    rows = (((raw or {}).get("data") or {}).get("tradesTable") or {}).get("rows") or []
    bars = []
    for r in rows:
        try:
            dt = datetime.strptime(str(r.get("date", "")).strip(), "%m/%d/%Y").strftime("%Y-%m-%d")
        except ValueError:
            continue
        bars.append({"date": dt, "close": r.get("close"), "volume": r.get("volume")})
    return _clean_bars(bars)


def _fetch_voo_yahoo() -> list[dict]:
    last_exc = None
    for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
        try:
            raw = json.loads(
                http_get_text(f"https://{host}/v8/finance/chart/VOO?range=2y&interval=1d", timeout=25)
            )
            res = (((raw or {}).get("chart") or {}).get("result") or [None])[0]
            if not res:
                continue
            ts_list = res.get("timestamp") or []
            quote = (((res.get("indicators") or {}).get("quote") or [None])[0]) or {}
            closes = quote.get("close") or []
            vols = quote.get("volume") or []
            bars = []
            for idx, ts in enumerate(ts_list):
                if idx >= len(closes) or closes[idx] is None:
                    continue
                bars.append(
                    {
                        "date": datetime.fromtimestamp(int(ts), tz=timezone.utc).strftime("%Y-%m-%d"),
                        "close": closes[idx],
                        "volume": vols[idx] if idx < len(vols) else None,
                    }
                )
            clean = _clean_bars(bars)
            if clean:
                return clean
        except Exception as exc:  # Yahoo often 429s datacenter IPs
            last_exc = exc
            print(f"[VOO YAHOO WARN] {host}: {exc}")
    if last_exc is not None:
        raise last_exc
    return []


def _fetch_voo_stooq() -> list[dict]:
    text = http_get_text(VOO_STOOQ_URL, timeout=40)
    rows = list(csv.DictReader(io.StringIO(text)))
    return _clean_bars(
        [
            {
                "date": (r.get("Date") or "").strip(),
                "close": (r.get("Close") or "").strip(),
                "volume": (r.get("Volume") or "").strip(),
            }
            for r in rows
        ]
    )


def _fetch_voo_finnhub_quote_bar() -> list[dict]:
    """Latest bar only, via Finnhub /quote.

    /stock/candle returns HTTP 403 on the free plan, so it must not be
    the history source. /quote works, but has no volume, so the merged
    bar keeps volume=None and the volume ratio stays missing that day
    instead of being fabricated.
    """
    if not FINNHUB_API_KEY:
        return []
    url = "https://finnhub.io/api/v1/quote?symbol=VOO&token=" + urllib.parse.quote(FINNHUB_API_KEY)
    raw = json.loads(http_get_text(url, timeout=20))
    close = raw.get("c") if isinstance(raw, dict) else None
    ts = raw.get("t") if isinstance(raw, dict) else None
    if not close or not ts:
        keys = sorted(raw.keys()) if isinstance(raw, dict) else type(raw).__name__
        print(f"[VOO FINNHUB WARN] unexpected quote response: {keys}")
        return []
    dt = datetime.fromtimestamp(int(ts), tz=timezone.utc).strftime("%Y-%m-%d")
    return _clean_bars([{"date": dt, "close": close, "volume": None}])


def fetch_voo_daily() -> dict:
    """Nasdaq -> Yahoo -> Stooq history, Finnhub quote as last-bar fallback.

    Fresh bars are merged into data/voo_history.json. If every source
    fails but the cache already has >= 200 bars, the panel still shows
    MA/deviation from cache (hasFreshData=False, staleDays set) rather
    than going blank.

    v3: after the history loop, the Finnhub /quote is always tried as a
    top-up when FINNHUB_API_KEY is set. If the quote date is newer than
    the last history bar, it is merged as a provisional close (volume
    None, payload "provisional": true, source "Finnhub VOO quote
    （暂定收盘）"). The next official Nasdaq bar for the same date
    overwrites it by date via merge_voo_bars.
    """
    empty_voo = {
        "symbol": "VOO",
        "source": "VOO 数据缺失",
        "hasFreshData": False,
        "asOfDate": None,
        "barCount": 0,
        "has200Dma": False,
        "close": None,
        "changePct": None,
        "ma50": None,
        "ma200": None,
        "dev200Pct": None,
        "volume": None,
        "vol20Avg": None,
        "volRatio": None,
        "series15d": [],
        "provisional": False,
        "staleDays": None,
    }

    cached_bars = load_voo_cache()
    fresh_bars: list[dict] = []
    source_label = "VOO 缓存"

    for label, fetcher in (
        ("Nasdaq VOO", _fetch_voo_nasdaq),
        ("Yahoo VOO", _fetch_voo_yahoo),
        ("Stooq VOO", _fetch_voo_stooq),
        ("Finnhub VOO quote", _fetch_voo_finnhub_quote_bar),
    ):
        if fresh_bars:
            break
        try:
            bars = fetcher()
            # A single quote bar is only useful merged into a real cache.
            if bars and (len(bars) >= 50 or len(cached_bars) >= 200):
                fresh_bars = bars
                source_label = label
                print(f"[VOO OK] {label}: {len(fresh_bars)} bars")
            elif bars:
                print(f"[VOO WARN] {label}: only {len(bars)} bars and cache too short, skipping")
        except Exception as exc:
            print(f"[VOO WARN] {label}: {exc}")

    # v3: provisional close top-up. Nasdaq/Yahoo/Stooq publish the
    # official daily bar hours after the close, so a history fetch can
    # succeed yet still end on the previous trading day. Always try the
    # Finnhub /quote afterwards when a key is configured; it returns
    # the latest close (no volume) even before the official bar lands.
    base_bars = merge_voo_bars(cached_bars, fresh_bars)
    if FINNHUB_API_KEY and source_label != "Finnhub VOO quote":
        try:
            quote_bars = _fetch_voo_finnhub_quote_bar()
        except Exception as exc:
            print(f"[VOO WARN] Finnhub VOO quote top-up: {exc}")
            quote_bars = []
        if quote_bars and base_bars and quote_bars[-1]["date"] > base_bars[-1]["date"]:
            fresh_bars = quote_bars
            source_label = "Finnhub VOO quote\uff08\u6682\u5b9a\u6536\u76d8\uff09"
            print(
                f"[VOO OK] Finnhub VOO quote top-up: {quote_bars[-1]['date']} "
                f"close {quote_bars[-1]['close']} (provisional, no volume)"
            )

    has_fresh = bool(fresh_bars)
    merged_bars = merge_voo_bars(base_bars, fresh_bars) if source_label.startswith("Finnhub VOO quote") and fresh_bars else base_bars
    if has_fresh:
        save_voo_cache(merged_bars)
    elif cached_bars:
        source_label = "VOO 缓存兜底"
        print(f"::warning::VOO 本次无新数据，使用缓存 {len(cached_bars)} 根，最新 {cached_bars[-1]['date']}")

    if not merged_bars:
        return empty_voo

    payload = _bars_to_voo_payload(merged_bars, source_label, has_fresh)
    try:
        latest = datetime.strptime(payload["asOfDate"], "%Y-%m-%d").replace(tzinfo=timezone.utc)
        payload["staleDays"] = max(0, (datetime.now(timezone.utc) - latest).days)
    except Exception:
        payload["staleDays"] = None
    return payload


def resolve_weights(raw_weights: dict | None) -> tuple[dict[str, float], bool]:
    """解析权重：若全部为 0 或非法，则回退默认权重"""
    candidate = dict(DEFAULT_WEIGHTS)
    if isinstance(raw_weights, dict):
        for k in DEFAULT_WEIGHTS:
            if k in raw_weights and isinstance(raw_weights[k], (int, float)) and raw_weights[k] >= 0:
                candidate[k] = float(raw_weights[k])
    total = sum(candidate.values())
    if total <= 0:
        return dict(DEFAULT_WEIGHTS), True
    return {k: round(v / total, 4) for k, v in candidate.items()}, False


def clamp_0_100(x: float | None) -> int | None:
    if x is None or math.isnan(x) or math.isinf(x):
        return None
    return max(0, min(100, int(round(x))))


def score_buffett(ratio: float | None) -> int | None:
    if ratio is None:
        return None
    return clamp_0_100((ratio - 85.0) / 1.30)


def score_cape(cape: float | None) -> int | None:
    if cape is None:
        return None
    return clamp_0_100((cape - 12.0) * 3.15)


def score_credit(hy_oas: float | None, midrank_pct: float | None) -> int | None:
    if hy_oas is None and midrank_pct is None:
        return None
    oas_score = None
    if hy_oas is not None:
        if hy_oas < 2.6:
            oas_score = 58.0 + (2.6 - hy_oas) * 15.0
        else:
            oas_score = 35.0 + (hy_oas - 2.6) * 22.0
    if oas_score is not None and midrank_pct is not None:
        return clamp_0_100(oas_score * 0.5 + midrank_pct * 0.5)
    return clamp_0_100(oas_score if oas_score is not None else midrank_pct)


def score_curve(t10y2y: float | None) -> int | None:
    if t10y2y is None:
        return None
    if t10y2y < 0:
        return clamp_0_100(74.0 + abs(t10y2y) * 24.0)
    if t10y2y < 0.50:
        return clamp_0_100(70.0 - t10y2y * 26.0)
    return clamp_0_100(max(22.0, 56.0 - (t10y2y - 0.50) * 22.0))


def score_ma_dev(dev_pct: float | None, has_200_dma: bool) -> int | None:
    if not has_200_dma or dev_pct is None:
        return None
    if dev_pct >= 0:
        return clamp_0_100(38.0 + dev_pct * 2.4)
    return clamp_0_100(38.0 + abs(dev_pct) * 2.2)


def score_fg(vix: float | None) -> int | None:
    if vix is None:
        return None
    if vix < 13.5:
        return clamp_0_100(68.0 + (13.5 - vix) * 3.0)
    if vix <= 22.0:
        return clamp_0_100(35.0 + (vix - 13.5) * 2.5)
    return clamp_0_100(56.0 + (vix - 22.0) * 2.5)


def evaluate_model(
    factor_scores: dict[str, int | None],
    norm_weights: dict[str, float],
    overrides: dict,
) -> dict:
    """零权重因子不参与打分/警报/托底；输出线性分、非线性调整差值、有效权重覆盖率与解释"""
    active_keys = [
        k for k in DEFAULT_WEIGHTS
        if norm_weights.get(k, 0.0) > 0 and factor_scores.get(k) is not None
    ]

    if not active_keys:
        return {
            "linearScore": None,
            "finalScore": None,
            "nonlinearAdj": 0,
            "weightCoverage": 0.0,
            "effWeights": {k: 0.0 for k in DEFAULT_WEIGHTS},
            "contributions": {k: None for k in DEFAULT_WEIGHTS},
            "alerts": [],
            "adjustmentsDetail": [],
        }

    configured_active_weight = sum(
        norm_weights[k] for k in DEFAULT_WEIGHTS if norm_weights.get(k, 0.0) > 0
    )
    covered_weight = sum(norm_weights[k] for k in active_keys)
    weight_coverage = round(
        (covered_weight / configured_active_weight) * 100.0 if configured_active_weight > 0 else 0.0,
        1,
    )

    eff_weights = {k: (norm_weights[k] / covered_weight) for k in active_keys}
    contributions: dict[str, float | None] = {}
    for k in DEFAULT_WEIGHTS:
        if norm_weights.get(k, 0.0) <= 0:
            contributions[k] = 0.0
        elif k in eff_weights and factor_scores.get(k) is not None:
            contributions[k] = round(factor_scores[k] * eff_weights[k], 1)
        else:
            contributions[k] = None

    linear_score = int(round(sum(factor_scores[k] * eff_weights[k] for k in active_keys)))

    alerts: list[str] = []
    high_factors = [k for k in active_keys if (factor_scores[k] or 0) >= 70]
    if len(high_factors) >= 3:
        alerts.append(f"多因子共振：{len(high_factors)} 个有效因子风险分 ≥ 70")
    if "buffett" in active_keys and "cape" in active_keys:
        if (factor_scores["buffett"] or 0) >= 80 and (factor_scores["cape"] or 0) >= 75:
            alerts.append("估值双高共振：巴菲特指标与席勒 CAPE 同处高位")
    if "curve" in active_keys and "ma_dev" in active_keys:
        if (factor_scores["curve"] or 0) >= 65 and (factor_scores["ma_dev"] or 0) >= 65:
            alerts.append("美债曲线与 VOO 均线乖离共振")

    adjusted = float(linear_score)
    adjustments_detail: list[str] = []

    floor_target = 0
    if "buffett" in active_keys and "cape" in active_keys:
        if (factor_scores["buffett"] or 0) >= 88 and (factor_scores["cape"] or 0) >= 80:
            floor_target = max(floor_target, 72)
            adjustments_detail.append("极端估值红线托底（≥72）")
    if "credit" in active_keys and "fg" in active_keys:
        if (factor_scores["credit"] or 0) >= 85 and (factor_scores["fg"] or 0) >= 80:
            floor_target = max(floor_target, 78)
            adjustments_detail.append("信用与恐慌共振红线托底（≥78）")
    if isinstance(overrides.get("minScoreFloor"), (int, float)):
        f_val = max(0, min(100, int(overrides["minScoreFloor"])))
        if f_val > floor_target:
            floor_target = f_val
            adjustments_detail.append(f"手动红线托底（≥{f_val}）")

    if floor_target > adjusted:
        adjusted = float(floor_target)

    cap_target = 100
    if isinstance(overrides.get("maxScoreCap"), (int, float)):
        c_val = max(0, min(100, int(overrides["maxScoreCap"])))
        cap_target = min(cap_target, c_val)
        if adjusted > cap_target:
            adjusted = float(cap_target)
            adjustments_detail.append(f"手动上限封顶（≤{c_val}）")

    final_score = max(0, min(100, int(round(adjusted))))
    nonlinear_adj = final_score - linear_score

    return {
        "linearScore": linear_score,
        "finalScore": final_score,
        "nonlinearAdj": nonlinear_adj,
        "weightCoverage": weight_coverage,
        "effWeights": {k: round(eff_weights.get(k, 0.0), 4) for k in DEFAULT_WEIGHTS},
        "contributions": contributions,
        "alerts": alerts,
        "adjustmentsDetail": adjustments_detail,
    }


def build_scenarios(norm_weights: dict[str, float]) -> list[dict]:
    cases = [
        {
            "name": "2000 互联网泡沫顶点（参考情景）",
            "desc": "长周期估值与 CAPE 极高，信用利差温和，波动率逐步抬升",
            "scores": {"buffett": 96, "cape": 98, "credit": 52, "curve": 68, "ma_dev": 88, "fg": 64},
        },
        {
            "name": "2008 金融危机急剧恶化（参考情景）",
            "desc": "估值回落但信用利差飙升、美债曲线剧烈变化与波动率跃升",
            "scores": {"buffett": 58, "cape": 55, "credit": 96, "curve": 82, "ma_dev": 76, "fg": 95},
        },
        {
            "name": "2022 紧缩周期估值压缩（参考情景）",
            "desc": "利率与曲线结构压制估值与 VOO 均线结构",
            "scores": {"buffett": 74, "cape": 72, "credit": 66, "curve": 86, "ma_dev": 74, "fg": 72},
        },
    ]
    out = []
    for c in cases:
        ev = evaluate_model(c["scores"], norm_weights, {})
        out.append({
            "name": c["name"],
            "desc": c["desc"],
            "projectedScore": ev["finalScore"],
        })
    return out


def profile_fingerprint(norm_weights: dict[str, float], overrides: dict) -> str:
    payload = json.dumps({"w": norm_weights, "o": overrides}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:10]


def atomic_write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(prefix=".crash_monitor_", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.write("\n")
        os.replace(tmp_path, path)
    except Exception:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass
        raise


def load_existing() -> dict:
    if OUT_FILE.exists():
        try:
            return json.loads(OUT_FILE.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {}


def main() -> None:
    prev = load_existing()
    prev_raw = prev.get("raw", {}) if isinstance(prev.get("raw"), dict) else {}
    overrides = prev.get("overrides", {}) if isinstance(prev.get("overrides"), dict) else {}
    weights_input = prev.get("weightsOverride") if isinstance(prev.get("weightsOverride"), dict) else None

    norm_weights, fallback_from_all_zero = resolve_weights(weights_input)
    p_hash = profile_fingerprint(norm_weights, overrides)

    hy_series = fetch_fred_series(FRED_URLS["hy_oas"])
    curve_series = fetch_fred_series(FRED_URLS["t10y2y"])
    sp500_series = fetch_fred_series(FRED_URLS["sp500"])
    gdp_series = fetch_fred_series(FRED_URLS["gdp"])
    vix_series = fetch_fred_series(FRED_URLS["vix"])
    cape_csv_val, cape_csv_date = fetch_latest_cape_csv()
    voo = fetch_voo_daily()

    hy_latest = hy_series[-1][1] if hy_series else None
    hy_date = hy_series[-1][0] if hy_series else None
    hy_hist_vals = [x[1] for x in hy_series[-1260:]] if hy_series else []

    t10y2y_latest = curve_series[-1][1] if curve_series else None
    t10y2y_date = curve_series[-1][0] if curve_series else None

    vix_latest = vix_series[-1][1] if vix_series else None
    vix_date = vix_series[-1][0] if vix_series else None

    sp500_latest = sp500_series[-1][1] if sp500_series else None
    gdp_latest = gdp_series[-1][1] if gdp_series else None
    gdp_date = gdp_series[-1][0] if gdp_series else None

    # 1. 巴菲特指标
    if isinstance(overrides.get("buffettRatio"), (int, float)):
        buffett_val = round(float(overrides["buffettRatio"]), 1)
        buffett_state = "手动覆盖"
    elif sp500_latest is not None and gdp_latest is not None and gdp_latest > 0:
        r = (sp500_latest / 5500.0) * (29000.0 / gdp_latest) * 200.0
        if voo.get("changePct") is not None:
            r += voo["changePct"] * 0.20
        buffett_val = round(r, 1)
        buffett_state = f"SP500/GDP({gdp_date})"
    else:
        buffett_val = None
        buffett_state = "缺失"

    # 2. 席勒市盈率 CAPE
    if isinstance(overrides.get("shillerCape"), (int, float)):
        cape_val = round(float(overrides["shillerCape"]), 1)
        cape_state = "手动覆盖"
    elif cape_csv_val is not None:
        cape_val = cape_csv_val
        cape_state = f"CSV({cape_csv_date})" if cape_csv_date else "CSV自动"
    elif isinstance(prev_raw.get("shillerCape"), (int, float)):
        cape_val = round(float(prev_raw["shillerCape"]), 1)
        cape_state = "参考/已存"
    else:
        cape_val = None
        cape_state = "缺失"

    # 3. 信用利差 + Midrank 分位数
    if isinstance(overrides.get("hyOas"), (int, float)):
        hy_val = round(float(overrides["hyOas"]), 2)
        credit_state = "手动覆盖"
    elif hy_latest is not None:
        hy_val = round(hy_latest, 2)
        credit_state = f"最新({hy_date})"
    else:
        hy_val = None
        credit_state = "缺失"

    credit_midrank, credit_sample_n = midrank_percentile(hy_hist_vals, hy_val)

    # 4. 美债利差 (10Y-2Y)
    if isinstance(overrides.get("t10y2y"), (int, float)):
        curve_val = round(float(overrides["t10y2y"]), 2)
        curve_state = "手动覆盖"
    elif t10y2y_latest is not None:
        curve_val = round(t10y2y_latest, 2)
        curve_state = f"最新({t10y2y_date})"
    else:
        curve_val = None
        curve_state = "缺失"

    # 5. VOO 均线乖离
    if isinstance(overrides.get("vooDev200Pct"), (int, float)):
        ma_dev_val = round(float(overrides["vooDev200Pct"]), 2)
        ma_dev_state = "手动覆盖"
        ma_dev_score = score_ma_dev(ma_dev_val, True)
    elif voo.get("has200Dma") and voo.get("dev200Pct") is not None:
        ma_dev_val = round(float(voo["dev200Pct"]), 2)
        ma_dev_state = f"最新({voo['asOfDate']})"
        ma_dev_score = score_ma_dev(ma_dev_val, True)
    else:
        ma_dev_val = None
        ma_dev_state = "缺失(不足200日线)" if voo.get("barCount", 0) > 0 else "缺失"
        ma_dev_score = None

    # 6. 恐慌贪婪
    if isinstance(overrides.get("vix"), (int, float)):
        vix_val = round(float(overrides["vix"]), 2)
        fg_state = "手动覆盖"
    elif vix_latest is not None:
        vix_val = round(vix_latest, 2)
        fg_state = f"最新({vix_date})"
    else:
        vix_val = None
        fg_state = "缺失"

    factor_scores = {
        "buffett": score_buffett(buffett_val),
        "cape": score_cape(cape_val),
        "credit": score_credit(hy_val, credit_midrank),
        "curve": score_curve(curve_val),
        "ma_dev": ma_dev_score,
        "fg": score_fg(vix_val),
    }

    eval_res = evaluate_model(factor_scores, norm_weights, overrides)
    final_score = eval_res["finalScore"]

    if final_score is None:
        level, color, badge_class = "数据缺失", "#94a3b8", "text-slate-300 bg-slate-500/15 border-slate-500/30"
    elif final_score < 35:
        level, color, badge_class = "低脆弱度", "#10b981", "text-emerald-400 bg-emerald-500/15 border-emerald-500/30"
    elif final_score < 55:
        level, color, badge_class = "常态波动", "#38bdf8", "text-sky-400 bg-sky-500/15 border-sky-500/30"
    elif final_score < 75:
        level, color, badge_class = "警戒积聚", "#f59e0b", "text-amber-400 bg-amber-500/15 border-amber-500/30"
    else:
        level, color, badge_class = "高脆弱度", "#ef4444", "text-rose-400 bg-rose-500/15 border-rose-500/30"

    now_bj = datetime.now(timezone.utc).astimezone(BJ_TZ)
    updated_at = now_bj.strftime("%Y-%m-%d %H:%M 北京时间")
    latest_macro_date = max(
        [d for d in (hy_date, t10y2y_date, vix_date) if d],
        default=now_bj.strftime("%Y-%m-%d"),
    )
    # 仅在抓到新数据或缓存日期较近时采用 VOO 日期，避免旧缓存日期带偏整张面板
    voo_dt = voo.get("asOfDate")
    if voo_dt and (voo.get("hasFreshData") or voo_dt >= "2026-01-01"):
        market_date = voo_dt
    else:
        market_date = latest_macro_date

    history = prev.get("history", []) if isinstance(prev.get("history"), list) else []
    new_rec = {
        "marketDate": market_date,
        "recordedAt": now_bj.strftime("%m/%d %H:%M"),
        "modelVersion": MODEL_VERSION,
        "profileKey": p_hash,
        "口径": SCORING_口径,
        "weights": norm_weights,
        "score": final_score,
        "linearScore": eval_res["linearScore"],
        "nonlinearAdj": eval_res["nonlinearAdj"],
    }
    replaced = False
    for idx in range(len(history) - 1, -1, -1):
        h = history[idx]
        if (
            h.get("marketDate") == market_date
            and h.get("modelVersion") == MODEL_VERSION
            and h.get("profileKey") == p_hash
        ):
            history[idx] = new_rec
            replaced = True
            break
    if not replaced:
        history.append(new_rec)
    history.sort(key=lambda x: str(x.get("marketDate") or ""))
    history = history[-60:]

    factors_list = [
        {
            "id": "buffett",
            "title": "巴菲特指标",
            "subTitle": "SP500 / GDP 映射估值",
            "value": f"{buffett_val:.1f}%" if buffett_val is not None else "缺失",
            "score": factor_scores["buffett"],
            "weight": norm_weights["buffett"],
            "effectiveWeight": eval_res["effWeights"]["buffett"],
            "contribution": eval_res["contributions"]["buffett"],
            "dataState": buffett_state,
            "zeroWeightExcluded": norm_weights["buffett"] <= 0,
            "note": "FRED SP500 / GDP",
            "tvSymbol": "FOREXCOM:SPXUSD",
        },
        {
            "id": "cape",
            "title": "席勒市盈率",
            "subTitle": "10年周期调整市盈率 (CAPE)",
            "value": f"{cape_val:.1f}x" if cape_val is not None else "缺失",
            "score": factor_scores["cape"],
            "weight": norm_weights["cape"],
            "effectiveWeight": eval_res["effWeights"]["cape"],
            "contribution": eval_res["contributions"]["cape"],
            "dataState": cape_state,
            "zeroWeightExcluded": norm_weights["cape"] <= 0,
            "note": "历史中位数 ~16x",
            "tvSymbol": "NASDAQ:NDX",
        },
        {
            "id": "credit",
            "title": "信用利差",
            "subTitle": "高收益债 OAS · Midrank 分位",
            "value": f"{hy_val:.2f}%" if hy_val is not None else "缺失",
            "score": factor_scores["credit"],
            "weight": norm_weights["credit"],
            "effectiveWeight": eval_res["effWeights"]["credit"],
            "contribution": eval_res["contributions"]["credit"],
            "dataState": credit_state,
            "zeroWeightExcluded": norm_weights["credit"] <= 0,
            "note": (
                f"Midrank {credit_midrank:.1f}% (N={credit_sample_n})"
                if credit_midrank is not None
                else f"样本 N={credit_sample_n}"
            ),
            "tvSymbol": "AMEX:HYG",
        },
        {
            "id": "curve",
            "title": "美债利差",
            "subTitle": "10Y–2Y 期限利差",
            "value": f"{curve_val:+.2f}%" if curve_val is not None else "缺失",
            "score": factor_scores["curve"],
            "weight": norm_weights["curve"],
            "effectiveWeight": eval_res["effWeights"]["curve"],
            "contribution": eval_res["contributions"]["curve"],
            "dataState": curve_state,
            "zeroWeightExcluded": norm_weights["curve"] <= 0,
            "note": "FRED T10Y2Y",
            "tvSymbol": "TVC:US10Y-TVC:US02Y",
        },
        {
            "id": "ma_dev",
            "title": "均线乖离",
            "subTitle": "VOO 相对 200 日均线偏离",
            "value": f"{ma_dev_val:+.2f}%" if ma_dev_val is not None else "缺失",
            "score": factor_scores["ma_dev"],
            "weight": norm_weights["ma_dev"],
            "effectiveWeight": eval_res["effWeights"]["ma_dev"],
            "contribution": eval_res["contributions"]["ma_dev"],
            "dataState": ma_dev_state,
            "zeroWeightExcluded": norm_weights["ma_dev"] <= 0,
            "note": (
                f"200-DMA ${voo['ma200']:.2f} ({voo['barCount']}日)"
                if voo.get("has200Dma") and voo.get("ma200") is not None
                else f"有效日线 {voo.get('barCount', 0)}/200"
            ),
            "tvSymbol": "AMEX:VOO",
        },
        {
            "id": "fg",
            "title": "恐慌贪婪",
            "subTitle": "VIX 波动率映射情绪",
            "value": f"VIX {vix_val:.1f}" if vix_val is not None else "缺失",
            "score": factor_scores["fg"],
            "weight": norm_weights["fg"],
            "effectiveWeight": eval_res["effWeights"]["fg"],
            "contribution": eval_res["contributions"]["fg"],
            "dataState": fg_state,
            "zeroWeightExcluded": norm_weights["fg"] <= 0,
            "note": "FRED VIXCLS",
            "tvSymbol": "TVC:VIX",
        },
    ]

    out_payload = {
        "updatedAt": updated_at,
        "marketDate": market_date,
        "modelVersion": MODEL_VERSION,
        "profileKey": p_hash,
        "口径": SCORING_口径,
        "allZeroWeightFallback": fallback_from_all_zero,
        "compositeScore": final_score,
        "linearScore": eval_res["linearScore"],
        "nonlinearAdj": eval_res["nonlinearAdj"],
        "weightCoverage": eval_res["weightCoverage"],
        "riskLevel": level,
        "badgeClass": badge_class,
        "color": color,
        "normalizedWeights": norm_weights,
        "weightsOverride": weights_input or {},
        "overrides": overrides,
        "alerts": eval_res["alerts"],
        "adjustmentsDetail": eval_res["adjustmentsDetail"],
        "raw": {
            "buffettRatio": buffett_val,
            "shillerCape": cape_val,
            "hyOas": hy_val,
            "creditMidrankPct": credit_midrank,
            "creditSampleN": credit_sample_n,
            "t10y2y": curve_val,
            "vooDev200Pct": ma_dev_val,
            "vix": vix_val,
        },
        "voo": voo,
        "factors": factors_list,
        "history": history,
        "scenarios": build_scenarios(norm_weights),
    }

    atomic_write_json(OUT_FILE, out_payload)
    print(f"OK: score={final_score} linear={eval_res['linearScore']} adj={eval_res['nonlinearAdj']} cov={eval_res['weightCoverage']}%")


if __name__ == "__main__":
    main()
