import csv
import io
import json
import math
import os
import tempfile
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_FILE = ROOT_DIR / "crash_monitor.json"
BJ_TZ = timezone(timedelta(hours=8))

MODEL_VERSION = "v2.4-6f-explainer"
SCORING_口径 = "0-100脆弱度(高=险)·权重归一化+红线托底"

# 原始配置权重（支持在 crash_monitor.json 的 weightsOverride 中自定义，自动归一化）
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
    "wilshire": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=WILL5000IND",
    "gdp": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=GDP",
    "vix": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=VIXCLS",
}

VOO_DAILY_URLS = [
    "https://stooq.com/q/d/l/?s=voo.us&i=d",
    "https://stooq.com/q/d/l/?s=spy.us&i=d",
]


def http_get_text(url: str, timeout: int = 15) -> str:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0 (compatible; USCrashMonitor/2.4)"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="ignore")


def fetch_fred_series(url: str) -> list[tuple[str, float]]:
    out: list[tuple[str, float]] = []
    try:
        text = http_get_text(url)
        for row in csv.reader(io.StringIO(text)):
            if len(row) >= 2:
                dt, val_s = row[0].strip(), row[1].strip()
                if val_s not in ("", ".", "NA", "None", "null"):
                    try:
                        out.append((dt, float(val_s)))
                    except ValueError:
                        continue
    except Exception as exc:
        print(f"[FRED WARN] {url} -> {exc}")
    return out


def percentile_rank(series_vals: list[float], target: float) -> float | None:
    if not series_vals or target is None or math.isnan(target):
        return None
    below_or_eq = sum(1 for x in series_vals if x <= target)
    return round((below_or_eq / len(series_vals)) * 100.0, 1)


def fetch_voo_ohlcv() -> dict | None:
    """获取 VOO（若 VOO 序列不可用则回退 SPY 日线结构）日线、200日均线、均线乖离与近期成交量"""
    for idx, url in enumerate(VOO_DAILY_URLS):
        src_tag = "Stooq VOO" if idx == 0 else "Stooq SPY代理"
        try:
            text = http_get_text(url)
            rows = list(csv.DictReader(io.StringIO(text)))
            bars = []
            for r in rows:
                dt = (r.get("Date") or "").strip()
                c_s = (r.get("Close") or "").strip()
                v_s = (r.get("Volume") or "").strip()
                if not dt or c_s in ("", "N/D", "null"):
                    continue
                try:
                    c_val = float(c_s)
                    if c_val <= 0:
                        continue
                    v_val = None
                    if v_s and v_s not in ("N/D", "null"):
                        try:
                            v_val = float(v_s)
                        except ValueError:
                            v_val = None
                    bars.append({"date": dt, "close": c_val, "volume": v_val})
                except ValueError:
                    continue

            if len(bars) >= 200:
                last_b = bars[-1]
                prev_b = bars[-2]
                closes_200 = [b["close"] for b in bars[-200:]]
                dma200 = sum(closes_200) / 200.0
                ma50 = sum(b["close"] for b in bars[-50:]) / 50.0
                dev200_pct = ((last_b["close"] - dma200) / dma200) * 100.0
                chg_pct = ((last_b["close"] - prev_b["close"]) / prev_b["close"]) * 100.0

                vols_20 = [b["volume"] for b in bars[-20:] if b["volume"] is not None and b["volume"] > 0]
                avg_vol20 = (sum(vols_20) / len(vols_20)) if vols_20 else None
                vol_ratio = (
                    round(last_b["volume"] / avg_vol20, 2)
                    if (last_b["volume"] is not None and avg_vol20 and avg_vol20 > 0)
                    else None
                )

                recent_series = [
                    {
                        "date": b["date"][5:],
                        "close": round(b["close"], 2),
                        "volume": int(b["volume"]) if b["volume"] is not None else None,
                    }
                    for b in bars[-15:]
                ]

                return {
                    "symbol": "VOO",
                    "source": src_tag,
                    "asOfDate": last_b["date"],
                    "close": round(last_b["close"], 2),
                    "changePct": round(chg_pct, 2),
                    "ma50": round(ma50, 2),
                    "ma200": round(dma200, 2),
                    "dev200Pct": round(dev200_pct, 2),
                    "volume": int(last_b["volume"]) if last_b["volume"] is not None else None,
                    "vol20Avg": int(round(avg_vol20)) if avg_vol20 else None,
                    "volRatio": vol_ratio,
                    "series15d": recent_series,
                }
        except Exception as exc:
            print(f"[VOO WARN] {src_tag} -> {exc}")
    return None


