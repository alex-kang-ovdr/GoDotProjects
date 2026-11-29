/* Pure WebGL2 Real-Time Blizzard HoS Shader Restoration Lab (Zero External Dependencies)
 * Renders all 6 restored HoS shader modes with interactive uniform controls:
 *   0: hos_standard_teamcolor     (model.fx + psmateriallayercolor.fx)
 *   1: hos_vfx_additive_scroll    (particle.fx + ribbon.fx)
 *   2: hos_cloaking_stealth       (pscloaking.fx)
 *   3: hos_displacement_distortion (psdisplacement.fx)
 *   4: hos_splat_telegraph        (splat.fx + pshalo.fx)
 *   5: hos_fow_overlay            (psfow.fx FOWMODE_STORM_SMOOTH)
 */
(function (global) {
  'use strict';

  const VS = `#version 300 es
precision highp float;
out vec2 vUV;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

  const FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform float uTime;
uniform int uMode;
uniform vec2 uRes;
uniform vec2 uMouse;
uniform float uP1;
uniform float uP2;
uniform float uP3;
uniform vec3 uColor;
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.05; a *= 0.5; }
  return v;
}

vec3 nexusFloor(vec2 uv) {
  vec2 g = abs(fract(uv * 8.0 - 0.5) - 0.5) / 0.06;
  float line = 1.0 - min(min(g.x, g.y), 1.0);
  float tile = mod(floor(uv.x * 8.0) + floor(uv.y * 8.0), 2.0);
  vec3 base = mix(vec3(0.07, 0.11, 0.20), vec3(0.11, 0.17, 0.29), tile);
  return base + vec3(0.12, 0.32, 0.52) * line * 0.45;
}

void main() {
  vec2 uv = vUV;
  vec2 p = (uv - 0.5) * vec2(uRes.x / max(1.0, uRes.y), 1.0) * 2.0;
  vec3 col = nexusFloor(uv);

  if (uMode == 0) {
    // Standard Hero PBR + TeamColor + DXT5nm bump + Fresnel Rim (model.fx)
    float r = length(p);
    if (r < 0.78) {
      float z = sqrt(max(0.0, 0.78 * 0.78 - r * r));
      vec3 N = normalize(vec3(p.x, p.y, z));
      vec2 suv = vec2(atan(N.x, N.z) / 3.14159 + uTime * 0.18, N.y * 0.5 + 0.5);
      float bump = (fbm(suv * 10.0) - 0.5) * 0.28;
      N = normalize(N + vec3(bump, -bump, 0.0));
      float armorTrim = smoothstep(0.42, 0.58, sin(suv.x * 18.0) * 0.5 + 0.5) * smoothstep(0.15, 0.75, abs(N.y));
      vec3 baseMetal = vec3(0.24, 0.28, 0.36);
      vec3 albedo = mix(baseMetal, baseMetal * uColor * 2.2 + uColor * 0.35, armorTrim * uP1);
      vec3 L = normalize(vec3(0.6, 0.7, 0.65));
      vec3 V = vec3(0.0, 0.0, 1.0);
      float diff = max(dot(N, L), 0.0);
      float spec = pow(max(dot(N, normalize(L + V)), 0.0), 32.0) * 0.6;
      float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * uP2;
      float rune = smoothstep(0.72, 0.84, fbm(suv * 8.0 + vec2(0.0, uTime * 0.25)));
      col = albedo * (0.25 + diff * 0.9) + vec3(spec) + uColor * (rim + rune * uP3 * 0.9);
    }
  } else if (uMode == 1) {
    // VFX Additive Energy / UV Scroll (particle.fx + ribbon.fx)
    col *= 0.45;
    float r = length(p);
    float ang = atan(p.y, p.x);
    vec2 swirl = vec2(ang / 3.14159 * 2.0, r * 2.5 - uTime * uP1);
    float n1 = fbm(swirl * 2.5 + vec2(fbm(swirl * 3.0) * uP2));
    float core = exp(-r * 2.4) * 1.4;
    float aura = smoothstep(0.95, 0.15, r) * n1 * uP3;
    col += mix(uColor, vec3(0.95, 1.0, 0.65), clamp(core + n1 * 0.5, 0.0, 1.0)) * (core + aura);
  } else if (uMode == 2) {
    // Stealth Cloaking Refraction Shimmer (pscloaking.fx)
    float r = length(p);
    if (r < 0.76) {
      float z = sqrt(max(0.0, 0.76 * 0.76 - r * r));
      vec3 N = normalize(vec3(p.x, p.y, z));
      float wave = sin(p.y * 26.0 + uTime * uP2 * 3.0) * 0.5 + 0.5;
      vec2 refractUV = uv + N.xy * (0.015 + uP1 * 0.07) * (0.65 + 0.5 * wave);
      vec3 bg = nexusFloor(refractUV);
      float rim = pow(1.0 - clamp(N.z, 0.0, 1.0), 2.5);
      col = mix(bg, uColor * (0.85 + 0.4 * wave), clamp(uP3 * 0.35 + rim * 0.75, 0.0, 1.0));
    }
  } else if (uMode == 3) {
    // Shockwave Screen Displacement (psdisplacement.fx)
    float r = length(p);
    float waveR = fract(uTime * uP2 * 0.35) * 1.15 + 0.08;
    float ring = exp(-pow((r - waveR) / max(0.04, uP3 * 0.25), 2.0));
    vec2 dir = r > 0.001 ? p / r : vec2(0.0);
    vec2 dispUV = uv + dir * ring * uP1 * 0.12;
    col = nexusFloor(dispUV);
    col += uColor * ring * 0.42;
  } else if (uMode == 4) {
    // Ground Splat Telegraph Indicator (splat.fx + pshalo.fx)
    float r = length(p);
    float angDeg = degrees(abs(atan(p.x, -p.y)));
    float halfArc = uP2 * 180.0;
    float inArc = step(angDeg, halfArc);
    float inCircle = 1.0 - smoothstep(0.86, 0.89, r);
    float border = smoothstep(0.80, 0.84, r) * inCircle;
    float progFill = (1.0 - smoothstep(uP1 * 0.86 - 0.02, uP1 * 0.86 + 0.01, r)) * inCircle;
    float pulse = 0.82 + 0.18 * sin(uTime * 8.0);
    float alpha = max(border * 0.95, progFill * 0.42 + inCircle * 0.12) * inArc;
    vec3 splatCol = mix(uColor, uColor * 1.45 * pulse, border);
    col = mix(col, splatCol, clamp(alpha, 0.0, 1.0));
  } else if (uMode == 5) {
    // Fog of War (psfow.fx FOWMODE_STORM_SMOOTH)
    vec2 m = (uMouse - 0.5) * vec2(uRes.x / max(1.0, uRes.y), 1.0) * 2.0;
    float dHero = length(p - m);
    float dAlly = length(p - vec2(-0.85, -0.35));
    float dTower = length(p - vec2(0.85, 0.35));
    float vis = max(1.0 - smoothstep(uP1 * 0.45, uP1 * 0.72, dHero),
                max(1.0 - smoothstep(0.35, 0.55, dAlly),
                    1.0 - smoothstep(0.28, 0.48, dTower)));
    float explored = 1.0 - smoothstep(0.75, 1.15, length(p - vec2(0.0, 0.0)));
    float fogAlpha = mix(uP2 * 0.88, uP3 * 0.48, explored);
    fogAlpha *= (1.0 - vis);
    col = mix(col, vec3(0.03, 0.05, 0.10), clamp(fogAlpha, 0.0, 0.92));
    // Vision ring outline
    float ring = exp(-pow((dHero - uP1 * 0.58) / 0.025, 2.0));
    col += uColor * ring * 0.55;
  }

  fragColor = vec4(col, 1.0);
}`;

  const PRESETS = {
    hos_standard_teamcolor: {
      mode: 0, color: [0.18, 0.56, 1.0],
      params: [
        { label: 'TeamColor 강도', min: 0, max: 1, step: 0.05, val: 0.9 },
        { label: 'Fresnel 림', min: 0, max: 2, step: 0.05, val: 0.75 },
        { label: 'Emissive 룬', min: 0, max: 2, step: 0.05, val: 1.1 },
      ],
    },
    hos_vfx_additive_scroll: {
      mode: 1, color: [0.22, 0.96, 0.35],
      params: [
        { label: 'UV 스크롤 속도', min: 0.1, max: 3.0, step: 0.1, val: 1.2 },
        { label: '노이즈 왜곡', min: 0.0, max: 2.0, step: 0.05, val: 0.85 },
        { label: 'HDR Emissive', min: 0.4, max: 2.5, step: 0.05, val: 1.4 },
      ],
    },
    hos_cloaking_stealth: {
      mode: 2, color: [0.45, 0.82, 1.0],
      params: [
        { label: '굴절 강도', min: 0.0, max: 1.5, step: 0.05, val: 0.65 },
        { label: '쉬머 속도', min: 0.2, max: 3.0, step: 0.1, val: 1.1 },
        { label: '은신 알파', min: 0.0, max: 1.0, step: 0.05, val: 0.35 },
      ],
    },
    hos_displacement_distortion: {
      mode: 3, color: [0.68, 0.32, 0.98],
      params: [
        { label: '충격파 굴절력', min: 0.1, max: 2.0, step: 0.05, val: 1.0 },
        { label: '확산 속도', min: 0.3, max: 2.5, step: 0.1, val: 1.1 },
        { label: '링 두께', min: 0.2, max: 1.5, step: 0.05, val: 0.55 },
      ],
    },
    hos_splat_telegraph: {
      mode: 4, color: [1.0, 0.28, 0.24],
      params: [
        { label: '시전 진행도', min: 0.05, max: 1.0, step: 0.02, val: 0.68 },
        { label: '각도 (부채꼴~원형)', min: 0.15, max: 1.0, step: 0.05, val: 1.0 },
        { label: '펄스 강도', min: 0.1, max: 1.5, step: 0.05, val: 1.0 },
      ],
    },
    hos_fow_overlay: {
      mode: 5, color: [0.22, 0.78, 0.98],
      params: [
        { label: '시야 반경 (마우스 추적)', min: 0.4, max: 1.4, step: 0.05, val: 0.85 },
        { label: '미탐색 암전도', min: 0.2, max: 1.0, step: 0.05, val: 0.92 },
        { label: '탐색됨 반암전', min: 0.1, max: 0.9, step: 0.05, val: 0.55 },
      ],
    },
  };

  class ShaderLab {
    constructor(canvas, controlsEl) {
      this.canvas = canvas;
      this.controlsEl = controlsEl;
      const gl = canvas.getContext('webgl2', { antialias: true });
      if (!gl) return;
      this.gl = gl;
      const vs = gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(vs, VS); gl.compileShader(vs);
      const fs = gl.createShader(gl.FRAGMENT_SHADER); gl.shaderSource(fs, FS); gl.compileShader(fs);
      const prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
      this.prog = prog;
      this.u = {
        time: gl.getUniformLocation(prog, 'uTime'),
        mode: gl.getUniformLocation(prog, 'uMode'),
        res: gl.getUniformLocation(prog, 'uRes'),
        mouse: gl.getUniformLocation(prog, 'uMouse'),
        p1: gl.getUniformLocation(prog, 'uP1'),
        p2: gl.getUniformLocation(prog, 'uP2'),
        p3: gl.getUniformLocation(prog, 'uP3'),
        color: gl.getUniformLocation(prog, 'uColor'),
      };
      this.vao = gl.createVertexArray();
      this.mouse = [0.5, 0.5];
      this.state = { mode: 0, p1: 0.9, p2: 0.75, p3: 1.1, color: [0.18, 0.56, 1.0] };
      canvas.addEventListener('pointermove', e => {
        const r = canvas.getBoundingClientRect();
        this.mouse = [(e.clientX - r.left) / r.width, 1.0 - (e.clientY - r.top) / r.height];
      });
      const t0 = performance.now();
      const tick = (now) => {
        this._draw((now - t0) / 1000);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    selectShader(shaderId) {
      const preset = PRESETS[shaderId] || PRESETS.hos_standard_teamcolor;
      this.state.mode = preset.mode;
      this.state.color = [...preset.color];
      this.state.p1 = preset.params[0].val;
      this.state.p2 = preset.params[1].val;
      this.state.p3 = preset.params[2].val;
      this._renderControls(preset);
    }

    _renderControls(preset) {
      if (!this.controlsEl) return;
      const toHex = c => '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
      const fromHex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

      this.controlsEl.innerHTML = '';
      preset.params.forEach((pr, idx) => {
        const key = 'p' + (idx + 1);
        const div = document.createElement('div');
        div.className = 'shader-ctrl';
        const valSpan = document.createElement('strong');
        valSpan.textContent = pr.val.toFixed(2);
        const head = document.createElement('span');
        head.append(pr.label, valSpan);
        const inp = document.createElement('input');
        inp.type = 'range'; inp.min = pr.min; inp.max = pr.max; inp.step = pr.step; inp.value = pr.val;
        inp.addEventListener('input', () => {
          this.state[key] = parseFloat(inp.value);
          valSpan.textContent = this.state[key].toFixed(2);
        });
        div.append(head, inp);
        this.controlsEl.appendChild(div);
      });

      const cDiv = document.createElement('div');
      cDiv.className = 'shader-ctrl';
      cDiv.innerHTML = '<span>주 색상 (Tint / TeamColor)</span>';
      const cInp = document.createElement('input');
      cInp.type = 'color'; cInp.value = toHex(this.state.color);
      cInp.addEventListener('input', () => { this.state.color = fromHex(cInp.value); });
      cDiv.appendChild(cInp);
      this.controlsEl.appendChild(cDiv);
    }

    _draw(t) {
      const gl = this.gl;
      if (!gl) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w; this.canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.useProgram(this.prog);
      gl.uniform1f(this.u.time, t);
      gl.uniform1i(this.u.mode, this.state.mode);
      gl.uniform2f(this.u.res, w, h);
      gl.uniform2fv(this.u.mouse, this.mouse);
      gl.uniform1f(this.u.p1, this.state.p1);
      gl.uniform1f(this.u.p2, this.state.p2);
      gl.uniform1f(this.u.p3, this.state.p3);
      gl.uniform3fv(this.u.color, this.state.color);
      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  global.ShaderLab = ShaderLab;
})(window);
