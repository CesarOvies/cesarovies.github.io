import { createMascotSimulation } from './mascot-physics.js';
import { createOctocatScene } from './octocat-rig.js';

const STORAGE_KEY = 'octocat-cursor:enabled';
const POINTER_SELECTOR =
  'a, button, select, summary, [role="button"], input[type="checkbox"], label:has(input[type="checkbox"])';
const TEXT_SELECTOR =
  'input:not([type="checkbox"]):not([type="button"]):not([type="submit"]), textarea, [contenteditable="true"]';
const SVG_NS = 'http://www.w3.org/2000/svg';

function readStoredEnabled() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {}
  return null;
}

function writeStoredEnabled(value) {
  try {
    localStorage.setItem(STORAGE_KEY, String(Boolean(value)));
  } catch {}
}

function createSvgElement(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, String(val));
  }
  return el;
}

function buildCursorElement() {
  const wrap = document.createElement('div');
  wrap.id = 'octocat-cursor';
  wrap.dataset.cursor = 'default';
  wrap.dataset.visible = 'false';
  wrap.dataset.pressed = 'false';
  wrap.setAttribute('aria-hidden', 'true');

  const svg = createSvgElement('svg', {
    width: 28,
    height: 28,
    viewBox: '0 0 28 28',
    fill: 'none',
  });

  const glyph = createSvgElement('g', { class: 'cursor-glyph' });

  const ring = createSvgElement('circle', {
    class: 'cursor-ring',
    cx: 0,
    cy: 0,
    r: 4.5,
  });

  const arrow = createSvgElement('path', {
    class: 'cursor-arrow-body',
    d: 'M0 0L0 19L4.7 14.7L8.4 21.8L11.1 20.4L7.4 13.3L13.6 13.3Z',
  });

  const dot = createSvgElement('circle', {
    class: 'cursor-dot',
    cx: 0,
    cy: 0,
    r: 1.7,
  });

  const ibeam = createSvgElement('g', { class: 'cursor-ibeam' });
  const ibeamPath = 'M-3.5 -9H3.5M0 -9V9M-3.5 9H3.5';
  ibeam.append(
    createSvgElement('path', { class: 'cursor-ibeam-casing', d: ibeamPath }),
    createSvgElement('path', { class: 'cursor-ibeam-core', d: ibeamPath })
  );

  glyph.append(ring, arrow, dot, ibeam);
  svg.appendChild(glyph);
  wrap.appendChild(svg);
  return wrap;
}

function detectCursorMode(target) {
  if (!(target instanceof Element)) return 'default';
  if (target.closest(TEXT_SELECTOR)) return 'text';
  if (target.closest(POINTER_SELECTOR)) return 'pointer';
  return 'default';
}

function getDpr() {
  return Math.min(window.devicePixelRatio || 1, 2);
}

