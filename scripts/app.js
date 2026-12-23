import { initOctocatCursor } from './cursor/cursor-controller.js';

const CACHE_KEY = 'cesarovies:github-repos-v1';
const CACHE_TTL_MS = 20 * 60 * 1000;
const THEME_KEY = 'color-scheme';

const dateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' });
const dateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
});

const state = {
  config: null,
  profile: null,
  projects: [],
  generatedAt: null,
  source: 'snapshot',
  tab: 'all',
  search: '',
  sort: 'recent',
  showForks: false,
};

const els = {
  metaScheme: document.querySelector('meta[name="color-scheme"]'),
  themeToggle: document.getElementById('theme-toggle'),
  scrollProgress: document.getElementById('scroll-progress'),
  avatar: document.getElementById('profile-avatar'),
  syncText: document.getElementById('sync-text'),
  footerSync: document.getElementById('footer-sync'),
  statRepos: document.getElementById('stat-repos'),
  statDemos: document.getElementById('stat-demos'),
  statLangs: document.getElementById('stat-langs'),
  featuredGrid: document.getElementById('featured-grid'),
  filterTabs: document.getElementById('filter-tabs'),
  searchInput: document.getElementById('search-input'),
  sortSelect: document.getElementById('sort-select'),
  forksToggle: document.getElementById('forks-toggle'),
  resultsStatus: document.getElementById('results-status'),
  projectsGrid: document.getElementById('projects-grid'),
  emptyState: document.getElementById('empty-state'),
  resetFilters: document.getElementById('reset-filters'),
  dialog: document.getElementById('project-dialog'),
  dialogCloseBtn: document.getElementById('dialog-close-btn'),
  dialogBadges: document.getElementById('dialog-badges'),
  dialogTitle: document.getElementById('dialog-title'),
  dialogDesc: document.getElementById('dialog-desc'),
  dialogTopics: document.getElementById('dialog-topics'),
  dialogLang: document.getElementById('dialog-lang'),
  dialogStars: document.getElementById('dialog-stars'),
  dialogCreated: document.getElementById('dialog-created'),
  dialogPushed: document.getElementById('dialog-pushed'),
  dialogKind: document.getElementById('dialog-kind'),
  dialogLiveLink: document.getElementById('dialog-live-link'),
  dialogRepoLink: document.getElementById('dialog-repo-link'),
};

function safeStorageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

function safeStorageRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch {}
}

function slugify(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-');
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : dateFormatter.format(d);
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : dateTimeFormatter.format(d);
}

function normalizeUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function withViewTransition(updateFn) {
  if (
    typeof document.startViewTransition === 'function' &&
    matchMedia('(prefers-reduced-motion: no-preference)').matches
  ) {
    document.startViewTransition(updateFn);
  } else {
    updateFn();
  }
}

/* ---------- Theme Toggle (2-state per MWG) ---------- */
function getSystemScheme() {
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getStoredScheme() {
  const val = safeStorageGet(THEME_KEY);
  return val === 'light' || val === 'dark' ? val : null;
}

function applySchemeMeta(stored) {
  els.metaScheme.content = stored ?? 'light dark';
}

function initThemeToggle() {
  els.themeToggle?.addEventListener('click', () => {
    const system = getSystemScheme();
    const current = getStoredScheme() ?? system;
    const target = current === 'dark' ? 'light' : 'dark';

    if (target === system) {
      safeStorageRemove(THEME_KEY);
      applySchemeMeta(null);
    } else {
      safeStorageSet(THEME_KEY, target);
      applySchemeMeta(target);
    }
  });

  window.addEventListener('storage', (event) => {
    if (event.key === THEME_KEY) {
      applySchemeMeta(getStoredScheme());
    }
  });
}

/* ---------- Scroll Progress & Reveal Fallbacks ---------- */
function initScrollProgressFallback() {
  if (
    CSS.supports('animation-timeline', 'scroll()') ||
    !matchMedia('(prefers-reduced-motion: no-preference)').matches
  ) {
    return;
  }

  let ticking = false;
  const update = () => {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const ratio = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
    els.scrollProgress.style.transform = `scaleX(${ratio})`;
    ticking = false;
  };

  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true }
  );
  update();
}

