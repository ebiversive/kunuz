const state = {
  content: null,
  index: new Map(),
  clockTimer: null,
};

/* ---------- Theme (System / Light / Dark) ---------- */
const THEME_KEY = 'kunuz-theme';
const THEME_LABELS = {
  system: 'تلقائي',
  light: 'نهاري',
  dark: 'ليلي',
};
const THEME_ICONS = {
  system: '◐',
  light: '☀',
  dark: '☾',
};

function getStoredTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  return ['system', 'light', 'dark'].includes(saved) ? saved : 'system';
}

function applyTheme(theme) {
  if (theme === 'system') {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.setAttribute('data-theme', theme);
  }
  localStorage.setItem(THEME_KEY, theme);

  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDark ? '#000000' : '#8b6f47');

  updateThemeButton(theme);
}

function cycleTheme() {
  const order = ['system', 'light', 'dark'];
  const current = getStoredTheme();
  const next = order[(order.indexOf(current) + 1) % order.length];
  applyTheme(next);
}

function updateThemeButton(theme) {
  const btn = document.getElementById('theme-btn');
  if (!btn) return;
  btn.innerHTML = `<span>${THEME_ICONS[theme]}</span><span>${THEME_LABELS[theme]}</span>`;
  btn.setAttribute('aria-label', `المظهر: ${THEME_LABELS[theme]}`);
}

function ensureThemeButton() {
  let btn = document.getElementById('theme-btn');
  if (!btn) {
    btn = el('button', {
      id: 'theme-btn',
      class: 'theme-btn',
      onclick: cycleTheme,
    });
    document.body.append(btn);
  }
  updateThemeButton(getStoredTheme());
}

