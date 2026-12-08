import hashlib
import html
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
EVENTS_FILE = ROOT_DIR / "events.json"
BJ_TZ = timezone(timedelta(hours=8))

# 仅保留免费可读的财经与科技源（已移除 MarketWatch，避免订阅/注册弹窗）
NEWS_FEEDS = [
    ("CNBC 财经", "https://www.cnbc.com/id/10000664/device/rss/rss.html"),
    ("CNBC 科技", "https://www.cnbc.com/id/19854910/device/rss/rss.html"),
    ("CNBC 市场", "https://www.cnbc.com/id/20910258/device/rss/rss.html"),
    ("Yahoo 聚合", "https://news.google.com/rss/search?q=when:24h+site:finance.yahoo.com+(Fed+OR+Nvidia+OR+Treasury+OR+AI+OR+CPI+OR+Nasdaq)&hl=en-US&gl=US&ceid=US:en"),
]

# 白名单：必须至少命中其中一个词才放行
REQUIRED_FINANCE_KEYWORDS = [
    "fed", "fomc", "powell", "cpi", "pce", "inflation", "treasury", "yield", "rate", "rates",
    "bond", "bonds", "dollar", "forex", "stock", "stocks", "market", "markets", "wall street",
    "s&p", "nasdaq", "dow", "etf", "index", "equity", "equities", "hedge fund", "wall st",
    "nvidia", "nvda", "broadcom", "avgo", "tsmc", "tsm", "amd", "intel", "micron", "asml",
    "ai", "semiconductor", "chip", "chips", "data center", "cloud", "hyperscaler",
    "apple", "aapl", "microsoft", "msft", "google", "googl", "meta", "amazon", "amzn", "tesla", "tsla",
    "earnings", "revenue", "guidance", "buyback", "ipo", "merger", "antitrust", "export",
    "jobs", "payroll", "unemployment", "gdp", "recession", "tariff", "tariffs",
    "oil", "crude", "brent", "wti", "gold", "silver", "copper", "bitcoin", "crypto", "ecb", "boj"
]

# 黑名单：剔除个人家务/遗产/情感问答类内容
NOISE_KEYWORDS = [
    "husband", "wife", "grandmother", "grandfather", "will and", "ghosted",
    "divorce", "marriage", "wedding", "boyfriend", "girlfriend", "inheritance",
    "my mother-in-law", "my father-in-law", "estranged", "child support", "alimony"
]

# 高权重排序加分词
HIGH_PRIORITY_KEYWORDS = [
    "fed", "fomc", "powell", "cpi", "pce", "treasury", "yield",
    "nvidia", "nvda", "broadcom", "avgo", "tsmc", "tsm", "ai", "semiconductor", "chip"
]

# 完整保留原有固定宏观日程池（按日期自动过滤已过期节点）
CORE_MACRO_ANCHORS = [
    {
        "id": "fomc-2026-12",
        "title": "FOMC 议息与点阵图",
        "startDate": "2026-12-08",
        "endDate": "2026-12-09",
        "displayTime": "12/08–12/09",
        "tagClass": "text-sky-300",
        "summary": "看利率决议声明、SEP 点阵图路径与发布会措辞；影响美债长短端、美元及纳指估值。"
    },
    {
        "id": "cpi-2026-11",
        "title": "美国 11 月 CPI 发布",
        "startDate": "2026-12-10",
        "endDate": "2026-12-10",
        "displayTime": "12/10 08:30 ET",
        "tagClass": "text-amber-300",
        "summary": "紧跟 FOMC 次日落地，重点看核心商品与服务通胀粘性；影响降息定价与盘前波动率。"
    },
    {
        "id": "pce-2026-11",
        "title": "美国 PCE 物价指数",
        "startDate": "2026-12-23",
        "endDate": "2026-12-23",
        "displayTime": "12/23 08:30 ET",
        "tagClass": "text-emerald-300",
        "summary": "联储核心通胀锚点与年末流动性窗口交汇，观察实际消费与通胀降温节奏。"
    },
    {
        "id": "cpi-2026-12",
        "title": "美国 12 月 CPI 发布",
        "startDate": "2027-01-13",
        "endDate": "2027-01-13",
        "displayTime": "01/13 08:30 ET",
        "tagClass": "text-amber-300",
        "summary": "开年首份通胀成绩单，检验年初定价与长端美债方向。"
    },
    {
        "id": "fomc-2027-01",
        "title": "FOMC 议息会议",
        "startDate": "2027-01-26",
        "endDate": "2027-01-27",
        "displayTime": "01/26–01/27",
        "tagClass": "text-sky-300",
        "summary": "2027 年首场议息窗口，观察政策表态与市场流动性预期。"
    },
    {
        "id": "pce-2026-12",
        "title": "美国 12 月 PCE 物价",
        "startDate": "2027-01-29",
        "endDate": "2027-01-29",
        "displayTime": "01/29 08:30 ET",
        "tagClass": "text-emerald-300",
        "summary": "观察年末消费韧性与核心服务通胀回落斜率，验证一季度降息预期。"
    }
]


