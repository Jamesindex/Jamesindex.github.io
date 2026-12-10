import csv
import io
import json
import math
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_FILE = ROOT_DIR / "data" / "voo_history.json"
BJ_TZ = timezone(timedelta(hours=8))

FINNHUB_API_KEY = "dcab80hr01qjh5orfjtgdcab80hr01qjh5orfju0"


def http_get_text(url: str, timeout: int = 20) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": (
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
            ),
            "Accept": "application/json,text/csv,text/plain,*/*",
        },
    )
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
            c_val = float(b.get("close"))
        except (TypeError, ValueError):
            continue
        if c_val <= 0 or math.isnan(c_val) or math.isinf(c_val):
            continue
        v_val = None
        if b.get("volume") is not None:
            try:
                v_p = float(b.get("volume"))
                if v_p >= 0 and not math.isnan(v_p) and not math.isinf(v_p):
                    v_val = int(round(v_p))
            except (TypeError, ValueError):
                v_val = None
        by_date[dt] = {
            "date": dt,
            "close": round(c_val, 2),
            "volume": v_val,
        }
    return [by_date[k] for k in sorted(by_date.keys())][-450:]


def fetch_from_yahoo() -> list[dict]:
    for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
        url = f"https://{host}/v8/finance/chart/VOO?range=2y&interval=1d"
        try:
            raw = json.loads(http_get_text(url))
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
                dt_str = datetime.fromtimestamp(int(ts), tz=timezone.utc).strftime("%Y-%m-%d")
                bars.append({
                    "date": dt_str,
                    "close": closes[idx],
                    "volume": vols[idx] if idx < len(vols) else None,
                })
            clean = normalize_bars(bars)
            if len(clean) >= 200:
                print(f"[OK] Yahoo ({host}): {len(clean)} bars ({clean[0]['date']} -> {clean[-1]['date']})")
                return clean
        except Exception as exc:
            print(f"[WARN] Yahoo ({host}): {exc}")
    return []


def fetch_from_stooq() -> list[dict]:
    url = "https://stooq.com/q/d/l/?s=voo.us&i=d"
    try:
        text = http_get_text(url)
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
        if len(clean) >= 200:
            print(f"[OK] Stooq: {len(clean)} bars ({clean[0]['date']} -> {clean[-1]['date']})")
            return clean
    except Exception as exc:
        print(f"[WARN] Stooq: {exc}")
    return []


def fetch_from_finnhub() -> list[dict]:
    if not FINNHUB_API_KEY:
        return []
    to_ts = int(time.time())
    from_ts = to_ts - 730 * 86400
    url = (
        f"https://finnhub.io/api/v1/stock/candle"
        f"?symbol=VOO&resolution=D&from={from_ts}&to={to_ts}"
        f"&token={urllib.parse.quote(FINNHUB_API_KEY)}"
    )
    try:
        raw = json.loads(http_get_text(url))
        if isinstance(raw, dict) and raw.get("s") == "ok":
            ts_list = raw.get("t") or []
            closes = raw.get("c") or []
            vols = raw.get("v") or []
            bars = []
            for idx, ts in enumerate(ts_list):
                if idx >= len(closes) or closes[idx] is None:
                    continue
                dt_str = datetime.fromtimestamp(int(ts), tz=timezone.utc).strftime("%Y-%m-%d")
                bars.append({
                    "date": dt_str,
                    "close": closes[idx],
                    "volume": vols[idx] if idx < len(vols) else None,
                })
            clean = normalize_bars(bars)
            if len(clean) >= 200:
                print(f"[OK] Finnhub: {len(clean)} bars ({clean[0]['date']} -> {clean[-1]['date']})")
                return clean
        else:
            print(f"[WARN] Finnhub response: {raw}")
    except Exception as exc:
        print(f"[WARN] Finnhub: {exc}")
    return []


def main() -> None:
    bars = fetch_from_yahoo() or fetch_from_stooq() or fetch_from_finnhub()
    if not bars:
        raise SystemExit("未能获取到 >= 200 根 VOO 日线，请检查网络或代理后重试。")

    OUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "symbol": "VOO",
        "updatedAt": datetime.now(timezone.utc).astimezone(BJ_TZ).strftime("%Y-%m-%d %H:%M 北京时间"),
        "bars": bars,
    }
    OUT_FILE.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"已写入 {OUT_FILE}，共 {len(bars)} 根日线。")


if __name__ == "__main__":
    main()
