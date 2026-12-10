import csv
import io
import json
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_FILE = ROOT_DIR / "crash_monitor.json"
BJ_TZ = timezone(timedelta(hours=8))

FRED_SERIES = {
    "t10y2y": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=T10Y2Y",
    "vix": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=VIXCLS",
    "hy_spread": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=BAMLH0A0HYM2",
    "wilshire": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=WILL5000IND",
    "gdp": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=GDP",
}

STOOQ_DAILY_URLS = {
    "spy": "https://stooq.com/q/d/l/?s=spy.us&i=d",
    "qqq": "https://stooq.com/q/d/l/?s=qqq.us&i=d",
}


def http_get_text(url: str, timeout: int = 15) -> str:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0 (compatible; CrashMonitorPro/2.0)"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="ignore")


def fetch_fred_latest(url: str) -> tuple[float | None, str]:
    try:
        text = http_get_text(url)
        rows = list(csv.reader(io.StringIO(text)))
        for row in reversed(rows[1:]):
            if len(row) >= 2 and row[1] not in ("", ".", "NA", "None"):
                return float(row[1]), row[0].strip()
    except Exception as exc:
        print(f"[FRED WARN] {url} -> {exc}")
    return None, ""


def fetch_200dma_stats(url: str, label: str) -> dict | None:
    """拉取日线历史 CSV，计算最新收盘价、200日均线及乖离率 (%)"""
    try:
        text = http_get_text(url)
        rows = list(csv.DictReader(io.StringIO(text)))
        closes = []
        last_date = ""
        for r in rows:
            c_raw = (r.get("Close") or "").strip()
            if c_raw and c_raw not in ("N/D", "null"):
                try:
                    val = float(c_raw)
                    if val > 0:
                        closes.append(val)
                        last_date = (r.get("Date") or "").strip()
                except ValueError:
                    continue

        if len(closes) >= 200:
            last_px = closes[-1]
            prev_px = closes[-2]
            dma200 = sum(closes[-200:]) / 200.0
            ext_pct = ((last_px - dma200) / dma200) * 100.0
            day_ret_pct = ((last_px - prev_px) / prev_px) * 100.0 if prev_px > 0 else 0.0
            return {
                "symbol": label,
                "date": last_date,
                "close": round(last_px, 2),
                "dma200": round(dma200, 2),
                "extPct": round(ext_pct, 2),
                "dayRetPct": round(day_ret_pct, 2),
            }
    except Exception as exc:
        print(f"[200DMA WARN] {label} -> {exc}")
    return None


def clamp_score(val: float) -> int:
    return max(0, min(100, int(round(val))))


