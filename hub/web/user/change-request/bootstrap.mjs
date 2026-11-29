/**
 * PlayHub Dev-only bootstrap for Change Request (Dev Notes) overlay.
 * Excluded from prod/release builds by hub/tools/build.mjs and additionally
 * gated at runtime by PLAYHUB_CONFIG.includeDevDemoUi / buildMode.
 */
import { mountChangeRequest } from './overlay.mjs';

const ALLOWED_MODES = new Set(['dev', 'development', 'debug', 'test']);
const VALID_VIEWS = new Set([
  'home', 'games', 'library', 'detail', 'shorts', 'wishlist',
  'avatar', 'social', 'create', 'agent', 'billing', 'wallet', 'redeem', 'direct', 'account'
]);

function isDevBuildAllowed() {
  const conf = window.PLAYHUB_CONFIG || {};
  const rawMode = String(conf.buildMode || 'dev').trim().toLowerCase();
  return conf.includeDevDemoUi === true || (conf.includeDevDemoUi !== false && ALLOWED_MODES.has(rawMode));
}

function detectPlayHubContext() {
  const params = new URLSearchParams(location.search);
  const view = params.get('view') || '';
  const pathname = location.pathname || '/';
  let page = 'home';
  if (pathname.startsWith('/play/')) page = 'detail';
  else if (view === 'browse' || params.get('q')) page = 'library';
  else if (VALID_VIEWS.has(view)) page = view;

  const viewport = window.matchMedia('(max-width: 720px)').matches ? 'mobile' : 'desktop';
  const conf = window.PLAYHUB_CONFIG || {};
  const build = `playhub-${conf.buildMode || 'dev'}`;
  return {
    page,
    viewport,
    route: pathname + location.search,
    build,
    siteId: `playhub-${location.host || 'local'}`.replace(/[^a-zA-Z0-9._-]/g, '_')
  };
}

function navigateToPage(page, route) {
  const target = route && route.startsWith('/')
    ? route
    : page === 'home'
      ? '/'
      : page === 'library'
        ? '/?view=browse'
        : `/?view=${encodeURIComponent(page)}`;
  const link = document.querySelector(`[data-nav-view="${page}"]`);
  if (link && typeof link.click === 'function') {
    link.click();
    return;
  }
  if (location.pathname + location.search !== target) {
    history.pushState({}, '', target);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
}

function boot() {
  if (!isDevBuildAllowed()) return;
  if (window.PlayHubChangeRequest) return;

  const ctx = detectPlayHubContext();

  const instance = mountChangeRequest({
    surfaceRoot: document.body,
    project: 'PLAY HUB',
    siteId: ctx.siteId,
    build: ctx.build,
    storageKey: `playhub-change-request:v1:${location.host || 'local'}`,
    getContext: detectPlayHubContext,
    onNavigatePage: navigateToPage,
    initialOpen: true
  });

  const syncContext = () => instance.setContext(detectPlayHubContext());

  // Observe SPA route transitions (pushState / replaceState / popstate) and viewport breakpoint changes
  const origPush = history.pushState;
  const origReplace = history.replaceState;
  history.pushState = function (...args) {
    const out = origPush.apply(this, args);
    queueMicrotask(syncContext);
    return out;
  };
  history.replaceState = function (...args) {
    const out = origReplace.apply(this, args);
    queueMicrotask(syncContext);
    return out;
  };
  window.addEventListener('popstate', syncContext);
  window.matchMedia('(max-width: 720px)').addEventListener('change', syncContext);

  const appRoot = document.getElementById('app');
  if (appRoot) {
    const mo = new MutationObserver(() => instance.setContext(detectPlayHubContext()));
    mo.observe(appRoot, { childList: true });
  }

  window.PlayHubChangeRequest = instance;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
