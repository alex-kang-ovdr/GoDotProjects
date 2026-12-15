/* Game-agnostic WebAssembly runtime bridge for addons/ball_simulator.
 * Exposes window.BallSimulatorWasm (pure OVERDARE Sandbox BallSimulatorCore C++ -> Wasm).
 * Contains ZERO game-specific symbols, geometry, or rules.
 */
(function (root) {
  'use strict';
  if (root.BallSimulatorWasm) return;

  let wasm = null;
  let ready = false;
  let loadPromise = null;

  function f32(ptr, count) {
    return new Float32Array(wasm.memory.buffer, ptr, count);
  }

  function u8(ptr, byteLen) {
    return new Uint8Array(wasm.memory.buffer, ptr, byteLen).slice();
  }

  async function init(wasmUrl) {
    if (ready) return true;
    if (loadPromise) return loadPromise;
    const url = wasmUrl || 'ball_simulator.wasm';
    loadPromise = (async () => {
      let instance;
      if (typeof WebAssembly.instantiateStreaming === 'function') {
        try {
          const res = await WebAssembly.instantiateStreaming(fetch(url));
          instance = res.instance;
        } catch (_) {
          const buf = await (await fetch(url)).arrayBuffer();
          instance = (await WebAssembly.instantiate(buf)).instance;
        }
      } else {
        const buf = await (await fetch(url)).arrayBuffer();
        instance = (await WebAssembly.instantiate(buf)).instance;
      }
      wasm = instance.exports;
      ready = true;
      api.ready = true;
      return true;
    })().catch((err) => {
      console.warn('[BallSimulatorWasm] Failed to load', url, err);
      ready = false;
      api.ready = false;
      return false;
    });
    return loadPromise;
  }

  const api = {
    ready: false,
    init,

    resetWorld() {
      if (!ready) return;
      wasm.bs_reset_world();
    },

    addPlane(idLo, idHi, layer, px, py, pz, nx, ny, nz, hasMat, rest, fric) {
      if (!ready) return 0;
      return wasm.bs_add_plane(idLo >>> 0, idHi >>> 0, layer >>> 0, px, py, pz, nx, ny, nz, hasMat ? 1 : 0, rest, fric);
    },

    addBox(idLo, idHi, layer, cx, cy, cz, xx, xy, xz, yx, yy, yz, zx, zy, zz, hx, hy, hz, hasMat, rest, fric) {
      if (!ready) return 0;
      return wasm.bs_add_box(
        idLo >>> 0, idHi >>> 0, layer >>> 0,
        cx, cy, cz, xx, xy, xz, yx, yy, yz, zx, zy, zz,
        hx, hy, hz, hasMat ? 1 : 0, rest, fric
      );
    },

    applyConfigJson(jsonStr) {
      if (!ready) return false;
      const values = JSON.parse(jsonStr);
      const buf = f32(wasm.bs_config_buffer(), 48);
      for (let i = 0; i < Math.min(values.length, 43); i++) {
        buf[i] = Number(values[i]) || 0;
      }
      const mask = values.length > 43 ? (Number(values[43]) >>> 0) : 0xffffffff;
      wasm.bs_apply_config(mask);
      return true;
    },

    simulateJson(jsonStr) {
      if (!ready) return 0;
      const values = JSON.parse(jsonStr);
      const buf = f32(wasm.bs_params_buffer(), 32);
      for (let i = 0; i < Math.min(values.length, 20); i++) {
        buf[i] = Number(values[i]) || 0;
      }
      const mask = values.length > 20 ? (Number(values[20]) >>> 0) : 0xffffffff;
      return wasm.bs_simulate(mask);
    },

    resimulateJson(jsonStr) {
      if (!ready) return 0;
      const values = JSON.parse(jsonStr);
      const buf = f32(wasm.bs_params_buffer(), 32);
      for (let i = 0; i < Math.min(values.length, 32); i++) {
        buf[i] = Number(values[i]) || 0;
      }
      return wasm.bs_resimulate();
    },

    continueSim(stepCount) {
      if (!ready) return 0;
      return wasm.bs_continue(stepCount | 0);
    },

    solveBestVelocityJson(jsonStr) {
      if (!ready) return '[]';
      const values = JSON.parse(jsonStr);
      const buf = f32(wasm.bs_params_buffer(), 32);
      for (let i = 0; i < Math.min(values.length, 20); i++) {
        buf[i] = Number(values[i]) || 0;
      }
      wasm.bs_solve_best_velocity_to_target();
      return JSON.stringify([buf[20], buf[21], buf[22], buf[23], buf[24], buf[25]]);
    },

    readSnapshotsBytes() {
      if (!ready) return new Uint8Array(0);
      const count = wasm.bs_pack_snapshots();
      const stride = wasm.bs_snapshot_stride();
      return u8(wasm.bs_snapshots_buffer(), count * stride * 4);
    },

    readBouncesBytes() {
      if (!ready) return new Uint8Array(0);
      const count = wasm.bs_pack_bounces();
      const stride = wasm.bs_bounce_stride();
      return u8(wasm.bs_bounces_buffer(), count * stride * 4);
    },

    getPropertiesAtTimeJson(playbackTime) {
      if (!ready) return '[]';
      const ok = wasm.bs_get_properties_at_time(Number(playbackTime) || 0);
      if (!ok) return '[]';
      const buf = f32(wasm.bs_params_buffer(), 14);
      return JSON.stringify(Array.from(buf));
    },
  };

  root.BallSimulatorWasm = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