def clean_text(raw: str) -> str:
    txt = html.unescape(re.sub(r"<[^>]+>", " ", raw or ""))
    return re.sub(r"\s+", " ", txt).strip()


def contains_word(blob: str, kw: str) -> bool:
    if len(kw) <= 3 and kw.isalpha():
        return re.search(rf"\b{re.escape(kw)}\b", blob) is not None
    return kw in blob


def fetch_realtime_news(limit: int = 6) -> list[dict]:
    collected = []
    seen_titles = set()

    for channel, url in NEWS_FEEDS:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (compatible; RSSReader/1.0; +https://github.com)",
                "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                xml_bytes = resp.read()
            root = ET.fromstring(xml_bytes)
            items = root.findall(".//item")
            print(f"[FEED] {channel}: parsed {len(items)} items")

            for item in items:
                title = clean_text(item.findtext("title") or "")
                title = re.sub(r"\s+-\s+Yahoo Finance$", "", title, flags=re.I).strip()
                desc = clean_text(item.findtext("description") or "")
                link = (item.findtext("link") or "").strip()
                pub_raw = (item.findtext("pubDate") or "").strip()

                if not title or len(title) < 12:
                    continue
                norm_key = title.lower()
                if norm_key in seen_titles:
                    continue

                blob = f"{title} {desc}".lower()

                if any(nk in blob for nk in NOISE_KEYWORDS):
                    continue

                if not any(contains_word(blob, kw) for kw in REQUIRED_FINANCE_KEYWORDS):
                    continue

                seen_titles.add(norm_key)

                pub_time_str = ""
                sort_ts = 0.0
                if pub_raw:
                    try:
                        dt = parsedate_to_datetime(pub_raw)
                        sort_ts = dt.timestamp()
                        pub_time_str = dt.astimezone(BJ_TZ).strftime("%m/%d %H:%M")
                    except Exception:
                        pub_time_str = ""

                kw_score = sum(3 for kw in HIGH_PRIORITY_KEYWORDS if contains_word(blob, kw))

                if "news.google.com" in url or len(desc) < 18 or desc.lower().startswith(title[:20].lower()):
                    real_summary = f"Source: {channel} · Click card to open full article."
                else:
                    real_summary = desc[:112] + ("..." if len(desc) > 115 else "")

                digest = hashlib.md5(title.encode("utf-8")).hexdigest()[:6]
                tag_color = "text-sky-300" if "CNBC" in channel else "text-emerald-300"

                collected.append({
                    "id": f"news-{digest}",
                    "channel": channel,
                    "title": title,
                    "summary": real_summary,
                    "link": link or "https://finance.yahoo.com",
                    "displayTime": pub_time_str or channel,
                    "tagClass": tag_color,
                    "score": kw_score,
                    "sortTs": sort_ts,
                })
        except Exception as exc:
            print(f"[FEED WARN] {channel} failed: {exc}")
            continue

    collected.sort(key=lambda x: (x["sortTs"] > 0, round(x["sortTs"] / 7200), x["score"]), reverse=True)

    results = []
    for it in collected[:limit]:
        it.pop("score", None)
        it.pop("sortTs", None)
        results.append(it)
    return results


def main() -> None:
    now_utc = datetime.now(timezone.utc)
    now_bj = now_utc.astimezone(BJ_TZ)
    today_str = now_utc.strftime("%Y-%m-%d")
    updated_at_str = now_bj.strftime("%Y-%m-%d %H:%M 北京时间")

    upcoming_macros = sorted(
        [ev for ev in CORE_MACRO_ANCHORS if ev["endDate"] >= today_str],
        key=lambda x: x["startDate"]
    )[:6]

    realtime_news = fetch_realtime_news(limit=6)

    if not realtime_news and EVENTS_FILE.exists():
        try:
            old_data = json.loads(EVENTS_FILE.read_text(encoding="utf-8"))
            if isinstance(old_data, dict) and isinstance(old_data.get("news"), list):
                realtime_news = old_data["news"][:6]
        except Exception:
            pass

    output_payload = {
        "updatedAt": updated_at_str,
        "baseDate": today_str,
        "macros": upcoming_macros,
        "news": realtime_news,
    }

    EVENTS_FILE.write_text(
        json.dumps(output_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Done: preserved {len(upcoming_macros)} fixed macros + {len(realtime_news)} realtime news.")


if __name__ == "__main__":
    main()