/* ---------- Content ---------- */
async function loadContent() {
  const res = await fetch('content.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('Failed to load content');
  return res.json();
}

function buildIndex(sections, parentId = null, path = []) {
  for (const node of sections) {
    state.index.set(node.id, {
      node,
      parentId,
      path: path.slice(),
    });
    const nextPath = path.concat([{ id: node.id, title: node.title }]);
    if (node.sections) buildIndex(node.sections, node.id, nextPath);
  }
}

function sortedSections(sections) {
  return (sections || [])
    .filter((s) => !s.hidden)
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/* ---------- Date / time ---------- */
function formatTime() {
  try {
    return new Intl.DateTimeFormat('ar-SA', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toLocaleTimeString();
  }
}

function formatHijri() {
  const d = new Date();
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(d);
  } catch {
    try {
      return new Intl.DateTimeFormat('ar-SA-u-ca-islamic', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(d);
    } catch {
      return '';
    }
  }
}

/* ---------- Tiny DOM helper ---------- */
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'onclick') node.addEventListener('click', v);
    else if (k === 'html') node.innerHTML = v;
    else if (v === true) node.setAttribute(k, '');
    else if (v === false || v == null) { /* skip */ }
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function inlineFormat(str) {
  return escapeHtml(str).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

/* ---------- Poetry / prose formatter ---------- */
function formatText(text) {
  const stanzas = String(text || '').split('\n\n');
  let html = '';

  for (const raw of stanzas) {
    const stanza = raw.trim();
    if (!stanza) continue;

    const lines = stanza
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l !== '');

    if (lines.length === 0) continue;

    // Detect a true poetry pair (bayt): 2 balanced lines, not a Bismillah + long verse
    if (lines.length === 2) {
      const [l1, l2] = lines;
      const maxLen = Math.max(l1.length, l2.length);
      const minLen = Math.min(l1.length, l2.length);
      const ratio = maxLen ? minLen / maxLen : 0;
      const isBismillahSplit =
        l1.includes('بِسْمِ اللَّهِ') && l1.length < 35 && l2.length > 80;

      if (!isBismillahSplit && ratio >= 0.35 && maxLen <= 90) {
        html += `<div class="bayt"><span class="sadr">${inlineFormat(l1)}</span><span class="fasl">❁</span><span class="ajuz">${inlineFormat(l2)}</span></div>`;
        continue;
      }
    }

    // Single short word like آمِينَ — center it
    if (lines.length === 1 && lines[0].length <= 12 && !lines[0].startsWith('•')) {
      html += `<div class="single-line" style="text-align:center">${inlineFormat(lines[0])}</div>`;
      continue;
    }

    // Regular prose / bullets / long Quranic verse
    html += `<div class="prose">${lines.map(inlineFormat).join('<br>')}</div>`;
  }

  return html;
}

const BACK_ARROW_SVG =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<polyline points="9 6 15 12 9 18"/></svg>';

/* ---------- Render: main ---------- */
function renderMain(root) {
  root.innerHTML = '';

  const header = el(
    'header',
    { class: 'main-header' },
    el('h1', { class: 'app-title' }, 'كنوز'),
    el(
      'div',
      { class: 'datetime' },
      el('div', { class: 'clock', id: 'clock' }, formatTime()),
      el('div', { class: 'hijri', id: 'hijri' }, formatHijri())
    )
  );

  const nav = el('nav', { class: 'section-nav' });
  for (const s of sortedSections(state.content.sections)) {
    nav.append(
      el(
        'a',
        { class: 'nav-btn', href: `#/section/${encodeURIComponent(s.id)}` },
        s.title
      )
    );
  }

  root.append(header, nav);

  if (state.clockTimer) clearInterval(state.clockTimer);
  state.clockTimer = setInterval(() => {
    const c = document.getElementById('clock');
    const h = document.getElementById('hijri');
    if (c) c.textContent = formatTime();
    if (h) h.textContent = formatHijri();
  }, 30000);
}

/* ---------- Render: section ---------- */
function renderSection(root, id) {
  const entry = state.index.get(id);
  if (!entry) {
    showToast('القسم غير موجود');
    location.hash = '#/';
    return;
  }

  if (state.clockTimer) {
    clearInterval(state.clockTimer);
    state.clockTimer = null;
  }

  const { node, parentId, path } = entry;
  root.innerHTML = '';

  const crumbs = path.concat([{ id: node.id, title: node.title }]);
  const crumbEls = [];
  crumbs.forEach((c, i) => {
    const isLast = i === crumbs.length - 1;
    if (isLast) {
      crumbEls.push(el('span', { class: 'crumb current' }, c.title));
    } else {
      crumbEls.push(
        el(
          'a',
          { class: 'crumb', href: `#/section/${encodeURIComponent(c.id)}` },
          c.title
        )
      );
    }
    if (!isLast) crumbEls.push(el('span', { class: 'crumb-sep' }, '›'));
  });

  const backHref = parentId
    ? `#/section/${encodeURIComponent(parentId)}`
    : '#/';

  const header = el(
    'header',
    { class: 'section-header' },
    el('a', {
      class: 'back-btn',
      href: backHref,
      'aria-label': 'رجوع',
      html: BACK_ARROW_SVG,
    }),
    el('div', { class: 'breadcrumb' }, ...crumbEls)
  );

  const body = el('div', { class: 'section-body' });
  const items = (node.items || []).slice();
  const children = sortedSections(node.sections);
  const hasItems = items.length > 0;
  const hasChildren = children.length > 0;

  if (hasItems && hasChildren) {
    body.append(
      el(
        'button',
        {
          class: 'jump-btn',
          onclick: () => {
            document
              .getElementById('subsections')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          },
        },
        'الأقسام الفرعية ↓'
      )
    );
  }

  for (const item of items) {
    const article = el('article', { class: 'text-item' });
    if (item.heading) {
      article.append(el('h3', { class: 'item-heading' }, item.heading));
    }
    article.append(
      el('div', { class: 'item-body', html: formatText(item.body) })
    );
    body.append(article);
  }

  if (!hasItems && !hasChildren) {
    body.append(el('p', { class: 'empty' }, 'لا توجد نصوص بعد.'));
  }

  if (hasChildren) {
    const sub = el('div', { class: 'subsection-list', id: 'subsections' });
    if (hasItems) {
      sub.append(el('h2', { class: 'subsections-title' }, 'الأقسام الفرعية'));
    }
    for (const s of children) {
      sub.append(
        el(
          'a',
          { class: 'nav-btn', href: `#/section/${encodeURIComponent(s.id)}` },
          s.title
        )
      );
    }
    body.append(sub);
  }

  root.append(header, body);
  window.scrollTo(0, 0);
}

/* ---------- Router ---------- */
function route() {
  const hash = location.hash || '#/';
  const root = document.getElementById('app');

  const m = hash.match(/^#\/section\/(.+)$/);
  if (m) {
    renderSection(root, decodeURIComponent(m[1]));
    return;
  }
  renderMain(root);
}

/* ---------- Toast ---------- */
let toastTimer = null;
function showToast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('visible'), 2200);
}

/* ---------- SYNC HOOK ---------- */
async function syncContent() {
  // TODO: fetch newer content.json, compare version, replace, re-render
}

/* ---------- Init ---------- */
async function init() {
  applyTheme(getStoredTheme());
  ensureThemeButton();
  window
    .matchMedia('(prefers-color-scheme: dark)')
    .addEventListener('change', () => {
      if (getStoredTheme() === 'system') applyTheme('system');
    });

  const root = document.getElementById('app');
  root.innerHTML = '<p class="loading">جارٍ التحميل…</p>';

  try {
    state.content = await loadContent();
    state.index.clear();
    buildIndex(state.content.sections || []);
    window.addEventListener('hashchange', route);
    route();
  } catch (err) {
    console.error(err);
    root.innerHTML = '';
    root.append(
      el(
        'div',
        { class: 'error-state' },
        el('p', {}, 'تعذّر تحميل المحتوى.'),
        el('button', { class: 'retry-btn', onclick: () => init() }, 'إعادة المحاولة')
      )
    );
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .register('sw.js')
      .catch((err) => console.warn('SW registration failed', err));
  }
}

document.addEventListener('DOMContentLoaded', init);