def classify_regime(score: int) -> dict:
    if score < 35:
        return {
            "level": "低脆弱度 · 进攻窗口",
            "stance": "VOO / QQQ 估值与趋势偏健康，回撤风险可控，可按计划配置核心仓位。",
            "badgeClass": "text-emerald-400 bg-emerald-500/15 border-emerald-500/30",
            "color": "#10b981",
        }
    if score < 55:
        return {
            "level": "常态波动 · 结构分化",
            "stance": "宏观与估值处于拉锯期，VOO/QQQ 倾向区间震荡，重个股基本面与仓位纪律。",
            "badgeClass": "text-sky-400 bg-sky-500/15 border-sky-500/30",
            "color": "#38bdf8",
        }
    if score < 75:
        return {
            "level": "风险积聚 · 警惕回撤",
            "stance": "估值/利差/均线乖离之一已偏紧，控制杠杆与追高仓位，留足现金或对冲缓冲。",
            "badgeClass": "text-amber-400 bg-amber-500/15 border-amber-500/30",
            "color": "#f59e0b",
        }
    return {
        "level": "高脆弱度 · 防御优先",
        "stance": "多项长周期估值与脆弱度指标处高位，VOO/QQQ 波动放大概率上升，严禁盲目加杠杆。",
        "badgeClass": "text-rose-400 bg-rose-500/15 border-rose-500/30",
        "color": "#ef4444",
    }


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

    t10y2y_raw, t10y2y_dt = fetch_fred_latest(FRED_SERIES["t10y2y"])
    vix_raw, vix_dt = fetch_fred_latest(FRED_SERIES["vix"])
    hy_raw, hy_dt = fetch_fred_latest(FRED_SERIES["hy_spread"])
    wil_raw, wil_dt = fetch_fred_latest(FRED_SERIES["wilshire"])
    gdp_raw, gdp_dt = fetch_fred_latest(FRED_SERIES["gdp"])

    spy_stats = fetch_200dma_stats(STOOQ_DAILY_URLS["spy"], "SPY/VOO")
    qqq_stats = fetch_200dma_stats(STOOQ_DAILY_URLS["qqq"], "QQQ")

    t10y2y = t10y2y_raw if t10y2y_raw is not None else float(prev_raw.get("t10y2y", 0.35))
    vix = vix_raw if vix_raw is not None else float(prev_raw.get("vix", 18.2))
    hy_spread = hy_raw if hy_raw is not None else float(prev_raw.get("hy_spread", 3.10))

    # 1. 巴菲特指标（权重 25%）：FRED 基准 + 盘面日度联动微调
    base_buffett = float(prev_raw.get("buffett_base", 202.0))
    if wil_raw is not None and gdp_raw is not None and gdp_raw > 0:
        base_buffett = round((wil_raw / gdp_raw) * 102.0, 1)

    mkt_adj = 0.0
    if spy_stats and isinstance(spy_stats.get("dayRetPct"), (int, float)):
        mkt_adj = spy_stats["dayRetPct"] * 0.35
    buffett_ratio = round(max(60.0, base_buffett + mkt_adj), 1)
    s_buffett = clamp_score((buffett_ratio - 85.0) / 1.30)

    # 2. 席勒 CAPE（权重 20%）
    shiller_cape = float(prev_raw.get("shiller_cape", 37.5))
    s_cape = clamp_score((shiller_cape - 12.0) * 3.15)

    # 3. 美债收益率曲线 10Y-2Y（权重 15%）
    if t10y2y < 0:
        s_curve = clamp_score(74 + abs(t10y2y) * 24)
    elif t10y2y < 0.50:
        s_curve = clamp_score(70 - t10y2y * 26)
    else:
        s_curve = clamp_score(max(22, 56 - (t10y2y - 0.50) * 22))

    # 4. 200 日均线乖离率（权重 20%）：综合 SPY/VOO 与 QQQ 相对 200-DMA 偏离
    spy_ext = spy_stats["extPct"] if spy_stats else float(prev_raw.get("spy_200dma_ext", 8.5))
    qqq_ext = qqq_stats["extPct"] if qqq_stats else float(prev_raw.get("qqq_200dma_ext", 11.2))
    avg_ext = round((spy_ext + qqq_ext) / 2.0, 2)
    # 乖离 0% -> ~38分，+15% -> ~76分，+25% -> ~96分，跌破200日均线(-8%) -> ~52分(趋势破位风险)
    if avg_ext >= 0:
        s_dma200 = clamp_score(38 + avg_ext * 2.4)
    else:
        s_dma200 = clamp_score(38 + abs(avg_ext) * 2.0)

    # 5. VIX 与信用利差情绪压力（权重 20%）
    if vix < 13.5:
        s_vol = 66  # 低波自满
    elif vix <= 22.0:
        s_vol = clamp_score(34 + (vix - 13.5) * 2.6)
    else:
        s_vol = clamp_score(56 + (vix - 22.0) * 2.4)

    s_credit = clamp_score((hy_spread - 2.4) * 19.0)
    s_stress = clamp_score(s_vol * 0.55 + s_credit * 0.45)

    # 加权综合得分（25 + 20 + 15 + 20 + 20 = 100%）
    composite_score = clamp_score(
        s_buffett * 0.25
        + s_cape * 0.20
        + s_curve * 0.15
        + s_dma200 * 0.20
        + s_stress * 0.20
    )

    regime = classify_regime(composite_score)
    now_bj_dt = datetime.now(timezone.utc).astimezone(BJ_TZ)
    now_bj_str = now_bj_dt.strftime("%Y-%m-%d %H:%M 北京时间")

    history = prev.get("history", [])
    stamp_label = now_bj_dt.strftime("%m/%d %H:%M")
    day_label = now_bj_dt.strftime("%m/%d")
    if history and history[-1].get("day") == day_label:
        history[-1]["date"] = stamp_label
        history[-1]["score"] = composite_score
    else:
        history.append({"day": day_label, "date": stamp_label, "score": composite_score})
    history = history[-10:]

    payload = {
        "updatedAt": now_bj_str,
        "compositeScore": composite_score,
        "riskLevel": regime["level"],
        "stance": regime["stance"],
        "badgeClass": regime["badgeClass"],
        "color": regime["color"],
        "summary": "对齐 US_Stock_Crash_Monitor 五维框架（估值、CAPE、美债利差、200日均线乖离、波动/信用），面向 VOO / QQQ 监测系统性脆弱度。",
        "raw": {
            "buffett_base": base_buffett,
            "buffett_ratio": buffett_ratio,
            "shiller_cape": shiller_cape,
            "t10y2y": round(t10y2y, 2),
            "spy_200dma_ext": spy_ext,
            "qqq_200dma_ext": qqq_ext,
            "vix": round(vix, 2),
            "hy_spread": round(hy_spread, 2),
        },
        "factors": [
            {
                "id": "buffett",
                "weight": "25%",
                "title": "巴菲特指标",
                "subTitle": "Wilshire 5000 / GDP",
                "value": f"{buffett_ratio:.1f}%",
                "score": s_buffett,
                "status": "估值显著偏高" if buffett_ratio >= 180 else "估值适中",
                "note": f"GDP {gdp_dt or '季报'} · 历史均值 ~115%",
                "tvSymbol": "FOREXCOM:SPXUSD",
            },
            {
                "id": "cape",
                "weight": "20%",
                "title": "席勒 CAPE",
                "subTitle": "10年周期调整市盈率",
                "value": f"{shiller_cape:.1f}x",
                "score": s_cape,
                "status": "长期赔率偏低" if shiller_cape >= 32 else "估值中性",
                "note": "历史中位数 ~16x · 锚定 VOO/QQQ 远期回报",
                "tvSymbol": "NASDAQ:NDX",
            },
            {
                "id": "curve",
                "weight": "15%",
                "title": "10Y–2Y 期限利差",
                "subTitle": "美债曲线形态",
                "value": f"{t10y2y:+.2f}%",
                "score": s_curve,
                "status": "曲线偏平/再陡峭敏感区" if t10y2y < 0.5 else "曲线正常陡峭",
                "note": f"FRED T10Y2Y ({t10y2y_dt or '最新'})",
                "tvSymbol": "TVC:US10Y-TVC:US02Y",
            },
            {
                "id": "dma200",
                "weight": "20%",
                "title": "200日均线乖离",
                "subTitle": f"SPY {spy_ext:+.1f}% · QQQ {qqq_ext:+.1f}%",
                "value": f"{avg_ext:+.1f}%",
                "score": s_dma200,
                "status": "均线乖离偏大" if abs(avg_ext) >= 10 else "贴近200日均线",
                "note": f"日线锚 {spy_stats['date'] if spy_stats else '最新'} · 监控趋势拉伸",
                "tvSymbol": "NASDAQ:QQQ",
            },
            {
                "id": "stress",
                "weight": "20%",
                "title": "VIX & 高收益利差",
                "subTitle": "波动率与信用利差",
                "value": f"{vix:.1f} / {hy_spread:.2f}%",
                "score": s_stress,
                "status": "信用利差偏紧" if hy_spread < 3.5 else "信用利差走阔",
                "note": f"VIX ({vix_dt or '最新'}) · HY ({hy_dt or '最新'})",
                "tvSymbol": "TVC:VIX",
            },
        ],
        "history": history,
    }

    OUT_FILE.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Done: Crash Monitor Pro score={composite_score} ({regime['level']})")


if __name__ == "__main__":
    main()
