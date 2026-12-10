"""Backfill VOO daily bars into data/voo_history.json.

Sources, in order:
  1. Nasdaq official historical API (no key required, includes volume)
  2. Yahoo Finance chart API (often rate-limits datacenter IPs)
  3. Stooq CSV (sometimes slow / times out)

Finnhub's /stock/candle endpoint is intentionally not used here:
it returns HTTP 403 on the free plan. Finnhub is only used for the
latest quote in update_crash_monitor.py.

Exit behaviour (so failures are visible in GitHub Actions instead of
being swallowed by `|| true`):
  - exit 1 if, after merging with the existing cache, we still have
    fewer than 200 bars (200-DMA cannot be computed);
  - exit 0 with a ::warning:: annotation if the cache already has
    >= 200 bars but every fresh source failed, or the latest bar is
    stale. The site keeps working from cache, but the log shows it.
"""

import csv
import io
import json
import math
import os
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_FILE = ROOT_DIR / "data" / "voo_history.json"
BJ_TZ = timezone(timedelta(hours=8))
MIN_BARS = 200
KEEP_BARS = 450
STALE_DAYS = 5

# Keys come from the environment only (GitHub Actions Secrets).
# Never hardcode API keys in this public repository.
FINNHUB_API_KEY = os.environ.get("FINNHUB_API_KEY", "").strip()


def http_get_text(url: str, timeout: int = 25, headers: dict | None = None) -> str:
    base_headers = {
        "User-Agent": (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        ),
        "Accept": "application/json,text/csv,text/plain,*/*",
    }
    if headers:
        base_headers.update(headers)
    req = urllib.request.Request(url, headers=base_headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="ignore")


def normalize_bars(raw_bars: list[dict]) -> list[dict]:
    by_date: dict[str, dict] = {}
    for b in raw_bars:
        if not isinstance(b, dict):
            continue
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
                    v_val = int(round(v_p))
            except (TypeError, ValueError):
                v_val = None
        by_date[dt] = {"date": dt, "close": round(c_val, 2), "volume": v_val}
    return [by_date[k] for k in sorted(by_date.keys())][-KEEP_BARS:]


def load_cache() -> list[dict]:
    if not OUT_FILE.exists():
        return []
    try:
        data = json.loads(OUT_FILE.read_text(encoding="utf-8"))
        bars = data.get("bars") if isinstance(data, dict) else data
        return normalize_bars(bars) if isinstance(bars, list) else []
    except Exception as exc:
        print(f"[WARN] existing cache unreadable: {exc}")
        return []


def fetch_from_nasdaq() -> list[dict]:
    from_date = (datetime.now(timezone.utc) - timedelta(days=800)).strftime("%Y-%m-%d")
    url = (
        "https://api.nasdaq.com/api/quote/VOO/historical"
        f"?assetclass=etf&fromdate={from_date}&limit=9999"
    )
    try:
        raw = json.loads(
            http_get_text(
                url,
                headers={
                    "Origin": "https://www.nasdaq.com",
                    "Referer": "https://www.nasdaq.com/",
                },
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
        clean = normalize_bars(bars)
        if len(clean) >= MIN_BARS:
            print(f"[OK] Nasdaq: {len(clean)} bars ({clean[0]['date']} -> {clean[-1]['date']})")
            return clean
        print(f"[WARN] Nasdaq: only {len(clean)} bars")
    except Exception as exc:
        print(f"[WARN] Nasdaq: {exc}")
    return []


def fetch_from_yahoo() -> list[dict]:
    for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
        url = f"https://{host}/v8/finance/chart/VOO?range=2y&interval=1d"
        for attempt in range(2):
            try:
                raw = json.loads(http_get_text(url))
                res = (((raw or {}).get("chart") or {}).get("result") or [None])[0]
                if not res:
                    break
                ts_list = res.get("timestamp") or []
                quote = (((res.get("indicators") or {}).get("quote") or [None])[0]) or {}
                closes = quote.get("close") or []
                vols = quote.get("volume") or []
                bars = []
                for idx, ts in enumerate(ts_list):
                    if idx >= len(closes) or closes[idx] is None:
                        continue
                    dt_str = datetime.fromtimestamp(int(ts), tz=timezone.utc).strftime("%Y-%m-%d")
                    bars.append(
                        {
                            "date": dt_str,
                            "close": closes[idx],
                            "volume": vols[idx] if idx < len(vols) else None,
                        }
                    )
                clean = normalize_bars(bars)
                if len(clean) >= MIN_BARS:
                    print(f"[OK] Yahoo ({host}): {len(clean)} bars ({clean[0]['date']} -> {clean[-1]['date']})")
                    return clean
                print(f"[WARN] Yahoo ({host}): only {len(clean)} bars")
                break
            except Exception as exc:
                print(f"[WARN] Yahoo ({host}) attempt {attempt + 1}: {exc}")
                if attempt == 0:
                    time.sleep(3)
    return []


def fetch_from_stooq() -> list[dict]:
    url = "https://stooq.com/q/d/l/?s=voo.us&i=d"
    try:
        text = http_get_text(url, timeout=40)
        rows = list(csv.DictReader(io.StringIO(text)))
        bars = [
            {
                "date": (r.get("Date") or "").strip(),
                "close": (r.get("Close") or "").strip(),
                "volume": (r.get("Volume") or "").strip(),
            }
            for r in rows
        ]
        clean = normalize_bars(bars)
        if len(clean) >= MIN_BARS:
            print(f"[OK] Stooq: {len(clean)} bars ({clean[0]['date']} -> {clean[-1]['date']})")
            return clean
        print(f"[WARN] Stooq: only {len(clean)} bars")
    except Exception as exc:
        print(f"[WARN] Stooq: {exc}")
    return []


def main() -> None:
    cached = load_cache()
    fresh = fetch_from_nasdaq() or fetch_from_yahoo() or fetch_from_stooq()

    merged = normalize_bars(cached + fresh)
    if len(merged) < MIN_BARS:
        raise SystemExit(
            f"::error::VOO 日线不足 {MIN_BARS} 根（现有 {len(merged)} 根），"
            "200 日均线无法计算。请看上面的 [WARN] 是哪个数据源失败。"
        )

    if not fresh:
        print(
            "::warning::所有 VOO 数据源本次都失败，继续使用缓存 "
            f"{len(merged)} 根（最新 {merged[-1]['date']}）。"
        )

    latest = datetime.strptime(merged[-1]["date"], "%Y-%m-%d").replace(tzinfo=timezone.utc)
    age_days = (datetime.now(timezone.utc) - latest).days
    if age_days > STALE_DAYS:
        print(f"::warning::VOO 最新日线是 {merged[-1]['date']}，已 {age_days} 天未更新。")

    OUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "symbol": "VOO",
        "updatedAt": datetime.now(timezone.utc).astimezone(BJ_TZ).strftime("%Y-%m-%d %H:%M 北京时间"),
        "bars": merged,
    }
    OUT_FILE.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"已写入 {OUT_FILE}，共 {len(merged)} 根日线，最新 {merged[-1]['date']}。")


if __name__ == "__main__":
    main()