let revealObserver = null;
function initRevealObserver() {
  if (
    CSS.supports('(animation-timeline: view()) and (animation-range: entry)') ||
    !matchMedia('(prefers-reduced-motion: no-preference)').matches ||
    !('IntersectionObserver' in window)
  ) {
    return;
  }

  revealObserver = new IntersectionObserver(
    (entries, observer) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.style.opacity = '1';
          entry.target.style.translate = '0 0';
          observer.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.08 }
  );
}

function observeFallbackCards(container) {
  if (!revealObserver) return;
  for (const card of container.querySelectorAll('.card')) {
    card.style.transition = 'opacity 0.4s ease-out, translate 0.4s ease-out';
    revealObserver.observe(card);
  }
}

/* ---------- Pointer Spotlight ---------- */
function initSpotlight() {
  if (!matchMedia('(hover: hover)').matches) return;

  const onMove = (event) => {
    const card = event.target.closest('.card');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    card.style.setProperty('--my', `${event.clientY - rect.top}px`);
  };

  els.featuredGrid?.addEventListener('pointermove', onMove, { passive: true });
  els.projectsGrid?.addEventListener('pointermove', onMove, { passive: true });
}

/* ---------- Top-Layer Dialog Exit Fallback ---------- */
let supportsDisplayTransition;
function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

async function closeTopLayer(dialog) {
  if (!dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((resolve) => setTimeout(resolve, 600)),
      ]);
    }
    if (!dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }
  dialog.close();
}

function makeBadge(text, isAccent = false) {
  const span = document.createElement('span');
  span.className = isAccent ? 'badge badge-accent' : 'badge';
  span.textContent = text;
  return span;
}

function openProjectDialog(project) {
  els.dialogBadges.replaceChildren();
  if (project.featured) els.dialogBadges.appendChild(makeBadge('Destaque', true));
  if (project.language) els.dialogBadges.appendChild(makeBadge(project.language));
  if (project.isFork) els.dialogBadges.appendChild(makeBadge('Fork'));
  if (project.isArchived) els.dialogBadges.appendChild(makeBadge('Arquivado'));

  els.dialogTitle.textContent = project.title || project.name;
  els.dialogDesc.textContent =
    project.description || 'Sem descrição cadastrada neste repositório.';

  els.dialogTopics.replaceChildren();
  if (Array.isArray(project.topics) && project.topics.length > 0) {
    for (const topic of project.topics) {
      const li = document.createElement('li');
      li.className = 'topic-pill';
      li.textContent = topic;
      els.dialogTopics.appendChild(li);
    }
    els.dialogTopics.hidden = false;
  } else {
    els.dialogTopics.hidden = true;
  }

  els.dialogLang.textContent = project.language || 'Não especificada';
  els.dialogStars.textContent = String(project.stars ?? 0);
  els.dialogCreated.textContent = formatDate(project.createdAt);
  els.dialogPushed.textContent = formatDate(project.pushedAt);
  els.dialogKind.textContent = project.isFork ? 'Fork' : 'Repositório próprio';

  if (project.liveUrl) {
    els.dialogLiveLink.href = project.liveUrl;
    els.dialogLiveLink.hidden = false;
  } else {
    els.dialogLiveLink.hidden = true;
  }
  els.dialogRepoLink.href = project.repoUrl;

  els.dialog.showModal();
}

function initDialog() {
  const dialog = els.dialog;

  dialog.addEventListener('close', () => {
    dialog.returnValue = '';
  });

  dialog.addEventListener('cancel', (event) => {
    if (!supportsTopLayerExit()) {
      event.preventDefault();
      closeTopLayer(dialog);
    }
  });

  els.dialogCloseBtn.addEventListener('click', (event) => {
    if (!supportsTopLayerExit()) {
      event.preventDefault();
      closeTopLayer(dialog);
    }
  });

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e)) {
        closeTopLayer(dialog);
      }
    });
  }
}

