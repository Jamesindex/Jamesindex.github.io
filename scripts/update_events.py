import hashlib
import json
import os
import re
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
EVENTS_FILE = ROOT_DIR / "events.json"

# 雅虎财经多频道官方 RSS 源（覆盖头条、美股、科技、宏观经济、财报）
YAHOO_RSS_FEEDS = [
    ("头条", "https://finance.yahoo.com/rss/topstories"),
    ("股市", "https://finance.yahoo.com/topic/stock-market-news/rss"),
    ("经济", "https://finance.yahoo.com/topic/economic-news/rss"),
    ("科技", "https://finance.yahoo.com/topic/tech/rss"),
    ("财报", "https://finance.yahoo.com/topic/earnings/rss"),
]

# 高信号宏观与科技焦点权重关键词
PRIORITY_KEYWORDS = [
    "fed", "fomc", "powell", "cpi", "pce", "inflation", "treasury", "yield", "rate",
    "nvidia", "nvda", "broadcom", "avgo", "tsmc", "tsm", "ai", "semiconductor", "chip",
    "apple", "microsoft", "google", "meta", "amazon", "tesla", "earnings", "jobs", "payroll"
]

# 固定宏观锚点保底池（确保 FOMC / CPI / PCE 等硬核日程不被挤掉）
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
    }
]


def fetch_yahoo_news(max_per_feed: int = 8) -> list[dict]:
    collected = []
    seen_titles = set()

    for category, url in YAHOO_RSS_FEEDS:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                xml_bytes = resp.read()
            root = ET.fromstring(xml_bytes)

            for item in root.findall(".//item")[:max_per_feed]:
                raw_title = (item.findtext("title") or "").strip()
                if not raw_title:
                    continue
                norm_key = raw_title.lower()
                if norm_key in seen_titles:
                    continue
                seen_titles.add(norm_key)

                raw_desc = re.sub(r"<[^>]+>", "", (item.findtext("description") or "")).strip()
                pub_raw = (item.findtext("pubDate") or "").strip()
                pub_mmdd = ""
                if pub_raw:
                    try:
                        dt = parsedate_to_datetime(pub_raw)
                        pub_mmdd = dt.strftime("%m/%d")
                    except Exception:
                        pub_mmdd = ""

                text_blob = f"{raw_title} {raw_desc}".lower()
                score = sum(2 for kw in PRIORITY_KEYWORDS if kw in text_blob)
                if category in {"经济", "财报"}:
                    score += 1

                collected.append({
                    "category": category,
                    "title": raw_title,
                    "summary": raw_desc[:220],
                    "pubMmdd": pub_mmdd,
                    "score": score,
                })
        except Exception:
            continue

    collected.sort(key=lambda x: x["score"], reverse=True)
    return collected


