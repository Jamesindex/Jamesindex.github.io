import hashlib
import html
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

FINANCIAL_JUICE_HOME = "https://www.financialjuice.com/home"

# 备选 RSS 源（当 FinancialJuice 动态页未返回可解析条目时自动补充）
BACKUP_RSS_FEEDS = [
    ("焦点标的", "https://feeds.finance.yahoo.com/rss/2.0/headline?s=^GSPC,^NDX,NVDA,AVGO,TSM,MSFT,GOOGL,TLT&region=US&lang=en-US"),
    ("雅虎头条", "https://finance.yahoo.com/rss/topstories"),
]

PRIORITY_KEYWORDS = [
    "fed", "fomc", "powell", "cpi", "pce", "inflation", "treasury", "yield", "rate",
    "nvidia", "nvda", "broadcom", "avgo", "tsmc", "tsm", "ai", "semiconductor", "chip",
    "apple", "microsoft", "google", "meta", "amazon", "tesla", "earnings", "jobs", "payroll",
    "oil", "gold", "ecb", "boj", "tariff", "gdp"
]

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


def http_get_text(url: str, timeout: int = 12) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
    for enc in ("utf-8", "gb18030", "latin-1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="ignore")


def clean_text(s: str) -> str:
    s = html.unescape(re.sub(r"<[^>]+>", " ", s or ""))
    return re.sub(r"\s+", " ", s).strip()


def fetch_financial_juice(limit: int = 15) -> list[dict]:
    items = []
    seen = set()

    try:
        page_html = http_get_text(FINANCIAL_JUICE_HOME, timeout=15)
        print(f"[FJ] fetched home html length={len(page_html)}")

        # 1. 尝试从内嵌 JSON / script 文本中提取 headline / title 字段
        for m in re.finditer(r'"(?:headline|title|newsTitle)"\s*:\s*"([^"]{12,180})"', page_html):
            title = clean_text(m.group(1))
            key = title.lower()
            if key and key not in seen and not key.startswith("financialjuice"):
                seen.add(key)
                items.append({
                    "category": "FinancialJuice",
                    "title": title,
                    "summary": "",
                    "pubMmdd": "",
                })
                if len(items) >= limit:
                    break

        # 2. 补充提取页面中长度适中的快讯标题/段落片段
        if len(items) < limit:
            for tag_match in re.finditer(r"<(?:a|h[1-6]|li|p|div|span)[^>]*>(.*?)</(?:a|h[1-6]|li|p|div|span)>", page_html, flags=re.S | re.I):
                txt = clean_text(tag_match.group(1))
                if 20 <= len(txt) <= 160:
                    lower_txt = txt.lower()
                    if any(kw in lower_txt for kw in PRIORITY_KEYWORDS):
                        if lower_txt not in seen and "cookie" not in lower_txt and "sign in" not in lower_txt:
                            seen.add(lower_txt)
                            items.append({
                                "category": "FinancialJuice",
                                "title": txt,
                                "summary": "",
                                "pubMmdd": "",
                            })
                            if len(items) >= limit:
                                break

        print(f"[FJ] extracted {len(items)} candidate headlines")
    except Exception as exc:
        print(f"[FJ WARN] fetch failed: {exc}")

    scored = []
    for it in items:
        blob = f"{it['title']} {it['summary']}".lower()
        score = sum(2 for kw in PRIORITY_KEYWORDS if kw in blob) + 2
        scored.append({**it, "score": score})

    scored.sort(key=lambda x: x["score"], reverse=True)
    return scored


def fetch_backup_rss(max_per_feed: int = 6) -> list[dict]:
    collected = []
    seen = set()

    for category, url in BACKUP_RSS_FEEDS:
        try:
            xml_text = http_get_text(url, timeout=12)
            root = ET.fromstring(xml_text.encode("utf-8"))
            rss_items = root.findall(".//item")
            print(f"[RSS-BACKUP] {category}: parsed {len(rss_items)} items")

            count = 0
            for item in rss_items:
                if count >= max_per_feed:
                    break
                title = clean_text(item.findtext("title") or "")
                if not title or title.lower() in seen:
                    continue
                seen.add(title.lower())
                desc = clean_text(item.findtext("description") or "")[:200]
                pub_raw = (item.findtext("pubDate") or "").strip()
                pub_mmdd = ""
                if pub_raw:
                    try:
                        pub_mmdd = parsedate_to_datetime(pub_raw).strftime("%m/%d")
                    except Exception:
                        pub_mmdd = ""

                blob = f"{title} {desc}".lower()
                score = sum(2 for kw in PRIORITY_KEYWORDS if kw in blob)
                collected.append({
                    "category": category,
                    "title": title,
                    "summary": desc,
                    "pubMmdd": pub_mmdd,
                    "score": score,
                })
                count += 1
        except Exception as exc:
            print(f"[RSS-BACKUP WARN] {category} failed: {exc}")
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
        f"今天是 {today_str}。请从以下 FinancialJuice / 财经快讯中，提炼最多 3 条最影响美股大盘、美债利率或 AI/半导体板块的核心快讯。\n"
        "严格输出合法 JSON 数组，不要包含 markdown 代码块，每项结构如下：\n"
        '{"id":"fj-短英文标识","title":"中文快讯标题(<=18字)","startDate":"' + today_str + '",'
        '"endDate":"' + tomorrow_str + '","displayTime":"FJ 快讯",'
        '"tagClass":"text-sky-300 或 text-amber-300 或 text-emerald-300",'
        '"summary":"一句话核心逻辑与对美债/科技股的影响(<=55字)"}\n\n'
        f"快讯列表：\n{json.dumps(news_list[:18], ensure_ascii=False)}"
    )

    payload = {
        "model": model,
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": "你是严谨的跨资产快讯提炼助手，仅输出合法 JSON 数组。"},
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

        out = []
        for idx, item in enumerate(arr[:3]):
            if not isinstance(item, dict) or not item.get("title"):
                continue
            tag = item.get("tagClass") if item.get("tagClass") in {"text-sky-300", "text-amber-300", "text-emerald-300"} else "text-amber-300"
            out.append({
                "id": f"fj-llm-{today_str}-{idx+1}",
                "title": str(item["title"]).strip()[:24],
                "startDate": today_str,
                "endDate": tomorrow_str,
                "displayTime": str(item.get("displayTime") or "FJ 快讯").strip()[:20],
                "tagClass": tag,
                "summary": str(item.get("summary") or "").strip()[:85],
            })
        print(f"[LLM] extracted {len(out)} items")
        return out
    except Exception as exc:
        print(f"[LLM WARN] failed: {exc}")
        return []


def build_rule_based_events(news_list: list[dict], today_str: str, tomorrow_str: str) -> list[dict]:
    tag_map = {
        "FinancialJuice": "text-amber-300",
        "焦点标的": "text-emerald-300",
        "雅虎头条": "text-sky-300",
    }
    events = []
    for item in news_list[:3]:
        digest = hashlib.md5(item["title"].encode("utf-8")).hexdigest()[:6]
        cat = item["category"]
        badge = "FJ 快讯" if cat == "FinancialJuice" else cat
        if item.get("pubMmdd"):
            badge = f"{badge} · {item['pubMmdd']}"
        desc = item["summary"] if item["summary"] else "跟踪盘中突发快讯、利率与科技股定价反馈。"
        events.append({
            "id": f"fj-{today_str}-{digest}",
            "title": f"[{cat}] {item['title'][:46]}",
            "startDate": today_str,
            "endDate": tomorrow_str,
            "displayTime": badge,
            "tagClass": tag_map.get(cat, "text-amber-300"),
            "summary": desc[:95] + ("..." if len(desc) > 95 else ""),
        })
    return events


def main() -> None:
    now_utc = datetime.now(timezone.utc)
    today_str = now_utc.strftime("%Y-%m-%d")
    tomorrow_str = (now_utc + timedelta(days=1)).strftime("%Y-%m-%d")

    fj_items = fetch_financial_juice(limit=15)
    news_list = fj_items if fj_items else fetch_backup_rss(max_per_feed=6)

    rolling_events = summarize_with_llm(news_list, today_str, tomorrow_str)
    if not rolling_events:
        rolling_events = build_rule_based_events(news_list, today_str, tomorrow_str)
    rolling_events = rolling_events[:3]

    upcoming_macros = sorted(
        [ev for ev in CORE_MACRO_ANCHORS if ev["endDate"] >= today_str],
        key=lambda x: x["startDate"]
    )[:3]

    final_events = upcoming_macros + rolling_events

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
    print(f"Done: {len(upcoming_macros)} macro anchors + {len(rolling_events)} rolling events (fj={len(fj_items)}) for {today_str}.")


if __name__ == "__main__":
    main()
