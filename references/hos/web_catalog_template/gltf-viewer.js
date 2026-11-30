/* Pure WebGL2 glTF 2.0 Skinned Mesh + Real Blizzard 3D VFX Engine (Zero External Dependencies)
 * v3:
 *   - Two-pass rendering: Opaque PBR + True VFX Blending (Add / AlphaAdd / AlphaBlend, double-sided, depthMask=false)
 *   - Live 3D GPU-billboarded PAR_ v24 Flipbook Particle System bound to animated GLB bones (real .dds->.png sprites)
 *   - Live 3D PROJ Ground Splat Decals + RIB_ Flowing Energy Ribbons + LITE Dynamic Light Pools
 *   - Deterministic GPU resource disposal (VAOs, VBOs, IBOs, Textures, VFX sprites, AbortController, loadToken)
 *     so rapid effect switching NEVER bleeds state or leaks GPU memory.
 */
(function (global) {
  'use strict';

  function mat4Mul(out, a, b) {
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      out[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }

  function mat4FromTRS(out, t, q, s) {
    const x = q[0], y = q[1], z = q[2], w = q[3];
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    const sx = s[0], sy = s[1], sz = s[2];
    out[0] = (1 - (yy + zz)) * sx; out[1] = (xy + wz) * sx; out[2] = (xz - wy) * sx; out[3] = 0;
    out[4] = (xy - wz) * sy; out[5] = (1 - (xx + zz)) * sy; out[6] = (yz + wx) * sy; out[7] = 0;
    out[8] = (xz + wy) * sz; out[9] = (yz - wx) * sz; out[10] = (1 - (xx + yy)) * sz; out[11] = 0;
    out[12] = t[0]; out[13] = t[1]; out[14] = t[2]; out[15] = 1;
    return out;
  }

  function mat4Perspective(out, fovy, aspect, near, far) {
    const f = 1.0 / Math.tan(fovy / 2);
    const nf = 1 / (near - far);
    out.fill(0);
    out[0] = f / aspect; out[5] = f;
    out[10] = (far + near) * nf; out[11] = -1;
    out[14] = (2 * far * near) * nf;
    return out;
  }

  function mat4LookAt(out, eye, target, up) {
    let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;
    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
    return out;
  }

  function quatSlerp(out, a, b, t) {
    let ax = a[0], ay = a[1], az = a[2], aw = a[3];
    let bx = b[0], by = b[1], bz = b[2], bw = b[3];
    let dot = ax * bx + ay * by + az * bz + aw * bw;
    if (dot < 0) { dot = -dot; bx = -bx; by = -by; bz = -bz; bw = -bw; }
    let s0, s1;
    if (1.0 - dot > 0.0005) {
      const omega = Math.acos(Math.min(1, Math.max(-1, dot)));
      const sinO = Math.sin(omega);
      s0 = Math.sin((1 - t) * omega) / sinO;
      s1 = Math.sin(t * omega) / sinO;
    } else {
      s0 = 1 - t; s1 = t;
    }
    const rx = s0 * ax + s1 * bx, ry = s0 * ay + s1 * by, rz = s0 * az + s1 * bz, rw = s0 * aw + s1 * bw;
    const inv = 1 / (Math.hypot(rx, ry, rz, rw) || 1);
    out[0] = rx * inv; out[1] = ry * inv; out[2] = rz * inv; out[3] = rw * inv;
    return out;
  }

  function hexToRgb01(hex) {
    if (!hex || hex.length < 7) return [0.35, 0.78, 1.0];
    return [
      (parseInt(hex.slice(1, 3), 16) || 0) / 255,
      (parseInt(hex.slice(3, 5), 16) || 0) / 255,
      (parseInt(hex.slice(5, 7), 16) || 0) / 255,
    ];
  }

  function evalScalarCurve(curve, t, fallback = 1.0) {
    if (!curve || !curve.frames || !curve.frames.length) return fallback;
    const fs = curve.frames, vs = curve.vals;
    const dur = Math.max(0.05, fs[fs.length - 1] || 1.0);
    const tc = t % dur;
    if (tc <= fs[0] || fs.length === 1) return vs[0];
    if (tc >= fs[fs.length - 1]) return vs[vs.length - 1];
    for (let i = 0; i < fs.length - 1; i++) {
      if (tc >= fs[i] && tc <= fs[i + 1]) {
        const span = fs[i + 1] - fs[i];
        const u = span > 1e-5 ? (tc - fs[i]) / span : 0;
        return vs[i] + (vs[i + 1] - vs[i]) * u;
      }
    }
    return vs[vs.length - 1];
  }

  function evalVec2Curve(curve, t) {
    if (!curve || !curve.frames || !curve.frames.length) return [0, 0];
    const fs = curve.frames, vs = curve.vals;
    const dur = Math.max(0.05, fs[fs.length - 1] || 1.0);
    const tc = t % dur;
    if (tc <= fs[0] || fs.length === 1) return vs[0];
    if (tc >= fs[fs.length - 1]) return vs[vs.length - 1];
    for (let i = 0; i < fs.length - 1; i++) {
      if (tc >= fs[i] && tc <= fs[i + 1]) {
        const span = fs[i + 1] - fs[i];
        const u = span > 1e-5 ? (tc - fs[i]) / span : 0;
        return [
          vs[i][0] + (vs[i + 1][0] - vs[i][0]) * u,
          vs[i][1] + (vs[i + 1][1] - vs[i][1]) * u,
        ];
      }
    }
    return vs[vs.length - 1];
  }

  // ---------------------------------------------------------------------------
  // Shaders: 1) Skinned Mesh + SD2V UV-Scroll + SDR3 Opacity/Bright + VFX Blend
  // ---------------------------------------------------------------------------
  const VS_SRC = `#version 300 es
precision highp float;
precision highp int;

layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUV;
layout(location=3) in uvec4 aJoints;
layout(location=4) in vec4 aWeights;

uniform mat4 uProj;
uniform mat4 uView;
uniform int uSkinned;
uniform vec2 uUvOffset;
uniform sampler2D uBoneTex;

out vec3 vNormal;
out vec2 vUV;
out vec3 vWorldPos;

mat4 fetchBone(int idx) {
  return mat4(
    texelFetch(uBoneTex, ivec2(0, idx), 0),
    texelFetch(uBoneTex, ivec2(1, idx), 0),
    texelFetch(uBoneTex, ivec2(2, idx), 0),
    texelFetch(uBoneTex, ivec2(3, idx), 0)
  );
}

void main() {
  vec4 pos = vec4(aPos, 1.0);
  vec3 nrm = aNormal;
  if (uSkinned == 1) {
    mat4 skin =
      aWeights.x * fetchBone(int(aJoints.x)) +
      aWeights.y * fetchBone(int(aJoints.y)) +
      aWeights.z * fetchBone(int(aJoints.z)) +
      aWeights.w * fetchBone(int(aJoints.w));
    pos = skin * pos;
    nrm = mat3(skin) * nrm;
  }
  vWorldPos = pos.xyz;
  vNormal = normalize(nrm + vec3(0.0, 0.0001, 0.0));
  vUV = aUV + uUvOffset;
  gl_Position = uProj * uView * pos;
}`;

  const FS_SRC = `#version 300 es
precision highp float;

in vec3 vNormal;
in vec2 vUV;
in vec3 vWorldPos;

uniform vec4 uBaseColor;
uniform vec3 uEmissiveFactor;
uniform int uHasBaseTex;
uniform int uHasEmisTex;
uniform int uWireframe;
uniform int uVfxMode; // 0=Opaque PBR, 1=AlphaBlend VFX, 2=Additive VFX
uniform float uAlphaMult;
uniform float uBrightMult;
uniform float uTime;
uniform vec3 uCamPos;
uniform sampler2D uBaseTex;
uniform sampler2D uEmisTex;

out vec4 fragColor;

void main() {
  if (uWireframe == 1) {
    fragColor = vec4(0.22, 0.85, 0.96, 0.9);
    return;
  }

  vec4 baseSample = uHasBaseTex == 1 ? texture(uBaseTex, vUV) : vec4(1.0);
  vec4 emisSample = uHasEmisTex == 1 ? texture(uEmisTex, vUV) : vec4(0.0);

  if (uVfxMode >= 1) {
    vec3 col = baseSample.rgb * uBaseColor.rgb;
    if (uHasEmisTex == 1) {
      col = max(col, emisSample.rgb * 1.25) + emisSample.rgb * uEmissiveFactor * 0.55;
    }
    col *= clamp(uBrightMult, 0.35, 3.2);
    float alpha = baseSample.a * uBaseColor.a * clamp(uAlphaMult, 0.0, 1.5);
    if (uHasEmisTex == 1 && uHasBaseTex == 0) {
      alpha = max(emisSample.a, max(emisSample.r, max(emisSample.g, emisSample.b))) * clamp(uAlphaMult, 0.0, 1.5);
    }
    if (uVfxMode == 2) {
      float lum = max(col.r, max(col.g, col.b));
      alpha = clamp(alpha * (0.45 + 0.85 * lum), 0.0, 1.0);
      col *= 1.35;
    }
    if (alpha < 0.02) discard;
    fragColor = vec4(col, alpha);
    return;
  }

  vec3 base = uBaseColor.rgb * baseSample.rgb;
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L1 = normalize(vec3(0.65, 0.9, 0.55));
  vec3 L2 = normalize(vec3(-0.7, 0.35, -0.5));
  float ndl1 = max(dot(N, L1), 0.0);
  float ndl2 = max(dot(N, L2), 0.0);
  vec3 H1 = normalize(L1 + V);
  float spec = pow(max(dot(N, H1), 0.0), 28.0) * 0.25;
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.22;

  vec3 lit = base * (0.30 + ndl1 * 0.82 + ndl2 * 0.28) + vec3(spec) + vec3(0.22, 0.55, 0.95) * rim;
  if (uHasEmisTex == 1) {
    lit += emisSample.rgb * uEmissiveFactor * 1.2;
  }
  lit = lit / (lit + vec3(0.45)) * 1.38;
  fragColor = vec4(lit, 1.0);
}`;

  const GRID_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uProj;
uniform mat4 uView;
void main() { gl_Position = uProj * uView * vec4(aPos, 1.0); }`;

  const GRID_FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 fragColor;
void main() { fragColor = uColor; }`;

  // 3D Textured Billboard / Ground Splat / Ribbon / Light Shader
  const VFX_QUAD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner; // (-0.5..0.5, -0.5..0.5)
layout(location=1) in vec2 aUV;

uniform mat4 uProj;
uniform mat4 uView;
uniform vec3 uCenter;
uniform vec3 uAxisX;
uniform vec3 uAxisY;
uniform vec2 uSize;
uniform vec4 uUvRect; // (u0, v0, uScale, vScale)
uniform vec2 uUvScroll;

out vec2 vUV;
out vec2 vLocal;

void main() {
  vec3 worldPos = uCenter + uAxisX * (aCorner.x * uSize.x) + uAxisY * (aCorner.y * uSize.y);
  vUV = uUvRect.xy + aUV * uUvRect.zw + uUvScroll;
  vLocal = aCorner * 2.0;
  gl_Position = uProj * uView * vec4(worldPos, 1.0);
}`;

  const VFX_QUAD_FS = `#version 300 es
precision highp float;
in vec2 vUV;
in vec2 vLocal;

uniform sampler2D uTex;
uniform int uHasTex;
uniform int uRadialGlow; // 1 for procedural LITE / fallback soft particle
uniform vec4 uTint;
uniform float uBoost;

out vec4 fragColor;

void main() {
  if (uRadialGlow == 1) {
    float r = length(vLocal);
    if (r > 1.0) discard;
    float falloff = pow(1.0 - r, 2.2);
    fragColor = vec4(uTint.rgb * uBoost, uTint.a * falloff);
    return;
  }
  vec4 t = uHasTex == 1 ? texture(uTex, vUV) : vec4(1.0);
  vec3 col = t.rgb * uTint.rgb * uBoost;
  float alpha = t.a * uTint.a;
  if (alpha < 0.015) discard;
  fragColor = vec4(col, alpha);
}`;

  function compileProgram(gl, vsSrc, fsSrc) {
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, vsSrc); gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) throw new Error('VS: ' + gl.getShaderInfoLog(vs));
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fsSrc); gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) throw new Error('FS: ' + gl.getShaderInfoLog(fs));
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('LINK: ' + gl.getProgramInfoLog(prog));
    return prog;
  }

  const IDENTITY_MAT = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);

  class GlbWebGL2Viewer {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
      if (!gl) throw new Error('WebGL2를 지원하지 않는 브라우저입니다.');
      this.gl = gl;
      this.prog = compileProgram(gl, VS_SRC, FS_SRC);
      this.gridProg = compileProgram(gl, GRID_VS, GRID_FS);
      this.vfxProg = compileProgram(gl, VFX_QUAD_VS, VFX_QUAD_FS);

      this.u = {
        proj: gl.getUniformLocation(this.prog, 'uProj'),
        view: gl.getUniformLocation(this.prog, 'uView'),
        skinned: gl.getUniformLocation(this.prog, 'uSkinned'),
        uvOffset: gl.getUniformLocation(this.prog, 'uUvOffset'),
        boneTex: gl.getUniformLocation(this.prog, 'uBoneTex'),
        baseColor: gl.getUniformLocation(this.prog, 'uBaseColor'),
        emisFactor: gl.getUniformLocation(this.prog, 'uEmissiveFactor'),
        hasBaseTex: gl.getUniformLocation(this.prog, 'uHasBaseTex'),
        hasEmisTex: gl.getUniformLocation(this.prog, 'uHasEmisTex'),
        wireframe: gl.getUniformLocation(this.prog, 'uWireframe'),
        vfxMode: gl.getUniformLocation(this.prog, 'uVfxMode'),
        alphaMult: gl.getUniformLocation(this.prog, 'uAlphaMult'),
        brightMult: gl.getUniformLocation(this.prog, 'uBrightMult'),
        time: gl.getUniformLocation(this.prog, 'uTime'),
        camPos: gl.getUniformLocation(this.prog, 'uCamPos'),
        baseTex: gl.getUniformLocation(this.prog, 'uBaseTex'),
        emisTex: gl.getUniformLocation(this.prog, 'uEmisTex'),
      };
      this.gu = {
        proj: gl.getUniformLocation(this.gridProg, 'uProj'),
        view: gl.getUniformLocation(this.gridProg, 'uView'),
        color: gl.getUniformLocation(this.gridProg, 'uColor'),
      };
      this.vu = {
        proj: gl.getUniformLocation(this.vfxProg, 'uProj'),
        view: gl.getUniformLocation(this.vfxProg, 'uView'),
        center: gl.getUniformLocation(this.vfxProg, 'uCenter'),
        axisX: gl.getUniformLocation(this.vfxProg, 'uAxisX'),
        axisY: gl.getUniformLocation(this.vfxProg, 'uAxisY'),
        size: gl.getUniformLocation(this.vfxProg, 'uSize'),
        uvRect: gl.getUniformLocation(this.vfxProg, 'uUvRect'),
        uvScroll: gl.getUniformLocation(this.vfxProg, 'uUvScroll'),
        tex: gl.getUniformLocation(this.vfxProg, 'uTex'),
        hasTex: gl.getUniformLocation(this.vfxProg, 'uHasTex'),
        radialGlow: gl.getUniformLocation(this.vfxProg, 'uRadialGlow'),
        tint: gl.getUniformLocation(this.vfxProg, 'uTint'),
        boost: gl.getUniformLocation(this.vfxProg, 'uBoost'),
      };

      // Persistent arena grid VAO
      const gVerts = [];
      for (let i = -6; i <= 6; i++) {
        gVerts.push(i * 0.5, 0, -3, i * 0.5, 0, 3);
        gVerts.push(-3, 0, i * 0.5, 3, 0, i * 0.5);
      }
      this.gridVao = gl.createVertexArray();
      gl.bindVertexArray(this.gridVao);
      const gb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, gb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(gVerts), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      this.gridCount = gVerts.length / 3;

      // Persistent unit quad VAO for 3D billboards, PROJ ground splats, RIB_ strips, LITE pools
      this.quadVao = gl.createVertexArray();
      gl.bindVertexArray(this.quadVao);
      const qData = new Float32Array([
        -0.5, -0.5, 0, 1,
         0.5, -0.5, 1, 1,
         0.5,  0.5, 1, 0,
        -0.5, -0.5, 0, 1,
         0.5,  0.5, 1, 0,
        -0.5,  0.5, 0, 0,
      ]);
      const qb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, qb);
      gl.bufferData(gl.ARRAY_BUFFER, qData, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
      gl.bindVertexArray(null);

      // Persistent 1-bone identity texture
      this.boneTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.boneTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, 1, 0, gl.RGBA, gl.FLOAT, IDENTITY_MAT);

      // Tracked per-effect GPU allocations for deterministic zero-bleed cleanup
      this._gpu = { vaos: [], buffers: [], textures: [] };
      this._vfxTexMap = new Map(); // url -> WebGLTexture
      this._loadToken = 0;
      this._abortCtrl = null;
      this._disposedCount = 0;

      // 3D VFX subsystem state (completely purged in disposeModel())
      this._vfxBundle = null;
      this._particles3d = [];
      this._emitAccum = [];
      this._elapsed = 0;
      this.layers = { mesh: true, par: true, proj: true, rib: true, lite: true };

      this.yaw = 0.55;
      this.pitch = 0.34;
      this.dist = 4.6;
      this.target = [0, 0.9, 0];
      this.defaultCam = { yaw: 0.55, pitch: 0.34, dist: 4.6, target: [0, 0.9, 0] };
      this.autoSpin = true;
      this.wireframe = false;
      this.playing = true;
      this.speed = 1.0;
      this.animIndex = 0;
      this.animTime = 0;
      this.model = null;
      this.onTimeUpdate = null;

      this._bindPointer();
      this._lastTs = performance.now();
      const loop = (ts) => {
        const dt = Math.min(0.08, (ts - this._lastTs) / 1000);
        this._lastTs = ts;
        this._render(dt);
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }

    _bindPointer() {
      let dragging = false, panning = false, lx = 0, ly = 0;
      const c = this.canvas;
      c.addEventListener('contextmenu', e => e.preventDefault());
      c.addEventListener('pointerdown', e => {
        dragging = true; panning = e.button === 2 || e.shiftKey;
        lx = e.clientX; ly = e.clientY;
        c.setPointerCapture(e.pointerId);
      });
      c.addEventListener('pointermove', e => {
        if (!dragging) return;
        const dx = e.clientX - lx, dy = e.clientY - ly;
        lx = e.clientX; ly = e.clientY;
        if (panning) {
          this.target[1] += dy * 0.004 * this.dist;
        } else {
          this.yaw -= dx * 0.009;
          this.pitch = Math.max(-1.35, Math.min(1.45, this.pitch + dy * 0.008));
        }
      });
      c.addEventListener('pointerup', () => { dragging = false; });
      c.addEventListener('wheel', e => {
        e.preventDefault();
        this.dist = Math.max(0.4, Math.min(40, this.dist * (1 + Math.sign(e.deltaY) * 0.12)));
      }, { passive: false });
    }

    /**
     * Hard synchronous zero-bleed disposal: cancels all fetches, frees ALL VAOs/VBOs/IBOs/Textures,
     * purges 3D particles/splats/ribbons/lights, resets boneTex and WebGL pipeline flags.
     */
    disposeModel() {
      this._loadToken++;
      if (this._abortCtrl) {
        try { this._abortCtrl.abort(); } catch (_) {}
        this._abortCtrl = null;
      }
      const gl = this.gl;
      const freed = this._gpu.vaos.length + this._gpu.buffers.length + this._gpu.textures.length;
      for (const vao of this._gpu.vaos) gl.deleteVertexArray(vao);
      for (const buf of this._gpu.buffers) gl.deleteBuffer(buf);
      for (const tex of this._gpu.textures) gl.deleteTexture(tex);
      this._gpu.vaos.length = 0;
      this._gpu.buffers.length = 0;
      this._gpu.textures.length = 0;
      this._vfxTexMap.clear();
      this._disposedCount += freed;

      // Purge 3D VFX simulation entities
      this._vfxBundle = null;
      this._particles3d.length = 0;
      this._emitAccum.length = 0;
      this._elapsed = 0;

      // Reset WebGL bindings & pipeline flags cleanly
      for (let unit = 0; unit < 3; unit++) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.boneTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, 1, 0, gl.RGBA, gl.FLOAT, IDENTITY_MAT);
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);

      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.CULL_FACE);
      gl.colorMask(true, true, true, true);
      gl.clearColor(0.035, 0.055, 0.10, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      this.model = null;
      this.animIndex = 0;
      this.animTime = 0;
      if (this.onTimeUpdate) this.onTimeUpdate(0, 0);
      return { freed, totalFreed: this._disposedCount, loadToken: this._loadToken };
    }

    getDiagnostics() {
      return {
        hasModel: Boolean(this.model),
        hasVfxBundle: Boolean(this._vfxBundle),
        loadToken: this._loadToken,
        activeVaos: this._gpu.vaos.length,
        activeBuffers: this._gpu.buffers.length,
        activeTextures: this._gpu.textures.length,
        activeParticles3d: this._particles3d.length,
        totalFreed: this._disposedCount,
        animTime: this.animTime,
      };
    }

    resetCamera() {
      this.yaw = this.defaultCam.yaw;
      this.pitch = this.defaultCam.pitch;
      this.dist = this.defaultCam.dist;
      this.target = [...this.defaultCam.target];
    }

    setAnimation(idx) {
      this.animIndex = idx;
      this.animTime = 0;
    }

    scrub(norm) {
      if (!this.model || !this.model.animations.length) return;
      const anim = this.model.animations[this.animIndex];
      if (anim) this.animTime = norm * Math.max(0.001, anim.duration);
    }

    async _loadVfxTexture(url, myToken, signal) {
      if (!url || this._vfxTexMap.has(url)) return this._vfxTexMap.get(url) || null;
      const resp = await fetch(url, { signal });
      if (myToken !== this._loadToken || !resp.ok) return null;
      const blob = await resp.blob();
      if (myToken !== this._loadToken) return null;
      const bmp = await createImageBitmap(blob);
      if (myToken !== this._loadToken) { bmp.close(); return null; }
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      bmp.close();
      this._gpu.textures.push(tex);
      this._vfxTexMap.set(url, tex);
      return tex;
    }

    /**
     * Loads a complete Blizzard VFX effect into the isolated 3D scene:
     * optional skinned .glb mesh + PAR_ v24 flipbook emitters + PROJ splats + RIB_ ribbons + LITE lights.
     */
    async loadVfxScene(glbUrl, vfxBundle = null) {
      this.disposeModel();
      const myToken = this._loadToken;
      const ctrl = new AbortController();
      this._abortCtrl = ctrl;

      let anims = [];
      if (glbUrl) {
        anims = await this._parseAndUploadGlb(glbUrl, myToken, ctrl.signal);
        if (anims === null || myToken !== this._loadToken) return null;
      } else {
        this.defaultCam = { yaw: 0.55, pitch: 0.42, dist: 5.0, target: [0, 0.7, 0] };
        this.resetCamera();
      }

      if (vfxBundle) {
        const pars = (vfxBundle.par_emitters || []).map(em => ({
          ...em,
          rgbS: hexToRgb01(em.color_start !== '#000000' ? em.color_start : (vfxBundle.palette?.[0] || '#38bdf8')),
          rgbM: hexToRgb01(em.color_mid !== '#000000' ? em.color_mid : (vfxBundle.palette?.[1] || '#a5f3fc')),
          rgbE: hexToRgb01(em.color_end !== '#000000' ? em.color_end : (vfxBundle.palette?.[2] || '#0c253a')),
        }));
        const projs = (vfxBundle.proj_decals || []).slice(0, 4);
        const ribs = (vfxBundle.rib_emitters || []).slice(0, 6);
        const lights = (vfxBundle.lights || []).slice(0, 4);
        this._vfxBundle = { par_emitters: pars, proj_decals: projs, rib_emitters: ribs, lights, palette: vfxBundle.palette || ['#38bdf8', '#a5f3fc', '#0c253a'] };
        this._emitAccum = new Array(pars.length).fill(0);
        this._elapsed = 0;

        // Preload real extracted Blizzard PNG sprite/splat/ribbon textures
        const texUrls = new Set();
        for (const e of pars) if (e.texture) texUrls.add(e.texture);
        for (const p of projs) if (p.texture) texUrls.add(p.texture);
        for (const r of ribs) if (r.texture) texUrls.add(r.texture);
        await Promise.all([...texUrls].map(u => this._loadVfxTexture(u, myToken, ctrl.signal).catch(() => null)));
        if (myToken !== this._loadToken) return null;
      }
      return anims;
    }

    async loadGlb(url, vfxBundle = null) {
      return this.loadVfxScene(url, vfxBundle);
    }

    async _parseAndUploadGlb(url, myToken, signal) {
      const resp = await fetch(url, { signal });
      if (myToken !== this._loadToken) return null;
      if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${url}`);
      const buf = await resp.arrayBuffer();
      if (myToken !== this._loadToken) return null;

      const dv = new DataView(buf);
      if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('Invalid GLB magic');
      const jsonLen = dv.getUint32(12, true);
      const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
      const binStart = 20 + jsonLen + 8;

      const getAccView = (accIdx) => {
        const acc = gltf.accessors[accIdx];
        const bv = gltf.bufferViews[acc.bufferView];
        const off = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
        const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[acc.type];
        const total = acc.count * comps;
        if (acc.componentType === 5126) return new Float32Array(buf, off, total);
        if (acc.componentType === 5125) return new Uint32Array(buf, off, total);
        if (acc.componentType === 5123) return new Uint16Array(buf, off, total);
        if (acc.componentType === 5121) return new Uint8Array(buf, off, total);
        return new Float32Array(buf, off, total);
      };

      const gl = this.gl;
      const localTextures = [];
      for (const img of (gltf.images || [])) {
        const bv = gltf.bufferViews[img.bufferView];
        const blob = new Blob([new Uint8Array(buf, binStart + (bv.byteOffset || 0), bv.byteLength)], { type: img.mimeType || 'image/png' });
        const bmp = await createImageBitmap(blob);
        if (myToken !== this._loadToken) {
          bmp.close();
          for (const t of localTextures) gl.deleteTexture(t);
          return null;
        }
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        bmp.close();
        localTextures.push(tex);
      }

      if (myToken !== this._loadToken) {
        for (const t of localTextures) gl.deleteTexture(t);
        return null;
      }
      this._gpu.textures.push(...localTextures);

      const materials = (gltf.materials || []).map(m => {
        const pbr = m.pbrMetallicRoughness || {};
        const btIdx = pbr.baseColorTexture ? gltf.textures[pbr.baseColorTexture.index].source : -1;
        const etIdx = m.emissiveTexture ? gltf.textures[m.emissiveTexture.index].source : -1;
        const ex = m.extras || {};
        const hosBlend = ex.hos_blend || (m.alphaMode === 'BLEND' ? 'AlphaBlend' : 'Opaque');
        const isAdditive = hosBlend === 'Add' || hosBlend === 'AlphaAdd' || Boolean(ex.hos_emissive_only);
        const isBlend = m.alphaMode === 'BLEND' || hosBlend !== 'Opaque';
        return {
          baseColor: pbr.baseColorFactor || [0.85, 0.85, 0.9, 1],
          emisFactor: m.emissiveFactor || [0, 0, 0],
          baseTex: btIdx >= 0 ? localTextures[btIdx] : null,
          emisTex: etIdx >= 0 ? localTextures[etIdx] : null,
          hosBlend,
          isAdditive,
          isBlend,
          doubleSided: Boolean(m.doubleSided || isBlend),
          uvAnim: ex.hos_uv_anim || null,
          brightAnim: ex.hos_bright_anim || null,
          alphaAnim: ex.hos_alpha_anim || null,
        };
      });

      const mesh = gltf.meshes[0];
      const prims = [];
      let minP = [1e9, 1e9, 1e9], maxP = [-1e9, -1e9, -1e9];
      for (const p of mesh.primitives) {
        const posAcc = gltf.accessors[p.attributes.POSITION];
        if (posAcc.min && posAcc.max) {
          for (let i = 0; i < 3; i++) {
            minP[i] = Math.min(minP[i], posAcc.min[i]);
            maxP[i] = Math.max(maxP[i], posAcc.max[i]);
          }
        }
        const vao = gl.createVertexArray();
        this._gpu.vaos.push(vao);
        gl.bindVertexArray(vao);

        const uploadF32 = (attrIdx, loc, size) => {
          const data = getAccView(attrIdx);
          const bo = gl.createBuffer();
          this._gpu.buffers.push(bo);
          gl.bindBuffer(gl.ARRAY_BUFFER, bo);
          gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
        };
        uploadF32(p.attributes.POSITION, 0, 3);
        uploadF32(p.attributes.NORMAL, 1, 3);
        uploadF32(p.attributes.TEXCOORD_0, 2, 2);

        const hasSkinAttr = p.attributes.JOINTS_0 !== undefined && p.attributes.WEIGHTS_0 !== undefined;
        if (hasSkinAttr) {
          const jData = getAccView(p.attributes.JOINTS_0);
          const jb = gl.createBuffer();
          this._gpu.buffers.push(jb);
          gl.bindBuffer(gl.ARRAY_BUFFER, jb);
          gl.bufferData(gl.ARRAY_BUFFER, jData, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(3);
          const jType = jData instanceof Uint8Array ? gl.UNSIGNED_BYTE : gl.UNSIGNED_SHORT;
          gl.vertexAttribIPointer(3, 4, jType, 0, 0);
          uploadF32(p.attributes.WEIGHTS_0, 4, 4);
        }

        const idxData = getAccView(p.indices);
        const ib = gl.createBuffer();
        this._gpu.buffers.push(ib);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idxData, gl.STATIC_DRAW);
        gl.bindVertexArray(null);

        prims.push({
          vao,
          indexCount: idxData.length,
          indexType: idxData instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
          material: materials[p.material || 0] || { baseColor: [0.85, 0.85, 0.9, 1], emisFactor: [0, 0, 0], baseTex: null, emisTex: null, hosBlend: 'Opaque', isAdditive: false, isBlend: false, doubleSided: false },
          skinned: hasSkinAttr,
        });
      }

      const nodes = (gltf.nodes || []).map((n, i) => ({
        idx: i,
        parent: -1,
        children: n.children || [],
        baseT: n.translation ? new Float32Array(n.translation) : new Float32Array([0, 0, 0]),
        baseR: n.rotation ? new Float32Array(n.rotation) : new Float32Array([0, 0, 0, 1]),
        baseS: n.scale ? new Float32Array(n.scale) : new Float32Array([1, 1, 1]),
        t: new Float32Array(3), r: new Float32Array(4), s: new Float32Array(3),
        localMat: new Float32Array(16),
        worldMat: new Float32Array(16),
      }));
      for (const n of nodes) {
        for (const ch of n.children) if (nodes[ch]) nodes[ch].parent = n.idx;
      }
      const topo = [];
      const visit = (idx) => {
        topo.push(idx);
        for (const ch of nodes[idx].children) visit(ch);
      };
      for (const n of nodes) if (n.parent < 0) visit(n.idx);

      let skin = null;
      if (gltf.skins && gltf.skins.length) {
        const sk = gltf.skins[0];
        const ibmAll = getAccView(sk.inverseBindMatrices);
        skin = {
          joints: sk.joints,
          ibms: sk.joints.map((_, i) => ibmAll.subarray(i * 16, i * 16 + 16)),
          jointData: new Float32Array(sk.joints.length * 16),
        };
      }

      const animations = (gltf.animations || []).map(a => {
        let duration = 0;
        const channels = a.channels.map(ch => {
          const samp = a.samplers[ch.sampler];
          const times = getAccView(samp.input);
          const vals = getAccView(samp.output);
          if (times.length && times[times.length - 1] > duration) duration = times[times.length - 1];
          return { node: ch.target.node, path: ch.target.path, times, vals };
        });
        return { name: a.name || 'Anim', duration: Math.max(0.05, duration), channels };
      });

      // Build natural Blizzard lifecycle sequence (Build -> Birth -> Stand -> Death) when present
      const seqOrder = [];
      for (const nm of ['Build', 'Birth', 'Stand', 'GLstand', 'GLstand A', 'Attack', 'Death']) {
        const idx = animations.findIndex(a => a.name === nm);
        if (idx >= 0 && !seqOrder.includes(idx)) seqOrder.push(idx);
      }
      this.model = { prims, nodes, topo, skin, animations, seqOrder: seqOrder.length > 1 ? seqOrder : null, seqCursor: 0 };
      this.animIndex = seqOrder.length ? seqOrder[0] : 0;
      this.animTime = 0;

      // Ground-anchored smart camera framing (prevents sky-drop VFX like JainaBlizzard Y=15 or Nova Y=32 from staring at empty sky!)
      let cx = (minP[0] + maxP[0]) * 0.5;
      let cy = (minP[1] + maxP[1]) * 0.5;
      let cz = (minP[2] + maxP[2]) * 0.5;
      let spanX = maxP[0] - minP[0], spanY = maxP[1] - minP[1], spanZ = maxP[2] - minP[2];
      let radius = Math.max(0.9, Math.hypot(spanX, Math.min(spanY, 7.5), spanZ) * 0.55);
      if (minP[1] > 3.5) {
        // Sky-drop projectile (e.g. Blizzard shard starting at Y=15 falling to ground): anchor camera on arena floor!
        cx = 0; cy = 1.6; cz = 0;
        radius = Math.max(2.6, Math.min(5.5, radius * 1.4));
      } else if (maxP[1] > 9.0) {
        // Tall vertical beam/pillar (e.g. Nova Orbital Strike Y=32, Tyrael Sanctification Y=17): frame ground impact + lower column!
        cy = Math.min(3.0, maxP[1] * 0.16);
        radius = Math.max(3.6, Math.min(7.2, Math.hypot(spanX, spanZ) * 0.65));
      } else {
        cy = Math.max(0.35, Math.min(3.5, cy));
        radius = Math.min(8.5, radius);
      }
      this.defaultCam = { yaw: 0.55, pitch: 0.36, dist: Math.max(3.2, radius * 2.35), target: [cx, cy, cz] };
      this.resetCamera();

      return animations.map(a => ({ name: a.name, duration: a.duration, channels: a.channels.length }));
    }

    _getBoneWorldPos(boneIdx, fallbackOffsetIdx = 0) {
      if (this.model && this.model.nodes) {
        const nodeIdx = 2 + boneIdx;
        if (nodeIdx >= 0 && nodeIdx < this.model.nodes.length) {
          const wm = this.model.nodes[nodeIdx].worldMat;
          const x = wm[12], y = wm[13], z = wm[14];
          if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) && Math.hypot(x, y, z) < 18) {
            return [x, Math.max(0.08, Math.min(6.5, y)), z];
          }
        }
      }
      const ang = fallbackOffsetIdx * 2.1;
      return [Math.cos(ang) * 0.35, 0.65 + (fallbackOffsetIdx % 3) * 0.25, Math.sin(ang) * 0.35];
    }

    _stepVfx3d(dt) {
      const vb = this._vfxBundle;
      if (!vb) return;

      if (this.layers.par && vb.par_emitters.length) {
        const maxTotal = 240;
        for (let ei = 0; ei < vb.par_emitters.length; ei++) {
          const em = vb.par_emitters[ei];
          // Evaluate real Blizzard SDR3 burst emission rate_curve when available!
          const curveRate = em.rate_curve ? evalScalarCurve(em.rate_curve, this._elapsed, em.peak_rate || em.rate || 18) : (em.peak_rate || em.rate || 18);
          const effRate = Math.max(curveRate > 0 ? 5 : 0, Math.min(54, curveRate * 0.42));
          this._emitAccum[ei] = (this._emitAccum[ei] || 0) + effRate * dt;
          const toSpawn = Math.floor(this._emitAccum[ei]);
          if (toSpawn <= 0) continue;
          this._emitAccum[ei] -= toSpawn;
          const origin = this._getBoneWorldPos(em.bone, ei);
          const minSpd = Math.max(0.25, Math.min(4.5, (em.speed?.[0] || 1.2) * 0.35));
          const maxSpd = Math.max(minSpd + 0.3, Math.min(6.0, (em.speed?.[1] || 2.5) * 0.45));
          const minLife = Math.max(0.4, Math.min(2.2, em.lifespan?.[0] || 0.7));
          const maxLife = Math.max(minLife, Math.min(2.8, em.lifespan?.[1] || 1.2));
          const baseSz = Math.max(0.24, Math.min(1.35, (em.size?.[0] || 0.35) * 1.45));

          for (let s = 0; s < toSpawn && this._particles3d.length < maxTotal; s++) {
            const theta = Math.random() * Math.PI * 2;
            const phi = (Math.random() - 0.25) * Math.PI * 0.75;
            const spd = minSpd + Math.random() * (maxSpd - minSpd);
            this._particles3d.push({
              em,
              x: origin[0] + (Math.random() - 0.5) * 0.45,
              y: origin[1] + (Math.random() - 0.5) * 0.3,
              z: origin[2] + (Math.random() - 0.5) * 0.45,
              vx: Math.cos(theta) * Math.cos(phi) * spd,
              vy: Math.max(-0.2, Math.sin(phi) * spd + 0.55),
              vz: Math.sin(theta) * Math.cos(phi) * spd,
              age: 0,
              maxLife: minLife + Math.random() * (maxLife - minLife),
              size: baseSz * (0.7 + Math.random() * 0.75),
              spin: (Math.random() - 0.5) * 2.4,
              angle: Math.random() * Math.PI * 2,
            });
          }
        }
      }

      for (let i = this._particles3d.length - 1; i >= 0; i--) {
        const p = this._particles3d[i];
        p.age += dt;
        if (p.age >= p.maxLife) {
          this._particles3d.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y = Math.max(0.05, p.y + p.vy * dt);
        p.z += p.vz * dt;
        p.vx *= 0.97;
        p.vy *= 0.97;
        p.vz *= 0.97;
        p.angle += p.spin * dt;
      }
    }

    _updateSkeleton(dt) {
      const m = this.model;
      if (!m) return;
      for (const n of m.nodes) {
        n.t.set(n.baseT); n.r.set(n.baseR); n.s.set(n.baseS);
      }
      if (m.animations.length) {
        const anim = m.animations[this.animIndex] || m.animations[0];
        if (this.playing) {
          this.animTime += dt * this.speed;
          if (this.animTime >= anim.duration) {
            if (m.seqOrder && m.seqOrder.length > 1) {
              m.seqCursor = (m.seqCursor + 1) % m.seqOrder.length;
              this.animIndex = m.seqOrder[m.seqCursor];
              this.animTime = 0;
            } else {
              this.animTime = this.animTime % anim.duration;
            }
          }
        }
        const t = this.animTime;
        const tmpQ = new Float32Array(4);
        for (const ch of anim.channels) {
          const nd = m.nodes[ch.node];
          if (!nd) continue;
          const ts = ch.times, vs = ch.vals, nK = ts.length;
          if (nK === 0) continue;
          let i0 = 0, i1 = 0, alpha = 0;
          if (t <= ts[0] || nK === 1) {
            i0 = i1 = 0;
          } else if (t >= ts[nK - 1]) {
            i0 = i1 = nK - 1;
          } else {
            let lo = 0, hi = nK - 1;
            while (hi - lo > 1) {
              const mid = (lo + hi) >> 1;
              if (ts[mid] <= t) lo = mid; else hi = mid;
            }
            i0 = lo; i1 = hi;
            const span = ts[i1] - ts[i0];
            alpha = span > 1e-6 ? (t - ts[i0]) / span : 0;
          }
          if (ch.path === 'rotation') {
            const a0 = vs.subarray(i0 * 4, i0 * 4 + 4);
            const a1 = vs.subarray(i1 * 4, i1 * 4 + 4);
            quatSlerp(tmpQ, a0, a1, alpha);
            nd.r.set(tmpQ);
          } else {
            const dst = ch.path === 'translation' ? nd.t : nd.s;
            const o0 = i0 * 3, o1 = i1 * 3;
            dst[0] = vs[o0] + (vs[o1] - vs[o0]) * alpha;
            dst[1] = vs[o0 + 1] + (vs[o1 + 1] - vs[o0 + 1]) * alpha;
            dst[2] = vs[o0 + 2] + (vs[o1 + 2] - vs[o0 + 2]) * alpha;
          }
        }
        if (this.onTimeUpdate) this.onTimeUpdate(this.animTime, anim.duration);
      } else if (this.onTimeUpdate) {
        this.onTimeUpdate(0, 0);
      }

      for (const idx of m.topo) {
        const nd = m.nodes[idx];
        mat4FromTRS(nd.localMat, nd.t, nd.r, nd.s);
        if (nd.parent < 0) nd.worldMat.set(nd.localMat);
        else mat4Mul(nd.worldMat, m.nodes[nd.parent].worldMat, nd.localMat);
      }

      if (m.skin) {
        const tmp = new Float32Array(16);
        const sk = m.skin;
        for (let i = 0; i < sk.joints.length; i++) {
          mat4Mul(tmp, m.nodes[sk.joints[i]].worldMat, sk.ibms[i]);
          sk.jointData.set(tmp, i * 16);
        }
        const gl = this.gl;
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.boneTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, sk.joints.length, 0, gl.RGBA, gl.FLOAT, sk.jointData);
      }
    }

    _drawPrim(p) {
      const gl = this.gl;
      gl.uniform1i(this.u.skinned, (p.skinned && this.model.skin) ? 1 : 0);
      gl.uniform4fv(this.u.baseColor, p.material.baseColor);
      gl.uniform3fv(this.u.emisFactor, p.material.emisFactor);
      const vfxMode = p.material.isAdditive ? 2 : (p.material.isBlend ? 1 : 0);
      gl.uniform1i(this.u.vfxMode, vfxMode);

      // Evaluate real Blizzard SD2V UV-scroll & SDR3 opacity/brightness keyframes!
      const uvOff = p.material.uvAnim ? evalVec2Curve(p.material.uvAnim, this._elapsed) : [0, 0];
      const aMult = p.material.alphaAnim ? Math.max(0.08, evalScalarCurve(p.material.alphaAnim, this._elapsed, 1.0)) : 1.0;
      const bMult = p.material.brightAnim ? Math.max(0.6, evalScalarCurve(p.material.brightAnim, this._elapsed, 1.0)) : 1.0;
      gl.uniform2f(this.u.uvOffset, uvOff[0], uvOff[1]);
      gl.uniform1f(this.u.alphaMult, aMult);
      gl.uniform1f(this.u.brightMult, bMult);

      if (p.material.baseTex) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, p.material.baseTex);
        gl.uniform1i(this.u.hasBaseTex, 1);
      } else {
        gl.uniform1i(this.u.hasBaseTex, 0);
      }
      if (p.material.emisTex) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, p.material.emisTex);
        gl.uniform1i(this.u.hasEmisTex, 1);
      } else {
        gl.uniform1i(this.u.hasEmisTex, 0);
      }
      gl.bindVertexArray(p.vao);
      gl.drawElements(this.wireframe ? gl.LINES : gl.TRIANGLES, p.indexCount, p.indexType, 0);
    }

    _renderVfxOverlays(proj, view) {
      const vb = this._vfxBundle;
      if (!vb) return;
      const gl = this.gl;
      const right = [view[0], view[4], view[8]];
      const up = [view[1], view[5], view[9]];

      gl.useProgram(this.vfxProg);
      gl.uniformMatrix4fv(this.vu.proj, false, proj);
      gl.uniformMatrix4fv(this.vu.view, false, view);
      gl.uniform1i(this.vu.tex, 0);
      gl.bindVertexArray(this.quadVao);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);

      // 1. LITE Dynamic Point Light Pools on Arena Floor
      if (this.layers.lite && vb.lights.length) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.uniform1i(this.vu.hasTex, 0);
        gl.uniform1i(this.vu.radialGlow, 1);
        gl.uniform4f(this.vu.uvRect, 0, 0, 1, 1);
        gl.uniform2f(this.vu.uvScroll, 0, 0);
        for (let li = 0; li < vb.lights.length; li++) {
          const lt = vb.lights[li];
          const pos = this._getBoneWorldPos(lt.bone, li);
          const pulse = 0.75 + 0.25 * Math.sin(this._elapsed * 5.0 + li);
          gl.uniform3f(this.vu.center, pos[0], 0.015, pos[2]);
          gl.uniform3f(this.vu.axisX, 1, 0, 0);
          gl.uniform3f(this.vu.axisY, 0, 0, 1);
          gl.uniform2f(this.vu.size, 3.4 * pulse, 3.4 * pulse);
          gl.uniform4f(this.vu.tint, lt.rgb[0], lt.rgb[1], lt.rgb[2], 0.48);
          gl.uniform1f(this.vu.boost, 1.35);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }
      }

      // 2. PROJ Ground Splat Decals (real Blizzard .dds->.png floor projections!)
      if (this.layers.proj && vb.proj_decals.length) {
        gl.uniform1i(this.vu.radialGlow, 0);
        gl.uniform4f(this.vu.uvRect, 0, 0, 1, 1);
        gl.uniform2f(this.vu.uvScroll, 0, 0);
        for (let pi = 0; pi < vb.proj_decals.length; pi++) {
          const pr = vb.proj_decals[pi];
          const tex = pr.texture ? this._vfxTexMap.get(pr.texture) : null;
          if (!tex) continue;
          const isAdd = pr.blend === 'Add' || pr.blend === 'AlphaAdd';
          gl.blendFunc(gl.SRC_ALPHA, isAdd ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.uniform1i(this.vu.hasTex, 1);
          const pos = this._getBoneWorldPos(pr.bone, pi);
          const ang = this._elapsed * 0.25 * (pi % 2 === 0 ? 1 : -1);
          const ca = Math.cos(ang), sa = Math.sin(ang);
          const sz = 2.6 + pi * 0.45 + Math.sin(this._elapsed * 2.2) * 0.14;
          gl.uniform3f(this.vu.center, pos[0] * 0.25, 0.03 + pi * 0.008, pos[2] * 0.25);
          gl.uniform3f(this.vu.axisX, ca, 0, sa);
          gl.uniform3f(this.vu.axisY, -sa, 0, ca);
          gl.uniform2f(this.vu.size, sz, sz);
          gl.uniform4f(this.vu.tint, 1, 1, 1, 0.88);
          gl.uniform1f(this.vu.boost, isAdd ? 1.3 : 1.05);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }
      }

      // 3. RIB_ Flowing Energy Ribbons (real Blizzard ribbon textures with UV scroll)
      if (this.layers.rib && vb.rib_emitters.length) {
        gl.uniform1i(this.vu.radialGlow, 0);
        gl.uniform4f(this.vu.uvRect, 0, 0, 1, 1);
        for (let ri = 0; ri < vb.rib_emitters.length; ri++) {
          const rb = vb.rib_emitters[ri];
          const tex = rb.texture ? this._vfxTexMap.get(rb.texture) : null;
          const isAdd = rb.blend === 'Add' || rb.blend === 'AlphaAdd' || !tex;
          gl.blendFunc(gl.SRC_ALPHA, isAdd ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
          if (tex) {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.uniform1i(this.vu.hasTex, 1);
          } else {
            gl.uniform1i(this.vu.hasTex, 0);
          }
          const pos = this._getBoneWorldPos(rb.bone, ri);
          const a = (ri / Math.max(1, vb.rib_emitters.length)) * Math.PI + this._elapsed * 0.8;
          gl.uniform3f(this.vu.center, pos[0] * 0.4, Math.max(0.55, pos[1]), pos[2] * 0.4);
          gl.uniform3f(this.vu.axisX, Math.cos(a), 0.15 * Math.sin(this._elapsed * 3 + ri), Math.sin(a));
          gl.uniform3f(this.vu.axisY, 0, 1, 0);
          gl.uniform2f(this.vu.size, 3.2, 0.42);
          gl.uniform2f(this.vu.uvScroll, -this._elapsed * 1.4, 0);
          gl.uniform4f(this.vu.tint, 1, 1, 1, 0.85);
          gl.uniform1f(this.vu.boost, 1.45);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }
      }

      // 4. PAR_ v24 Real Textured 3D Flipbook Particles (BGRA start->mid->end ramp + animated atlas frames!)
      if (this.layers.par && this._particles3d.length) {
        gl.uniform2f(this.vu.uvScroll, 0, 0);
        for (const p of this._particles3d) {
          const em = p.em;
          const u = Math.min(0.999, p.age / p.maxLife);
          const r = u < 0.5 ? em.rgbS[0] + (em.rgbM[0] - em.rgbS[0]) * (u * 2) : em.rgbM[0] + (em.rgbE[0] - em.rgbM[0]) * ((u - 0.5) * 2);
          const g = u < 0.5 ? em.rgbS[1] + (em.rgbM[1] - em.rgbS[1]) * (u * 2) : em.rgbM[1] + (em.rgbE[1] - em.rgbM[1]) * ((u - 0.5) * 2);
          const b = u < 0.5 ? em.rgbS[2] + (em.rgbM[2] - em.rgbS[2]) * (u * 2) : em.rgbM[2] + (em.rgbE[2] - em.rgbM[2]) * ((u - 0.5) * 2);
          const aStart = Math.max(0.15, em.alpha_start ?? 0.4);
          const aMid = Math.max(0.55, em.alpha_mid ?? 0.9);
          const aEnd = em.alpha_end ?? 0.0;
          const alpha = u < 0.35 ? aStart + (aMid - aStart) * (u / 0.35) : aMid + (aEnd - aMid) * ((u - 0.35) / 0.65);

          const tex = em.texture ? this._vfxTexMap.get(em.texture) : null;
          const isAdd = em.blend === 'Add' || em.blend === 'AlphaAdd' || !tex;
          gl.blendFunc(gl.SRC_ALPHA, isAdd ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);

          if (tex) {
            const cols = Math.max(1, em.flipbook?.[0] || 1);
            const rows = Math.max(1, em.flipbook?.[1] || 1);
            const frame = Math.min(cols * rows - 1, Math.floor(u * cols * rows));
            const fx = frame % cols;
            const fy = Math.floor(frame / cols);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.uniform1i(this.vu.hasTex, 1);
            gl.uniform1i(this.vu.radialGlow, 0);
            gl.uniform4f(this.vu.uvRect, fx / cols, fy / rows, 1 / cols, 1 / rows);
          } else {
            gl.uniform1i(this.vu.hasTex, 0);
            gl.uniform1i(this.vu.radialGlow, 1);
            gl.uniform4f(this.vu.uvRect, 0, 0, 1, 1);
          }

          const ca = Math.cos(p.angle), sa = Math.sin(p.angle);
          const ax = [right[0] * ca + up[0] * sa, right[1] * ca + up[1] * sa, right[2] * ca + up[2] * sa];
          const ay = [-right[0] * sa + up[0] * ca, -right[1] * sa + up[1] * ca, -right[2] * sa + up[2] * ca];
          const sz = p.size * (0.75 + Math.sin(u * Math.PI) * 0.65);

          gl.uniform3f(this.vu.center, p.x, p.y, p.z);
          gl.uniform3fv(this.vu.axisX, ax);
          gl.uniform3fv(this.vu.axisY, ay);
          gl.uniform2f(this.vu.size, sz, sz);
          gl.uniform4f(this.vu.tint, Math.max(0.18, r), Math.max(0.18, g), Math.max(0.18, b), Math.max(0, Math.min(1, alpha)));
          gl.uniform1f(this.vu.boost, isAdd ? 1.55 : 1.15);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }
      }

      gl.bindVertexArray(null);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    _render(dt) {
      const gl = this.gl;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w; this.canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.clearColor(0.035, 0.055, 0.10, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      if (this.playing) this._elapsed += dt * this.speed;

      if (this.autoSpin) this.yaw += dt * 0.35;

      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
      const eye = [
        this.target[0] + this.dist * cp * sy,
        this.target[1] + this.dist * sp,
        this.target[2] + this.dist * cp * cy,
      ];
      const proj = mat4Perspective(new Float32Array(16), 42 * Math.PI / 180, w / h, 0.05, 200);
      const view = mat4LookAt(new Float32Array(16), eye, this.target, [0, 1, 0]);

      // Floor grid
      gl.useProgram(this.gridProg);
      gl.uniformMatrix4fv(this.gu.proj, false, proj);
      gl.uniformMatrix4fv(this.gu.view, false, view);
      gl.uniform4f(this.gu.color, 0.13, 0.22, 0.38, 1.0);
      gl.bindVertexArray(this.gridVao);
      gl.drawArrays(gl.LINES, 0, this.gridCount);

      if (this.model) {
        this._updateSkeleton(dt);
        if (this.layers.mesh) {
          gl.useProgram(this.prog);
          gl.uniformMatrix4fv(this.u.proj, false, proj);
          gl.uniformMatrix4fv(this.u.view, false, view);
          gl.uniform3fv(this.u.camPos, eye);
          gl.uniform1i(this.u.wireframe, this.wireframe ? 1 : 0);
          gl.uniform1f(this.u.time, this._elapsed);
          gl.uniform1i(this.u.boneTex, 2);
          gl.uniform1i(this.u.baseTex, 0);
          gl.uniform1i(this.u.emisTex, 1);

          // Pass 1: Opaque primitives
          gl.disable(gl.BLEND);
          gl.depthMask(true);
          for (const p of this.model.prims) {
            if (!p.material.isBlend) this._drawPrim(p);
          }

          // Pass 2: Translucent & Additive Blizzard VFX primitives
          gl.enable(gl.BLEND);
          gl.depthMask(false);
          gl.disable(gl.CULL_FACE);
          for (const p of this.model.prims) {
            if (!p.material.isBlend) continue;
            if (p.material.isAdditive) gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
            else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            this._drawPrim(p);
          }
          gl.depthMask(true);
          gl.disable(gl.BLEND);
          gl.bindVertexArray(null);
        }
      }

      // Live 3D Blizzard VFX overlays (LITE, PROJ, RIB_, PAR_ v24 textured flipbooks)
      if (this._vfxBundle) {
        this._stepVfx3d(dt);
        this._renderVfxOverlays(proj, view);
      }
    }
  }

  global.GlbWebGL2Viewer = GlbWebGL2Viewer;
})(window);