def summarize_with_llm(news_list: list[dict], today_str: str, tomorrow_str: str) -> list[dict]:
    api_key = (os.environ.get("LLM_API_KEY") or "").strip()
    if not api_key or not news_list:
        return []

    base_url = (os.environ.get("LLM_BASE_URL") or "https://api.openai.com/v1").rstrip("/")
    model = (os.environ.get("LLM_MODEL") or "gpt-4o-mini").strip()

    prompt = (
        f"今天是 {today_str}。请从以下雅虎财经最新资讯中，筛选提炼 2 到 3 条最影响美股大盘、美债利率或 AI/半导体板块的今日核心热点。\n"
        "严格输出合法 JSON 数组，不要包含 markdown 代码块，每项结构如下：\n"
        '{"id":"yh-短英文标识","title":"中文热点标题(<=18字)","startDate":"' + today_str + '",'
        '"endDate":"' + tomorrow_str + '","displayTime":"Yahoo · 今日热点",'
        '"tagClass":"text-sky-300 或 text-amber-300 或 text-emerald-300",'
        '"summary":"一句话核心逻辑与对美债/科技股的影响(<=55字)"}\n\n'
        f"雅虎财经资讯：\n{json.dumps(news_list[:18], ensure_ascii=False)}"
    )

    payload = {
        "model": model,
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": "你是严谨的跨资产财经资讯提炼助手，仅输出合法 JSON 数组。"},
            {"role": "user", "content": prompt},
        ],
    }

    req = urllib.request.Request(
        f"{base_url}/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        content = (body["choices"][0]["message"]["content"] or "").strip()
        content = re.sub(r"^```(?:json)?\s*|\s*```$", "", content, flags=re.I).strip()
        arr = json.loads(content)
        if not isinstance(arr, list):
            return []

        results = []
        for idx, item in enumerate(arr[:3]):
            if not isinstance(item, dict) or not item.get("title"):
                continue
            tag = item.get("tagClass") if item.get("tagClass") in {"text-sky-300", "text-amber-300", "text-emerald-300"} else "text-amber-300"
            results.append({
                "id": f"yh-llm-{today_str}-{idx+1}",
                "title": str(item["title"]).strip()[:24],
                "startDate": today_str,
                "endDate": tomorrow_str,
                "displayTime": str(item.get("displayTime") or "Yahoo · 热点").strip()[:20],
                "tagClass": tag,
                "summary": str(item.get("summary") or "").strip()[:85],
            })
        return results
    except Exception:
        return []


def build_rule_based_yahoo_events(news_list: list[dict], today_str: str, tomorrow_str: str) -> list[dict]:
    """未配置大模型 Key 时，直接从高权重雅虎财经头条生成结构化滚动卡片"""
    tag_map = {
        "经济": "text-sky-300",
        "头条": "text-amber-300",
        "股市": "text-amber-300",
        "科技": "text-emerald-300",
        "财报": "text-emerald-300",
    }
    events = []
    for item in news_list[:3]:
        digest = hashlib.md5(item["title"].encode("utf-8")).hexdigest()[:6]
        cat = item["category"]
        time_tag = f"Yahoo {cat}" + (f" · {item['pubMmdd']}" if item["pubMmdd"] else "")
        desc = item["summary"] if item["summary"] else "关注雅虎财经日内市场主线与板块波动反馈。"
        events.append({
            "id": f"yh-{today_str}-{digest}",
            "title": f"[{cat}] {item['title'][:46]}",
            "startDate": today_str,
            "endDate": tomorrow_str,
            "displayTime": time_tag,
            "tagClass": tag_map.get(cat, "text-amber-300"),
            "summary": desc[:95] + ("..." if len(desc) > 95 else ""),
        })
    return events


def main() -> None:
    now_utc = datetime.now(timezone.utc)
    today_str = now_utc.strftime("%Y-%m-%d")
    tomorrow_str = (now_utc + timedelta(days=1)).strftime("%Y-%m-%d")

    # 1. 拉取最新雅虎财经资讯
    yahoo_news = fetch_yahoo_news(max_per_feed=8)

    # 2. 生成当日滚动雅虎热点（最多 3 条）
    rolling_events = summarize_with_llm(yahoo_news, today_str, tomorrow_str)
    if not rolling_events:
        rolling_events = build_rule_based_yahoo_events(yahoo_news, today_str, tomorrow_str)
    rolling_events = rolling_events[:3]

    # 3. 筛选未过期的官方宏观日程锚点（FOMC、CPI、PCE 等，按时间升序取最近 3 条）
    upcoming_macros = sorted(
        [ev for ev in CORE_MACRO_ANCHORS if ev["endDate"] >= today_str],
        key=lambda x: x["startDate"]
    )[:3]

    # 4. 官方宏观锚点在前，雅虎财经滚动热点在后（合计最多 6 条，3 列两行刚好排满）
    final_events = upcoming_macros + rolling_events

    # 5. 极端断网兜底：保留原有未过期事件
    if not final_events and EVENTS_FILE.exists():
        try:
            old = json.loads(EVENTS_FILE.read_text(encoding="utf-8"))
            final_events = [x for x in old if isinstance(x, dict) and x.get("endDate", "") >= today_str][:6]
        except Exception:
            pass

    EVENTS_FILE.write_text(
        json.dumps(final_events, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Done: {len(upcoming_macros)} macro anchors + {len(rolling_events)} Yahoo news for {today_str}.")


if __name__ == "__main__":
    main()
