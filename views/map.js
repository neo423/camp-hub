// 找營地最上面的 3D 台灣：左右拖曳旋轉，點縣市就飛過去。地形檔由 map-tools/bake.py 產生
import { html, useState, useEffect, useRef } from '../vendor/htm-preact.js';
import { Icon } from '../ui.js';

const LIFT = 5; // 山的高度誇大倍數，照實際比例幾乎看不出起伏
const FOV = 0.5;
const HOME = { yaw: -0.14, pitch: 0.98 };
export const ISLANDS = ['澎湖縣', '金門縣', '連江縣'];
const TERRAIN_VS = `#version 300 es
in vec2 p; in vec2 k; in float w; uniform mat4 m; uniform float sel, up, asp; out vec2 uv; out float on, low;
void main(){ uv = p; on = abs(k.y - sel) < .5 ? 1. : 0.; low = w;
 gl_Position = m * vec4((p.x - .5) * asp, mix(k.x + on * up, -.035, w), p.y - .5, 1.); }`;
// 雲的濃度：兩層雜訊往不同方向慢慢飄，疊起來形狀會一直變。lift 越大雲越薄，疊三層就有厚度
const CLOUD = `uniform sampler2D q; uniform float now, amt;
float cloud(vec2 g, float lift){
 float n = texture(q, g * 1.15 + now * vec2(.019, -.005)).r * .66 + texture(q, g * 3.3 + now * vec2(.034, .013)).r * .34;
 return smoothstep(.5 + lift * .09, .74 + lift * .05, n); }`;
const TERRAIN_FS = `#version 300 es
precision highp float; in vec2 uv; in float on, low; uniform sampler2D t; uniform float mixSel, asp; out vec4 c;
${CLOUD}
void main(){ vec3 a = texture(t, uv).rgb * (1. - .42 * cloud(vec2((uv.x - .5) * asp + .02, uv.y - .47), .5) * amt); vec3 g = vec3(dot(a, vec3(.3, .59, .11)));
 vec3 dimmed = mix(a, g, .45) * .42; vec3 lit = a * 1.12 + vec3(.09, .055, .01);
 a = mix(a, mix(dimmed, lit, smoothstep(.35, .65, on)), mixSel);
 if (low > 0.) a = mix(a * .62, vec3(.05, .09, .11), smoothstep(0., 1., low));
 c = vec4(a, 1.); }`;
const DOT_VS = `#version 300 es
in vec2 p; in vec2 k; uniform mat4 m; uniform float sel, up, asp, size, mixSel; out float a;
void main(){ float on = abs(k.y - sel) < .5 ? 1. : 0.; a = mix(.8, mix(.12, 1., on), mixSel);
 gl_Position = m * vec4((p.x - .5) * asp, k.x + on * up + .004, p.y - .5, 1.); gl_Position.z -= .004 * gl_Position.w; gl_PointSize = size * mix(1., mix(.8, 1.35, on), mixSel); }`;
const DOT_FS = `#version 300 es
precision mediump float; in float a; out vec4 c;
void main(){ float d = length(gl_PointCoord - .5) * 2.; float core = smoothstep(.42, .26, d), glow = pow(max(0., 1. - d), 2.) * .36;
 float o = (core + glow * (1. - core)) * a; c = vec4(mix(vec3(1., .66, .24), vec3(1., .93, .74), core) * o, o * (core * .9 + .1)); }`;

const CLOUD_VS = `#version 300 es
in vec2 p; uniform mat4 m; uniform float y; out vec2 g;
void main(){ g = p * vec2(.78, .86); gl_Position = m * vec4(g.x, y, g.y, 1.); }`;
const CLOUD_FS = `#version 300 es
precision highp float; in vec2 g; uniform float lift; out vec4 c;
${CLOUD}
void main(){ float edge = 1. - smoothstep(.55, 1., length(g / vec2(.74, .84)));
 float a = cloud(g, lift) * edge * amt * .4; c = vec4(mix(vec3(.60, .69, .80), vec3(1., .97, .93), lift) * a, a); }`;
