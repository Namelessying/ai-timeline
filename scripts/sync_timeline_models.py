#!/usr/bin/env python3
"""自动同步全球与国产一线大模型最新发版记录（models.dev + OpenRouter -> timeline-data.json & timeline-data.js）"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
import urllib.request
from pathlib import Path

MODELS_DEV_URL = "https://models.dev/api.json"
OPENROUTER_URL = "https://openrouter.ai/api/v1/models"

# 一手官方厂商映射（仅保留主流前沿厂商，避免第三方转接商/微调镜像污染）
MODELS_DEV_PROVIDERS = {
    "openai": ("OpenAI", "openai", "global"),
    "anthropic": ("Anthropic", "anthropic", "global"),
    "google": ("Google DeepMind", "google", "global"),
    "meta": ("Meta", "meta", "global"),
    "xai": ("xAI", "xai", "global"),
    "mistral": ("Mistral AI", "mistral", "global"),
    "nvidia": ("NVIDIA", "nvidia", "global"),
    "thinkingmachines": ("Thinking Machines", "thinking-machines", "global"),
    "deepseek": ("DeepSeek", "deepseek", "china"),
    "alibaba": ("阿里通义", "qianwen", "china"),
    "zhipuai": ("智谱AI (Z.ai)", "z-ai", "china"),
    "moonshotai": ("月之暗面", "moonshot", "china"),
    "minimax": ("MiniMax", "minimax", "china"),
    "volcengine": ("字节跳动", "bytedance", "china"),
    "tencent-tokenhub": ("腾讯混元", "tencent", "china"),
    "stepfun": ("阶跃星辰", "stepfun", "china"),
    "xiaomi": ("小米", "xiaomi-mimo", "china"),
}

OPENROUTER_PREFIXES = {
    "openai/": ("OpenAI", "openai", "global"),
    "anthropic/": ("Anthropic", "anthropic", "global"),
    "google/": ("Google DeepMind", "google", "global"),
    "meta/": ("Meta", "meta", "global"),
    "meta-llama/": ("Meta", "meta", "global"),
    "x-ai/": ("xAI", "xai", "global"),
    "mistralai/": ("Mistral AI", "mistral", "global"),
    "nvidia/": ("NVIDIA", "nvidia", "global"),
    "thinkingmachines/": ("Thinking Machines", "thinking-machines", "global"),
    "deepseek/": ("DeepSeek", "deepseek", "china"),
    "qwen/": ("阿里通义", "qianwen", "china"),
    "z-ai/": ("智谱AI (Z.ai)", "z-ai", "china"),
    "moonshotai/": ("月之暗面", "moonshot", "china"),
    "minimax/": ("MiniMax", "minimax", "china"),
    "bytedance/": ("字节跳动", "bytedance", "china"),
    "bytedance-seed/": ("字节跳动", "bytedance", "china"),
    "baidu/": ("百度", "baidu", "china"),
    "tencent/": ("腾讯混元", "tencent", "china"),
    "stepfun/": ("阶跃星辰", "stepfun", "china"),
    "xiaomi/": ("小米", "xiaomi-mimo", "china"),
}

NOISE_RE = re.compile(
    r"(:free|:batch|:tee|:nitro|:extended|:beta|latest|healthcare|legal|character|"
    r"abliterated|heretic|embed|tts|asr|audio|translate|highspeed|ultraspeed|prime|"
    r"contributor|custom tools|vision exp|base$|macaron|daybreak|live preview|"
    r"deep research|imagine|lyria|voxtral|codestral|ministral|flash-lite|non-reasoning|"
    r"\bmt\b|realtime|transcribe|diarize|moderation|guard|safeguard|search)",
    re.IGNORECASE,
)

# 防止第三方托管商混入 models.dev 的其他厂商目录（如 alibaba/volcengine/tencent-tokenhub 托管他厂模型）
CROSS_HOST_KEYWORDS = {
    "alibaba": ("glm", "kimi", "deepseek", "minimax", "claude", "gpt", "gemini"),
    "mistral": ("glm", "deepseek", "kimi", "qwen"),
    "thinkingmachines": ("qwen", "kimi", "deepseek", "glm", "nemotron", "llama"),
}
REQUIRED_KEYWORDS = {
    "volcengine": ("doubao", "seed"),
    "tencent-tokenhub": ("hunyuan", "hy3", "hy4", "hy-"),
    "nvidia": ("nemotron", "switchyard"),
    "thinkingmachines": ("inkling",),
}

MILESTONE_RE = re.compile(
    r"(gpt-\d+(\.\d+)?(\s|$)|astra|opus|fable|mythos|sonnet\s*\d|gemini\s*\d(\.\d+)?\s*(pro|neon|ultra)|"
    r"deepseek-?[vr]\d|qwen\s*\d(\.\d+)?[\s-]*max|kimi\s*k\d|glm-\d|minimax-?m\d(\.\d+)?$|grok\s*\d|"
    r"llama\s*\d|muse\s*(wonder|ember)$|mistral\s*large|step\s*\d+$|mimo-v\d.*pro|hy\d)",
    re.IGNORECASE,
)


def fetch_json(url: str, timeout: int = 18) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "namelessying-ai-timeline-sync/2.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def norm_key(name: str) -> str:
    s = re.sub(r"^[^:]+:\s*", "", str(name or "")).lower()
    s = re.sub(r"\([^)]*\)", "", s)
    s = re.sub(r"\b(preview|exp|experimental|it|instruct|chat|thinking|reasoning)\b", "", s)
    return re.sub(r"[^a-z0-9]", "", s)


def format_ctx(n: int | float | None) -> str:
    if not n or n <= 0:
        return ""
    if n >= 1_000_000:
        val = n / 1_000_000
        return f"{val:.2f}".rstrip("0").rstrip(".") + "M"
    if n >= 1000:
        return f"{round(n / 1000)}K"
    return str(int(n))


def is_duplicate(candidate: dict, existing: list[dict]) -> bool:
    ck = norm_key(candidate["model"])
    if not ck:
        return True
    try:
        cd = dt.date.fromisoformat(candidate["date"])
    except ValueError:
        return True

    for item in existing:
        ek = norm_key(item["model"])
        if ck == ek:
            return True
        if item["provider"] == candidate["provider"]:
            # 同厂商且名称高度包含，且日期在 35 天内（如 GPT-6.2 Astra vs GPT-6.2 (Astra & Sol)）
            raw_existing = re.sub(r"[^a-z0-9]", "", item["model"].lower())
            if ck in raw_existing or ek in ck:
                try:
                    ed = dt.date.fromisoformat(item["date"])
                    if abs((cd - ed).days) <= 35:
                        return True
                except ValueError:
                    pass
    return False


def collect_live_candidates(cutoff_date: str) -> list[dict]:
    candidates: list[dict] = []

    # 1. 拉取 models.dev 官方发布日期目录
    try:
        md = fetch_json(MODELS_DEV_URL)
        for pid, (company, provider, camp) in MODELS_DEV_PROVIDERS.items():
            pinfo = md.get(pid) or {}
            cross_ban = CROSS_HOST_KEYWORDS.get(pid, ())
            req_kw = REQUIRED_KEYWORDS.get(pid, ())
            for mid, m in (pinfo.get("models") or {}).items():
                rd = str(m.get("release_date") or "").strip()
                if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", rd) or rd < cutoff_date:
                    continue
                name = str(m.get("name") or mid).strip()
                low = f"{mid} {name}".lower()
                if NOISE_RE.search(low):
                    continue
                if cross_ban and any(b in low for b in cross_ban):
                    continue
                if req_kw and not any(k in low for k in req_kw):
                    continue
                ctx = format_ctx((m.get("limit") or {}).get("context"))
                open_w = bool(m.get("open_weights"))
                reasoning = bool(m.get("reasoning"))
                tier = "milestone" if MILESTONE_RE.search(name) else "major"
                tag = "开源推理" if (open_w and reasoning) else ("开源权重" if open_w else ("深度思考" if reasoning else "自动同步"))
                desc = f"{company}最新发布的{'开源' if open_w else '旗舰'}{'推理' if reasoning else ''}模型{f'，支持{ctx}上下文窗口' if ctx else ''}，由models.dev自动同步归档。"
                candidates.append({
                    "id": f"sync-{provider}-{norm_key(name)}",
                    "date": rd,
                    "model": name,
                    "company": company,
                    "provider": provider,
                    "type": camp,
                    "tier": tier,
                    "context": ctx or "256K",
                    "openWeights": open_w,
                    "tag": tag,
                    "source": "live",
                    "desc": desc,
                })
    except Exception as exc:
        print(f"[warn] models.dev fetch skipped: {exc}", file=sys.stderr)

    # 2. 拉取 OpenRouter 公开最新模型目录补充
    try:
        or_data = fetch_json(OPENROUTER_URL).get("data") or []
        for item in or_data:
            mid = str(item.get("id") or "")
            if not mid or mid.startswith("~") or NOISE_RE.search(mid):
                continue
            created = item.get("created") or 0
            if not created:
                continue
            rd = dt.datetime.fromtimestamp(created, tz=dt.timezone.utc).strftime("%Y-%m-%d")
            if rd < cutoff_date:
                continue
            matched = next((v for p, v in OPENROUTER_PREFIXES.items() if mid.startswith(p)), None)
            if not matched:
                continue
            company, provider, camp = matched
            raw_name = re.sub(r"^[^:]+:\s*", "", str(item.get("name") or mid)).strip()
            if NOISE_RE.search(raw_name):
                continue
            ctx = format_ctx(item.get("context_length"))
            open_w = bool(re.search(r"open|llama|qwen|deepseek|glm|mimo|mistral|nemotron", raw_name, re.I))
            tier = "milestone" if MILESTONE_RE.search(raw_name) else "major"
            desc = f"{company}最新上线前沿型号{f'，支持{ctx}上下文窗口' if ctx else ''}，由OpenRouter实时目录自动发现归档。"
            candidates.append({
                "id": f"sync-{provider}-{norm_key(raw_name)}",
                "date": rd,
                "model": raw_name,
                "company": company,
                "provider": provider,
                "type": camp,
                "tier": tier,
                "context": ctx or "256K",
                "openWeights": open_w,
                "tag": "实时同步",
                "source": "live",
                "desc": desc,
            })
    except Exception as exc:
        print(f"[warn] OpenRouter fetch skipped: {exc}", file=sys.stderr)

    return candidates


def resolve_data_dir(arg: str | None) -> Path:
    if arg:
        return Path(arg).resolve()
    root = Path(__file__).resolve().parent.parent
    if (root / "frontend" / "timeline-curated.json").exists():
        return root / "frontend"
    return root


def main() -> int:
    parser = argparse.ArgumentParser(description="同步AI大模型时间轴数据")
    parser.add_argument("--data-dir", help="包含 timeline-curated.json 的目录")
    parser.add_argument("--cutoff", default="2026-11-25", help="增量抓取起始日期（YYYY-MM-DD）")
    parser.add_argument("--offline", action="store_true", help="离线模式：仅根据 curated 档案重新生成 JS/JSON")
    args = parser.parse_args()

    data_dir = resolve_data_dir(args.data_dir)
    curated_path = data_dir / "timeline-curated.json"
    out_json = data_dir / "timeline-data.json"
    out_js = data_dir / "timeline-data.js"

    curated = json.loads(curated_path.read_text(encoding="utf-8"))
    meta = dict(curated["meta"])
    models = list(curated["models"])

    # 保留此前已自动同步进 timeline-data.json 的历史 live 记录（防止上游短暂下架丢失）
    if out_json.exists():
        try:
            prev = json.loads(out_json.read_text(encoding="utf-8"))
            for item in prev.get("models") or []:
                if item.get("source") == "live" and not is_duplicate(item, models):
                    models.append(item)
        except Exception:
            pass

    newly_added = []
    if not args.offline:
        for cand in sorted(collect_live_candidates(args.cutoff), key=lambda x: x["date"]):
            if not is_duplicate(cand, models):
                models.append(cand)
                newly_added.append(cand)

    # 自动补齐未来年份（如2027年）的年度元信息
    for m in models:
        y = m["date"][:4]
        if y not in meta["years"]:
            meta["years"][y] = {"title": f"{y}前沿演进", "sub": f"{y}年全球与国产大模型持续自动追踪归档"}

    models.sort(key=lambda x: (x["date"], 0 if x.get("tier") == "milestone" else 1, x["model"].lower()))

    if newly_added:
        meta["snapshotDate"] = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).strftime("%Y-%m-%d")

    payload = {"meta": meta, "models": models}
    out_json.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    js_text = (
        "/* 2022–2026+ 全球与国产前沿大模型时间轴数据（由 scripts/sync_timeline_models.py 自动生成，请勿手改） */\n"
        f"window.TIMELINE_META = {json.dumps(meta, ensure_ascii=False, indent=2)};\n"
        f"window.TIMELINE_YEARS_META = window.TIMELINE_META.years;\n"
        f"window.TIMELINE_MODELS = {json.dumps(models, ensure_ascii=False, indent=2)};\n"
    )
    out_js.write_text(js_text, encoding="utf-8")

    print(f"[ok] {data_dir}: total={len(models)}, newly_added={len(newly_added)}, snapshot={meta['snapshotDate']}")
    for x in newly_added:
        print(f"  + {x['date']} | {x['company']} | {x['model']} ({x['context']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
