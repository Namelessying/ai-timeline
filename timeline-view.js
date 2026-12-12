/* ==========================================================================
   AI Model Timeline v2 · 双轨上下交错精密年鉴（AI-Daily 与 ai-timeline 共用引擎）
   - 按日用月份交替色带区分 · 按月用年份交替色带区分 · 中轴贯穿（上轨国际 / 下轨国产）
   - 智能搜索弹窗（一键搜厂商或搜模型定位跳转）· 无厂商聚光灯条
   - 月/年书脊手风琴收缩 · 仅展最新 · 时光巡航 · 紧凑模式 · 液态滑块 · 3D微倾光晕
   - 多模型横向PK对比 · 同厂历代演进谱系抽屉 · OpenRouter实时增量同步
   ========================================================================== */
(() => {
  const MONO_PROVIDERS = new Set(['openai', 'tencent', 'xai', 'xiaomi-mimo']);
  const DARK_TILE_PROVIDERS = new Set(['moonshot']);
  const PNG_PROVIDERS = new Set(['thinking-machines']);
  const LIVE_CACHE_KEY = 'namelessying_timeline_live_v2';
  const LIVE_CACHE_TTL_MS = 60 * 60 * 1000;

  const OR_PREFIX_MAP = {
    'openai/': { company: 'OpenAI', provider: 'openai', type: 'global' },
    'anthropic/': { company: 'Anthropic', provider: 'anthropic', type: 'global' },
    'google/': { company: 'Google DeepMind', provider: 'google', type: 'global' },
    'meta/': { company: 'Meta', provider: 'meta', type: 'global' },
    'meta-llama/': { company: 'Meta', provider: 'meta', type: 'global' },
    'x-ai/': { company: 'xAI', provider: 'xai', type: 'global' },
    'mistralai/': { company: 'Mistral AI', provider: 'mistral', type: 'global' },
    'nvidia/': { company: 'NVIDIA', provider: 'nvidia', type: 'global' },
    'thinkingmachines/': { company: 'Thinking Machines', provider: 'thinking-machines', type: 'global' },
    'deepseek/': { company: 'DeepSeek', provider: 'deepseek', type: 'china' },
    'qwen/': { company: '阿里通义', provider: 'qianwen', type: 'china' },
    'z-ai/': { company: '智谱AI (Z.ai)', provider: 'z-ai', type: 'china' },
    'moonshotai/': { company: '月之暗面', provider: 'moonshot', type: 'china' },
    'minimax/': { company: 'MiniMax', provider: 'minimax', type: 'china' },
    'bytedance/': { company: '字节跳动', provider: 'bytedance', type: 'china' },
    'bytedance-seed/': { company: '字节跳动', provider: 'bytedance', type: 'china' },
    'baidu/': { company: '百度', provider: 'baidu', type: 'china' },
    'tencent/': { company: '腾讯混元', provider: 'tencent', type: 'china' },
    'stepfun/': { company: '阶跃星辰', provider: 'stepfun', type: 'china' },
    'xiaomi/': { company: '小米', provider: 'xiaomi-mimo', type: 'china' }
  };

  const NOISE_RE = /(:free|:batch|:tee|:nitro|:extended|:beta|latest|healthcare|legal|character|abliterated|heretic|embed|tts|asr|audio|translate|highspeed|ultraspeed|prime|contributor|custom tools|vision exp|base$|macaron|daybreak|live preview|deep research|imagine|lyria|voxtral|codestral|ministral|flash-lite|non-reasoning|\bmt\b|realtime|transcribe|diarize|moderation|guard)/i;
  const MILESTONE_RE = /(gpt-\d+(\.\d+)?(\s|$)|astra|opus|fable|mythos|sonnet\s*\d|gemini\s*\d(\.\d+)?\s*(pro|neon|ultra)|deepseek-?[vr]\d|qwen\s*\d(\.\d+)?[\s-]*max|kimi\s*k\d|glm-\d|minimax-?m\d(\.\d+)?$|grok\s*\d|llama\s*\d|muse\s*(wonder|ember)$|mistral\s*large|step\s*\d+$|mimo-v\d.*pro|hy\d)/i;

  const esc = s => String(s || '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  function normKey(name) {
    return String(name || '').replace(/^[^:]+:\s*/, '').toLowerCase()
      .replace(/\([^)]*\)/g, '')
      .replace(/\b(preview|exp|experimental|it|instruct|chat|thinking|reasoning)\b/g, '')
      .replace(/[^a-z0-9]/g, '');
  }

  function ctxToNum(ctx) {
    if (!ctx) return 32;
    const s = String(ctx).toUpperCase();
    const n = parseFloat(s) || 32;
    return s.includes('M') ? n * 1000 : n;
  }

  function formatCtx(n) {
    if (!n || n <= 0) return '';
    if (n >= 1000000) return String(+(n / 1000000).toFixed(2)) + 'M';
    if (n >= 1000) return Math.round(n / 1000) + 'K';
    return String(Math.round(n));
  }

  function initTimeline() {
    const root = document.getElementById('tl2-root');
    if (!root || root.dataset.mounted === '1') return;
    root.dataset.mounted = '1';

    const mode = root.dataset.mode || 'embedded'; // 'standalone' | 'embedded'
    const iconBase = root.dataset.iconBase || (mode === 'standalone' ? 'assets/providers/' : 'vendor/providers/');
    const META = window.TIMELINE_META || {
      snapshotDate: '2026-12-12',
      years: window.TIMELINE_YEARS_META || {},
      monthEn: ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'],
      providerColors: {}
    };

    const initHash = location.hash.replace('#', '');
    const state = {
      scale: ['day', 'month', 'year'].includes(initHash) ? initHash : 'month',
      camp: 'all',
      onlyOss: false,
      query: '',
      providerFilter: '',
      compact: false,
      collapsed: new Set(),
      compareIds: [],
      cruising: false,
      cruiseSpeed: 1,
      cruiseRaf: 0,
      rendered: false,
      models: (window.TIMELINE_MODELS || []).slice()
    };

    // 加载 1 小时内缓存的前端实时发现新模型
    try {
      const cached = JSON.parse(localStorage.getItem(LIVE_CACHE_KEY) || 'null');
      if (cached && Array.isArray(cached.items) && Date.now() - cached.ts < LIVE_CACHE_TTL_MS) {
        const seen = new Set(state.models.map(m => normKey(m.model)));
        cached.items.forEach(item => {
          const k = normKey(item.model);
          if (k && !seen.has(k)) { seen.add(k); state.models.push(item); }
        });
      }
    } catch (_) {}

    function brandColor(provider) {
      return (META.providerColors || {})[provider] || '#0d9488';
    }

    function iconHtml(provider, company) {
      const ext = PNG_PROVIDERS.has(provider) ? 'png' : 'svg';
      const url = iconBase + provider + '.' + ext;
      const cls = ['tl2-ico', DARK_TILE_PROVIDERS.has(provider) ? 'on-dark' : '', MONO_PROVIDERS.has(provider) ? 'is-mono' : ''].filter(Boolean).join(' ');
      return `<span class="${cls}" title="${esc(company)}"><img src="${url}" alt="${esc(company)}" /></span>`;
    }

    // ===== 渲染整体骨架 =====
    root.className = 'tl2-app ' + (mode === 'standalone' ? 'is-standalone' : 'is-embedded');
    root.innerHTML = `
      <div class="tl2-topbar">
        ${mode === 'standalone' ? `
          <div class="tl2-brand">
            <div class="tl2-brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14h4l3-8 4 12 3-7h4"/></svg>
            </div>
            <div>
              <div class="tl2-brand-title">
                <span>AI大模型时间轴</span>
                <span class="tl2-kicker">2022–2026+</span>
              </div>
              <div class="tl2-brand-sub" id="tl2-sub">双轨上下交错 · 按日用月分 / 按月用年分 · 支持自动同步最新模型</div>
            </div>
          </div>
        ` : ''}

        <div class="tl2-controls" ${mode === 'embedded' ? 'style="width:100%;justify-content:space-between"' : ''}>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <div class="tl2-seg" id="tl2-scale-ctrl" role="group" aria-label="时间刻度">
              <button type="button" data-scale="day" aria-pressed="false">按日(月分)</button>
              <button type="button" data-scale="month" aria-pressed="true">按月(年分)</button>
              <button type="button" data-scale="year" aria-pressed="false">按年对照</button>
            </div>
            <div class="tl2-seg" id="tl2-camp-ctrl" role="group" aria-label="阵营筛选">
              <button type="button" data-camp="all" aria-pressed="true">双轨全部</button>
              <button type="button" data-camp="global" aria-pressed="false">仅国际</button>
              <button type="button" data-camp="china" aria-pressed="false">仅国产</button>
            </div>
            <button type="button" class="tl2-btn" id="tl2-oss-btn" aria-pressed="false">开源权重</button>
          </div>

          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <button type="button" class="tl2-search-trigger" id="tl2-search-btn" title="搜索任意厂商或模型（快捷键 /）">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              <span id="tl2-search-label">搜索模型 / 厂商</span>
              <span class="tl2-kbd" id="tl2-search-kbd">${mode === 'standalone' ? '⌘K' : '/'}</span>
            </button>
            <button type="button" class="tl2-btn" id="tl2-sync-btn" title="直连OpenRouter实时检测最新上线模型">
              <span class="tl2-live-dot"></span><span>同步最新</span>
            </button>
            ${mode === 'standalone' ? `
              <a class="tl2-btn tl2-primary-link" href="https://aidaily.namelessying.xin/" target="_blank" rel="noopener noreferrer">AI Daily ↗</a>
              <button type="button" class="tl2-btn" id="tl2-mode-btn" title="切换亮暗模式（快捷键D）" aria-label="切换亮暗模式">◐</button>
            ` : ''}
          </div>
        </div>
      </div>

      <div class="tl2-railbar">
        <div class="tl2-rail-left">
          <span style="color:var(--tl2-muted);font-weight:720;font-size:11.5px">年份跳转</span>
          <div id="tl2-year-jumps" style="display:flex;gap:5px;flex-wrap:wrap"></div>
          <button type="button" class="tl2-nav-sm" id="tl2-jump-start" title="回到起点">⇤</button>
          <button type="button" class="tl2-nav-sm" id="tl2-prev" title="向左滑动">←</button>
          <button type="button" class="tl2-nav-sm" id="tl2-next" title="向右滑动">→</button>
          <button type="button" class="tl2-nav-sm" id="tl2-jump-end" title="跳至最新">⇥</button>
        </div>

        <div class="tl2-rail-right">
          <button type="button" class="tl2-mini-pill" id="tl2-fold-latest" title="把历史旧分组折成书脊，仅聚焦最新2组">⚡ 仅展最新</button>
          <button type="button" class="tl2-mini-pill" id="tl2-fold-all" title="一键全部折叠/展开书脊（快捷键C）">▤ 全部收缩</button>
          <button type="button" class="tl2-mini-pill" id="tl2-compact-btn" title="折叠/展开卡片简介">≡ 紧凑模式</button>
          <button type="button" class="tl2-mini-pill" id="tl2-cruise-btn" title="自动巡航漫游2022–2026（快捷键Space）">▶ 时光巡航</button>
          <span class="tl2-lane-key gl">▲ 国际</span>
          <span class="tl2-lane-key cn">▼ 国产</span>
          <span class="tl2-count" id="tl2-count"></span>
        </div>
      </div>

      <div class="tl2-progress-strip" id="tl2-progress-strip" title="点击进度条快速定位">
        <div class="tl2-progress-fill" id="tl2-progress-fill"></div>
      </div>

      <div class="tl2-stage">
        <aside class="tl2-lane-rail" aria-hidden="true">
          <div class="tl2-rail-top">区段</div>
          <div class="tl2-rail-lbl north" id="tl2-rail-north">国际前沿</div>
          <div class="tl2-rail-mid">轴</div>
          <div class="tl2-rail-lbl south" id="tl2-rail-south">国产主力</div>
        </aside>
        <div class="tl2-viewport" id="tl2-viewport" tabindex="0" aria-label="双轨横向模型发布时间轴">
          <div class="tl2-track" id="tl2-track"></div>
        </div>
      </div>
    `;

    // 挂载全局浮层到 body（避免被 embedded 容器 overflow:hidden 裁切）
    function ensureGlobalOverlays() {
      if (document.getElementById('tl2-global-overlays')) return;
      const box = document.createElement('div');
      box.id = 'tl2-global-overlays';
      box.innerHTML = `
        <div class="tl2-cruise-hud" id="tl2-cruise-hud">
          <span class="tl2-radar"></span>
          <strong id="tl2-hud-lbl">正在时光巡航…</strong>
          <button type="button" class="tl2-hud-btn" id="tl2-speed-btn">1× 速度</button>
          <button type="button" class="tl2-hud-btn" id="tl2-pause-btn">暂停</button>
        </div>

        <div class="tl2-pk-tray" id="tl2-pk-tray">
          <span style="font-size:12px;font-weight:800;color:var(--tl2-accent)">模型PK</span>
          <div id="tl2-pk-chips" style="display:flex;gap:5px;flex-wrap:wrap"></div>
          <button type="button" class="tl2-mini-pill is-on" id="tl2-open-pk">立即对比</button>
          <button type="button" class="tl2-mini-pill" id="tl2-clear-pk">清空</button>
        </div>

        <div class="tl2-modal-bg" id="tl2-search-modal-bg">
          <div class="tl2-search-modal" role="dialog" aria-label="搜索大模型或厂商">
            <div class="tl2-sm-head">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" style="color:var(--tl2-accent);flex-shrink:0"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              <input type="search" id="tl2-sm-input" class="tl2-sm-input" placeholder="输入模型名、厂商、标签、上下文（如 GPT-6 / DeepSeek / 开源 / 1M）…" autocomplete="off" />
              <button type="button" class="tl2-mini-pill" id="tl2-sm-apply">在时间轴筛选</button>
              <button type="button" class="tl2-mini-pill" id="tl2-sm-close">Esc</button>
            </div>
            <div class="tl2-sm-body">
              <div>
                <div class="tl2-sm-sec-title">
                  <span>按厂商筛选（点击即刻切换）</span>
                  <button type="button" class="tl2-mini-pill" id="tl2-sm-reset" style="height:22px;font-size:10.5px">重置全部筛选</button>
                </div>
                <div class="tl2-lab-grid" id="tl2-sm-labs"></div>
              </div>
              <div>
                <div class="tl2-sm-sec-title">
                  <span id="tl2-sm-res-title">匹配模型（点击直接定位并高亮）</span>
                </div>
                <div class="tl2-res-list" id="tl2-sm-results"></div>
              </div>
            </div>
          </div>
        </div>

        <div class="tl2-modal-bg" id="tl2-pk-modal-bg">
          <div class="tl2-pk-modal" role="dialog" aria-label="大模型横向参数PK">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
              <div>
                <h2 style="margin:0;font-size:19px;font-weight:820">大模型横向参数PK</h2>
                <p style="margin:3px 0 0;font-size:12.5px;color:var(--tl2-muted)">对比发布日期跨度、上下文窗口容量、开源权重与核心突破</p>
              </div>
              <button type="button" class="tl2-mini-pill" id="tl2-close-pk">关闭 ✕</button>
            </div>
            <div class="tl2-pk-grid" id="tl2-pk-grid"></div>
          </div>
        </div>

        <div class="tl2-drawer-bg" id="tl2-drawer-bg"></div>
        <aside class="tl2-drawer" id="tl2-drawer" aria-label="模型详情与同厂演进谱系">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding-bottom:14px;border-bottom:1px solid var(--tl2-line)">
            <div id="tl2-drawer-head"></div>
            <button type="button" class="tl2-mini-pill" id="tl2-drawer-close">✕</button>
          </div>
          <div id="tl2-drawer-body"></div>
        </aside>

        <div class="tl2-toast" id="tl2-toast"></div>
      `;
      document.body.appendChild(box);
    }
    ensureGlobalOverlays();

    const viewport = document.getElementById('tl2-viewport');
    const track = document.getElementById('tl2-track');
    const progressFill = document.getElementById('tl2-progress-fill');
    const yearJumps = document.getElementById('tl2-year-jumps');
    const countEl = document.getElementById('tl2-count');
    const toastEl = document.getElementById('tl2-toast');

    function showToast(msg) {
      toastEl.textContent = msg;
      toastEl.classList.add('show');
      clearTimeout(showToast._t);
      showToast._t = setTimeout(() => toastEl.classList.remove('show'), 2800);
    }

    function syncGliders() {
      root.querySelectorAll('.tl2-seg').forEach(seg => {
        let glider = seg.querySelector('.tl2-seg-glider');
        if (!glider) {
          glider = document.createElement('span');
          glider.className = 'tl2-seg-glider';
          seg.prepend(glider);
        }
        const active = seg.querySelector('button[aria-pressed="true"]');
        if (active && active.offsetWidth > 0) {
          glider.style.width = active.offsetWidth + 'px';
          glider.style.transform = `translateX(${active.offsetLeft}px)`;
        }
      });
    }

    function getFiltered() {
      const q = state.query.trim().toLowerCase();
      return state.models
        .filter(d => state.camp === 'all' || d.type === state.camp)
        .filter(d => !state.onlyOss || d.openWeights)
        .filter(d => !state.providerFilter || d.provider === state.providerFilter)
        .filter(d => {
          if (!q) return true;
          const hay = [d.model, d.company, d.provider, d.tag, d.desc, d.date, d.context, d.openWeights ? '开源 open' : '闭源'].join(' ').toLowerCase();
          return hay.includes(q);
        })
        .sort((a, b) => a.date.localeCompare(b.date));
    }

    function updateSearchTriggerUI() {
      const btn = document.getElementById('tl2-search-btn');
      const lbl = document.getElementById('tl2-search-label');
      const kbd = document.getElementById('tl2-search-kbd');
      const has = Boolean(state.query.trim() || state.providerFilter);
      btn.classList.toggle('has-filter', has);
      if (has) {
        const labName = state.providerFilter ? (state.models.find(m => m.provider === state.providerFilter)?.company || state.providerFilter) : '';
        const text = [labName, state.query.trim()].filter(Boolean).join(' · ');
        lbl.textContent = text;
        kbd.className = 'tl2-filter-clear';
        kbd.textContent = '×';
        kbd.title = '清除搜索与厂商筛选';
      } else {
        lbl.textContent = '搜索模型 / 厂商';
        kbd.className = 'tl2-kbd';
        kbd.textContent = mode === 'standalone' ? '⌘K' : '/';
        kbd.title = '';
      }
    }

    function cardHtml(d, dateLabel, delayIdx) {
      const color = brandColor(d.provider);
      const isMile = d.tier === 'milestone';
      const isPicked = state.compareIds.includes(d.id);
      const delay = Math.min(delayIdx * 16, 260);
      return `
        <article class="tl2-card ${isMile ? 'is-milestone' : ''}" data-id="${esc(d.id)}" style="--brand-color:${color};--tl2-delay:${delay}ms">
          <div class="tl2-c-head">
            <div class="tl2-c-brand">
              ${iconHtml(d.provider, d.company)}
              <div class="tl2-c-titles">
                <h3>${esc(d.model)}</h3>
                <div class="tl2-c-comp">${esc(d.company)}</div>
              </div>
            </div>
            ${dateLabel ? `<span class="tl2-c-date">${esc(dateLabel)}</span>` : ''}
          </div>
          <p class="tl2-c-desc">${esc(d.desc)}</p>
          <div class="tl2-c-foot">
            <div class="tl2-c-tags">
              ${isMile ? '<span class="tl2-tg mile">旗舰</span>' : ''}
              ${d.context ? `<span class="tl2-tg ctx">${esc(d.context)}</span>` : ''}
              ${d.openWeights ? '<span class="tl2-tg oss">开源</span>' : ''}
              ${d.source === 'live' ? '<span class="tl2-tg live">同步</span>' : ''}
              ${d.tag ? `<span class="tl2-tg note">${esc(d.tag)}</span>` : ''}
            </div>
            <button type="button" class="tl2-pk-btn ${isPicked ? 'is-picked' : ''}" data-pk-id="${esc(d.id)}" title="加入横向参数PK">${isPicked ? '✓已选' : '+PK'}</button>
          </div>
        </article>`;
    }

    function buildSpineHtml(key, badge, title, list) {
      const uniq = [...new Set(list.map(x => x.provider))].slice(0, 4);
      return `
        <div class="tl2-spine" data-unfold="${esc(key)}" title="点击展开「${esc(title)}」">
          <span class="tl2-spine-badge">${esc(badge)}</span>
          <div class="tl2-spine-title">${esc(title)}</div>
          <div class="tl2-spine-logos">${uniq.map(p => iconHtml(p, p)).join('')}</div>
          <div class="tl2-spine-foot">
            <span>${list.length}款</span>
            <span class="tl2-spine-arrow">▸</span>
          </div>
        </div>`;
    }

    function buildSplitCol(tickText, list, colIdx, showDatePill, cardCounter) {
      let north = [], south = [];
      if (state.camp === 'all') {
        north = list.filter(x => x.type === 'global');
        south = list.filter(x => x.type === 'china');
      } else {
        if (colIdx % 2 === 0) north = list;
        else south = list;
      }
      const hasMile = list.some(x => x.tier === 'milestone');
      const wide = list.length >= 3 || hasMile;
      return `
        <div class="tl2-split-col ${wide ? 'wide' : ''}">
          <div class="tl2-north ${north.length ? 'has-items' : ''}">
            ${north.length
              ? `<div class="tl2-lane-scroll">${north.map(d => cardHtml(d, showDatePill ? d.date.slice(5) : '', cardCounter.n++)).join('')}</div>`
              : '<div class="tl2-void"><span></span></div>'}
          </div>
          <div class="tl2-axis-cell">
            <div class="tl2-tick ${hasMile ? 'has-mile' : ''}">
              <span>${esc(tickText)}</span>
              <span class="cnt">${list.length}款</span>
            </div>
          </div>
          <div class="tl2-south ${south.length ? 'has-items' : ''}">
            ${south.length
              ? `<div class="tl2-lane-scroll">${south.map(d => cardHtml(d, showDatePill ? d.date.slice(5) : '', cardCounter.n++)).join('')}</div>`
              : '<div class="tl2-void"><span></span></div>'}
          </div>
        </div>`;
    }

    function renderDayByMonth(items) {
      const months = new Map();
      items.forEach(d => {
        const ym = d.date.slice(0, 7);
        if (!months.has(ym)) months.set(ym, []);
        months.get(ym).push(d);
      });
      let lastYear = '', idx = 0, colIdx = 0, html = '';
      const counter = { n: 0 };
      months.forEach((mList, ym) => {
        const [y, m] = ym.split('-');
        const mNum = Number(m);
        const isNewYear = y !== lastYear;
        lastYear = y;
        const key = 'day::' + ym;
        const folded = state.collapsed.has(key);
        const days = new Map();
        mList.forEach(d => {
          if (!days.has(d.date)) days.set(d.date, []);
          days.get(d.date).push(d);
        });
        let cols = '';
        days.forEach((dList, date) => {
          cols += buildSplitCol(`${mNum}月${Number(date.slice(8, 10))}日`, dList, colIdx++, false, counter);
        });
        const gl = mList.filter(x => x.type === 'global').length;
        const cn = mList.filter(x => x.type === 'china').length;
        const title = `${mNum}月 · ${META.monthEn[mNum - 1]}`;
        html += `
          <section class="tl2-band ${idx % 2 === 1 ? 'alt' : ''} ${isNewYear ? 'year-break' : ''} ${folded ? 'is-collapsed' : ''}" data-key="${esc(key)}" data-year="${y}" data-title="${y}年${mNum}月">
            ${buildSpineHtml(key, y, `${mNum}月`, mList)}
            <div class="tl2-watermark">${String(mNum).padStart(2, '0')}</div>
            <div class="tl2-band-head">
              <div class="tl2-band-title-wrap">
                <span class="tl2-year-badge ${isNewYear ? 'teal' : ''}">${y}</span>
                <span class="tl2-band-title">${esc(title)}</span>
                <span class="tl2-band-cnt">${mList.length}款（国际${gl} / 国产${cn}）</span>
                <button type="button" class="tl2-fold-btn" data-fold="${esc(key)}">⊟ 收缩</button>
              </div>
            </div>
            <div class="tl2-band-cols">${cols}</div>
          </section>`;
        idx++;
      });
      track.innerHTML = html;
    }

    function renderMonthByYear(items) {
      const years = new Map();
      items.forEach(d => {
        const y = d.date.slice(0, 4);
        if (!years.has(y)) years.set(y, []);
        years.get(y).push(d);
      });
      let idx = 0, colIdx = 0, html = '';
      const counter = { n: 0 };
      years.forEach((yList, y) => {
        const yMeta = (META.years && META.years[y]) || { title: y + '年', sub: '' };
        const key = 'month::' + y;
        const folded = state.collapsed.has(key);
        const months = new Map();
        yList.forEach(d => {
          const ym = d.date.slice(0, 7);
          if (!months.has(ym)) months.set(ym, []);
          months.get(ym).push(d);
        });
        let cols = '';
        months.forEach((mList, ym) => {
          const mNum = Number(ym.slice(5, 7));
          cols += buildSplitCol(`${mNum}月 ${META.monthEn[mNum - 1]}`, mList, colIdx++, true, counter);
        });
        const gl = yList.filter(x => x.type === 'global').length;
        const cn = yList.filter(x => x.type === 'china').length;
        html += `
          <section class="tl2-band year-break ${idx % 2 === 1 ? 'alt' : ''} ${folded ? 'is-collapsed' : ''}" data-key="${esc(key)}" data-year="${y}" data-title="${y} · ${esc(yMeta.title)}">
            ${buildSpineHtml(key, y, yMeta.title || y + '年', yList)}
            <div class="tl2-watermark">${y}</div>
            <div class="tl2-band-head">
              <div class="tl2-band-title-wrap">
                <span class="tl2-year-badge teal">${y}</span>
                <span class="tl2-band-title">${esc(yMeta.title)}</span>
                <span class="tl2-band-cnt">${yList.length}款（国际${gl} / 国产${cn}）</span>
                <span class="tl2-band-sub">${esc(yMeta.sub)}</span>
                <button type="button" class="tl2-fold-btn" data-fold="${esc(key)}">⊟ 收缩</button>
              </div>
            </div>
            <div class="tl2-band-cols">${cols}</div>
          </section>`;
        idx++;
      });
      track.innerHTML = html;
    }

    function renderYearCompare(items) {
      const years = new Map();
      items.forEach(d => {
        const y = d.date.slice(0, 4);
        if (!years.has(y)) years.set(y, []);
        years.get(y).push(d);
      });
      let idx = 0, html = '';
      const counter = { n: 0 };
      years.forEach((yList, y) => {
        const yMeta = (META.years && META.years[y]) || { title: y + '年', sub: '' };
        const key = 'year::' + y;
        const folded = state.collapsed.has(key);
        html += `
          <section class="tl2-band year-break ${idx % 2 === 1 ? 'alt' : ''} ${folded ? 'is-collapsed' : ''}" data-key="${esc(key)}" data-year="${y}" data-title="${y}年总览">
            ${buildSpineHtml(key, y, yMeta.title || y + '年', yList)}
            <div class="tl2-band-head">
              <div class="tl2-band-title-wrap">
                <span class="tl2-year-badge teal">${y}</span>
                <span class="tl2-band-title">${esc(yMeta.title)}</span>
                <span class="tl2-band-cnt">${yList.length}款</span>
                <button type="button" class="tl2-fold-btn" data-fold="${esc(key)}">⊟ 收缩</button>
              </div>
            </div>
            <div class="tl2-band-cols">${buildSplitCol(y + '全年', yList, idx, true, counter)}</div>
          </section>`;
        idx++;
      });
      track.innerHTML = html;
    }

    function syncFoldAllBtn() {
      const bands = Array.from(track.querySelectorAll('.tl2-band'));
      const allFolded = bands.length > 0 && bands.every(b => b.classList.contains('is-collapsed'));
      const btn = document.getElementById('tl2-fold-all');
      btn.classList.toggle('is-on', allFolded);
      btn.textContent = allFolded ? '⊞ 全部展开' : '▤ 全部收缩';
    }

    function updateProgress() {
      const max = viewport.scrollWidth - viewport.clientWidth;
      const pct = max > 0 ? Math.min(100, Math.max(0, (viewport.scrollLeft / max) * 100)) : 100;
      progressFill.style.width = pct.toFixed(1) + '%';
    }

    function render(jumpLatest = false) {
      const items = getFiltered();
      const gl = items.filter(x => x.type === 'global').length;
      const cn = items.filter(x => x.type === 'china').length;
      countEl.textContent = `共${items.length}款 · 快照${META.snapshotDate}`;

      const externalSub = document.getElementById('timeline-sub');
      if (externalSub) {
        const scaleName = state.scale === 'day' ? '按日(月分)' : state.scale === 'year' ? '按年对照' : '按月(年分)';
        externalSub.textContent = `共${items.length}款前沿模型（国际${gl} / 国产${cn}）· 当前：${scaleName} · 双轨对照 + 书脊收缩 + 实时同步`;
      }

      const railN = document.getElementById('tl2-rail-north');
      const railS = document.getElementById('tl2-rail-south');
      if (state.camp === 'all') {
        railN.textContent = '国际前沿';
        railS.textContent = '国产主力';
      } else {
        const base = state.camp === 'global' ? '国际波形' : '国产波形';
        railN.textContent = base + '·上';
        railS.textContent = base + '·下';
      }

      const years = [...new Set(items.map(d => d.date.slice(0, 4)))].sort();
      yearJumps.innerHTML = years.map(y => `<button type="button" class="tl2-yr-btn" data-y="${y}">${y}</button>`).join('');
      root.querySelectorAll('#tl2-scale-ctrl button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scale === state.scale)));
      root.querySelectorAll('#tl2-camp-ctrl button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.camp === state.camp)));
      updateSearchTriggerUI();

      if (!items.length) {
        track.innerHTML = '<div style="padding:48px 28px;color:var(--tl2-muted);font-size:13.5px">当前筛选条件下暂无匹配的模型发布记录，点击上方搜索框可重置筛选。</div>';
        syncFoldAllBtn();
        updateProgress();
        requestAnimationFrame(syncGliders);
        return;
      }

      if (state.scale === 'day') renderDayByMonth(items);
      else if (state.scale === 'year') renderYearCompare(items);
      else renderMonthByYear(items);

      state.rendered = true;
      syncFoldAllBtn();
      renderPkTray();

      requestAnimationFrame(() => {
        syncGliders();
        if (jumpLatest) viewport.scrollLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
        updateProgress();
      });
    }

    // ===== 智能搜索弹窗（搜厂商 + 搜模型一步定位） =====
    const smBg = document.getElementById('tl2-search-modal-bg');
    const smInput = document.getElementById('tl2-sm-input');
    const smLabs = document.getElementById('tl2-sm-labs');
    const smResults = document.getElementById('tl2-sm-results');
    const smResTitle = document.getElementById('tl2-sm-res-title');

    function renderSearchModal() {
      const q = smInput.value.trim().toLowerCase();
      // 1. 统计所有厂商
      const labMap = new Map();
      state.models.forEach(m => {
        if (!labMap.has(m.provider)) labMap.set(m.provider, { provider: m.provider, company: m.company, count: 0 });
        labMap.get(m.provider).count++;
      });
      const labs = [...labMap.values()]
        .sort((a, b) => b.count - a.count)
        .filter(l => !q || (l.company + ' ' + l.provider).toLowerCase().includes(q));

      smLabs.innerHTML = labs.map(l => `
        <button type="button" class="tl2-lab-item ${state.providerFilter === l.provider ? 'is-selected' : ''}" data-pick-lab="${esc(l.provider)}">
          ${iconHtml(l.provider, l.company)}
          <span class="tl2-lab-name">${esc(l.company)}</span>
          <span class="tl2-lab-num">${l.count}</span>
        </button>`).join('') || '<div style="font-size:12px;color:var(--tl2-muted)">无匹配厂商</div>';

      // 2. 匹配模型列表（按最新倒序）
      const hits = state.models
        .filter(m => !state.providerFilter || m.provider === state.providerFilter)
        .filter(m => {
          if (!q) return true;
          const hay = [m.model, m.company, m.provider, m.tag, m.desc, m.date, m.context, m.openWeights ? '开源 open' : '闭源'].join(' ').toLowerCase();
          return hay.includes(q);
        })
        .sort((a, b) => b.date.localeCompare(a.date));

      smResTitle.textContent = `匹配模型（共${hits.length}款，点击直接定位到时间轴）`;
      smResults.innerHTML = hits.slice(0, 80).map(m => `
        <button type="button" class="tl2-res-row" data-locate-id="${esc(m.id)}">
          <div class="tl2-res-left">
            ${iconHtml(m.provider, m.company)}
            <div>
              <div class="tl2-res-title">${esc(m.model)}</div>
              <div class="tl2-res-sub">${esc(m.company)} · ${esc(m.tag || '')}</div>
            </div>
          </div>
          <div class="tl2-res-right">
            ${m.context ? `<span class="tl2-tg ctx">${esc(m.context)}</span>` : ''}
            ${m.openWeights ? '<span class="tl2-tg oss">开源</span>' : ''}
            <span class="tl2-c-date">${esc(m.date)}</span>
          </div>
        </button>`).join('') || '<div style="padding:18px;text-align:center;color:var(--tl2-muted);font-size:12.5px">没有找到匹配的模型，试试换个关键词</div>';
    }

    function openSearchModal() {
      smInput.value = state.query;
      renderSearchModal();
      smBg.classList.add('open');
      setTimeout(() => smInput.focus(), 40);
    }

    function locateModelOnTrack(modelId) {
      closeAllModals();
      // 如果当前筛选隐藏了该模型，重置筛选确保找得到
      const m = state.models.find(x => x.id === modelId);
      if (!m) return;
      if (state.camp !== 'all' && m.type !== state.camp) state.camp = 'all';
      if (state.onlyOss && !m.openWeights) {
        state.onlyOss = false;
        document.getElementById('tl2-oss-btn').classList.remove('is-oss-on');
      }
      if (state.providerFilter && state.providerFilter !== m.provider) state.providerFilter = '';
      if (state.query) state.query = '';

      // 自动展开该模型所属的月/年书脊
      state.collapsed.delete('day::' + m.date.slice(0, 7));
      state.collapsed.delete('month::' + m.date.slice(0, 4));
      state.collapsed.delete('year::' + m.date.slice(0, 4));
      render(false);

      requestAnimationFrame(() => {
        const card = track.querySelector(`.tl2-card[data-id="${CSS.escape(modelId)}"]`);
        if (!card) return;
        const cRect = card.getBoundingClientRect();
        const vRect = viewport.getBoundingClientRect();
        viewport.scrollBy({ left: cRect.left - vRect.left - (vRect.width - cRect.width) / 2, behavior: 'smooth' });
        card.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        card.classList.remove('is-located');
        void card.offsetWidth;
        card.classList.add('is-located');
        setTimeout(() => card.classList.remove('is-located'), 2400);
      });
    }

    // ===== PK 对比与同厂谱系抽屉 =====
    const pkTray = document.getElementById('tl2-pk-tray');
    const pkBg = document.getElementById('tl2-pk-modal-bg');
    const drawer = document.getElementById('tl2-drawer');
    const drawerBg = document.getElementById('tl2-drawer-bg');

    function renderPkTray() {
      const picked = state.compareIds.map(id => state.models.find(m => m.id === id)).filter(Boolean);
      pkTray.classList.toggle('show', picked.length > 0);
      document.getElementById('tl2-pk-chips').innerHTML = picked.map(m => `
        <span class="tl2-picked-chip">${esc(m.model)}<button type="button" data-rm-pk="${esc(m.id)}">×</button></span>
      `).join('');
      track.querySelectorAll('.tl2-pk-btn').forEach(btn => {
        const on = state.compareIds.includes(btn.dataset.pkId);
        btn.classList.toggle('is-picked', on);
        btn.textContent = on ? '✓已选' : '+PK';
      });
    }

    function togglePk(id) {
      if (state.compareIds.includes(id)) {
        state.compareIds = state.compareIds.filter(x => x !== id);
      } else {
        if (state.compareIds.length >= 3) {
          showToast('最多同时对比3款模型，请先移除1款');
          return;
        }
        state.compareIds.push(id);
      }
      renderPkTray();
    }

    function openPkModal() {
      const picked = state.compareIds.map(id => state.models.find(m => m.id === id)).filter(Boolean);
      if (picked.length < 2) {
        showToast('请先悬停模型卡片点击+PK，至少选2款对比');
        return;
      }
      const maxCtx = Math.max(...picked.map(m => ctxToNum(m.context)), 128);
      document.getElementById('tl2-pk-grid').innerHTML = picked.map(m => {
        const pct = Math.max(12, Math.round((ctxToNum(m.context) / maxCtx) * 100));
        return `
          <div class="tl2-pk-card">
            <div style="display:flex;align-items:center;gap:10px">
              ${iconHtml(m.provider, m.company)}
              <div>
                <div style="font-size:15px;font-weight:820">${esc(m.model)}</div>
                <div style="font-size:12px;color:var(--tl2-muted)">${esc(m.company)}</div>
              </div>
            </div>
            <div style="font-family:var(--tl2-font-mono);font-size:12px;color:var(--tl2-accent);font-weight:700">发布日期：${esc(m.date)}</div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700">
                <span>上下文窗口</span><span style="font-family:var(--tl2-font-mono)">${esc(m.context || '未知')}</span>
              </div>
              <div class="tl2-ctx-bar"><div class="tl2-ctx-fill" style="width:${pct}%"></div></div>
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              <span class="tl2-tg ${m.type === 'china' ? 'mile' : 'ctx'}">${m.type === 'china' ? '国产主力' : '国际前沿'}</span>
              <span class="tl2-tg ${m.openWeights ? 'oss' : 'note'}">${m.openWeights ? '开源权重' : '闭源API'}</span>
              <span class="tl2-tg note">${m.tier === 'milestone' ? '★里程碑旗舰' : '重要迭代'}</span>
            </div>
            <p style="margin:0;font-size:12.5px;line-height:1.6;color:var(--tl2-text-2)">${esc(m.desc)}</p>
          </div>`;
      }).join('');
      pkBg.classList.add('open');
    }

    function openLineageDrawer(modelObj) {
      const lineage = state.models.filter(x => x.provider === modelObj.provider).sort((a, b) => b.date.localeCompare(a.date));
      const isPicked = state.compareIds.includes(modelObj.id);
      document.getElementById('tl2-drawer-head').innerHTML = `
        <div style="display:flex;align-items:center;gap:11px">
          ${iconHtml(modelObj.provider, modelObj.company)}
          <div>
            <h2 style="margin:0;font-size:17.5px;font-weight:820">${esc(modelObj.model)}</h2>
            <div style="font-size:12px;color:var(--tl2-muted);margin-top:2px">${esc(modelObj.company)} · ${esc(modelObj.date)}</div>
          </div>
        </div>`;
      document.getElementById('tl2-drawer-body').innerHTML = `
        <div style="margin-top:12px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <span class="tl2-mini-pill is-on">${modelObj.type === 'china' ? '国产主力' : '国际前沿'}</span>
          ${modelObj.context ? `<span class="tl2-mini-pill">上下文 ${esc(modelObj.context)}</span>` : ''}
          <span class="tl2-mini-pill">${modelObj.openWeights ? '开源权重' : '闭源API'}</span>
          <button type="button" class="tl2-mini-pill ${isPicked ? 'is-on' : ''}" id="tl2-dr-pk">${isPicked ? '✓ 已在PK栏' : '+ 加入PK'}</button>
          <button type="button" class="tl2-mini-pill" id="tl2-dr-filter-lab">只看该厂商</button>
        </div>
        <p style="margin:14px 0 0;font-size:13.5px;line-height:1.68;color:var(--tl2-text-2)">${esc(modelObj.desc)}</p>
        <h3 style="margin:18px 0 10px;font-size:12.5px;color:var(--tl2-muted)">${esc(modelObj.company)} 历代演进谱系（共${lineage.length}款，点击定位）</h3>
        <div>
          ${lineage.map(x => `
            <div class="tl2-lin-row ${x.id === modelObj.id ? 'cur' : ''}" data-lin-id="${esc(x.id)}">
              <div style="font-family:var(--tl2-font-mono);font-size:11px;color:var(--tl2-muted);flex:0 0 78px">${esc(x.date)}</div>
              <div>
                <div style="font-size:13px;font-weight:750">${esc(x.model)}</div>
                <div style="font-size:11.5px;color:var(--tl2-muted);margin-top:2px">${esc(x.tag || '')}${x.context ? ' · ' + esc(x.context) : ''}</div>
              </div>
            </div>`).join('')}
        </div>`;
      document.getElementById('tl2-dr-pk').addEventListener('click', () => {
        togglePk(modelObj.id);
        openLineageDrawer(modelObj);
      });
      document.getElementById('tl2-dr-filter-lab').addEventListener('click', () => {
        state.providerFilter = modelObj.provider;
        closeAllModals();
        render(true);
        showToast(`已筛选厂商：${modelObj.company}`);
      });
      document.getElementById('tl2-drawer-body').querySelectorAll('.tl2-lin-row').forEach(row => {
        row.addEventListener('click', () => locateModelOnTrack(row.dataset.linId));
      });
      drawer.classList.add('open');
      drawerBg.classList.add('open');
    }

    function closeAllModals() {
      smBg.classList.remove('open');
      pkBg.classList.remove('open');
      drawer.classList.remove('open');
      drawerBg.classList.remove('open');
    }

    // ===== 时光巡航自动播放 =====
    const cruiseHud = document.getElementById('tl2-cruise-hud');
    const cruiseBtn = document.getElementById('tl2-cruise-btn');
    function stopCruise() {
      state.cruising = false;
      cancelAnimationFrame(state.cruiseRaf);
      cruiseHud.classList.remove('show');
      cruiseBtn.classList.remove('is-cruising');
      cruiseBtn.textContent = '▶ 时光巡航';
    }
    function startCruise() {
      state.cruising = true;
      cruiseBtn.classList.add('is-cruising');
      cruiseBtn.textContent = '⏸ 巡航中';
      cruiseHud.classList.add('show');
      if (viewport.scrollLeft >= viewport.scrollWidth - viewport.clientWidth - 20) viewport.scrollLeft = 0;
      function step() {
        if (!state.cruising) return;
        viewport.scrollLeft += 1.65 * state.cruiseSpeed;
        const bands = Array.from(track.querySelectorAll('.tl2-band'));
        const midX = viewport.scrollLeft + viewport.clientWidth * 0.45;
        let curTitle = '2022–2026';
        for (const b of bands) {
          if (b.offsetLeft <= midX && b.offsetLeft + b.offsetWidth >= midX) {
            curTitle = b.dataset.title || b.dataset.year || curTitle;
            break;
          }
        }
        const pct = Math.round((viewport.scrollLeft / Math.max(1, viewport.scrollWidth - viewport.clientWidth)) * 100);
        document.getElementById('tl2-hud-lbl').textContent = `时光巡航 · ${curTitle}（${pct}%）`;
        if (viewport.scrollLeft >= viewport.scrollWidth - viewport.clientWidth - 2) {
          stopCruise();
          showToast('时光巡航已抵达最新前沿！');
          return;
        }
        state.cruiseRaf = requestAnimationFrame(step);
      }
      state.cruiseRaf = requestAnimationFrame(step);
    }

    // ===== 实时增量同步 OpenRouter 最新模型 =====
    async function syncLiveModels() {
      const btn = document.getElementById('tl2-sync-btn');
      btn.classList.add('is-loading');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8500);
      try {
        const resp = await fetch('https://openrouter.ai/api/v1/models', { signal: controller.signal });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const rows = (await resp.json()).data || [];
        const existing = new Set(state.models.map(m => normKey(m.model)));
        const cutoffSec = Date.parse('2026-11-25T00:00:00Z') / 1000;
        const added = [];
        for (const item of rows) {
          const id = String(item.id || '');
          if (!id || id.startsWith('~') || NOISE_RE.test(id)) continue;
          if ((item.created || 0) < cutoffSec) continue;
          const prefix = Object.keys(OR_PREFIX_MAP).find(p => id.startsWith(p));
          if (!prefix) continue;
          const rawName = String(item.name || id).replace(/^[^:]+:\s*/, '').trim();
          if (NOISE_RE.test(rawName)) continue;
          const k = normKey(rawName);
          if (!k || existing.has(k)) continue;
          existing.add(k);
          const info = OR_PREFIX_MAP[prefix];
          const date = new Date(item.created * 1000).toISOString().slice(0, 10);
          const ctx = formatCtx(item.context_length);
          added.push({
            id: 'live-' + info.provider + '-' + k,
            date,
            model: rawName,
            company: info.company,
            provider: info.provider,
            type: info.type,
            tier: MILESTONE_RE.test(rawName) ? 'milestone' : 'major',
            context: ctx || '256K',
            openWeights: /open|llama|qwen|deepseek|glm|mimo|mistral|nemotron/i.test(rawName),
            tag: '实时发现',
            source: 'live',
            desc: `${info.company}最新上线前沿型号${ctx ? `，支持${ctx}上下文窗口` : ''}，由OpenRouter实时目录自动发现归档。`
          });
        }
        if (added.length) {
          state.models = state.models.concat(added);
          try {
            localStorage.setItem(LIVE_CACHE_KEY, JSON.stringify({ ts: Date.now(), items: state.models.filter(m => m.source === 'live') }));
          } catch (_) {}
          render(true);
          showToast(`已从OpenRouter实时同步${added.length}款最新模型！`);
        } else {
          showToast(`已核验${rows.length}个云端条目，当前时间轴已是最新`);
        }
      } catch (_) {
        showToast(`离线降级：当前展示最新快照（${META.snapshotDate}）`);
      } finally {
        clearTimeout(timer);
        btn.classList.remove('is-loading');
      }
    }

    // ===== 事件绑定 =====
    document.getElementById('tl2-scale-ctrl').addEventListener('click', e => {
      const btn = e.target.closest('button[data-scale]');
      if (!btn) return;
      state.scale = btn.dataset.scale;
      render(true);
    });

    document.getElementById('tl2-camp-ctrl').addEventListener('click', e => {
      const btn = e.target.closest('button[data-camp]');
      if (!btn) return;
      state.camp = btn.dataset.camp;
      render(true);
    });

    document.getElementById('tl2-oss-btn').addEventListener('click', e => {
      state.onlyOss = !state.onlyOss;
      e.currentTarget.setAttribute('aria-pressed', String(state.onlyOss));
      e.currentTarget.classList.toggle('is-oss-on', state.onlyOss);
      render(false);
    });

    document.getElementById('tl2-search-btn').addEventListener('click', e => {
      if (e.target.classList.contains('tl2-filter-clear')) {
        state.query = '';
        state.providerFilter = '';
        render(true);
        showToast('已清除搜索与厂商筛选');
        return;
      }
      openSearchModal();
    });

    smInput.addEventListener('input', renderSearchModal);
    document.getElementById('tl2-sm-apply').addEventListener('click', () => {
      state.query = smInput.value.trim();
      closeAllModals();
      render(true);
    });
    smInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        state.query = smInput.value.trim();
        closeAllModals();
        render(true);
      }
    });
    document.getElementById('tl2-sm-reset').addEventListener('click', () => {
      smInput.value = '';
      state.query = '';
      state.providerFilter = '';
      renderSearchModal();
      render(true);
    });
    smLabs.addEventListener('click', e => {
      const btn = e.target.closest('button[data-pick-lab]');
      if (!btn) return;
      const lab = btn.dataset.pickLab;
      state.providerFilter = state.providerFilter === lab ? '' : lab;
      state.query = '';
      closeAllModals();
      render(true);
      if (state.providerFilter) showToast(`已筛选厂商：${btn.querySelector('.tl2-lab-name')?.textContent || lab}`);
    });
    smResults.addEventListener('click', e => {
      const row = e.target.closest('button[data-locate-id]');
      if (row) locateModelOnTrack(row.dataset.locateId);
    });
    document.getElementById('tl2-sm-close').addEventListener('click', closeAllModals);
    smBg.addEventListener('click', e => { if (e.target === smBg) closeAllModals(); });

    document.getElementById('tl2-sync-btn').addEventListener('click', syncLiveModels);

    document.getElementById('tl2-mode-btn')?.addEventListener('click', () => {
      const next = document.documentElement.dataset.mode === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.mode = next;
      try { localStorage.setItem('tl2_mode', next); } catch (_) {}
    });

    yearJumps.addEventListener('click', e => {
      const btn = e.target.closest('button[data-y]');
      if (!btn) return;
      const el = track.querySelector(`.tl2-band[data-year="${btn.dataset.y}"]`);
      if (el) viewport.scrollTo({ left: Math.max(0, el.offsetLeft - 8), behavior: 'smooth' });
    });

    document.getElementById('tl2-prev').addEventListener('click', () => viewport.scrollBy({ left: -520, behavior: 'smooth' }));
    document.getElementById('tl2-next').addEventListener('click', () => viewport.scrollBy({ left: 520, behavior: 'smooth' }));
    document.getElementById('tl2-jump-start').addEventListener('click', () => viewport.scrollTo({ left: 0, behavior: 'smooth' }));
    document.getElementById('tl2-jump-end').addEventListener('click', () => viewport.scrollTo({ left: viewport.scrollWidth, behavior: 'smooth' }));
    document.getElementById('tl2-progress-strip').addEventListener('click', e => {
      const r = e.currentTarget.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      viewport.scrollTo({ left: ratio * (viewport.scrollWidth - viewport.clientWidth), behavior: 'smooth' });
    });

    // 收缩控制
    document.getElementById('tl2-fold-all').addEventListener('click', () => {
      const bands = Array.from(track.querySelectorAll('.tl2-band'));
      const allFolded = bands.length > 0 && bands.every(b => b.classList.contains('is-collapsed'));
      bands.forEach(b => {
        if (allFolded) { state.collapsed.delete(b.dataset.key); b.classList.remove('is-collapsed'); }
        else { state.collapsed.add(b.dataset.key); b.classList.add('is-collapsed'); }
      });
      syncFoldAllBtn();
      updateProgress();
      showToast(allFolded ? '已展开全部分组' : `已将${bands.length}个分组收缩为书脊`);
    });

    document.getElementById('tl2-fold-latest').addEventListener('click', () => {
      const bands = Array.from(track.querySelectorAll('.tl2-band'));
      const keepFrom = Math.max(0, bands.length - 2);
      bands.forEach((b, idx) => {
        if (idx < keepFrom) { state.collapsed.add(b.dataset.key); b.classList.add('is-collapsed'); }
        else { state.collapsed.delete(b.dataset.key); b.classList.remove('is-collapsed'); }
      });
      syncFoldAllBtn();
      requestAnimationFrame(() => {
        viewport.scrollTo({ left: viewport.scrollWidth, behavior: 'smooth' });
        updateProgress();
      });
      showToast('已把历史分组折叠成书脊，聚焦最新2组前沿动态');
    });

    document.getElementById('tl2-compact-btn').addEventListener('click', e => {
      state.compact = !state.compact;
      root.classList.toggle('is-compact', state.compact);
      e.currentTarget.classList.toggle('is-on', state.compact);
      e.currentTarget.textContent = state.compact ? '≡ 标准展开' : '≡ 紧凑模式';
    });

    cruiseBtn.addEventListener('click', () => state.cruising ? stopCruise() : startCruise());
    document.getElementById('tl2-pause-btn').addEventListener('click', stopCruise);
    document.getElementById('tl2-speed-btn').addEventListener('click', e => {
      state.cruiseSpeed = state.cruiseSpeed === 1 ? 2.2 : 1;
      e.currentTarget.textContent = state.cruiseSpeed === 1 ? '1× 速度' : '2× 极速';
    });

    // PK 托盘与弹窗
    document.getElementById('tl2-pk-chips').addEventListener('click', e => {
      const rm = e.target.closest('button[data-rm-pk]');
      if (rm) togglePk(rm.dataset.rmPk);
    });
    document.getElementById('tl2-open-pk').addEventListener('click', openPkModal);
    document.getElementById('tl2-clear-pk').addEventListener('click', () => { state.compareIds = []; renderPkTray(); });
    document.getElementById('tl2-close-pk').addEventListener('click', closeAllModals);
    pkBg.addEventListener('click', e => { if (e.target === pkBg) closeAllModals(); });
    drawerBg.addEventListener('click', closeAllModals);
    document.getElementById('tl2-drawer-close').addEventListener('click', closeAllModals);

    // 轨道点击代理（单组书脊折叠/展开、+PK、打开同厂演进抽屉）
    let drag = false, dragMoved = false, sx = 0, sl = 0;
    track.addEventListener('click', e => {
      const foldBtn = e.target.closest('button[data-fold]');
      if (foldBtn) {
        e.stopPropagation();
        const key = foldBtn.dataset.fold;
        state.collapsed.add(key);
        foldBtn.closest('.tl2-band')?.classList.add('is-collapsed');
        syncFoldAllBtn();
        updateProgress();
        return;
      }
      const spine = e.target.closest('.tl2-spine[data-unfold]');
      if (spine) {
        e.stopPropagation();
        const key = spine.dataset.unfold;
        state.collapsed.delete(key);
        spine.closest('.tl2-band')?.classList.remove('is-collapsed');
        syncFoldAllBtn();
        updateProgress();
        return;
      }
      const pkBtn = e.target.closest('button[data-pk-id]');
      if (pkBtn) {
        e.stopPropagation();
        togglePk(pkBtn.dataset.pkId);
        return;
      }
      if (dragMoved) return;
      const card = e.target.closest('.tl2-card[data-id]');
      if (!card) return;
      const m = state.models.find(x => x.id === card.dataset.id);
      if (m) openLineageDrawer(m);
    });

    // 滚轮横移 + 拖拽横移 + 3D微倾边界微光
    viewport.addEventListener('wheel', e => {
      if (state.cruising) stopCruise();
      const box = e.target.closest('.tl2-lane-scroll');
      if (box && box.scrollHeight > box.clientHeight + 2) {
        const atTop = box.scrollTop <= 0 && e.deltaY < 0;
        const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 2 && e.deltaY > 0;
        if (!atTop && !atBottom && Math.abs(e.deltaY) > Math.abs(e.deltaX)) return;
      }
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
        viewport.scrollLeft += e.deltaY * 1.35;
        e.preventDefault();
      }
    }, { passive: false });

    viewport.addEventListener('mousedown', e => {
      if (state.cruising) stopCruise();
      if (e.button !== 0 || e.target.closest('button, input, a')) return;
      drag = true; dragMoved = false; sx = e.clientX; sl = viewport.scrollLeft;
      viewport.classList.add('dragging');
    });

    let hoverCard = null;
    window.addEventListener('mousemove', e => {
      if (drag) {
        if (Math.abs(e.clientX - sx) > 5) dragMoved = true;
        viewport.scrollLeft = sl - (e.clientX - sx) * 1.25;
        return;
      }
      const card = e.target.closest && e.target.closest('.tl2-card');
      if (hoverCard && hoverCard !== card) {
        hoverCard.classList.remove('is-hover');
        hoverCard.style.transform = '';
        hoverCard = null;
      }
      if (card) {
        hoverCard = card;
        const r = card.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        card.style.setProperty('--mx', x.toFixed(1) + 'px');
        card.style.setProperty('--my', y.toFixed(1) + 'px');
        const rx = ((y / r.height) - 0.5) * -4;
        const ry = ((x / r.width) - 0.5) * 4;
        card.classList.add('is-hover');
        card.style.transform = `perspective(700px) translateY(-2px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      }
    });
    window.addEventListener('mouseup', () => { drag = false; viewport.classList.remove('dragging'); });
    viewport.addEventListener('scroll', updateProgress, { passive: true });
    window.addEventListener('resize', syncGliders);

    // 快捷键（在 embedded 模式下仅当时间轴可见时生效，避免干扰 AI-Daily 其他视图）
    function isTimelineVisible() {
      const sec = document.getElementById('view-timeline');
      return !sec || !sec.hidden;
    }
    window.addEventListener('keydown', e => {
      if (!isTimelineVisible()) return;
      if (e.key === 'Escape') { closeAllModals(); return; }
      if (mode === 'standalone' && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault(); openSearchModal(); return;
      }
      if (e.target.matches('input, textarea')) return;
      if (e.key === '/') { e.preventDefault(); openSearchModal(); }
      else if (e.key === '1') { state.scale = 'day'; render(true); }
      else if (e.key === '2') { state.scale = 'month'; render(true); }
      else if (e.key === '3') { state.scale = 'year'; render(true); }
      else if (e.key === ' ') { e.preventDefault(); state.cruising ? stopCruise() : startCruise(); }
      else if (e.key.toLowerCase() === 'c') document.getElementById('tl2-fold-all').click();
      else if (mode === 'standalone' && e.key.toLowerCase() === 'd') document.getElementById('tl2-mode-btn')?.click();
      else if (e.key === 'ArrowLeft') viewport.scrollBy({ left: -460, behavior: 'smooth' });
      else if (e.key === 'ArrowRight') viewport.scrollBy({ left: 460, behavior: 'smooth' });
    });

    // 适配 AI-Daily 视图切换显隐时自动测量液态滑块与滚动至最新
    const section = document.getElementById('view-timeline');
    if (section) {
      const obs = new MutationObserver(() => {
        if (!section.hidden) {
          if (!state.rendered) render(true);
          else { syncGliders(); updateProgress(); }
        } else if (state.cruising) {
          stopCruise();
        }
      });
      obs.observe(section, { attributes: true, attributeFilter: ['hidden'] });
      if (!section.hidden) render(true);
    } else {
      render(true);
    }

    window.TimelineView = { render, locateModelOnTrack, openSearchModal };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initTimeline);
  else initTimeline();
})();