// 動態模糊：用上一格的鏡頭算出每個點在地面上移動多少，沿著那個方向取樣
const QUAD_VS = `#version 300 es
in vec2 p; out vec2 s; void main(){ s = p; gl_Position = vec4(p, 0., 1.); }`;
const BLUR_FS = `#version 300 es
precision highp float; in vec2 s; uniform sampler2D f; uniform mat4 was; uniform vec3 eye, r, u, b; uniform vec2 lens; out vec4 c;
void main(){ vec3 d = r * s.x * lens.x + u * s.y * lens.y - b; float t = d.y < -.02 ? -eye.y / d.y : 9.;
 vec4 o = was * vec4(eye + d * min(t, 9.), 1.); vec2 v = (s - o.xy / o.w) * .5 * 1.6; v *= min(1., .07 / max(length(v), 1e-5));
 float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) - .5; vec4 a = vec4(0.);
 for (int i = 0; i < 12; i++) a += texture(f, s * .5 + .5 - v * ((float(i) + .5 + j * .8) / 12. - .5)); c = a / 12.; }`;

// 可以無縫接起來的雲霧雜訊
function noise(size) {
  const out = new Float32Array(size * size); let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  [[4, 0.5], [8, 0.26], [16, 0.14], [32, 0.07], [64, 0.03]].forEach(([n, w]) => {
    const g = Float32Array.from({ length: n * n }, rand);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const fx = (x / size) * n; const fy = (y / size) * n; const ix = Math.floor(fx); const iy = Math.floor(fy);
        let a = fx - ix; let b = fy - iy; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
        const at = (i, j) => g[((iy + j) % n) * n + ((ix + i) % n)];
        out[y * size + x] += w * ((at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b);
      }
    }
  });
  const low = out.reduce((a, b) => Math.min(a, b)); const high = out.reduce((a, b) => Math.max(a, b));
  return Uint8Array.from(out, (v) => ((v - low) / (high - low)) * 255);
}

const bytes = (s, signed) => { const b = Uint8Array.from(atob(s), (x) => x.charCodeAt(0)); return signed ? new Int8Array(b.buffer) : b; };

let terrainPromise = null;
function loadTerrain() {
  if (!terrainPromise) {
    const photo = new Image();
    photo.src = './photos/terrain.webp';
    terrainPromise = Promise.all([
      fetch('./data/terrain.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }),
      photo.decode(),
    ]).then(([d]) => buildMesh(d, photo)).catch((e) => { terrainPromise = null; throw e; });
  }
  return terrainPromise;
}

function buildMesh(d, photo) {
  const { w, h } = d;
  const height = bytes(d.height); const county = bytes(d.county); const dx = bytes(d.dx, true); const dy = bytes(d.dy, true);
  const scale = (d.step / 390000) * LIFT;
  const at = new Int32Array(w * h).fill(-1);
  const verts = []; const index = []; const box = d.counties.map(() => [9, 9, -9, -9, 0, 0, 0]);
  const add = (i, wall) => {
    const x = i % w; const y = (i - x) / w;
    verts.push((x + dx[i] / 80) / (w - 1), (y + dy[i] / 80) / (h - 1), height[i] * scale, county[i], wall);
    return verts.length / 5 - 1;
  };
  for (let i = 0; i < w * h; i += 1) {
    if (county[i]) {
      at[i] = add(i, 0);
      const b = box[county[i] - 1]; const u = (i % w) / (w - 1); const v = Math.floor(i / w) / (h - 1);
      b[0] = Math.min(b[0], u); b[1] = Math.min(b[1], v); b[2] = Math.max(b[2], u); b[3] = Math.max(b[3], v); b[4] += u; b[5] += v; b[6] += 1;
    }
  }
  const edges = new Map(); // 只被一個三角形用到的邊就是海岸，往下拉出島的側面
  const tri = (a, b, c) => {
    index.push(at[a], at[b], at[c]);
    [[a, b], [b, c], [c, a]].forEach(([s, e]) => { if (!edges.delete(e * w * h + s)) edges.set(s * w * h + e, [s, e]); });
  };
  for (let y = 0; y < h - 1; y += 1) {
    for (let x = 0; x < w - 1; x += 1) {
      const a = y * w + x; const q = [a, a + w, a + w + 1, a + 1].filter((i) => at[i] >= 0);
      if (q.length >= 3) tri(q[0], q[1], q[2]);
      if (q.length === 4) tri(q[0], q[2], q[3]);
    }
  }
  edges.forEach(([s, e]) => { const a = add(s, 0); const b = add(e, 0); const c = add(s, 1); const f = add(e, 1); index.push(a, c, b, b, c, f); });
  const [west, south, east, north] = d.bbox;
  const cell = (u, v) => Math.round(v * (h - 1)) * w + Math.round(u * (w - 1));
  const inside = (u, v) => u >= 0 && v >= 0 && u <= 1 && v <= 1;
  return {
    verts: new Float32Array(verts), index: new Uint32Array(index), photo, aspect: d.aspect, names: d.counties,
    height: (u, v) => (inside(u, v) ? height[cell(u, v)] * scale : 0),
    county: (u, v) => (inside(u, v) ? county[cell(u, v)] : 0),
    place: ([lat, lon]) => [(lon - west) / (east - west), (north - lat) / (north - south)],
    box: box.map((b) => ({ u0: b[0], v0: b[1], u1: b[2], v1: b[3], u: b[4] / b[6], v: b[5] / b[6] })),
  };
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src]) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
  });
  gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 'k'); gl.bindAttribLocation(p, 2, 'w');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('shader');
  return new Proxy({ p }, { get: (o, k) => (k in o ? o[k] : (o[k] = gl.getUniformLocation(p, k))) });
}

