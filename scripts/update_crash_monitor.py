import csv
import io
import json
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_FILE = ROOT_DIR / "crash_monitor.json"
BJ_TZ = timezone(timedelta(hours=8))

# FRED 公开免 Key CSV 序列
FRED_SERIES = {
    "t10y2y": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=T10Y2Y",
    "vix": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=VIXCLS",
    "hy_spread": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=BAMLH0A0HYM2",
    "wilshire": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=WILL5000IND",
    "gdp": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=GDP",
}


def fetch_fred_latest(url: str) -> tuple[float | None, str]:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0 (compatible; MacroMonitor/1.0)"},
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            text = resp.read().decode("utf-8", errors="ignore")
        rows = list(csv.reader(io.StringIO(text)))
        for row in reversed(rows[1:]):
            if len(row) >= 2 and row[1] not in ("", ".", "NA"):
                return float(row[1]), row[0].strip()
    except Exception as exc:
        print(f"[FRED WARN] {url} -> {exc}")
    return None, ""


def clamp_score(val: float) -> int:
    return max(0, min(100, int(round(val))))


def classify_risk(score: int) -> dict:
    if score <= 30:
        return {"level": "低风险区", "badgeClass": "text-emerald-400 bg-emerald-500/15 border-emerald-500/30", "color": "#10b981"}
    if score <= 55:
        return {"level": "常态温和", "badgeClass": "text-sky-400 bg-sky-500/15 border-sky-500/30", "color": "#38bdf8"}
    if score <= 75:
        return {"level": "警戒积聚", "badgeClass": "text-amber-400 bg-amber-500/15 border-amber-500/30", "color": "#f59e0b"}
    return {"level": "高度脆弱", "badgeClass": "text-rose-400 bg-rose-500/15 border-rose-500/30", "color": "#ef4444"}


