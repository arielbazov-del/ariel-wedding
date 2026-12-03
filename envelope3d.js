/**
 * The envelope as a real 3D object (WebGL2, no libraries):
 * bending paper, a real lamp with real-time shadows, foil that catches the light
 * as the envelope tilts, a sculpted wax seal, and light waking inside it.
 *
 * app.js drives it:  const gl = createEnvelope3D(section, envelope)
 *                    gl.render({ t, rx, ry, lift })    t = ms since the tap (-1: closed)
 * If WebGL2 or a texture is unavailable the CSS envelope simply stays.
 */
(function () {
  'use strict';

  // Geometry is authored on a 1200 x 800 sheet; world units are envelope widths.
  const SW = 1200;
  const X = px => (px - 600) / SW;
  const Y = py => (400 - py) / SW;
  const FLAP_LEN = 479;          // px, hinge to tip
  const SEAL_AT = 452;           // px from the hinge
  const SEAL_R = 0.15;           // half size of the seal map, in envelope widths
  const OPEN_END = 5400;

  const quad = (a, c, b, n) => Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [0, 1].map(k => (1 - t) * (1 - t) * a[k] + 2 * t * (1 - t) * c[k] + t * t * b[k]);
  });

  /* ── Shaders ─────────────────────────────────────── */
  const PROJECT = `
    uniform mat3 uRot; uniform vec3 uMove;
    uniform vec2 uView, uCenter; uniform float uScale, uDist;
    vec3 toWorld(vec3 p) { return uRot * p + uMove; }
    vec4 project(vec3 w) {
      vec3 s = w * uScale;
      float q = (uDist * uScale - s.z) / (uDist * uScale);
      float x = (uCenter.x * q + s.x) * 2.0 / uView.x - q;
      float y = q - (uCenter.y * q - s.y) * 2.0 / uView.y;
      return vec4(x, y, -w.z * 0.8 * q, q);
    }`;

  const LIGHT_SPACE = `
    uniform vec3 uLu, uLv, uL;
    vec3 lightCoord(vec3 w) { return vec3(dot(w, uLu) / 0.95, dot(w, uLv) / 0.95, -dot(w, uL) / 1.5); }`;

  const VS = `#version 300 es
    layout(location=0) in vec3 aPos;
    layout(location=1) in vec3 aNor;
    layout(location=2) in vec2 aUv;
    layout(location=3) in float aAo;
    uniform float uSeal; uniform sampler2D uHeight;
    uniform mat3 uSealM; uniform vec3 uSealP;
    ${PROJECT} ${LIGHT_SPACE}
    out vec3 vW, vN, vT, vB; out vec2 vUv; out float vAo; out vec3 vShadow;
    void main() {
      vec3 p = aPos, n = aNor, t = vec3(1, 0, 0), b = vec3(0, 1, 0);
      if (uSeal > 0.5) {
        float h = textureLod(uHeight, aUv, 0.0).r * 64.0 / 450.0 * ${SEAL_R.toFixed(3)};
        p = uSealM * vec3(aPos.xy, aPos.z + h * 1.05) + uSealP;
        t = uSealM * t; b = uSealM * b; n = uSealM * vec3(0, 0, 1);
      } else {
        b = normalize(cross(n, t)); t = normalize(cross(b, n));
      }
      vW = toWorld(p); vN = uRot * n; vT = uRot * t; vB = uRot * b;
      vUv = aUv; vAo = aAo;
      vShadow = lightCoord(vW) * 0.5 + 0.5;
      gl_Position = project(vW);
    }`;

  const FS = `#version 300 es
    precision highp float; precision highp sampler2DShadow;
    in vec3 vW, vN, vT, vB; in vec2 vUv; in float vAo; in vec3 vShadow;
    uniform sampler2D uPaper, uLiner, uSealMap;
    uniform sampler2DShadow uShadow;
    uniform int uKind;                 // 0 pocket panel, 1 flap, 2 back wall, 3 seal, 4 cut edge
    uniform vec3 uBase, uL, uEye;
    uniform vec2 uEdge[10]; uniform int uEdgeN;
    uniform float uGlow, uWarm;
    out vec4 o;

    vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }

    // what polished surfaces see: a soft window upper-left, a sunset horizon, a dark room
    vec3 room(vec3 r, float rough) {
      vec3 col = mix(vec3(0.045, 0.016, 0.018), vec3(0.11, 0.05, 0.075), smoothstep(-0.3, 0.9, r.y));
      col += vec3(1.25, 0.62, 0.28) * exp(-pow((r.y + 0.42) / (0.2 + rough * 0.3), 2.0));
      float win = max(dot(r, normalize(vec3(-0.55, 0.62, 0.56))), 0.0);
      col += vec3(3.1, 2.7, 2.1) * pow(win, mix(60.0, 6.0, rough));
      col += vec3(0.9, 0.55, 0.42) * pow(max(dot(r, normalize(vec3(0.8, 0.1, 0.6))), 0.0), mix(24.0, 4.0, rough));
      col += vec3(0.34, 0.25, 0.2) * pow(max(r.z, 0.0), 2.0);
      return col;
    }

    float shadow() {
      float s = 0.0; vec2 px = 1.0 / vec2(textureSize(uShadow, 0));
      for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++)
        s += texture(uShadow, vec3(vShadow.xy + vec2(i, j) * px * 1.35, vShadow.z - 0.0016));
      return s / 25.0;
    }

    float edgeDistance(vec2 p) {
      float d = 1e5;
      for (int i = 0; i + 1 < uEdgeN; i++) {
        vec2 a = uEdge[i], b = uEdge[i + 1], ab = b - a;
        d = min(d, length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0)));
      }
      return d;
    }

    float band(float d, float a, float b) { float w = fwidth(d) * 0.75; return smoothstep(a - w, a + w, d) - smoothstep(b - w, b + w, d); }

    vec3 paperShade(vec3 base, vec3 N, float vis, float ao, vec3 V) {
      float key = max(dot(N, uL), 0.0);
      vec3 col = base * (vec3(0.76, 0.757, 0.755) + vec3(0.40, 0.383, 0.352) * key);
      col *= mix(1.0, vis, 0.11) * mix(1.0, ao, 0.24);
      col += vec3(0.03) * pow(max(dot(N, normalize(uL + V)), 0.0), 24.0) * vis;
      return col;
    }

    vec3 metal(vec3 tint, vec3 N, float vis, float ao, vec3 V, float rough) {
      vec3 R = reflect(-V, N);
      vec3 col = tint * room(R, rough) * (0.45 + 0.55 * vis);
      col += tint * max(dot(N, uL), 0.0) * 0.42 * vis;
      vec3 H = normalize(uL + V);
      col += tint * pow(max(dot(N, H), 0.0), mix(90.0, 16.0, rough)) * 1.5 * vis;
      return col * ao;
    }

    void main() {
      vec3 V = normalize(uEye - vW);
      vec3 Ng = normalize(vN);
      bool front = gl_FrontFacing;
      if (uKind == 3 || uKind == 4) front = true;
      if (!front) Ng = -Ng;
      vec3 T = normalize(vT), B = normalize(vB);
      float vis = shadow(), ao = vAo;
      vec3 col;
      // light from inside the envelope, strongest at the mouth
      vec3 lampPos = vec3(0.0, 0.16, -0.015);
      float fall = 1.0 / (1.0 + dot(vW - lampPos, vW - lampPos) * 16.0);

      if (uKind == 5) {                                                // the soft shadow behind the envelope
        vec2 q = abs(vUv - vec2(600.0, 400.0)) - vec2(540.0, 330.0);
        float a = 0.25 * (1.0 - smoothstep(-80.0, 120.0, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0)));
        o = vec4(vec3(0.27, 0.29, 0.22) * a, a);
        return;
      }
      if (uKind == 3) {                                                // sage wax with a satin skin
        vec3 m = texture(uSealMap, vUv).rgb;
        vec3 n = vec3((m.rg * 2.0 - 1.0) * 1.15, 0.0); n.z = sqrt(max(0.08, 1.0 - dot(n.xy, n.xy)));
        vec3 N = normalize(T * n.x + B * n.y + Ng * n.z);
        float cav = pow(clamp(m.b * 1.2, 0.0, 1.15), 1.7);
        vec3 wax = lin(vec3(0.625, 0.690, 0.560)) * (0.93 + texture(uPaper, vUv * 0.7).b * 0.14);
        float lit = 0.8 + 0.2 * vis;
        col = wax * (0.38 + 1.02 * max(dot(N, uL), 0.0) * lit) * cav;
        float spec = max(dot(N, normalize(uL + V)), 0.0);
        col += vec3(0.62, 0.6, 0.52) * pow(spec, 90.0) * lit * cav + vec3(0.16, 0.17, 0.13) * pow(spec, 12.0) * lit;
        col += wax * 0.5 * pow(1.0 - max(dot(N, V), 0.0), 2.0);
        col = mix(col, lin(vec3(0.955, 0.945, 0.875)) * (0.8 + 0.3 * max(dot(N, uL), 0.0)), 0.82 * smoothstep(1.015, 1.11, m.b * 1.2));   // champagne-brushed monogram
        if (dot(Ng, V) < 0.0) col = lin(vec3(0.68, 0.74, 0.62));          // its plain back, past the tip of the open flap
      } else {
        vec2 sheet = vUv / 540.0;
        vec3 pm = texture(uPaper, sheet).rgb;
        vec3 n = vec3((pm.rg * 2.0 - 1.0) * 1.2, 0.0); n.z = sqrt(max(0.05, 1.0 - dot(n.xy, n.xy)));
        bool lining = uKind == 2 || (uKind == 1 && !front);
        float d = uEdgeN > 0 ? edgeDistance(vUv) : 1000.0;
        vec3 champagne = lin(vec3(0.80, 0.70, 0.50));
        if (lining && (uKind == 2 || d > 40.0)) {
          // blush lining with a pearly champagne lattice
          vec3 lm = texture(uLiner, vUv / 300.0).rgb;
          vec3 g = vec3((lm.rg * 2.0 - 1.0) * 0.6, 0.0); g.z = sqrt(max(0.05, 1.0 - dot(g.xy, g.xy)));
          vec3 N = normalize(T * (g.x + n.x) + B * (g.y + n.y) + Ng * g.z);
          float motif = smoothstep(0.56, 0.82, lm.b);
          vec3 base = lin(vec3(0.925, 0.790, 0.762)) * (0.95 + pm.b * 0.1);
          col = paperShade(base, N, vis, ao, V);
          col = mix(col, champagne * (0.9 + 1.3 * pow(max(dot(N, normalize(uL + V)), 0.0), 14.0)), motif * 0.72);
          if (uKind == 2) col *= 0.86;
          else col *= mix(0.84, 1.0, smoothstep(0.0, 130.0, vUv.y));
          col += vec3(1.0, 0.86, 0.66) * uGlow * fall * (uKind == 2 ? 2.1 : 0.55);
        } else {
          vec3 N = normalize(T * n.x + B * n.y + Ng * n.z);
          vec3 base = lin(uBase) * (0.89 + pm.b * 0.22);
          base *= 0.975 + 0.05 * texture(uPaper, sheet * 0.27 + 0.41).b;              // cloudiness of handmade stock
          col = paperShade(base, N, vis, ao, V);
          // a hair of champagne foil along the cut edges
          float line = 0.0;
          if (uKind == 1) line = band(d, 1.5, 4.8) + 0.65 * band(d, 15.0, 16.8);
          if (uKind == 0) line = 0.55 * band(d, 0.6, 3.0);
          line *= smoothstep(3.0, 12.0, vUv.y);
          if (line > 0.001) col = mix(col, champagne * (0.78 + 1.1 * pow(max(dot(N, normalize(uL + V)), 0.0), 10.0)), min(line, 1.0));
          col += vec3(1.0, 0.82, 0.62) * uGlow * fall * (front ? 0.06 : 0.5);
        }
      }
      // only the brightest values roll off, so off-white stays off-white
      col = mix(col, 0.82 + 0.18 * (1.0 - exp(-(col - 0.82) / 0.18)), step(0.82, col));
      col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
      col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
      o = vec4(col, 1.0);
    }`;

  const SHADOW_VS = `#version 300 es
    layout(location=0) in vec3 aPos; layout(location=2) in vec2 aUv;
    uniform float uSeal; uniform sampler2D uHeight; uniform mat3 uSealM; uniform vec3 uSealP;
    uniform mat3 uRot; uniform vec3 uMove;
    ${LIGHT_SPACE}
    out vec2 vUv;
    void main() {
      vec3 p = aPos;
      if (uSeal > 0.5) {
        float h = textureLod(uHeight, aUv, 0.0).r * 64.0 / 450.0 * ${SEAL_R.toFixed(3)};
        p = uSealM * vec3(aPos.xy, aPos.z + h * 1.05) + uSealP;
      }
      vUv = aUv;
      gl_Position = vec4(lightCoord(uRot * p + uMove), 1.0);
    }`;
  const SHADOW_FS = `#version 300 es
    precision mediump float; void main() {}`;

  /* ── Meshes ──────────────────────────────────────── */
  const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  function segDist(p, line) {
    let d = 1e9;
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, ay] = line[i], bx = line[i + 1][0] - ax, by = line[i + 1][1] - ay;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * bx + (p[1] - ay) * by) / (bx * bx + by * by || 1)));
      d = Math.min(d, Math.hypot(p[0] - ax - bx * t, p[1] - ay - by * t));
    }
    return d;
  }

  /** A grid between two boundary curves given as functions of v: rows[j] = [leftPoint, rightPoint] in sheet px. */
  function gridIndex(cols, rows, flip) {
    const idx = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
      if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    return new Uint16Array(idx);
  }

  const pillow = (x, y) => 0.012 * Math.max(0, 1 - (x * x) / 0.25) * Math.max(0, 1 - (y * y) / 0.111);
  const ripple = (x, y, s) => Math.sin(x * 11.3 + y * 7.1 + s) * Math.sin(y * 13.7 - x * 4.2 + s * 2.3) * 0.0011 + Math.sin(x * 27 + s * 5) * Math.sin(y * 23 + s) * 0.00035;

  /** One folded panel of the pocket. `row(v)` returns its two ends; `free` is its visible cut edge. */
  function panel(row, free, layer, seed, occluders) {
    const COLS = 56, ROWS = 56;
    const zAt = (px, py) => {
      const d = segDist([px, py], free);
      const x = X(px), y = Y(py);
      let z = layer + 0.0052 * (1 - Math.exp(-d / 3.2)) * 0.45 + 0.006 * Math.sin(smooth(0, 150, d) * Math.PI / 2) * (layer > 0.009 ? 1 : 0.45) + pillow(x, y) + ripple(x, y, seed);
      // creases pinched into the lower corners
      for (const [cx, cy, ex, ey, k] of [[0, 800, 165, 735, 0.0015], [1200, 800, 1040, 722, -0.0013], [0, 800, 80, 680, -0.0008]]) {
        const q = segDist([px, py], [[cx, cy], [ex, ey]]);
        z += k * Math.exp(-((q / 9) ** 2));
      }
      return z;
    };
    const data = [];
    for (let j = 0; j <= ROWS; j++) {
      const [a, b] = row(j / ROWS);
      for (let i = 0; i <= COLS; i++) {
        let u = i / COLS; u = u * u * (3 - 2 * u) * 0.5 + u * 0.5;       // denser at the cut edges
        const px = a[0] + (b[0] - a[0]) * u, py = a[1] + (b[1] - a[1]) * u;
        const e = 2.2;
        const p = [X(px), Y(py), zAt(px, py)];
        const dx = (zAt(px + e, py) - zAt(px - e, py)) / (2 * e / SW);
        const dy = (zAt(px, py - e) - zAt(px, py + e)) / (2 * e / SW);
        // contact darkening beside the sheets lying on top of this one
        let ao = 1;
        for (const line of occluders) { const q = segDist([px, py], line); ao *= 1 - 0.4 * Math.exp(-q / 17); }
        ao *= 1 - 0.2 * Math.exp(-Math.min(px, SW - px, 800 - py) / 22);
        data.push(...p, ...norm([-dx, -dy, 1]), px, py, ao);
      }
    }
    return { data: new Float32Array(data), index: gridIndex(COLS, ROWS, false), edge: free };
  }

  /** The thin cut side of a sheet, along its free edge. */
  function rim(line, zAt, thick) {
    const pts = [];
    for (let i = 0; i + 1 < line.length; i++) for (let k = 0; k < 24; k++) pts.push([line[i][0] + (line[i + 1][0] - line[i][0]) * k / 24, line[i][1] + (line[i + 1][1] - line[i][1]) * k / 24]);
    pts.push(line[line.length - 1]);
    const data = [];
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const n = norm([-(Y(b[1]) - Y(a[1])), X(b[0]) - X(a[0]), 0.35]);
      const z = zAt(p[0], p[1]);
      data.push(X(p[0]), Y(p[1]), z, ...n, p[0], p[1], 1, X(p[0]), Y(p[1]), z - thick, ...n, p[0], p[1] + 3, 0.75);
    });
    return { data: new Float32Array(data), index: gridIndex(1, pts.length - 1, false), edge: [] };
  }

  /* ── The flap: hinge angle and paper bend, simulated once ahead of time ── */
  const STEP = 4;
  const motion = (() => {
    const angle = [], bend = [];
    let a = 0, va = 0, b = 0, vb = 0;
    for (let t = 0; t <= OPEN_END; t += STEP) {
      const dt = STEP / 1000;
      // the glue resists, then lets go
      const target = t < 430 ? 0 : t < 720 ? 0.2 * smooth(430, 720, t) : Math.PI * 1.035;
      const k = t < 720 ? 120 : 30 * smooth(720, 900, t) + 8, c = t < 720 ? 18 : 7.6;
      va += (k * (target - a) - c * va) * dt; a += va * dt;
      // paper: the tip drags behind the hinge, then whips and settles
      const drag = -va * 0.17 - (t > 430 && t < 720 ? 0.34 * smooth(430, 700, t) : 0);
      vb += (210 * (drag - b) - 11 * vb) * dt; b += vb * dt;
      angle.push(a); bend.push(b);
    }
    return { at: t => { const i = Math.max(0, Math.min(angle.length - 1, Math.round(t / STEP))); return t < 0 ? [0, 0] : [angle[i], bend[i]]; } };
  })();

  const FLAP_OUTLINE = [[0, 0], [552, 456], ...quad([552, 456], [600, 502], [648, 456], 6).slice(1), [1200, 0]];
  const halfWidth = s => s <= 456 ? 600 - 552 * (s / 456) : 48 * Math.sqrt(Math.max(0, 1 - (s - 456) / 23));

  function flapShape(t) {
    const [theta, curl] = motion.at(t);
    const open = smooth(0.2, 2.9, theta);
    const hingeZ = 0.0245 * (1 - open) + 0.001;
    const N = 64;
    const rows = [];
    let y = 1 / 3, z = hingeZ, prev = 0;
    for (let j = 0; j <= N; j++) {
      let v = j / N; v = v < 0.85 ? v * (456 / 479) / 0.85 : 456 / 479 + (1 - 456 / 479) * Math.sin((v - 0.85) / 0.15 * Math.PI / 2);
      const s = v * FLAP_LEN;
      const mid = (s + prev) / 2 / FLAP_LEN;
      // crease memory at the hinge, curl towards the tip
      const th = theta + curl * mid * mid + 0.05 * (1 - open) * Math.sin(mid * Math.PI) - 0.05 * (1 - open) * smooth(0.7, 1, mid);
      const ds = (s - prev) / SW;
      y -= Math.cos(th) * ds; z += Math.sin(th) * ds;
      const here = theta + curl * v * v;
      rows.push({ s, y, z: z + pillow(0, y) * (1 - open) * 0.9, th: here });
      prev = s;
    }
    return { rows, theta, open };
  }

  function flapMesh(shape, data, rimData) {
    const COLS = 40;
    let o = 0, r = 0;
    shape.rows.forEach((row, j) => {
      const deckle = (Math.sin(row.s * 0.37) + Math.sin(row.s * 0.91 + 2) * 0.6 + Math.sin(row.s * 2.3 + 4) * 0.4) * 0.65;
      const w = Math.max(0.5, halfWidth(row.s) + (row.s > 8 ? deckle : 0));
      const n = [0, Math.sin(row.th), Math.cos(row.th)];     // outer face
      for (let i = 0; i <= COLS; i++) {
        const u = i / COLS * 2 - 1;
        const x = u * w / SW;
        const cup = 0.011 * (u * u - 0.35) * (w / 600) * smooth(0, 220, row.s) * (0.25 + shape.open * 0.75);
        const wave = ripple(x, Y(row.s), 4.2) * 1.2 + pillow(x, row.y) * 0.55 * (1 - shape.open) * (1 - u * u);
        const z = row.z + cup * Math.cos(row.th) + wave;
        const nx = -0.075 * u * (0.25 + shape.open * 0.75) + Math.cos(x * 19 + row.s / 60) * 0.018;
        const edge = 1 - Math.abs(u);
        const hingeShade = 1 - 0.22 * Math.exp(-row.s / 14) * shape.open;
        const nn = norm([nx, n[1] + Math.cos(row.s / 47 + x * 9) * 0.016 + Math.exp(-(((row.s - 9) / 6) ** 2)) * 0.5, n[2]]);
        data.set([x, row.y + cup * -Math.sin(row.th), z, ...nn, u * w + 600, row.s, hingeShade * (0.93 + 0.07 * Math.min(1, edge * 6))], o); o += 9;
      }
    });
    // cut edge: down one side, around the tip and up the other
    const side = (sign, list) => list.forEach(row => {
      const k = shape.rows.indexOf(row), w = Math.max(0.5, halfWidth(row.s));
      const base = (k * (COLS + 1) + (sign < 0 ? 0 : COLS)) * 9;
      const p = [data[base], data[base + 1], data[base + 2]];
      const n = norm([sign, -0.7, 0.4]);
      const thick = 0.0028;
      rimData.set([...p, ...n, 600 + sign * w, row.s, 1, p[0], p[1] - Math.sin(row.th) * thick, p[2] - Math.cos(row.th) * thick, ...n, 600 + sign * w, row.s + 3, 0.7], r); r += 18;
    });
    side(-1, shape.rows);
    side(1, [...shape.rows].reverse());
  }

  function sealMesh() {
    const A = 128, R = 48, data = [];
    const edge = a => {
      let e = 0.86 + 0.022 * Math.sin(3 * a + 1.1) + 0.016 * Math.sin(5 * a + 4) + 0.01 * Math.sin(9 * a + 2.3) + 0.006 * Math.sin(14 * a);
      for (const [at, w, k] of [[0.75, 0.2, 0.075], [3.65, 0.26, 0.05], [-1.9, 0.13, 0.03]]) e += k * Math.exp(-((Math.atan2(Math.sin(a - at), Math.cos(a - at)) / w) ** 2));
      return e;
    };
    for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) {
      const a = i / A * Math.PI * 2;                          // image space: y grows downwards
      const r = edge(a) * Math.pow(j / R, 0.85) * 0.998;
      const dx = Math.cos(a) * r, dy = Math.sin(a) * r;
      data.push(dx * SEAL_R, -dy * SEAL_R, j === R ? -0.004 : 0, 0, 0, 1, (dx + 1) / 2, (dy + 1) / 2, 1);
    }
    return { data: new Float32Array(data), index: gridIndex(A, R, false), edge: [] };
  }

  /* ── Renderer ────────────────────────────────────── */
  window.createEnvelope3D = function (section, envelope) {
    const canvas = document.createElement('canvas');
    canvas.className = 'env-gl';
    canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) return null;

    const compile = (vs, fs) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('envelope3d:', gl.getShaderInfoLog(s)); return null; }
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('envelope3d:', gl.getProgramInfoLog(p)); return null; }
      const u = {};
      for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
        const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
        u[name] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    };
    const main = compile(VS, FS), depth = compile(SHADOW_VS, SHADOW_FS);
    if (!main || !depth) return null;

    const upload = (mesh, dynamic) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 1, 32]].forEach(([loc, size, off]) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 36, off); });
      const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { ...mesh, vao, vbo, count: mesh.index.length };
    };

    // the three pocket sheets, bottom fold on top
    const lipCurve = quad([540, 424], [600, 384], [660, 424], 6);
    const leftFree = [[0, 0], [612, 440], [612, 470], [0, 800]];
    const rightFree = leftFree.map(([x, y]) => [1200 - x, y]);
    const bottomFree = [[0, 800], ...lipCurve, [1200, 800]];
    const lipY = x => x < 540 ? 800 + (424 - 800) * (x / 540) : x > 660 ? 424 + (800 - 424) * ((x - 660) / 540) : 424 - 40 * 2 * ((x - 540) / 120) * (1 - (x - 540) / 120);
    const side = mirror => v => {
      const py = v * 800;
      const reach = py < 440 ? 612 * py / 440 : py < 470 ? 612 : 612 * (800 - py) / 330;
      const a = [0, py], b = [Math.max(0.5, reach), py];
      return mirror ? [[1200 - b[0], py], [1200, py]] : [a, b];
    };
    // bottom fold: columns run across, rows from its lip down to the bottom edge
    const bottomRow = v => {
      const y = 384 + 20 + v * (800 - 404);
      const reach = y >= 424 ? 540 * (800 - y) / 376 : 540 + 60 * smooth(424, 404, y);
      return [[reach, y], [1200 - reach, y]];
    };
    const backRow = v => [[3, 3 + v * 794], [1197, 3 + v * 794]];

    const back = panel(backRow, [[0, 0], [1200, 0]], -0.004, 0.3, [leftFree, rightFree, bottomFree]);
    back.edge = [];
    const meshes = [
      { ...upload(back), kind: 2, base: [0.93, 0.80, 0.77] },
      { ...upload(panel(side(false), leftFree, 0.004, 1.1, [bottomFree])), kind: 0, base: [0.962, 0.946, 0.916] },
      { ...upload(panel(side(true), rightFree, 0.0045, 2.6, [bottomFree])), kind: 0, base: [0.958, 0.942, 0.912] },
      { ...upload(panel(bottomRow, bottomFree, 0.0105, 5.2, [])), kind: 0, base: [0.968, 0.953, 0.924] },
    ];
    const sideZ = (px, py) => 0.0045 + pillow(X(px), Y(py)) + ripple(X(px), Y(py), 1.1) + 0.001;
    const lipZ = (px, py) => 0.0105 + pillow(X(px), Y(py)) + ripple(X(px), Y(py), 5.2) + 0.0006;
    meshes.push({ ...upload(rim(leftFree, sideZ, 0.0035)), kind: 4, base: [0.94, 0.92, 0.88] });
    meshes.push({ ...upload(rim(rightFree, sideZ, 0.0035)), kind: 4, base: [0.94, 0.92, 0.88] });
    meshes.push({ ...upload(rim([[0, 800], [540, lipY(540)], ...lipCurve.slice(1), [1200, 800]], lipZ, 0.0045)), kind: 4, base: [0.95, 0.93, 0.89] });

    const flapData = new Float32Array(65 * 41 * 9), flapRim = new Float32Array(130 * 18);
    const flap = { ...upload({ data: flapData, index: gridIndex(40, 64, false), edge: FLAP_OUTLINE }, true), kind: 1, base: [0.975, 0.961, 0.934] };
    const flapEdge = { ...upload({ data: flapRim, index: gridIndex(1, 129, false), edge: [] }, true), kind: 4, base: [0.94, 0.92, 0.88] };
    const seal = { ...upload(sealMesh()), kind: 3, base: [1, 1, 1] };
    const corner = (px, py) => [X(px), Y(py), -0.03, 0, 0, 1, px, py, 1];
    const ground = { ...upload({ data: new Float32Array([corner(-140, -90), corner(1340, -90), corner(-140, 1000), corner(1340, 1000)].flat()), index: new Uint16Array([0, 2, 1, 1, 2, 3]) }), kind: 5, base: [0, 0, 0] };

    // shadow map
    const SIZE = 1536;
    const shadowTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SIZE, SIZE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const load = (src, unit, repeat) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
          gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, img);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
          const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
          if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
          resolve();
        } catch (e) { reject(e); }
      };
      img.onerror = reject;
      img.src = src;
    });

    const L = norm([-0.5, 0.62, 0.6]);
    const Lu = norm(cross([0, 1, 0], L)), Lv = cross(L, Lu);
    const state = { t: -1, rx: 10, ry: 0, lift: 0 };
    let ready = false, dead = false, born = 0;

    function draw() {
      if (!ready || dead) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vw = section.clientWidth, vh = section.clientHeight;
      if (!vw || !vh) return;
      if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) { canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr); }

      // where the (untransformed) envelope box sits inside the section
      let ox = 0, oy = 0;
      for (let el = envelope; el && el !== section; el = el.offsetParent) { ox += el.offsetLeft; oy += el.offsetTop; }
      const W = envelope.offsetWidth, H = envelope.offsetHeight;
      const t = state.t;
      const dolly = t < 0 ? 0 : smooth(300, 2600, t);
      const press = t < 0 ? 0 : Math.sin(smooth(0, 420, t) * Math.PI);
      const enter = 1 - Math.pow(1 - Math.min(1, (performance.now() - born) / 1100), 3);
      const scale = W * (1 + 0.075 * dolly - 0.018 * press) * (0.93 + 0.07 * enter);
      const rx = state.rx * Math.PI / 180, ry = state.ry * Math.PI / 180;
      const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
      const rot = new Float32Array([cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);   // columns of Rx·Ry
      const move = [0, 0, -0.012 * press];
      const center = [ox + W / 2, oy + H / 2 + state.lift + (1 - enter) * 34];

      const shape = flapShape(t);
      flapMesh(shape, flapData, flapRim);
      gl.bindBuffer(gl.ARRAY_BUFFER, flap.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, flapData);
      gl.bindBuffer(gl.ARRAY_BUFFER, flapEdge.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, flapRim);

      // the seal rides the flap
      let k = shape.rows.findIndex(r => r.s >= SEAL_AT); if (k < 0) k = shape.rows.length - 1;
      const at = shape.rows[k], th = at.th;
      const ny = Math.sin(th), nz = Math.cos(th);
      const sealM = new Float32Array([1, 0, 0, 0, nz, -ny, 0, ny, nz]);   // x, up along the paper, out of the paper
      const lift = 0.0065 + 0.011 * (1 - shape.open) - press * 0.006;
      const sealP = [0, at.y + ny * lift, at.z + nz * lift];

      const list = [...meshes, flap, flapEdge, seal];
      const common = prog => {
        gl.useProgram(prog.p);
        gl.uniformMatrix3fv(prog.u.uRot, false, rot);
        gl.uniform3fv(prog.u.uMove, move);
        gl.uniform3fv(prog.u.uLu, Lu); gl.uniform3fv(prog.u.uLv, Lv); gl.uniform3fv(prog.u.uL, L);
        gl.uniformMatrix3fv(prog.u.uSealM, false, sealM);
        gl.uniform3fv(prog.u.uSealP, sealP);
        gl.uniform1i(prog.u.uHeight, 4);
      };

      gl.enable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, SIZE, SIZE);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      common(depth);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
      for (const m of list) { gl.uniform1f(depth.u.uSeal, m.kind === 3 ? 1 : 0); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0); }
      gl.disable(gl.POLYGON_OFFSET_FILL);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      common(main);
      gl.uniform2f(main.u.uView, vw, vh);
      gl.uniform2f(main.u.uCenter, center[0], center[1]);
      gl.uniform1f(main.u.uScale, scale);
      gl.uniform1f(main.u.uDist, 2.7);
      gl.uniform3f(main.u.uEye, 0, 0, 2.7);
      gl.uniform1i(main.u.uPaper, 0); gl.uniform1i(main.u.uLiner, 1); gl.uniform1i(main.u.uSealMap, 2); gl.uniform1i(main.u.uShadow, 3);
      gl.uniform1f(main.u.uGlow, t < 0 ? 0 : 0.16 * smooth(470, 760, t) + 0.84 * smooth(1150, 2150, t));
      for (const m of [ground, ...list]) {
        gl.depthMask(m.kind !== 5);
        gl.uniform1i(main.u.uKind, m.kind);
        gl.uniform1f(main.u.uSeal, m.kind === 3 ? 1 : 0);
        gl.uniform1f(main.u.uWarm, 0.15);
        gl.uniform3fv(main.u.uBase, m.base);
        const edge = new Float32Array(20);
        (m.edge || []).slice(0, 10).forEach((p, i) => edge.set(p, i * 2));
        gl.uniform2fv(main.u.uEdge, edge);
        gl.uniform1i(main.u.uEdgeN, Math.min(10, (m.edge || []).length));
        gl.bindVertexArray(m.vao);
        gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
      }
      gl.bindVertexArray(null);
      section.classList.toggle('flap-turned', shape.theta > 1.6);
    }

    const base = 'assets/';
    Promise.all([
      load(base + 'env3d-paper.webp?v=1', 0, true),
      load(base + 'env3d-liner.webp?v=1', 1, true),
      load(base + 'env3d-seal.webp?v=1', 2, false),
      load(base + 'env3d-seal-h.png?v=1', 4, false),
    ]).then(() => {
      if (dead) return;
      const wrapper = envelope.closest('.envelope-wrapper') || envelope;
      section.insertBefore(canvas, wrapper.nextSibling);
      ready = true; born = performance.now() - (state.t >= 0 ? 2000 : 0);
      section.classList.add('gl-on');
      draw();
    }).catch(e => console.warn('envelope3d: keeping the flat envelope', e));

    canvas.addEventListener('webglcontextlost', () => { dead = true; section.classList.remove('gl-on'); canvas.remove(); });

    return {
      render(next) { Object.assign(state, next); draw(); },
      destroy() { dead = true; canvas.remove(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
    };
  };
})();