function createMap(canvas, mesh, labels, pin) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) throw new Error('webgl2');
  const land = program(gl, TERRAIN_VS, TERRAIN_FS); const dot = program(gl, DOT_VS, DOT_FS);
  const sky = program(gl, CLOUD_VS, CLOUD_FS); const blur = program(gl, QUAD_VS, BLUR_FS);
  const buffer = (type, data) => { const b = gl.createBuffer(); gl.bindBuffer(type, b); gl.bufferData(type, data, gl.STATIC_DRAW); return b; };
  const landVao = gl.createVertexArray(); gl.bindVertexArray(landVao);
  buffer(gl.ARRAY_BUFFER, mesh.verts); buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.index);
  [[0, 2, 0], [1, 2, 8], [2, 1, 16]].forEach(([i, n, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 20, o); });
  const dotVao = gl.createVertexArray(); gl.bindVertexArray(dotVao);
  const dotBuffer = buffer(gl.ARRAY_BUFFER, new Float32Array(4));
  [[0, 0], [1, 8]].forEach(([i, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 2, gl.FLOAT, false, 16, o); });
  const quadVao = gl.createVertexArray(); gl.bindVertexArray(quadVao);
  buffer(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  // 貼圖格：0 地形、1 雲、2 動態模糊用的畫面
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, noise(256)); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.activeTexture(gl.TEXTURE2); const shotTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, shotTex);
  [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
  const sceneFb = gl.createFramebuffer(); const shotFb = gl.createFramebuffer(); const colorRb = gl.createRenderbuffer(); const depthRb = gl.createRenderbuffer();
  const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)); let fbSize = '';
  const sizeBuffers = () => {
    const w = canvas.width; const h = canvas.height; if (fbSize === `${w}x${h}`) return; fbSize = `${w}x${h}`;
    gl.activeTexture(gl.TEXTURE2); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, colorRb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colorRb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shotFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shotTex, 0);
  };
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, mesh.photo); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  gl.enable(gl.DEPTH_TEST);

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 1; let H = 1; let dpr = 1; let dots = 0; let sel = 0; let shown = 0; let counts = {}; let frame = 0; let dead = false;
  let visible = true; let last = 0; let was = null; let stale = true;
  const cam = { yaw: HOME.yaw - (calm ? 0 : 0.7), pitch: HOME.pitch, dist: 0, x: 0, y: 0, z: 0, up: 0, mix: 0 };
  let from = null; let to = null; let start = 0; let time = 850; let spot = null;

  const fit = () => Math.max(0.9 / (2 * Math.tan(FOV / 2)), 0.7 / (2 * Math.tan(FOV / 2) * (W / H)));
  const goal = (yaw) => {
    if (!sel) return { yaw, pitch: HOME.pitch, dist: fit(), x: 0, y: 0, z: 0, up: 0, mix: 0 };
    if (spot) return { yaw, pitch: 0.8, dist: 0.36 / (2 * Math.tan(FOV / 2)), x: (spot[0] - 0.5) * mesh.aspect, y: mesh.height(...spot), z: spot[1] - 0.5, up: 0, mix: 1 };
    const b = mesh.box[sel - 1];
    const span = Math.max((b.v1 - b.v0) * 1.15, ((b.u1 - b.u0) * mesh.aspect * 1.25) / Math.min(1.4, W / H), 0.16);
    return { yaw, pitch: 0.86, dist: Math.min(fit(), (span * 1.35) / (2 * Math.tan(FOV / 2))), x: ((b.u0 + b.u1) / 2 - 0.5) * mesh.aspect, y: 0, z: (b.v0 + b.v1) / 2 - 0.5, up: 0.012, mix: 1 };
  };
  const basis = () => {
    const { yaw, pitch, dist } = cam; const cp = Math.cos(pitch); const sp = Math.sin(pitch); const cy = Math.cos(yaw); const sy = Math.sin(yaw);
    return { eye: [cam.x + dist * cp * sy, cam.y + dist * sp, cam.z + dist * cp * cy], r: [cy, 0, -sy], u: [-sp * sy, cp, -sp * cy], b: [cp * sy, sp, cp * cy], f: 1 / Math.tan(FOV / 2) };
  };
  const mul = (a, v) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2];
  const matrix = ({ eye, r, u, b, f }) => {
    const n = 0.05; const far = 9; const A = (far + n) / (n - far); const B = (2 * far * n) / (n - far); const s = f / (W / H);
    const tr = -mul(r, eye); const tu = -mul(u, eye); const tb = -mul(b, eye);
    return new Float32Array([r[0] * s, u[0] * f, b[0] * A, -b[0], r[1] * s, u[1] * f, b[1] * A, -b[1], r[2] * s, u[2] * f, b[2] * A, -b[2], tr * s, tu * f, tb * A + B, -tb]);
  };
  const project = (B, p) => {
    const v = [p[0] - B.eye[0], p[1] - B.eye[1], p[2] - B.eye[2]]; const z = -mul(B.b, v);
    return [((mul(B.r, v) * B.f) / (W / H) / z * 0.5 + 0.5) * W, (0.5 - (mul(B.u, v) * B.f / z) * 0.5) * H];
  };

  const drawLabels = (B) => {
    const placed = [];
    mesh.names.map((name, i) => ({ name, i, n: counts[name] || 0 })).sort((a, b) => b.n - a.n).forEach(({ name, i, n }) => {
      const el = labels.children[i]; const b = mesh.box[i]; const mine = sel === i + 1;
      const [x, y] = project(B, [(b.u - 0.5) * (mine ? 1 : 1.3) * mesh.aspect, mesh.height(b.u, b.v) + (mine ? cam.up : 0), b.v - 0.5]);
      const half = name.length * 7 + String(n).length * 4 + 6;
      const hit = placed.some((q) => Math.abs(q[0] - x) < q[2] + half && Math.abs(q[1] - y) < 24);
      const show = !spot && (sel ? mine : n > 0) && !hit && x > half && x < W - half;
      if (show) placed.push([x, y, half]);
      el.style.opacity = show ? 1 : 0;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
      el.lastChild.textContent = n;
    });
    pin.style.opacity = spot ? 1 : 0;
    if (spot) {
      const [x, y] = project(B, [(spot[0] - 0.5) * mesh.aspect, mesh.height(...spot) + cam.up, spot[1] - 0.5]);
      pin.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  };
  const ease = (t) => 1 - (1 - t) ** 3;
  const draw = (now) => {
    frame = 0;
    if (dead) return;
    // 只有雲在飄的時候每秒畫 30 格就夠，省電；鏡頭在動才全速
    if (!to && !stale && now - last < 30) { request(); return; }
    last = now; stale = false;
    if (to) {
      const t = calm ? 1 : Math.min(1, (now - start) / time); const e = ease(t);
      Object.keys(to).forEach((k) => { cam[k] = from[k] + (to[k] - from[k]) * e; });
      if (t >= 1) { to = null; if (!sel) shown = 0; } else request();
    }
    const B = basis(); const m = matrix(B);
    const moving = !calm && was && m.some((v, i) => Math.abs(v - was[i]) > 0.0015);
    if (moving) sizeBuffers();
    gl.bindFramebuffer(gl.FRAMEBUFFER, moving ? sceneFb : null);
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const set = (g) => { gl.useProgram(g.p); gl.uniformMatrix4fv(g.m, false, m); gl.uniform1f(g.sel, shown); gl.uniform1f(g.up, cam.up); gl.uniform1f(g.asp, mesh.aspect); gl.uniform1f(g.mixSel, cam.mix);
      gl.uniform1i(g.q, 1); gl.uniform1f(g.now, calm ? 40 : now / 1000 + 40); gl.uniform1f(g.amt, 1 - 0.62 * cam.mix); };
    gl.disable(gl.BLEND); gl.depthMask(true); set(land); gl.bindVertexArray(landVao); gl.drawElements(gl.TRIANGLES, mesh.index.length, gl.UNSIGNED_INT, 0);
    if (dots) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); set(dot);
      gl.uniform1f(dot.size, dpr * Math.min(13, 6.5 * Math.sqrt(fit() / cam.dist))); gl.bindVertexArray(dotVao); gl.drawArrays(gl.POINTS, 0, dots);
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); set(sky); gl.bindVertexArray(quadVao);
    [0, 0.5, 1].forEach((lift) => { gl.uniform1f(sky.lift, lift); gl.uniform1f(sky.y, 0.027 + lift * 0.011); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); });
    gl.depthMask(true); gl.disable(gl.BLEND);
    if (moving) {
      const w = canvas.width; const h = canvas.height;
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sceneFb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, shotFb); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST); gl.useProgram(blur.p); gl.uniform1i(blur.f, 2); gl.uniformMatrix4fv(blur.was, false, was);
      gl.uniform3fv(blur.eye, B.eye); gl.uniform3fv(blur.r, B.r); gl.uniform3fv(blur.u, B.u); gl.uniform3fv(blur.b, B.b); gl.uniform2f(blur.lens, W / H / B.f, 1 / B.f);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.enable(gl.DEPTH_TEST);
      stale = true; // 停下來後再畫一格清楚的
    }
    was = m; drawLabels(B);
    if (stale || (visible && !calm)) request();
  };
  function wake() { stale = true; request(); }
  function request() { if (!frame && !dead) frame = requestAnimationFrame(draw); }
  const fly = (yaw = cam.yaw) => { time = spot ? 1400 : 850; from = { ...cam }; to = goal(yaw); start = performance.now(); wake(); };

  const hit = (x, y) => {
    const B = basis(); const a = ((x / W) * 2 - 1) * (W / H) / B.f; const c = (1 - (y / H) * 2) / B.f;
    const d = [0, 1, 2].map((i) => B.r[i] * a + B.u[i] * c - B.b[i]);
    if (d[1] >= 0) return 0;
    const t0 = (0.09 - B.eye[1]) / d[1]; const t1 = -B.eye[1] / d[1];
    for (let i = 0; i <= 160; i += 1) {
      const t = t0 + ((t1 - t0) * i) / 160; const u = (B.eye[0] + d[0] * t) / mesh.aspect + 0.5; const v = B.eye[2] + d[2] * t + 0.5;
      const id = mesh.county(u, v);
      if (id && B.eye[1] + d[1] * t <= mesh.height(u, v) + (id === sel ? cam.up : 0) + 0.0005) return id;
    }
    return 0;
  };
  // 沒點準（海邊、很小的縣市）就找附近最近的
  const pick = (x, y) => {
    let id = hit(x, y);
    for (let r = 7; !id && r <= 21; r += 7) for (let k = 0; !id && k < 12; k += 1) id = hit(x + r * Math.cos(k * 0.5236), y + r * Math.sin(k * 0.5236));
    return id ? mesh.names[id - 1] : null;
  };

  return {
    pick,
    resize() {
      const r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return;
      const first = !cam.dist; if (!first && r.width === W && r.height === H) return; W = r.width; H = r.height; dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      if (first) { Object.assign(cam, goal(cam.yaw)); fly(HOME.yaw); } else { to = null; was = null; Object.assign(cam, goal(cam.yaw)); wake(); }
    },
    show(on) { visible = on; if (on) wake(); },
    turn(by) { to = null; Object.assign(cam, goal(cam.yaw + by)); wake(); },
    // camp 有值就飛到那個營地；沒有座標的飛到縣市中間
    select(name, camp) {
      const id = mesh.names.indexOf(name) + 1; const was = spot;
      spot = id && camp ? (camp.pos ? mesh.place(camp.pos) : [mesh.box[id - 1].u, mesh.box[id - 1].v]) : null;
      if (id === sel && !spot && !was) return;
      sel = id; if (id) shown = id;
      if (cam.dist) fly(id ? cam.yaw : HOME.yaw);
    },
    camps(list) {
      const data = []; counts = {};
      list.forEach((c) => {
        counts[c.county] = (counts[c.county] || 0) + 1;
        const id = mesh.names.indexOf(c.county) + 1; if (!c.pos || !id) return;
        const [u, v] = mesh.place(c.pos); data.push(u, v, mesh.height(u, v), id);
      });
      dots = data.length / 4; gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, dotBuffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW); wake();
    },
    destroy() { dead = true; cancelAnimationFrame(frame); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); },
  };
}

