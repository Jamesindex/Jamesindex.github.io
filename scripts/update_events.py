import json
from datetime import datetime, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
EVENTS_FILE = ROOT_DIR / "events.json"

# 后续锚点补齐池（当现有未过期事件不足 3 条时自动补入，去重按 id）
UPCOMING_POOL = [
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


def main() -> None:
    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    existing = []
    if EVENTS_FILE.exists():
        try:
            data = json.loads(EVENTS_FILE.read_text(encoding="utf-8"))
            if isinstance(data, list):
                existing = data
        except Exception:
            existing = []

    # 1. 过滤掉已过期的事件
    active = [
        item for item in existing
        if not item.get("endDate") or item["endDate"] >= today_str
    ]

    # 2. 若未过期事件不足 3 条，从补齐池中补充未来事件
    seen_ids = {item.get("id") for item in active if item.get("id")}
    for cand in UPCOMING_POOL:
        if len(active) >= 3:
            break
        if cand["id"] not in seen_ids and cand["endDate"] >= today_str:
            active.append(cand)
            seen_ids.add(cand["id"])

    # 3. 按 startDate 排序并写回
    active.sort(key=lambda x: x.get("startDate", ""))
    EVENTS_FILE.write_text(
        json.dumps(active, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8"
    )
    print(f"Updated {EVENTS_FILE.name} with {len(active)} active events (as of {today_str}).")


if __name__ == "__main__":
    main()
