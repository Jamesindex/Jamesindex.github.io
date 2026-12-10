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

# FRED API Key（支持环境变量 FRED_API_KEY 覆盖）
DEFAULT_FRED_API_KEY = "8eb426e3007aba4da6902b33ccdc0af5"
FRED_API_KEY = (os.getenv("FRED_API_KEY") or DEFAULT_FRED_API_KEY).strip()

# Finnhub API Key（支持环境变量 FINNHUB_API_KEY 覆盖）
DEFAULT_FINNHUB_API_KEY = "dcab80hr01qjh5orfjtgdcab80hr01qjh5orfju0"
FINNHUB_API_KEY = (os.getenv("FINNHUB_API_KEY") or DEFAULT_FINNHUB_API_KEY).strip()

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


def http_get_text(url: str, timeout: int = 15) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": (
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
            ),
            "Accept": "text/csv,application/json,text/plain,*/*",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="ignore")


def fetch_fred_series(url: str) -> list[tuple[str, float]]:
    """优先拉取 FRED 公开 CSV；若为空/失败，则自动使用 FRED_API_KEY 走官方 observations API"""
    out: list[tuple[str, float]] = []
    try:
        text = http_get_text(url)
        if text.lstrip().startswith("{") or "<html" in text[:200].lower():
            raise ValueError("Non-CSV response received from FRED")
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
    except Exception as exc:
        print(f"[FRED CSV WARN] {url} -> {exc}")

    if out or not FRED_API_KEY:
        return out

    parsed = urllib.parse.urlparse(url)
    series_id = (urllib.parse.parse_qs(parsed.query).get("id") or [""])[0].strip()
    if not series_id:
        return out

    api_url = (
        f"https://api.stlouisfed.org/fred/series/observations"
        f"?series_id={urllib.parse.quote(series_id)}"
        f"&api_key={urllib.parse.quote(FRED_API_KEY)}"
        f"&file_type=json&sort_order=desc&limit=1500"
    )
    try:
        raw_json = json.loads(http_get_text(api_url))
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
            print(f"[FRED API OK] {series_id} -> {len(out)} rows")
    except Exception as exc:
        print(f"[FRED API WARN] {series_id} -> {exc}")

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
        payload = {
            "symbol": "VOO",
            "updatedAt": datetime.now(timezone.utc).astimezone(BJ_TZ).strftime("%Y-%m-%d %H:%M 北京时间"),
            "bars": bars[-450:],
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
    avg_vol20 = (sum(vols_20) / len(vols_20)) if vols_20 else None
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
    }


def fetch_voo_daily() -> dict:
    """Finnhub -> Stooq -> Yahoo 抓取 VOO 日线，并与本地 data/voo_history.json 增量合并"""
    empty_voo = {
        "symbol": "VOO",
        "source": "Finnhub VOO",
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
    }

    cached_bars = load_voo_cache()
    fresh_bars: list[dict] = []
    source_label = "VOO 缓存"

    # 1. Finnhub /stock/candle
    if FINNHUB_API_KEY:
        try:
            to_ts = int(time.time())
            from_ts = to_ts - 420 * 86400
            fh_url = (
                f"https://finnhub.io/api/v1/stock/candle"
                f"?symbol=VOO&resolution=D&from={from_ts}&to={to_ts}"
                f"&token={urllib.parse.quote(FINNHUB_API_KEY)}"
            )
            raw = json.loads(http_get_text(fh_url))
            if isinstance(raw, dict) and raw.get("s") == "ok":
                ts_list = raw.get("t") or []
                closes = raw.get("c") or []
                vols = raw.get("v") or []
                tmp = []
                for idx, ts in enumerate(ts_list):
                    if idx >= len(closes) or closes[idx] is None:
                        continue
                    c_val = float(closes[idx])
                    if c_val <= 0 or math.isnan(c_val) or math.isinf(c_val):
                        continue
                    v_val = None
                    if idx < len(vols) and vols[idx] is not None:
                        v_p = float(vols[idx])
                        if v_p >= 0 and not math.isnan(v_p):
                            v_val = v_p
                    dt_str = datetime.fromtimestamp(int(ts), tz=timezone.utc).strftime("%Y-%m-%d")
                    tmp.append({"date": dt_str, "close": c_val, "volume": v_val})
                if tmp:
                    fresh_bars = tmp
                    source_label = "Finnhub VOO"
                    print(f"[VOO FINNHUB OK] {len(fresh_bars)} bars")
            else:
                print(f"[VOO FINNHUB WARN] {raw}")
        except Exception as exc:
            print(f"[VOO FINNHUB WARN] {exc}")

    # 2. Stooq 兜底
    if not fresh_bars:
        try:
            text = http_get_text(VOO_STOOQ_URL)
            rows = list(csv.DictReader(io.StringIO(text)))
            tmp = []
            for r in rows:
                dt = (r.get("Date") or "").strip()
                c_s = (r.get("Close") or "").strip()
                v_s = (r.get("Volume") or "").strip()
                if not dt or c_s in ("", "N/D", "null", "NA"):
                    continue
                try:
                    c_val = float(c_s)
                    if c_val <= 0 or math.isnan(c_val) or math.isinf(c_val):
                        continue
                    v_val = None
                    if v_s and v_s not in ("N/D", "null", "NA"):
                        try:
                            v_p = float(v_s)
                            if v_p >= 0 and not math.isnan(v_p):
                                v_val = v_p
                        except ValueError:
                            v_val = None
                    tmp.append({"date": dt, "close": c_val, "volume": v_val})
                except ValueError:
                    continue
            if tmp:
                fresh_bars = tmp
                source_label = "Stooq VOO"
                print(f"[VOO STOOQ OK] {len(fresh_bars)} bars")
        except Exception as exc:
            print(f"[VOO STOOQ WARN] {exc}")

    # 3. Yahoo Chart 兜底
    if not fresh_bars:
        try:
            raw = json.loads(http_get_text(VOO_YAHOO_URL))
            res = (((raw or {}).get("chart") or {}).get("result") or [None])[0]
            if res:
                ts_list = res.get("timestamp") or []
                quote = (((res.get("indicators") or {}).get("quote") or [None])[0]) or {}
                closes = quote.get("close") or []
                vols = quote.get("volume") or []
                tmp = []
                for idx, ts in enumerate(ts_list):
                    if idx >= len(closes) or closes[idx] is None:
                        continue
                    try:
                        c_val = float(closes[idx])
                        if c_val <= 0 or math.isnan(c_val) or math.isinf(c_val):
                            continue
                        v_val = None
                        if idx < len(vols) and vols[idx] is not None:
                            try:
                                v_p = float(vols[idx])
                                if v_p >= 0 and not math.isnan(v_p):
                                    v_val = v_p
                            except ValueError:
                                v_val = None
                        dt_str = datetime.fromtimestamp(int(ts), tz=timezone.utc).strftime("%Y-%m-%d")
                        tmp.append({"date": dt_str, "close": c_val, "volume": v_val})
                    except Exception:
                        continue
                if tmp:
                    fresh_bars = tmp
                    source_label = "Yahoo VOO"
                    print(f"[VOO YAHOO OK] {len(fresh_bars)} bars")
        except Exception as exc:
            print(f"[VOO YAHOO WARN] {exc}")

    has_fresh = bool(fresh_bars)
    merged_bars = merge_voo_bars(cached_bars, fresh_bars)
    if has_fresh:
        save_voo_cache(merged_bars)
    elif cached_bars:
        source_label = "VOO 缓存兜底"

    if not merged_bars:
        return empty_voo

    return _bars_to_voo_payload(merged_bars, source_label, has_fresh)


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