// camps：符合其他條件的營地（不管縣市），用來點亮地圖上的燈。spot：從清單點選的營地
export function TaiwanMap({ camps, county, spot, onPick, onList, onClose, onFail }) {
  const target = spot ? spot.county : county;
  const box = useRef(null); const canvas = useRef(null); const labels = useRef(null); const pin = useRef(null); const map = useRef(null); const drag = useRef(null);
  const [mesh, setMesh] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { let alive = true; loadTerrain().then((m) => alive && setMesh(m)).catch(() => alive && setFailed(true)); return () => { alive = false; }; }, []);
  useEffect(() => { if (failed) onFail(); }, [failed]);
  useEffect(() => {
    if (!mesh) return undefined;
    const el = canvas.current; const lost = () => setFailed(true); let m;
    try { m = createMap(el, mesh, labels.current, pin.current); } catch { setFailed(true); return undefined; }
    map.current = m; m.select(target, spot); m.camps(camps); m.resize();
    const watch = new ResizeObserver(() => m.resize()); watch.observe(el); const seen = new IntersectionObserver(([x]) => m.show(x.isIntersecting)); seen.observe(el); el.addEventListener('webglcontextlost', lost);
    return () => { map.current = null; watch.disconnect(); seen.disconnect(); el.removeEventListener('webglcontextlost', lost); m.destroy(); };
  }, [mesh]);
  useEffect(() => { if (map.current) map.current.camps(camps); }, [camps]);
  useEffect(() => { if (map.current) map.current.select(target, spot); }, [target, spot]);

  if (failed) return null; // 太舊的手機畫不出 3D，下面的縣市選單一樣能用
  const down = (e) => { drag.current = { x: e.clientX, y: e.clientY, last: e.clientX, moved: false }; };
  const move = (e) => {
    const d = drag.current; if (!d || !map.current) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) { d.moved = true; d.last = e.clientX; try { canvas.current.setPointerCapture(e.pointerId); } catch { /* 手指已經離開 */ } }
    if (d.moved) { map.current.turn(-(e.clientX - d.last) * 0.008); d.last = e.clientX; }
  };
  const up = (e) => {
    const d = drag.current; drag.current = null; if (!d || d.moved || !map.current) return;
    const r = canvas.current.getBoundingClientRect(); const name = map.current.pick(e.clientX - r.left, e.clientY - r.top);
    if (name) onPick(name === county && !spot ? 'all' : name);
  };
  const count = (name) => camps.filter((c) => c.county === name).length;
  const islands = ISLANDS.map((name) => [name, count(name)]).filter(([name, n]) => n || name === county);
  return html`<section class="map3d" ref=${box} aria-label="台灣地圖">
    <canvas ref=${canvas} role="img" aria-label="3D 台灣地圖，點縣市看那裡的營地。也可以用下面的縣市選單。" class=${mesh ? 'on' : ''}
      onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${() => { drag.current = null; }}></canvas>
    <div class="map-labels" aria-hidden="true" ref=${labels}>${mesh ? mesh.names.map((n) => html`<span key=${n} class=${n === target ? 'big' : ''}>${n.replace(/^(?!新竹|嘉義)(.*)[縣市]$/, '$1')}<i></i></span>`) : null}</div>
    <div class="map-pin" ref=${pin} aria-hidden="true"><i></i><b>${spot ? spot.name : ''}</b></div>
    ${spot ? html`<div class="map-bar"><button type="button" class="btn sm" onClick=${onClose}><${Icon} name="chevron" cls="sm" />${county === 'all' ? '全台' : county}</button>
        <button type="button" class="btn sm primary" onClick=${onList}>回到剛才的卡片</button></div>
        <p class="sr" role="status">地圖已移到${spot.name}</p>${spot.pos ? null : html`<p class="map-note small">名冊沒有這個營地的座標，只標出${spot.county}。</p>`}`
      : county === 'all' ? html`
      <div class="map-isles">${islands.map(([n, k]) => html`<button type="button" key=${n} class="btn sm" onClick=${() => onPick(n)}>${n.slice(0, 2)} ${k}</button>`)}</div>
      <p class="map-hint dim small">點縣市，左右滑可轉</p>`
      : html`<div class="map-bar"><button type="button" class="btn sm" onClick=${() => onPick('all')}><${Icon} name="chevron" cls="sm" />全台</button>
        <button type="button" class="btn sm primary" onClick=${onList}>看${county} ${count(county)} 個營地</button></div>`}
  </section>`;
}