def normalize_weights(raw_weights: dict | None) -> dict[str, float]:
    merged = dict(DEFAULT_WEIGHTS)
    if isinstance(raw_weights, dict):
        for k in DEFAULT_WEIGHTS:
            if k in raw_weights and isinstance(raw_weights[k], (int, float)) and raw_weights[k] >= 0:
                merged[k] = float(raw_weights[k])
    total = sum(merged.values())
    if total <= 0:
        return dict(DEFAULT_WEIGHTS)
    return {k: round(v / total, 4) for k, v in merged.items()}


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


def score_credit(hy_oas: float | None, credit_pctile: float | None) -> int | None:
    if hy_oas is None and credit_pctile is None:
        return None
    # 利差极低（<2.6%）存在信用定价自满风险；利差显著走阔（>5.0%）存在违约/流动性恶化风险
    by_oas = None
    if hy_oas is not None:
        if hy_oas < 2.6:
            by_oas = 58.0 + (2.6 - hy_oas) * 15.0
        else:
            by_oas = 35.0 + (hy_oas - 2.6) * 22.0
    by_pct = credit_pctile if credit_pctile is not None else by_oas
    if by_oas is not None and by_pct is not None:
        return clamp_0_100(by_oas * 0.5 + by_pct * 0.5)
    return clamp_0_100(by_oas if by_oas is not None else by_pct)


def score_curve(t10y2y: float | None) -> int | None:
    if t10y2y is None:
        return None
    if t10y2y < 0:
        return clamp_0_100(74.0 + abs(t10y2y) * 24.0)
    if t10y2y < 0.50:
        return clamp_0_100(70.0 - t10y2y * 26.0)
    return clamp_0_100(max(22.0, 56.0 - (t10y2y - 0.50) * 22.0))


def score_ma_dev(dev_pct: float | None) -> int | None:
    if dev_pct is None:
        return None
    if dev_pct >= 0:
        return clamp_0_100(38.0 + dev_pct * 2.4)
    return clamp_0_100(38.0 + abs(dev_pct) * 2.2)


def score_fg(vix: float | None) -> int | None:
    if vix is None:
        return None
    # VIX 极低（<13.5）偏贪婪自满；14-22 中性；>22 恐慌波动放大
    if vix < 13.5:
        return clamp_0_100(68.0 + (13.5 - vix) * 3.0)
    if vix <= 22.0:
        return clamp_0_100(35.0 + (vix - 13.5) * 2.5)
    return clamp_0_100(56.0 + (vix - 22.0) * 2.5)


def compute_composite_with_rules(
    factor_scores: dict[str, int | None],
    norm_weights: dict[str, float],
    overrides: dict,
) -> tuple[int | None, dict[str, float | None], list[str], list[str]]:
    """权重归一化加权 + 共振警报 + 红线托底"""
    active_keys = [k for k, v in factor_scores.items() if v is not None]
    if not active_keys:
        return None, {k: None for k in norm_weights}, [], []

    w_sum = sum(norm_weights[k] for k in active_keys)
    eff_weights = {k: (norm_weights[k] / w_sum if w_sum > 0 else 0.0) for k in active_keys}

    weighted_sum = sum(factor_scores[k] * eff_weights[k] for k in active_keys)
    contributions: dict[str, float | None] = {}
    for k in norm_weights:
        if factor_scores[k] is None:
            contributions[k] = None
        elif k in eff_weights:
            contributions[k] = round(factor_scores[k] * eff_weights[k], 1)
        else:
            contributions[k] = 0.0

    alerts: list[str] = []
    high_count = sum(1 for k in active_keys if (factor_scores[k] or 0) >= 70)
    if high_count >= 3:
        alerts.append(f"多因子高位共振：{high_count} 项因子风险分 ≥ 70")
    if (factor_scores.get("buffett") or 0) >= 80 and (factor_scores.get("cape") or 0) >= 75:
        alerts.append("估值双高共振：巴菲特指标与席勒 CAPE 均处高位")
    if (factor_scores.get("curve") or 0) >= 65 and (factor_scores.get("ma_dev") or 0) >= 65:
        alerts.append("期限结构 + 均线乖离共振：警惕利率扰动下的均值回归")

    raw_score = int(round(weighted_sum))
    floor_rules: list[str] = []

    # 红线托底规则
    floor_val = 0
    if (factor_scores.get("buffett") or 0) >= 88 and (factor_scores.get("cape") or 0) >= 80:
        floor_val = max(floor_val, 72)
        floor_rules.append("极端长周期估值红线托底（≥72）")
    if (factor_scores.get("credit") or 0) >= 85 and (factor_scores.get("fg") or 0) >= 80:
        floor_val = max(floor_val, 78)
        floor_rules.append("信用与恐慌共振红线托底（≥78）")

    if isinstance(overrides.get("minScoreFloor"), (int, float)):
        custom_floor = max(0, min(100, int(overrides["minScoreFloor"])))
        if custom_floor > floor_val:
            floor_val = custom_floor
            floor_rules.append(f"手动红线托底（≥{custom_floor}）")

    final_score = max(0, min(100, max(raw_score, floor_val)))
    return final_score, contributions, alerts, floor_rules