/* ---------- Card Builder ---------- */
function createArrowSwap() {
  const wrap = document.createElement('span');
  wrap.className = 'arrow-swap';
  wrap.setAttribute('aria-hidden', 'true');
  const a = document.createElement('span');
  a.textContent = '↗';
  const b = document.createElement('span');
  b.textContent = '↗';
  wrap.append(a, b);
  return wrap;
}

function buildProjectCard(project, index, options = {}) {
  const { featured = false, trackVT = false } = options;
  const article = document.createElement('article');
  article.className = featured ? 'card card-featured' : 'card';

  const slug = slugify(project.name);
  if (trackVT) {
    article.classList.add('project-card');
    article.style.viewTransitionName = `project-${slug}`;
  } else {
    article.style.viewTransitionName = `featured-${slug}`;
  }

  // Header
  const header = document.createElement('header');
  header.className = 'card-header';

  const meta = document.createElement('div');
  meta.className = 'card-meta';

  const idxSpan = document.createElement('span');
  idxSpan.className = 'card-index';
  idxSpan.textContent = String(index + 1).padStart(2, '0');

  const badges = document.createElement('div');
  badges.className = 'card-badges';
  if (project.language) badges.appendChild(makeBadge(project.language));
  if (project.liveUrl && !featured) badges.appendChild(makeBadge('Demo', true));
  if (project.isFork) badges.appendChild(makeBadge('Fork'));
  if (project.isArchived) badges.appendChild(makeBadge('Arquivado'));

  meta.append(idxSpan, badges);

  const heading = document.createElement('h3');
  heading.className = 'card-title';
  const primaryLink = document.createElement('a');
  primaryLink.className = 'card-link';
  primaryLink.href = project.liveUrl || project.repoUrl;
  primaryLink.target = '_blank';
  primaryLink.rel = 'noreferrer';
  primaryLink.append(document.createTextNode(project.title || project.name), createArrowSwap());
  heading.appendChild(primaryLink);

  header.append(meta, heading);

  // Content
  const content = document.createElement('div');
  content.className = 'card-content';

  const desc = document.createElement('p');
  desc.className = 'card-desc';
  desc.textContent =
    project.description || 'Sem descrição cadastrada neste repositório.';
  content.appendChild(desc);

  const topics = Array.isArray(project.topics) ? project.topics : [];
  if (topics.length > 0) {
    const topicUl = document.createElement('ul');
    topicUl.className = 'topic-list';
    const limit = featured ? 6 : 4;
    for (const topic of topics.slice(0, limit)) {
      const li = document.createElement('li');
      li.className = 'topic-pill';
      li.textContent = topic;
      topicUl.appendChild(li);
    }
    if (topics.length > limit) {
      const more = document.createElement('li');
      more.className = 'topic-pill';
      more.textContent = `+${topics.length - limit}`;
      topicUl.appendChild(more);
    }
    content.appendChild(topicUl);
  }

  // Footer
  const footer = document.createElement('footer');
  footer.className = 'card-footer';

  const actions = document.createElement('div');
  actions.className = 'card-actions';

  if (project.liveUrl) {
    const demoLink = document.createElement('a');
    demoLink.className = 'btn btn-primary';
    demoLink.href = project.liveUrl;
    demoLink.target = '_blank';
    demoLink.rel = 'noreferrer';
    demoLink.setAttribute('aria-label', `Demo ao vivo de ${project.title || project.name}`);
    demoLink.textContent = 'Demo ↗';
    actions.appendChild(demoLink);
  }

  const repoLink = document.createElement('a');
  repoLink.className = 'btn';
  repoLink.href = project.repoUrl;
  repoLink.target = '_blank';
  repoLink.rel = 'noreferrer';
  repoLink.setAttribute('aria-label', `Repositório GitHub de ${project.title || project.name}`);
  repoLink.textContent = 'GitHub';
  actions.appendChild(repoLink);

  const summaryBtn = document.createElement('button');
  summaryBtn.className = 'btn';
  summaryBtn.type = 'button';
  summaryBtn.textContent = 'Resumo';
  summaryBtn.addEventListener('click', () => openProjectDialog(project));
  actions.appendChild(summaryBtn);

  const stats = document.createElement('div');
  stats.className = 'card-stats';
  if (project.stars > 0) {
    const starSpan = document.createElement('span');
    starSpan.setAttribute('aria-label', `${project.stars} estrelas`);
    starSpan.textContent = `★ ${project.stars}`;
    stats.appendChild(starSpan);
  }
  const dateSpan = document.createElement('span');
  dateSpan.textContent = formatDate(project.pushedAt);
  stats.appendChild(dateSpan);

  footer.append(actions, stats);
  article.append(header, content, footer);
  return article;
}

