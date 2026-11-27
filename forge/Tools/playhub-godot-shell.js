/* PlayForge -> PlayHub Sandboxed Godot Web Shell Bridge (playhub-godot-shell-v1)
 * Automatically performs PlayHub iframe MessageChannel handshake when embedded,
 * exposes GameSDK + PlayHubBridge to Godot JavaScriptBridge, and is a safe no-op standalone.
 */
(function (root) {
  'use strict';
  if (root.__PLAYHUB_GODOT_SHELL_LOADED__) return;
  root.__PLAYHUB_GODOT_SHELL_LOADED__ = true;

  var searchParams = new URLSearchParams(root.location ? root.location.search : '');
  var hashParams = new URLSearchParams(root.location ? root.location.hash.slice(1) : '');
  var locale = searchParams.get('lang') || 'ko';
  var nonce = hashParams.get('nonce') || '';
  root.__PLAYHUB_LOCALE__ = locale;

  var embedded = Boolean(root.parent && root.parent !== root && /^[a-f0-9]{32,64}$/i.test(nonce));
  var port = null;
  var serial = 0;
  var connected = false;
  var readySent = false;
  var failed = false;
  var resolveConnect;
  var rejectConnect;
  var pending = new Map();
  var statusListeners = [];
  var pauseListeners = [];
  var snapshotListeners = [];
  var platformActionListeners = [];

  var connection = new Promise(function (resolve, reject) {
    resolveConnect = resolve;
    rejectConnect = reject;
  });
  connection.catch(function () {});

  function emitStatus(value) {
    for (var i = 0; i < statusListeners.length; i++) {
      try { statusListeners[i](value); } catch (_) {}
    }
  }

  function request(type, payload) {
    if (!embedded) return Promise.resolve({ offline: true });
    return connection.then(function () {
      if (pending.size >= 20) return Promise.reject(new Error('Too many platform requests'));
      var id = 'g' + (++serial);
      return new Promise(function (resolve, reject) {
        var timer = setTimeout(function () {
          pending.delete(id);
          reject(new Error('Platform request timed out'));
        }, 12000);
        pending.set(id, { resolve: resolve, reject: reject, timer: timer });
        port.postMessage({ id: id, type: type, payload: payload });
      });
    });
  }

  function sendReadyOnce() {
    if (!embedded || readySent || failed) return Promise.resolve();
    readySent = true;
    return request('ready', { version: 1 }).catch(function () {
      readySent = false;
    });
  }

  function reportFailure(code, message, extra) {
    if (failed) return Promise.resolve();
    failed = true;
    readySent = false;
    emitStatus({ state: 'error', message: String(message || code || 'Game initialization failed') });
    if (!embedded) return Promise.resolve({ offline: true });
    var props = {
      code: String(code || 'GODOT_RUNTIME_ERROR').slice(0, 60),
      message: String(message || 'Game failed to start').slice(0, 240),
      fatal: true
    };
    if (extra && typeof extra === 'object') {
      for (var k in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, k) && !Object.prototype.hasOwnProperty.call(props, k)) {
          props[k] = extra[k];
        }
      }
    }
    return request('event', { name: 'runtime_error', properties: props }).catch(function () {});
  }

  if (embedded) {
    var retry = null;
    var deadline = null;

    var onMessage = function (event) {
      if (event.source !== root.parent || !event.data || event.data.type !== 'playhub:init' || event.data.nonce !== nonce || !event.ports || !event.ports[0] || connected) {
        return;
      }
      port = event.ports[0];
      connected = true;
      clearInterval(retry);
      clearTimeout(deadline);
      root.removeEventListener('message', onMessage);
      port.onmessage = function (message) {
        var data = message.data;
        if (!data || typeof data !== 'object') return;
        if (data.type === 'host_pause') {
          for (var i = 0; i < pauseListeners.length; i++) {
            try { pauseListeners[i](); } catch (_) {}
          }
          return;
        }
        if (data.type === 'host_snapshot') {
          Promise.resolve().then(function () {
            var value = null;
            for (var i = 0; i < snapshotListeners.length; i++) {
              try { value = snapshotListeners[i](); } catch (_) {}
            }
            return value;
          }).then(function (value) {
            port.postMessage({ type: 'host_snapshot_result', id: data.id, payload: value });
          }).catch(function () {
            port.postMessage({ type: 'host_snapshot_result', id: data.id, payload: null });
          });
          return;
        }
        if (data.type === 'save_status') {
          emitStatus(data.payload);
          return;
        }
        if (data.type === 'platform_action') {
          for (var k = 0; k < platformActionListeners.length; k++) {
            try { platformActionListeners[k](data.payload || {}); } catch (_) {}
          }
          return;
        }
        var job = pending.get(data.id);
        if (!job) return;
        pending.delete(data.id);
        clearTimeout(job.timer);
        if (data.ok) job.resolve(data.payload);
        else {
          var err = new Error((data.error && data.error.message) || 'Platform request failed');
          err.code = data.error && data.error.code;
          job.reject(err);
        }
      };
      port.start();
      emitStatus({ state: 'connected', message: 'PlayHub connected' });
      resolveConnect();
    };

    var hello = function () {
      try {
        root.parent.postMessage({ type: 'playhub:connect', version: 1, nonce: nonce }, '*');
      } catch (_) {}
    };

    root.addEventListener('message', onMessage);
    retry = setInterval(hello, 500);
    deadline = setTimeout(function () {
      if (!connected) {
        clearInterval(retry);
        rejectConnect(new Error('PlayHub handshake timed out'));
        emitStatus({ state: 'offline', message: 'Standalone mode' });
      }
    }, 8000);
    hello();

    // Send periodic activity pulses while visible so PlayHub tracks active play cleanly.
    setInterval(function () {
      if (connected && readySent && (!root.document || !root.document.hidden)) {
        request('activity', { updating: true }).catch(function () {});
      }
    }, 5000);
  } else {
    resolveConnect();
  }

  var sdk = {
    version: 'playhub-godot-shell-v1',
    embedded: embedded,
    locale: locale,
    connect: function () { return connection; },
    ready: sendReadyOnce,
    fail: reportFailure,
    reportFailure: reportFailure,
    load: function () { return request('load', { slot: 'main', schemaVersion: 1 }); },
    save: function (payload) { return request('save', { slot: 'main', schemaVersion: 1, value: payload }); },
    getAvatarLoadout: function () {
      if (!embedded) return Promise.resolve({ offline: true, loadout: null });
      return request('avatar_loadout', {});
    },
    requestTemporaryHudHide: function (durationSec) {
      if (!embedded) return Promise.resolve({ offline: true, ok: false });
      return request('hud_hide_request', { durationSec: Number(durationSec) });
    },
    endTemporaryHudHide: function () {
      if (!embedded) return Promise.resolve({ offline: true, ok: true });
      return request('hud_hide_end', {});
    },
    getHudHideState: function () {
      if (!embedded) return Promise.resolve({ offline: true });
      return request('hud_hide_state', {});
    },
    event: function (name, properties) { return request('event', { name: name, properties: properties || {} }); },
    activity: function () { return request('activity', { updating: true }); },
    onStatus: function (fn) { if (typeof fn === 'function') statusListeners.push(fn); },
    onPause: function (fn) { if (typeof fn === 'function') pauseListeners.push(fn); },
    onSnapshot: function (fn) { if (typeof fn === 'function') snapshotListeners.push(fn); },
    onPlatformAction: function (fn) { if (typeof fn === 'function') platformActionListeners.push(fn); }
  };

  if (!root.GameSDK) root.GameSDK = sdk;
  root.PlayHubBridge = sdk;

  /* Pre-boot Fixed Virtual Landscape Fullscreen Controller (runs in <head> BEFORE loading splash & Godot init)
   * Activated for landscape-locked games (<meta name="playhub-orientation" content="landscape">) so even
   * portrait mobile in-app browsers / Chrome Custom Tabs render BOTH the loading screen (#status) and
   * WebGL canvas (#canvas) 100% edge-to-edge in rotated 90deg CW landscape with exact touch/mouse remapping.
   */
  (function installPrebootLandscapeController() {
    if (typeof document === 'undefined' || !document || typeof window === 'undefined') return;
    var orientMeta = document.querySelector && document.querySelector('meta[name="playhub-orientation"]');
    var orientVal = String((orientMeta && orientMeta.getAttribute('content')) || root.__PLAYHUB_ORIENTATION__ || '').trim().toLowerCase();
    if (orientVal !== 'landscape') return;
    if (root.__PLAYHUB_LANDSCAPE_CTRL__) return;

    var iwDesc = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    var ihDesc = Object.getOwnPropertyDescriptor(window, 'innerHeight');
    var origInnerW = function () {
      var v = (iwDesc && iwDesc.get) ? iwDesc.get.call(window) : (document.documentElement ? document.documentElement.clientWidth : 1280);
      return Math.max(1, Math.round(v || (window.screen && window.screen.width) || 1280));
    };
    var origInnerH = function () {
      var v = (ihDesc && ihDesc.get) ? ihDesc.get.call(window) : (document.documentElement ? document.documentElement.clientHeight : 720);
      return Math.max(1, Math.round(v || (window.screen && window.screen.height) || 720));
    };
    function isVirtualLandscape() {
      return origInnerH() > origInnerW();
    }

    // Expose virtual landscape innerWidth/innerHeight BEFORE Godot index.js initializes GodotDisplayScreen!
    try {
      if (!iwDesc || iwDesc.configurable) {
        Object.defineProperty(window, 'innerWidth', {
          configurable: true,
          get: function () { return isVirtualLandscape() ? origInnerH() : origInnerW(); }
        });
      }
      if (!ihDesc || ihDesc.configurable) {
        Object.defineProperty(window, 'innerHeight', {
          configurable: true,
          get: function () { return isVirtualLandscape() ? origInnerW() : origInnerH(); }
        });
      }
    } catch (_) {}

    // Exact 90deg clockwise inverse mapping: screen (cx, cy) -> unrotated landscape (cy, realW - cx)
    try {
      if (typeof MouseEvent !== 'undefined' && MouseEvent.prototype && !root.__FTL_MOUSE_PATCHED__) {
        var meX = Object.getOwnPropertyDescriptor(MouseEvent.prototype, 'clientX');
        var meY = Object.getOwnPropertyDescriptor(MouseEvent.prototype, 'clientY');
        if (meX && meY && meX.configurable && meY.configurable) {
          root.__FTL_MOUSE_PATCHED__ = true;
          Object.defineProperty(MouseEvent.prototype, 'clientX', {
            configurable: true,
            get: function () { return isVirtualLandscape() ? meY.get.call(this) : meX.get.call(this); }
          });
          Object.defineProperty(MouseEvent.prototype, 'clientY', {
            configurable: true,
            get: function () { return isVirtualLandscape() ? (origInnerW() - meX.get.call(this)) : meY.get.call(this); }
          });
        }
        var mvX = Object.getOwnPropertyDescriptor(MouseEvent.prototype, 'movementX');
        var mvY = Object.getOwnPropertyDescriptor(MouseEvent.prototype, 'movementY');
        if (mvX && mvY && mvX.configurable && mvY.configurable && !root.__FTL_MOVE_PATCHED__) {
          root.__FTL_MOVE_PATCHED__ = true;
          Object.defineProperty(MouseEvent.prototype, 'movementX', {
            configurable: true,
            get: function () { return isVirtualLandscape() ? mvY.get.call(this) : mvX.get.call(this); }
          });
          Object.defineProperty(MouseEvent.prototype, 'movementY', {
            configurable: true,
            get: function () { return isVirtualLandscape() ? (-mvX.get.call(this)) : mvY.get.call(this); }
          });
        }
      }
    } catch (_) {}

    try {
      if (typeof Touch !== 'undefined' && Touch.prototype && !root.__FTL_TOUCH_PATCHED__) {
        var tX = Object.getOwnPropertyDescriptor(Touch.prototype, 'clientX');
        var tY = Object.getOwnPropertyDescriptor(Touch.prototype, 'clientY');
        if (tX && tY && tX.configurable && tY.configurable) {
          root.__FTL_TOUCH_PATCHED__ = true;
          Object.defineProperty(Touch.prototype, 'clientX', {
            configurable: true,
            get: function () { return isVirtualLandscape() ? tY.get.call(this) : tX.get.call(this); }
          });
          Object.defineProperty(Touch.prototype, 'clientY', {
            configurable: true,
            get: function () { return isVirtualLandscape() ? (origInnerW() - tX.get.call(this)) : tY.get.call(this); }
          });
        }
      }
    } catch (_) {}

    function patchCanvasBcr(c) {
      if (!c || c.__ftlBcrPatched) return;
      c.__ftlBcrPatched = true;
      var origBcr = c.getBoundingClientRect.bind(c);
      c.getBoundingClientRect = function () {
        if (isVirtualLandscape()) {
          var lw = origInnerH();
          var lh = origInnerW();
          return { x: 0, y: 0, left: 0, top: 0, width: lw, height: lh, right: lw, bottom: lh, toJSON: function () { return this; } };
        }
        return origBcr();
      };
    }

    function enhanceStatusCaption(st) {
      if (!st || st.__phCaptionAdded) return;
      st.__phCaptionAdded = true;
      try {
        var cap = document.createElement('div');
        cap.id = 'playhub-loading-caption';
        var titleText = (document.title || 'Loading...').trim();
        cap.textContent = titleText + ' · 로딩 중…';
        var prog = document.getElementById('status-progress');
        if (prog && prog.parentNode === st) {
          st.insertBefore(cap, prog);
        } else {
          st.appendChild(cap);
        }
        if (prog) {
          var syncPct = function () {
            if (!document.getElementById('status')) return;
            var cur = Number(prog.value || 0);
            var max = Number(prog.max || 0);
            if (max > 0 && cur > 0) {
              var pct = Math.min(100, Math.round((cur / max) * 100));
              cap.textContent = titleText + ' · 로딩 중… ' + pct + '%';
            }
          };
          var po = typeof MutationObserver !== 'undefined' ? new MutationObserver(syncPct) : null;
          if (po) po.observe(prog, { attributes: true, attributeFilter: ['value', 'max', 'style'] });
          var iv = setInterval(function () {
            if (!document.getElementById('status')) {
              clearInterval(iv);
              if (po) po.disconnect();
              return;
            }
            syncPct();
          }, 150);
        }
      } catch (_) {}
    }

    var applying = false;
    function applyLayout(triggerResize) {
      var rw = origInnerW();
      var rh = origInnerH();
      var virt = rh > rw;
      var docEl = document.documentElement;
      if (docEl && docEl.classList) {
        docEl.classList.add('ph-landscape-js');
        if (virt) docEl.classList.add('ph-virtual-landscape');
        else docEl.classList.remove('ph-virtual-landscape');
      }
      var st = document.getElementById('status');
      if (st) {
        enhanceStatusCaption(st);
        if (virt) {
          st.style.setProperty('width', rh + 'px', 'important');
          st.style.setProperty('height', rw + 'px', 'important');
        } else {
          st.style.setProperty('width', rw + 'px', 'important');
          st.style.setProperty('height', rh + 'px', 'important');
        }
      }
      var c = document.getElementById('canvas');
      if (c) {
        patchCanvasBcr(c);
        // Do NOT overwrite c.width/c.height/c.style.width/c.style.height so GodotDisplayScreen.updateSize()
        // resizes the WebGL framebuffer and calls _updateGL() automatically!
        c.style.position = 'fixed';
        c.style.margin = '0';
        c.style.transformOrigin = 'center center';
        if (virt) {
          c.style.top = '50%';
          c.style.left = '50%';
          c.style.transform = 'translate(-50%, -50%) rotate(90deg)';
        } else {
          c.style.top = '0';
          c.style.left = '0';
          c.style.transform = 'none';
        }
      }
      if (triggerResize && !applying) {
        applying = true;
        try { window.dispatchEvent(new Event('resize')); } catch (_) {}
        setTimeout(function () { applying = false; }, 30);
      }
    }

    function isFs() {
      return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    }
    function lockLandscape() {
      try {
        if (screen && screen.orientation && typeof screen.orientation.lock === 'function') {
          screen.orientation.lock('landscape-primary').catch(function () {
            try { screen.orientation.lock('landscape').catch(function () {}); } catch (_) {}
          });
        }
      } catch (_) {}
      applyLayout(true);
    }
    function notifyParent(action) {
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({
            type: 'playhub:request_fullscreen',
            action: action,
            orientation: 'landscape-primary'
          }, '*');
        }
      } catch (_) {}
    }
    function enter() {
      notifyParent('enter');
      try {
        var el = document.documentElement || document.getElementById('canvas') || document.body;
        var req = el && (el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen);
        if (!isFs() && typeof req === 'function') {
          var res = req.call(el, { navigationUI: 'hide' });
          if (res && typeof res.then === 'function') {
            res.then(lockLandscape).catch(lockLandscape);
          } else {
            lockLandscape();
          }
        } else {
          lockLandscape();
        }
      } catch (_) {
        lockLandscape();
      }
    }
    function exit() {
      notifyParent('exit');
      try {
        var ex = document.exitFullscreen || document.webkitExitFullscreen;
        if (isFs() && typeof ex === 'function') {
          var r = ex.call(document);
          if (r && typeof r.catch === 'function') r.catch(function () {});
        }
      } catch (_) {}
      setTimeout(function () { applyLayout(true); }, 60);
    }
    function toggle() {
      if (isFs()) exit();
      else enter();
    }

    var ctrl = {
      enter: enter,
      exit: exit,
      toggle: toggle,
      lockLandscape: lockLandscape,
      refresh: function () { applyLayout(true); },
      isFullscreen: isFs,
      isVirtualLandscape: isVirtualLandscape
    };
    root.__PLAYHUB_LANDSCAPE_CTRL__ = ctrl;
    if (!root.__FTL_FULLSCREEN_CTRL__) root.__FTL_FULLSCREEN_CTRL__ = ctrl;

    // Immediately set html class + watch DOM so #status and #canvas are landscape the exact instant they parse!
    applyLayout(false);
    if (typeof MutationObserver !== 'undefined' && document.documentElement) {
      var bootObs = new MutationObserver(function () {
        var c = document.getElementById('canvas');
        var st = document.getElementById('status');
        if (c || st) applyLayout(false);
        if (c && c.__ftlBcrPatched && !st && document.readyState === 'complete') {
          bootObs.disconnect();
        }
      });
      bootObs.observe(document.documentElement, { childList: true, subtree: true });
    }

    var armed = true;
    function onFirstGesture() {
      if (!armed) return;
      armed = false;
      enter();
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('touchstart', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
    }
    window.addEventListener('pointerdown', onFirstGesture, true);
    window.addEventListener('touchstart', onFirstGesture, true);
    window.addEventListener('keydown', onFirstGesture, true);
    document.addEventListener('DOMContentLoaded', function () { applyLayout(true); });
    window.addEventListener('resize', function () { if (!applying) applyLayout(false); });
    window.addEventListener('orientationchange', function () { setTimeout(function () { applyLayout(true); }, 80); });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', function () { applyLayout(true); });
    }
    document.addEventListener('fullscreenchange', function () {
      if (isFs()) lockLandscape();
      else setTimeout(function () { applyLayout(true); }, 60);
    });
    document.addEventListener('webkitfullscreenchange', function () {
      if (isFs()) lockLandscape();
      else setTimeout(function () { applyLayout(true); }, 60);
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        if (isFs()) lockLandscape();
        else applyLayout(true);
      }
    });
  })();
})(typeof globalThis !== 'undefined' ? globalThis : window);
