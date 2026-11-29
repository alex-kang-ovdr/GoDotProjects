/* Pure WebGL2 glTF 2.0 Skinned Mesh + Skeletal Animation Viewer (Zero External Dependencies)
 * v2: Deterministic GPU resource disposal (VAOs, VBOs, IBOs, Textures), AbortController
 * cancellation + monotonic loadToken so rapid effect switching never leaks GPU memory or bleeds state.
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
  vNormal = normalize(nrm);
  vUV = aUV;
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
uniform vec3 uCamPos;
uniform sampler2D uBaseTex;
uniform sampler2D uEmisTex;

out vec4 fragColor;

void main() {
  if (uWireframe == 1) {
    fragColor = vec4(0.22, 0.85, 0.96, 0.9);
    return;
  }
  vec3 base = uBaseColor.rgb;
  if (uHasBaseTex == 1) {
    base *= texture(uBaseTex, vUV).rgb;
  }
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L1 = normalize(vec3(0.65, 0.9, 0.55));
  vec3 L2 = normalize(vec3(-0.7, 0.35, -0.5));
  float ndl1 = max(dot(N, L1), 0.0);
  float ndl2 = max(dot(N, L2), 0.0);
  vec3 H1 = normalize(L1 + V);
  float spec = pow(max(dot(N, H1), 0.0), 28.0) * 0.25;
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.22;

  vec3 lit = base * (0.28 + ndl1 * 0.82 + ndl2 * 0.28) + vec3(spec) + vec3(0.22, 0.55, 0.95) * rim;
  if (uHasEmisTex == 1) {
    lit += texture(uEmisTex, vUV).rgb * uEmissiveFactor * 1.15;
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

      this.u = {
        proj: gl.getUniformLocation(this.prog, 'uProj'),
        view: gl.getUniformLocation(this.prog, 'uView'),
        skinned: gl.getUniformLocation(this.prog, 'uSkinned'),
        boneTex: gl.getUniformLocation(this.prog, 'uBoneTex'),
        baseColor: gl.getUniformLocation(this.prog, 'uBaseColor'),
        emisFactor: gl.getUniformLocation(this.prog, 'uEmissiveFactor'),
        hasBaseTex: gl.getUniformLocation(this.prog, 'uHasBaseTex'),
        hasEmisTex: gl.getUniformLocation(this.prog, 'uHasEmisTex'),
        wireframe: gl.getUniformLocation(this.prog, 'uWireframe'),
        camPos: gl.getUniformLocation(this.prog, 'uCamPos'),
        baseTex: gl.getUniformLocation(this.prog, 'uBaseTex'),
        emisTex: gl.getUniformLocation(this.prog, 'uEmisTex'),
      };
      this.gu = {
        proj: gl.getUniformLocation(this.gridProg, 'uProj'),
        view: gl.getUniformLocation(this.gridProg, 'uView'),
        color: gl.getUniformLocation(this.gridProg, 'uColor'),
      };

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

      this.boneTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.boneTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, 1, 0, gl.RGBA, gl.FLOAT, IDENTITY_MAT);

      // Tracked per-model GPU allocations for deterministic clean disposal
      this._gpu = { vaos: [], buffers: [], textures: [] };
      this._loadToken = 0;
      this._abortCtrl = null;
      this._disposedCount = 0;

      this.yaw = 0.55;
      this.pitch = 0.28;
      this.dist = 4.2;
      this.target = [0, 1.1, 0];
      this.defaultCam = { yaw: 0.55, pitch: 0.28, dist: 4.2, target: [0, 1.1, 0] };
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
        const dt = Math.min(0.1, (ts - this._lastTs) / 1000);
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
     * Synchronously cancels any pending GLB fetch, releases all GPU VAOs/VBOs/IBOs/Textures,
     * resets bone texture & WebGL pipeline flags, and clears the framebuffer cleanly.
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
      this._disposedCount += freed;

      // Unbind texture units & reset bone texture to clean 1-bone identity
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

      // Reset WebGL state flags cleanly
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.colorMask(true, true, true, true);
      gl.clearColor(0.04, 0.06, 0.11, 1.0);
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
        loadToken: this._loadToken,
        activeVaos: this._gpu.vaos.length,
        activeBuffers: this._gpu.buffers.length,
        activeTextures: this._gpu.textures.length,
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

    async loadGlb(url) {
      // 1. Clean-slate disposal BEFORE starting any network or GPU allocation
      this.disposeModel();
      const myToken = this._loadToken;
      const ctrl = new AbortController();
      this._abortCtrl = ctrl;

      const resp = await fetch(url, { signal: ctrl.signal });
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
        return {
          baseColor: pbr.baseColorFactor || [0.85, 0.85, 0.9, 1],
          emisFactor: m.emissiveFactor || [0, 0, 0],
          baseTex: btIdx >= 0 ? localTextures[btIdx] : null,
          emisTex: etIdx >= 0 ? localTextures[etIdx] : null,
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
          material: materials[p.material || 0] || { baseColor: [0.85, 0.85, 0.9, 1], emisFactor: [0, 0, 0], baseTex: null, emisTex: null },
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

      this.model = { prims, nodes, topo, skin, animations };
      this.animIndex = 0;
      const pref = animations.findIndex(a => a.name === 'Stand' || a.name === 'GLstand' || a.name === 'Attack' || a.name === 'Birth');
      if (pref >= 0) this.animIndex = pref;
      this.animTime = 0;

      const cx = (minP[0] + maxP[0]) * 0.5;
      const cy = (minP[1] + maxP[1]) * 0.5;
      const cz = (minP[2] + maxP[2]) * 0.5;
      const radius = Math.max(0.4, Math.hypot(maxP[0] - minP[0], maxP[1] - minP[1], maxP[2] - minP[2]) * 0.55);
      this.defaultCam = { yaw: 0.55, pitch: 0.25, dist: radius * 2.5, target: [cx, cy, cz] };
      this.resetCamera();

      return animations.map(a => ({ name: a.name, duration: a.duration, channels: a.channels.length }));
    }

    _updateSkeleton(dt) {
      const m = this.model;
      if (!m) return;
      for (const n of m.nodes) {
        n.t.set(n.baseT); n.r.set(n.baseR); n.s.set(n.baseS);
      }
      if (m.animations.length) {
        const anim = m.animations[this.animIndex] || m.animations[0];
        if (this.playing) this.animTime = (this.animTime + dt * this.speed) % anim.duration;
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

    _render(dt) {
      const gl = this.gl;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w; this.canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.clearColor(0.04, 0.06, 0.11, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);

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

      gl.useProgram(this.gridProg);
      gl.uniformMatrix4fv(this.gu.proj, false, proj);
      gl.uniformMatrix4fv(this.gu.view, false, view);
      gl.uniform4f(this.gu.color, 0.15, 0.25, 0.42, 1.0);
      gl.bindVertexArray(this.gridVao);
      gl.drawArrays(gl.LINES, 0, this.gridCount);

      if (!this.model) return;
      this._updateSkeleton(dt);

      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(this.u.proj, false, proj);
      gl.uniformMatrix4fv(this.u.view, false, view);
      gl.uniform3fv(this.u.camPos, eye);
      gl.uniform1i(this.u.wireframe, this.wireframe ? 1 : 0);
      gl.uniform1i(this.u.boneTex, 2);
      gl.uniform1i(this.u.baseTex, 0);
      gl.uniform1i(this.u.emisTex, 1);

      for (const p of this.model.prims) {
        gl.uniform1i(this.u.skinned, (p.skinned && this.model.skin) ? 1 : 0);
        gl.uniform4fv(this.u.baseColor, p.material.baseColor);
        gl.uniform3fv(this.u.emisFactor, p.material.emisFactor);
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
      gl.bindVertexArray(null);
    }
  }

  global.GlbWebGL2Viewer = GlbWebGL2Viewer;
})(window);