export function initOctocatCursor({ toggleButton, dialogEl } = {}) {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) {
    if (toggleButton) toggleButton.hidden = true;
    return null;
  }

  const root = document.documentElement;
  const supportsPopover = 'showPopover' in HTMLElement.prototype;
  const metaScheme = document.querySelector('meta[name="color-scheme"]');
  const darkMql = matchMedia('(prefers-color-scheme: dark)');
  const reducedMotionMql = matchMedia('(prefers-reduced-motion: reduce)');

  const stored = readStoredEnabled();
  let enabled = stored !== null ? stored : !reducedMotionMql.matches;
  let failed = false;
  let scene = null;
  let scenePromise = null;
  let hasPointerMoved = false;
  let rafId = null;
  let lastFrameTime = 0;

  const sim = createMascotSimulation({
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  });

  const overlay = document.createElement('div');
  overlay.id = 'octocat-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  if (supportsPopover) {
    overlay.setAttribute('popover', 'manual');
  } else {
    root.classList.add('octocat-dialog-fallback');
  }

  const canvas = document.createElement('canvas');
  canvas.id = 'octocat-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const cursorEl = buildCursorElement();
  overlay.append(canvas, cursorEl);
  overlay.hidden = !enabled;
  document.body.appendChild(overlay);

  function getIsDark() {
    const content = metaScheme?.getAttribute('content') || 'light dark';
    return content === 'dark' || (content !== 'light' && darkMql.matches);
  }

  function syncToggleUI() {
    if (!toggleButton) return;
    toggleButton.setAttribute('aria-pressed', String(enabled));
    toggleButton.title = failed
      ? 'Mascote 3D indisponível neste navegador'
      : enabled
        ? 'Desativar mascote 3D no cursor'
        : 'Ativar mascote 3D no cursor';
    if (failed) toggleButton.disabled = true;
  }

  function syncActiveClass() {
    const active = enabled && !failed && Boolean(scene) && hasPointerMoved;
    root.classList.toggle('octocat-cursor-active', active);
  }

  function showOverlay() {
    if (failed || !enabled) return;
    overlay.hidden = false;
    if (supportsPopover && overlay.isConnected) {
      try {
        if (!overlay.matches(':popover-open')) overlay.showPopover();
      } catch {}
    }
  }

  function hideOverlay() {
    if (supportsPopover && overlay.isConnected) {
      try {
        if (overlay.matches(':popover-open')) overlay.hidePopover();
      } catch {}
    }
    overlay.hidden = true;
  }

  function promoteOverlayAboveDialog() {
    if (!supportsPopover || !enabled || failed || !overlay.isConnected) return;
    try {
      if (overlay.matches(':popover-open')) overlay.hidePopover();
      overlay.showPopover();
    } catch {}
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function tick(now) {
    rafId = null;
    if (!enabled || failed || !scene || document.hidden) return;
    const dt = Math.min(Math.max((now - lastFrameTime) / 1000, 0), 0.05);
    lastFrameTime = now;
    sim.step(dt);
    scene.update(sim.getState(), dt);
    scene.render();
    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (rafId !== null || !enabled || failed || !scene || document.hidden) return;
    lastFrameTime = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function ensureScene() {
    if (scene || failed || scenePromise) return scenePromise;
    scenePromise = Promise.resolve()
      .then(() => createOctocatScene(canvas))
      .then((created) => {
        scene = created;
        scene.resize(window.innerWidth, window.innerHeight, getDpr());
        scene.setTheme(getIsDark());
        if (enabled) {
          showOverlay();
          syncActiveClass();
          startLoop();
        }
        return scene;
      })
      .catch((err) => {
        failed = true;
        enabled = false;
        stopLoop();
        hideOverlay();
        syncActiveClass();
        syncToggleUI();
        console.warn('[octocat-cursor] Disabled after 3D init failure:', err);
        return null;
      })
      .finally(() => {
        scenePromise = null;
      });
    return scenePromise;
  }

  function setEnabled(next, { persist = true } = {}) {
    if (failed && next) return false;
    enabled = Boolean(next);
    if (persist) writeStoredEnabled(enabled);

    if (enabled) {
      showOverlay();
      if (scene) {
        scene.resize(window.innerWidth, window.innerHeight, getDpr());
        scene.setTheme(getIsDark());
        syncActiveClass();
        startLoop();
      } else {
        ensureScene();
      }
    } else {
      stopLoop();
      root.classList.remove('octocat-cursor-active');
      cursorEl.dataset.visible = 'false';
      cursorEl.dataset.pressed = 'false';
      scene?.clear?.();
      hideOverlay();
    }

    syncToggleUI();
    return enabled;
  }

  // Pointer & viewport listeners
  window.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch') return;
      hasPointerMoved = true;
      cursorEl.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
      cursorEl.dataset.visible = 'true';
      cursorEl.dataset.cursor = detectCursorMode(event.target);
      sim.setCursor(event.clientX, event.clientY, performance.now());
      if (enabled && scene) syncActiveClass();
    },
    { passive: true }
  );

  window.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType === 'touch') return;
      cursorEl.dataset.pressed = 'true';
      sim.triggerClick();
    },
    { passive: true }
  );

  const releasePress = (event) => {
    if (event.pointerType === 'touch') return;
    cursorEl.dataset.pressed = 'false';
  };
  window.addEventListener('pointerup', releasePress, { passive: true });
  window.addEventListener('pointercancel', releasePress, { passive: true });

  root.addEventListener('pointerleave', () => {
    cursorEl.dataset.visible = 'false';
    sim.setCursorPresent(false);
  });

  root.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch') return;
    cursorEl.dataset.visible = 'true';
    sim.setCursorPresent(true);
  });

  window.addEventListener('blur', () => {
    cursorEl.dataset.pressed = 'false';
    cursorEl.dataset.visible = 'false';
    sim.setCursorPresent(false);
  });

  window.addEventListener(
    'resize',
    () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      sim.setViewport(w, h);
      scene?.resize(w, h, getDpr());
    },
    { passive: true }
  );

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopLoop();
    } else if (enabled && scene) {
      lastFrameTime = performance.now();
      startLoop();
    }
  });

  // Theme sync
  const syncTheme = () => {
    scene?.setTheme(getIsDark());
  };
  if (metaScheme) {
    new MutationObserver(syncTheme).observe(metaScheme, {
      attributes: true,
      attributeFilter: ['content'],
    });
  }
  darkMql.addEventListener('change', syncTheme);

  // Keep popover above newly opened top-layer modal <dialog>
  if (dialogEl && supportsPopover) {
    new MutationObserver(() => {
      if (dialogEl.open) promoteOverlayAboveDialog();
    }).observe(dialogEl, {
      attributes: true,
      attributeFilter: ['open'],
    });
  }

  toggleButton?.addEventListener('click', () => {
    setEnabled(!enabled, { persist: true });
  });

  syncToggleUI();
  if (enabled) {
    showOverlay();
    ensureScene();
  }

  const api = {
    getState: () => sim.getState(),
    forceFall: (mode) => {
      const result = sim.forceFall(mode);
      if (enabled && scene && !document.hidden) startLoop();
      return result;
    },
    setEnabled: (next) => setEnabled(next, { persist: true }),
    isEnabled: () => enabled,
  };
  window.__octocatCursor = api;
  return api;
}