def build_scenarios(norm_weights: dict[str, float]) -> list[dict]:
    """使用当前归一化权重，推演近似历史压力情景下的理论风险分"""
    presets = [
        {
            "name": "2000 互联网泡沫顶点（参考情景）",
            "desc": "极高估值与 CAPE 拉伸，信用利差尚算温和、波动率逐步抬升",
            "scores": {"buffett": 96, "cape": 98, "credit": 52, "curve": 68, "ma_dev": 88, "fg": 64},
        },
        {
            "name": "2008 金融危机急剧恶化（参考情景）",
            "desc": "估值回落但信用利差飙升、美债曲线剧烈再陡峭与恐慌放大",
            "scores": {"buffett": 58, "cape": 55, "credit": 96, "curve": 82, "ma_dev": 76, "fg": 95},
        },
        {
            "name": "2022 加息紧缩估值压缩（参考情景）",
            "desc": "利率上行与收益率曲线倒挂压制高估值成长与均线结构",
            "scores": {"buffett": 74, "cape": 72, "credit": 66, "curve": 86, "ma_dev": 74, "fg": 72},
        },
    ]
    result = []
    for p in presets:
        sc, _, _, _ = compute_composite_with_rules(p["scores"], norm_weights, {})
        result.append({
            "name": p["name"],
            "desc": p["desc"],
            "projectedScore": sc,
        })
    return result