def load_previous() -> dict:
    if OUT_FILE.exists():
        try:
            return json.loads(OUT_FILE.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {}


def main() -> None:
    prev = load_previous()
    prev_raw = prev.get("raw", {})

    t10y2y_val, t10y2y_dt = fetch_fred_latest(FRED_SERIES["t10y2y"])
    vix_val, vix_dt = fetch_fred_latest(FRED_SERIES["vix"])
    hy_val, hy_dt = fetch_fred_latest(FRED_SERIES["hy_spread"])
    wil_val, _ = fetch_fred_latest(FRED_SERIES["wilshire"])
    gdp_val, gdp_dt = fetch_fred_latest(FRED_SERIES["gdp"])

    # 单个序列偶发网络超时时回退上次有效值
    t10y2y = t10y2y_val if t10y2y_val is not None else float(prev_raw.get("t10y2y", 0.28))
    vix = vix_val if vix_val is not None else float(prev_raw.get("vix", 18.4))
    hy_spread = hy_val if hy_val is not None else float(prev_raw.get("hy_spread", 3.15))

    # 巴菲特指标近似映射（基于 Wilshire 5000 全市场指数与美国名义 GDP 比值）
    if wil_val is not None and gdp_val is not None and gdp_val > 0:
        # 经验换算系数使 2026 基准区间对齐 ~195%-210%
        buffett_ratio = round((wil_val / gdp_val) * 102.0, 1)
    else:
        buffett_ratio = float(prev_raw.get("buffett_ratio", 204.5))

    # 席勒 CAPE（月度慢变量，支持在 crash_monitor.json 手动微调或沿用基准）
    shiller_cape = float(prev_raw.get("shiller_cape", 37.8))

    # 1. 巴菲特指标风险分（100% -> 20分, 210% -> 92分）
    s_buffett = clamp_score((buffett_ratio - 85.0) / 1.35)
    # 2. 席勒 CAPE 风险分（16 -> 20分, 40 -> 92分）
    s_cape = clamp_score((shiller_cape - 12.0) * 3.1)
    # 3. 10Y-2Y 期限结构风险分（倒挂深或刚结束倒挂陡峭化前夕风险高）
    if t10y2y < 0:
        s_curve = clamp_score(72 + abs(t10y2y) * 25)
    elif t10y2y < 0.50:
        s_curve = clamp_score(68 - t10y2y * 24)
    else:
        s_curve = clamp_score(max(25, 55 - (t10y2y - 0.5) * 20))
    # 4. VIX 与信用利差压力分（过低代表极度自满、过高代表流动性恐慌）
    if vix < 14:
        s_vol = 64  # 极度低波自满风险
    elif vix <= 22:
        s_vol = clamp_score(35 + (vix - 14) * 2.5)
    else:
        s_vol = clamp_score(55 + (vix - 22) * 2.2)

    s_credit = clamp_score((hy_spread - 2.5) * 18.0)
    s_stress = clamp_score(s_vol * 0.55 + s_credit * 0.45)

    # 加权综合系统性风险分（对标 US_Stock_Crash_Monitor 多因子权重）
    composite_score = clamp_score(
        s_buffett * 0.30
        + s_cape * 0.25
        + s_curve * 0.20
        + s_stress * 0.25
    )

    risk_meta = classify_risk(composite_score)
    now_bj = datetime.now(timezone.utc).astimezone(BJ_TZ).strftime("%Y-%m-%d %H:%M 北京时间")

    history = prev.get("history", [])
    today_label = datetime.now(timezone.utc).astimezone(BJ_TZ).strftime("%m/%d")
    if history and history[-1].get("date") == today_label:
        history[-1]["score"] = composite_score
    else:
        history.append({"date": today_label, "score": composite_score})
    history = history[-10:]

    payload = {
        "updatedAt": now_bj,
        "compositeScore": composite_score,
        "riskLevel": risk_meta["level"],
        "badgeClass": risk_meta["badgeClass"],
        "color": risk_meta["color"],
        "summary": "综合估值泡沫度（巴菲特指标、席勒CAPE）、美债期限利差与信用/波动率压力加权测算；分数越高代表长期赔率越低、市场脆弱度越高。",
        "raw": {
            "buffett_ratio": buffett_ratio,
            "shiller_cape": shiller_cape,
            "t10y2y": round(t10y2y, 2),
            "vix": round(vix, 2),
            "hy_spread": round(hy_spread, 2),
        },
        "factors": [
            {
                "id": "buffett",
                "title": "巴菲特指标",
                "subTitle": "美股总市值 / GDP",
                "value": f"{buffett_ratio:.1f}%",
                "score": s_buffett,
                "status": "历史高位区间" if buffett_ratio >= 180 else "温和区间",
                "note": f"FRED 基准 ({gdp_dt or '季度'}) · 历史均值约 115%",
                "tvSymbol": "FOREXCOM:SPXUSD",
            },
            {
                "id": "cape",
                "title": "席勒 CAPE",
                "subTitle": "10年周期调整市盈率",
                "value": f"{shiller_cape:.1f}x",
                "score": s_cape,
                "status": "估值显著偏贵" if shiller_cape >= 32 else "估值中性",
                "note": "历史中位数约 16x · 反映长期隐含回报率",
                "tvSymbol": "NASDAQ:NDX",
            },
            {
                "id": "curve",
                "title": "10Y–2Y 期限利差",
                "subTitle": "美债衰退与再陡峭信号",
                "value": f"{t10y2y:+.2f}%",
                "score": s_curve,
                "status": "倒挂/解除倒挂观察期" if t10y2y < 0.5 else "曲线正常陡峭",
                "note": f"FRED T10Y2Y ({t10y2y_dt or '最新'}) · 解除倒挂后常伴波动",
                "tvSymbol": "TVC:US10Y-TVC:US02Y",
            },
            {
                "id": "stress",
                "title": "VIX & 高收益利差",
                "subTitle": "波动率与信用压力",
                "value": f"{vix:.1f} / {hy_spread:.2f}%",
                "score": s_stress,
                "status": "信用利差偏紧/低波自满" if hy_spread < 3.5 else "信用压力升温",
                "note": f"VIX ({vix_dt or '最新'}) · ICE BofA HY ({hy_dt or '最新'})",
                "tvSymbol": "TVC:VIX",
            },
        ],
        "history": history,
    }

    OUT_FILE.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Done: crash_monitor score={composite_score} ({risk_meta['level']})")


if __name__ == "__main__":
    main()