/* ---------- Rendering ---------- */
function renderHeaderAndStats() {
  if (state.profile?.avatarUrl) {
    els.avatar.src = state.profile.avatarUrl;
  }

  const ownProjects = state.projects.filter((p) => !p.isFork);
  const demosCount = ownProjects.filter((p) => Boolean(p.liveUrl)).length;
  const languages = new Set(ownProjects.map((p) => p.language).filter(Boolean));

  els.statRepos.textContent = String(ownProjects.length);
  els.statDemos.textContent = String(demosCount);
  els.statLangs.textContent = String(languages.size);

  const sourceLabel = state.source === 'live' ? 'API ao vivo' : 'Snapshot';
  const formatted = formatDateTime(state.generatedAt);
  els.syncText.textContent = `${sourceLabel} · ${formatted}`;
  els.footerSync.textContent = `Última sincronização: ${formatted} (${sourceLabel})`;
}

function renderFeatured() {
  const featured = state.projects.filter((p) => p.featured && !p.isFork);
  els.featuredGrid.replaceChildren(
    ...featured.map((p, idx) => buildProjectCard(p, idx, { featured: true, trackVT: false }))
  );
  observeFallbackCards(els.featuredGrid);
}

function getBaseCatalogPool() {
  return state.projects.filter((p) => state.showForks || !p.isFork);
}

function renderTabs() {
  const pool = getBaseCatalogPool();
  const langCounts = new Map();
  for (const project of pool) {
    if (project.language) {
      langCounts.set(project.language, (langCounts.get(project.language) || 0) + 1);
    }
  }

  const sortedLangs = [...langCounts.entries()].sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return a[0].localeCompare(b[0]);
  });

  const tabs = [
    { id: 'all', label: `Todos (${pool.length})` },
    { id: 'demo', label: `Com Demo (${pool.filter((p) => Boolean(p.liveUrl)).length})` },
    ...sortedLangs.map(([lang, count]) => ({ id: `lang:${lang}`, label: `${lang} (${count})` })),
  ];

  if (!tabs.some((t) => t.id === state.tab)) {
    state.tab = 'all';
  }

  els.filterTabs.replaceChildren(
    ...tabs.map((tab) => {
      const li = document.createElement('li');
      const isActive = state.tab === tab.id;
      if (isActive) li.classList.add('active');

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filter-tab-btn';
      btn.textContent = tab.label;
      btn.setAttribute('aria-pressed', String(isActive));
      btn.addEventListener('click', () => {
        if (state.tab === tab.id) return;
        state.tab = tab.id;
        withViewTransition(() => {
          renderTabs();
          renderCatalog();
        });
      });

      li.appendChild(btn);
      return li;
    })
  );
}