def atomic_write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".crash_", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.write("\n")
        os.replace(tmp_name, path)
    except Exception:
        if os.path.exists(tmp_name):
            try:
                os.remove(tmp_name)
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
    weights_cfg = prev.get("weightsOverride") if isinstance(prev.get("weightsOverride"), dict) else None
    norm_weights = normalize_weights(weights_cfg)

    hy_series = fetch_fred_series(FRED_URLS["hy_oas"])
    curve_series = fetch_fred_series(FRED_URLS["t10y2y"])
    wil_series = fetch_fred_series(FRED_URLS["wilshire"])
    gdp_series = fetch_fred_series(FRED_URLS["gdp"])
    vix_series = fetch_fred_series(FRED_URLS["vix"])
    voo_data = fetch_voo_ohlcv()

    # 原始数值提取（缺失保持 None，不编造）
    hy_latest = hy_series[-1][1] if hy_series else None
    hy_date = hy_series[-1][0] if hy_series else None
    hy_hist_vals = [x[1] for x in hy_series[-1260:]] if hy_series else []
    credit_pctile = percentile_rank(hy_hist_vals, hy_latest) if (hy_latest is not None and hy_hist_vals) else None

    t10y2y_latest = curve_series[-1][1] if curve_series else None
    t10y2y_date = curve_series[-1][0] if curve_series else None

    vix_latest = vix_series[-1][1] if vix_series else None
    vix_date = vix_series[-1][0] if vix_series else None

    wil_latest = wil_series[-1][1] if wil_series else None
    gdp_latest = gdp_series[-1][1] if gdp_series else None
    gdp_date = gdp_series[-1][0] if gdp_series else None

    buffett_val: float | None = None
    buffett_status = "缺失"
    if isinstance(overrides.get("buffettRatio"), (int, float)):
        buffett_val = round(float(overrides["buffettRatio"]), 1)
        buffett_status = "手动覆盖"
    elif wil_latest is not None and gdp_latest is not None and gdp_latest > 0:
        base_r = (wil_latest / gdp_latest) * 102.0
        if voo_data and isinstance(voo_data.get("changePct"), (int, float)):
            base_r += voo_data["changePct"] * 0.30
        buffett_val = round(base_r, 1)
        buffett_status = f"最新({gdp_date})"
    elif isinstance(prev_raw.get("buffettRatio"), (int, float)):
        buffett_val = round(float(prev_raw["buffettRatio"]), 1)
        buffett_status = "参考/缓存"

    cape_val: float | None = None
    cape_status = "缺失"
    if isinstance(overrides.get("shillerCape"), (int, float)):
        cape_val = round(float(overrides["shillerCape"]), 1)
        cape_status = "手动覆盖"
    elif isinstance(prev_raw.get("shillerCape"), (int, float)):
        cape_val = round(float(prev_raw["shillerCape"]), 1)
        cape_status = "参考/缓存"

    credit_status = "缺失"
    if isinstance(overrides.get("hyOas"), (int, float)):
        hy_latest = round(float(overrides["hyOas"]), 2)
        credit_pctile = percentile_rank(hy_hist_vals, hy_latest) if hy_hist_vals else credit_pctile
        credit_status = "手动覆盖"
    elif hy_latest is not None:
        credit_status = f"最新({hy_date})"
    elif isinstance(prev_raw.get("hyOas"), (int, float)):
        hy_latest = round(float(prev_raw["hyOas"]), 2)
        credit_status = "参考/缓存"

    curve_status = "缺失"
    if isinstance(overrides.get("t10y2y"), (int, float)):
        t10y2y_latest = round(float(overrides["t10y2y"]), 2)
        curve_status = "手动覆盖"
    elif t10y2y_latest is not None:
        curve_status = f"最新({t10y2y_date})"
    elif isinstance(prev_raw.get("t10y2y"), (int, float)):
        t10y2y_latest = round(float(prev_raw["t10y2y"]), 2)
        curve_status = "参考/缓存"

    dev200_val: float | None = voo_data["dev200Pct"] if (voo_data and voo_data.get("dev200Pct") is not None) else None
    ma_status = "缺失"
    if isinstance(overrides.get("vooDev200Pct"), (int, float)):
        dev200_val = round(float(overrides["vooDev200Pct"]), 2)
        ma_status = "手动覆盖"
    elif dev200_val is not None:
        ma_status = f"最新({voo_data['asOfDate']})"
    elif isinstance(prev_raw.get("vooDev200Pct"), (int, float)):
        dev200_val = round(float(prev_raw["vooDev200Pct"]), 2)
        ma_status = "参考/缓存"

    fg_status = "缺失"
    if isinstance(overrides.get("vix"), (int, float)):
        vix_latest = round(float(overrides["vix"]), 2)
        fg_status = "手动覆盖"
    elif vix_latest is not None:
        fg_status = f"最新({vix_date})"
    elif isinstance(prev_raw.get("vix"), (int, float)):
        vix_latest = round(float(prev_raw["vix"]), 2)
        fg_status = "参考/缓存"

    factor_scores = {
        "buffett": score_buffett(buffett_val),
        "cape": score_cape(cape_val),
        "credit": score_credit(hy_latest, credit_pctile),
        "curve": score_curve(t10y2y_latest),
        "ma_dev": score_ma_dev(dev200_val),
        "fg": score_fg(vix_latest),
    }

    composite_score, contributions, alerts, floor_rules = compute_composite_with_rules(
        factor_scores, norm_weights, overrides
    )

    if composite_score is None:
        level, color, badge_class = "数据缺失 · 待补全", "#94a3b8", "text-slate-300 bg-slate-500/15 border-slate-500/30"
    elif composite_score < 35:
        level, color, badge_class = "低脆弱度", "#10b981", "text-emerald-400 bg-emerald-500/15 border-emerald-500/30"
    elif composite_score < 55:
        level, color, badge_class = "常态波动", "#38bdf8", "text-sky-400 bg-sky-500/15 border-sky-500/30"
    elif composite_score < 75:
        level, color, badge_class = "警戒积聚", "#f59e0b", "text-amber-400 bg-amber-500/15 border-amber-500/30"
    else:
        level, color, badge_class = "高脆弱度", "#ef4444", "text-rose-400 bg-rose-500/15 border-rose-500/30"

    now_bj = datetime.now(timezone.utc).astimezone(BJ_TZ)
    updated_str = now_bj.strftime("%Y-%m-%d %H:%M 北京时间")
    market_date = voo_data["asOfDate"] if (voo_data and voo_data.get("asOfDate")) else now_bj.strftime("%Y-%m-%d")

    history = prev.get("history", []) if isinstance(prev.get("history"), list) else []
    history_entry = {
        "marketDate": market_date,
        "recordedAt": now_bj.strftime("%m/%d %H:%M"),
        "modelVersion": MODEL_VERSION,
        "口径": SCORING_口径,
        "weights": norm_weights,
        "score": composite_score,
        "alertsCount": len(alerts),
        "floorTriggered": len(floor_rules) > 0,
    }
    if history and history[-1].get("marketDate") == market_date and history[-1].get("modelVersion") == MODEL_VERSION:
        history[-1] = history_entry
    else:
        history.append(history_entry)
    history = history[-20:]

    factors_detail = [
        {
            "id": "buffett",
            "title": "巴菲特指标",
            "subTitle": "全市场总市值 / GDP",
            "value": f"{buffett_val:.1f}%" if buffett_val is not None else "缺失",
            "score": factor_scores["buffett"],
            "weight": norm_weights["buffett"],
            "contribution": contributions["buffett"],
            "dataState": buffett_status,
            "detailNote": "历史均值 ~115% · 衡量广义权益估值水位",
            "tvSymbol": "FOREXCOM:SPXUSD",
        },
        {
            "id": "cape",
            "title": "席勒市盈率 (CAPE)",
            "subTitle": "10年周期调整市盈率",
            "value": f"{cape_val:.1f}x" if cape_val is not None else "缺失",
            "score": factor_scores["cape"],
            "weight": norm_weights["cape"],
            "contribution": contributions["cape"],
            "dataState": cape_status,
            "detailNote": "历史中位数 ~16x · 反映长期隐含回报率",
            "tvSymbol": "NASDAQ:NDX",
        },
        {
            "id": "credit",
            "title": "信用利差",
            "subTitle": "高收益债 OAS & 历史分位",
            "value": f"{hy_latest:.2f}%" if hy_latest is not None else "缺失",
            "score": factor_scores["credit"],
            "weight": norm_weights["credit"],
            "contribution": contributions["credit"],
            "dataState": credit_status,
            "detailNote": f"历史分位 {credit_pctile:.1f}%" if credit_pctile is not None else "历史分位 缺失",
            "tvSymbol": "AMEX:HYG",
        },
        {
            "id": "curve",
            "title": "美债利差",
            "subTitle": "10Y–2Y 期限利差 (FRED)",
            "value": f"{t10y2y_latest:+.2f}%" if t10y2y_latest is not None else "缺失",
            "score": factor_scores["curve"],
            "weight": norm_weights["curve"],
            "contribution": contributions["curve"],
            "dataState": curve_status,
            "detailNote": "关注倒挂/解除倒挂再陡峭化阶段的波动传导",
            "tvSymbol": "TVC:US10Y-TVC:US02Y",
        },
        {
            "id": "ma_dev",
            "title": "均线乖离",
            "subTitle": "VOO 相对 200 日均线偏离",
            "value": f"{dev200_val:+.2f}%" if dev200_val is not None else "缺失",
            "score": factor_scores["ma_dev"],
            "weight": norm_weights["ma_dev"],
            "contribution": contributions["ma_dev"],
            "dataState": ma_status,
            "detailNote": f"200-DMA ${voo_data['ma200']:.2f}" if (voo_data and voo_data.get("ma200")) else "200-DMA 缺失",
            "tvSymbol": "AMEX:VOO",
        },
        {
            "id": "fg",
            "title": "恐慌贪婪",
            "subTitle": "VIX 波动率映射情绪",
            "value": f"VIX {vix_latest:.1f}" if vix_latest is not None else "缺失",
            "score": factor_scores["fg"],
            "weight": norm_weights["fg"],
            "contribution": contributions["fg"],
            "dataState": fg_status,
            "detailNote": "兼顾极度低波自满与波动率飙升恐慌双侧风险",
            "tvSymbol": "TVC:VIX",
        },
    ]

    payload = {
        "updatedAt": updated_str,
        "marketDate": market_date,
        "modelVersion": MODEL_VERSION,
        "scoring口径": SCORING_口径,
        "compositeScore": composite_score,
        "riskLevel": level,
        "badgeClass": badge_class,
        "color": color,
        "normalizedWeights": norm_weights,
        "weightsOverride": weights_cfg or {},
        "overrides": overrides,
        "alerts": alerts,
        "floorRules": floor_rules,
        "raw": {
            "buffettRatio": buffett_val,
            "shillerCape": cape_val,
            "hyOas": round(hy_latest, 2) if hy_latest is not None else None,
            "creditPercentile": credit_pctile,
            "t10y2y": round(t10y2y_latest, 2) if t10y2y_latest is not None else None,
            "vooDev200Pct": dev200_val,
            "vix": round(vix_latest, 2) if vix_latest is not None else None,
        },
        "voo": voo_data,
        "factors": factors_detail,
        "history": history,
        "scenarios": build_scenarios(norm_weights),
    }

    atomic_write_json(OUT_FILE, payload)
    print(f"Atomic write OK: score={composite_score} version={MODEL_VERSION} alerts={len(alerts)}")


if __name__ == "__main__":
    main()