function getFilteredProjects() {
  const query = state.search.trim().toLowerCase();
  const filtered = getBaseCatalogPool().filter((project) => {
    if (state.tab === 'demo' && !project.liveUrl) return false;
    if (state.tab.startsWith('lang:')) {
      const targetLang = state.tab.slice(5);
      if (project.language !== targetLang) return false;
    }

    if (query) {
      const haystack = [
        project.name,
        project.title,
        project.description,
        project.language,
        ...(project.topics || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });

  filtered.sort((a, b) => {
    if (state.sort === 'stars') {
      if (b.stars !== a.stars) return b.stars - a.stars;
      return new Date(b.pushedAt).getTime() - new Date(a.pushedAt).getTime();
    }
    if (state.sort === 'alpha') {
      return (a.title || a.name).localeCompare(b.title || b.name, 'pt-BR');
    }
    return new Date(b.pushedAt).getTime() - new Date(a.pushedAt).getTime();
  });

  return filtered;
}

function renderCatalog() {
  const list = getFilteredProjects();
  els.resultsStatus.textContent =
    list.length === 1
      ? 'Exibindo 1 repositório'
      : `Exibindo ${list.length} repositórios`;

  if (list.length === 0) {
    els.projectsGrid.replaceChildren();
    els.emptyState.hidden = false;
    return;
  }

  els.emptyState.hidden = true;
  els.projectsGrid.replaceChildren(
    ...list.map((project, idx) => buildProjectCard(project, idx, { featured: false, trackVT: true }))
  );
  observeFallbackCards(els.projectsGrid);
}

/* ---------- Live GitHub API Refresh ---------- */
function normalizeLiveRepos(rawRepos) {
  const config = state.config || {};
  const username = config.username || 'CesarOvies';
  const excludeSet = new Set((config.exclude || []).map((n) => n.toLowerCase()));
  const featuredOrder = new Map(
    (config.featured || []).map((n, idx) => [n.toLowerCase(), idx])
  );
  const overrides = config.overrides || {};
  const existingMap = new Map(state.projects.map((p) => [p.name.toLowerCase(), p]));

  const normalized = rawRepos
    .filter((repo) => !repo.private && !excludeSet.has(repo.name.toLowerCase()))
    .map((repo) => {
      const override = overrides[repo.name] || {};
      const previous = existingMap.get(repo.name.toLowerCase());
      const description = (
        override.summary ??
        repo.description ??
        previous?.description ??
        ''
      ).trim();

      const liveUrl =
        override.liveUrl !== undefined
          ? normalizeUrl(override.liveUrl)
          : normalizeUrl(repo.homepage) ||
            (repo.has_pages
              ? `https://${username.toLowerCase()}.github.io/${repo.name}/`
              : null);

      const topics = Array.isArray(override.tags)
        ? override.tags
        : Array.isArray(repo.topics)
          ? repo.topics
          : [];

      const isFeatured =
        override.featured !== undefined
          ? Boolean(override.featured)
          : featuredOrder.has(repo.name.toLowerCase());

      return {
        name: repo.name,
        title: override.title || repo.name,
        description,
        language: repo.language || null,
        topics,
        stars: Number(repo.stargazers_count || 0),
        isFork: Boolean(repo.fork),
        isArchived: Boolean(repo.archived),
        featured: isFeatured,
        hasPages: Boolean(repo.has_pages),
        liveUrl,
        repoUrl: repo.html_url,
        createdAt: repo.created_at,
        pushedAt: repo.pushed_at,
        updatedAt: repo.updated_at,
      };
    });

  normalized.sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    if (a.featured && b.featured) {
      const idxA = featuredOrder.get(a.name.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
      const idxB = featuredOrder.get(b.name.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
      if (idxA !== idxB) return idxA - idxB;
    }
    return new Date(b.pushedAt).getTime() - new Date(a.pushedAt).getTime();
  });

  return normalized;
}

function fingerprintProjects(list) {
  return JSON.stringify(
    list.map((p) => [p.name, p.description, p.language, p.stars, p.pushedAt, p.liveUrl, p.isFork])
  );
}

async function refreshLiveFromGitHub() {
  const username = state.config?.username || 'CesarOvies';
  let cached = null;
  const rawCache = safeStorageGet(CACHE_KEY);
  if (rawCache) {
    try {
      cached = JSON.parse(rawCache);
    } catch {
      cached = null;
    }
  }

  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS && Array.isArray(cached.repos)) {
    const updated = normalizeLiveRepos(cached.repos);
    if (fingerprintProjects(updated) !== fingerprintProjects(state.projects)) {
      state.projects = updated;
      state.generatedAt = new Date(cached.fetchedAt).toISOString();
      state.source = 'live';
      withViewTransition(() => {
        renderHeaderAndStats();
        renderFeatured();
        renderTabs();
        renderCatalog();
      });
    }
    return;
  }

  try {
    const headers = { Accept: 'application/vnd.github+json' };
    if (cached?.etag) headers['If-None-Match'] = cached.etag;

    const url = `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&type=owner&sort=pushed`;
    const res = await fetch(url, { headers });

    if (res.status === 304 && cached) {
      cached.fetchedAt = Date.now();
      safeStorageSet(CACHE_KEY, JSON.stringify(cached));
      return;
    }

    if (!res.ok) return;

    const repos = await res.json();
    if (!Array.isArray(repos)) return;

    const etag = res.headers.get('etag') || null;
    safeStorageSet(
      CACHE_KEY,
      JSON.stringify({ fetchedAt: Date.now(), etag, repos })
    );

    const updated = normalizeLiveRepos(repos);
    if (fingerprintProjects(updated) !== fingerprintProjects(state.projects)) {
      state.projects = updated;
      state.generatedAt = new Date().toISOString();
      state.source = 'live';
      withViewTransition(() => {
        renderHeaderAndStats();
        renderFeatured();
        renderTabs();
        renderCatalog();
      });
    }
  } catch {
    // Offline or rate-limited: keep committed snapshot silently.
  }
}

/* ---------- Events & Bootstrap ---------- */
function initControls() {
  els.searchInput.addEventListener('input', (event) => {
    state.search = event.target.value;
    renderCatalog();
  });

  els.sortSelect.addEventListener('change', (event) => {
    state.sort = event.target.value;
    withViewTransition(renderCatalog);
  });

  els.forksToggle.addEventListener('change', (event) => {
    state.showForks = event.target.checked;
    withViewTransition(() => {
      renderTabs();
      renderCatalog();
    });
  });

  els.resetFilters.addEventListener('click', () => {
    state.tab = 'all';
    state.search = '';
    state.sort = 'recent';
    state.showForks = false;
    els.searchInput.value = '';
    els.sortSelect.value = 'recent';
    els.forksToggle.checked = false;
    withViewTransition(() => {
      renderTabs();
      renderCatalog();
    });
  });
}

async function init() {
  initThemeToggle();
  initDialog();
  initScrollProgressFallback();
  initRevealObserver();
  initSpotlight();
  initControls();
  initOctocatCursor({
    toggleButton: document.getElementById('mascot-toggle'),
    dialogEl: els.dialog,
  });

  try {
    const [snapshotRes, configRes] = await Promise.all([
      fetch('./data/projects.json'),
      fetch('./projects.config.json'),
    ]);

    if (configRes.ok) {
      state.config = await configRes.json();
    }

    if (snapshotRes.ok) {
      const snapshot = await snapshotRes.json();
      state.profile = snapshot.profile || null;
      state.projects = Array.isArray(snapshot.projects) ? snapshot.projects : [];
      state.generatedAt = snapshot.generatedAt || null;
      state.source = 'snapshot';
    }
  } catch {
    els.syncText.textContent = 'Erro ao carregar snapshot local';
  }

  renderHeaderAndStats();
  renderFeatured();
  renderTabs();
  renderCatalog();

  refreshLiveFromGitHub();
}

init();
