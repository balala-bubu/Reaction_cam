// 效果：雷神之鎚（持續型 continuous）。觸發器見 detectors/summon-hammer.js
// 鎚子是使用者提供的 3D 模型（mjolnir-model.js，CC-BY-4.0 TheDevilsEye），用 WebGL 在 OffscreenCanvas 上畫好再貼回畫面：
//   - 跟著手：手部關鍵點（3D，z 乘畫面寬）算手的座標系：U＝小指根→食指根（握柄方向，鎚頭在食指／拇指那邊）、
//     F＝手腕→中指根（鎚頭的長邊），握點＝指根與第二指節的中間（握拳時就在拳頭裡）。
//   - 握在手裡而不是穿過手：先用手部關鍵點畫一隻「看不見的手」（每節手指、手掌一條膠囊，只寫深度），
//     再畫鎚子，被手擋住的地方就不畫 → 露出攝影機原本的手指。握拳時手的深度往鏡頭前推一點，保證握柄一定藏在拳頭裡；
//     鎚頭離手很遠，照真實前後關係。手張開（掌心朝鏡頭）時不遮，握柄橫在掌心前面。
//   - 打光：底色／金屬粗糙度／法線貼圖（PBR 簡化版），環境光用畫面上下半的平均顏色（金屬會反射房間的顏色），閃電時整支泛藍光。
// 階段（引擎）：charge＝從畫面外飛過來（頭朝前、最後轉成握的角度）→ 握到手上（電光爆一下、震動、音效）→ 一直握著，偶爾竄電；
//              握著時往下用力揮（live.strike 換新 id）＝雷擊：天上一道閃電劈到鎚頭、再從鎚頭往下分岔劈到地上，畫面變暗閃白、震動。
//             fire（握拳後張開手）／cancel（手不見）＝鎚子掉下去（重力＋翻轉）。
// 閃電全部用光畫（lighter 疊加的多層描線：粗淡藍→中亮藍→細白），跟死亡球同一路線，沒有描邊、沒有平塗。
import { VERTS, INDICES, TEX_BASE, TEX_MR, TEX_NORMAL } from './mjolnir-model.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x, a, b) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

// 模型尺寸（模型單位）：柄尾 z=-7.348、鎚頭頂 z=1.311；鎚頭 x ±2.11、y ±1.24、z -1.42～1.31
const ZMIN = -7.348, ZMAX = 1.311, LEN = ZMAX - ZMIN;
const ZGRIP = ZMIN + 0.17 * LEN; // 手握的位置（靠近柄尾，柄尾還露一點出來）
const HEAD_C = [0, 0, -0.05];
const HEAD_PTS = [];
for (const x of [-2.11, 2.11]) for (const y of [-1.24, 1.24]) for (const z of [-1.42, 1.31]) HEAD_PTS.push([x, y, z]);
for (const p of [[2.11, 0, -0.05], [-2.11, 0, -0.05], [0, 1.24, -0.05], [0, -1.24, -0.05], [0, 0, 1.31], [1, 1.24, 0.6], [-1, -1.24, -0.7]]) HEAD_PTS.push(p);

// ---- 四元數（旋轉）----
function qFromCols(X, Y, Z) {
  const m00 = X[0], m10 = X[1], m20 = X[2], m01 = Y[0], m11 = Y[1], m21 = Y[2], m02 = Z[0], m12 = Z[1], m22 = Z[2];
  const tr = m00 + m11 + m22;
  let x, y, z, w;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; w = s / 4; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; w = (m21 - m12) / s; x = s / 4; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; w = (m02 - m20) / s; x = (m01 + m10) / s; y = s / 4; z = (m12 + m21) / s; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = s / 4; }
  return qn([x, y, z, w]);
}
function qn(q) { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; }
function qCols([x, y, z, w]) {
  return [[1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]];
}
function qMul(a, b) {
  return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
}
function qAxis(ax, ang) { const s = Math.sin(ang / 2), n = norm(ax); return [n[0] * s, n[1] * s, n[2] * s, Math.cos(ang / 2)]; }
function qSlerp(a, b, k) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) { b = b.map((v) => -v); d = -d; }
  if (d > 0.9995) return qn(a.map((v, i) => v + (b[i] - v) * k));
  const th = Math.acos(d), s = Math.sin(th), wa = Math.sin((1 - k) * th) / s, wb = Math.sin(k * th) / s;
  return a.map((v, i) => v * wa + b[i] * wb);
}

// ---- WebGL 畫鎚子（整個頁面共用一份）----
const VS = `#version 300 es
in vec3 aPos; in vec3 aNor; in vec4 aTan; in vec2 aUv;
uniform mat4 uM; uniform mat3 uR; uniform vec3 uView;
out vec3 vN; out vec4 vT; out vec2 vUv;
void main(){ vec4 p = uM * vec4(aPos, 1.0);
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, clamp(p.z / uView.z, -1.0, 1.0), 1.0);
  vN = uR * aNor; vT = vec4(uR * aTan.xyz, aTan.w); vUv = aUv; }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D tBase, tMR, tNor;
uniform vec3 uSky, uGround, uKeyDir, uKeyCol; uniform vec4 uGlow; uniform float uAlpha;
in vec3 vN; in vec4 vT; in vec2 vUv; out vec4 o;
void main(){
  vec3 base = pow(texture(tBase, vUv).rgb, vec3(2.2));
  vec3 mr = texture(tMR, vUv).rgb; float ao = mr.r, rough = clamp(mr.g, 0.12, 1.0), metal = mr.b;
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  vec3 T = normalize(vT.xyz - N * dot(N, vT.xyz)); vec3 B = cross(N, T) * vT.w;
  vec3 tn = texture(tNor, vUv).xyz * 2.0 - 1.0; N = normalize(T * tn.x + B * tn.y + N * tn.z);
  vec3 V = vec3(0.0, 0.0, -1.0), L = normalize(uKeyDir), H = normalize(L + V);
  float NL = max(dot(N, L), 0.0), NV = max(dot(N, V), 0.001), NH = max(dot(N, H), 0.0);
  vec3 F0 = mix(vec3(0.04), base, metal);
  float a = rough * rough, a2 = a * a, dd = NH * NH * (a2 - 1.0) + 1.0, D = a2 / (3.14159 * dd * dd);
  float k = (rough + 1.0) * (rough + 1.0) / 8.0, G = NL / (NL * (1.0 - k) + k) * NV / (NV * (1.0 - k) + k);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  vec3 spec = D * G * F / (4.0 * NL * NV + 0.001);
  vec3 kd = (1.0 - F) * (1.0 - metal);
  vec3 col = (kd * base / 3.14159 + spec) * uKeyCol * NL;
  vec3 amb = mix(uGround, uSky, -N.y * 0.5 + 0.5);
  vec3 R = reflect(-V, N); vec3 env = mix(uGround, uSky, smoothstep(-0.6, 0.6, -R.y)) * (1.0 + (1.0 - rough) * 0.8);
  vec3 Fa = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - NV, 5.0);
  col += kd * base * amb * ao + Fa * env * ao;
  float rim = pow(1.0 - NV, 2.0);
  col += uGlow.rgb * uGlow.a * (0.12 + 1.4 * rim);
  col = col / (1.0 + col * 0.2);
  o = vec4(pow(col, vec3(1.0 / 2.2)) * uAlpha, uAlpha); }`;
// 看不見的手：每段一條膠囊（畫成方塊，片段著色器算出膠囊表面的深度，只寫深度）
const OVS = `#version 300 es
in vec2 aC; in vec4 iA; in vec4 iB; uniform vec3 uView;
out vec2 vPix; flat out vec4 vA; flat out vec4 vB;
void main(){ float r = max(iA.w, iB.w); vec2 mn = min(iA.xy, iB.xy) - r, mx = max(iA.xy, iB.xy) + r;
  vec2 p = mix(mn, mx, aC * 0.5 + 0.5); vPix = p; vA = iA; vB = iB;
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0); }`;
const OFS = `#version 300 es
precision highp float;
in vec2 vPix; flat in vec4 vA; flat in vec4 vB; uniform vec3 uView; uniform float uBias; out vec4 o;
void main(){ vec2 ab = vB.xy - vA.xy; float t = clamp(dot(vPix - vA.xy, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  float d = length(vPix - (vA.xy + ab * t)), r = mix(vA.w, vB.w, t); if (d > r) discard;
  float z = mix(vA.z, vB.z, t) - sqrt(r * r - d * d) - uBias;
  gl_FragDepth = clamp(z / uView.z, -1.0, 1.0) * 0.5 + 0.5; o = vec4(0.0); }`;

let R = null; // { gl, cv, ... } 或 { failed: true }
const b64 = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
function prog(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('著色器：' + gl.getShaderInfoLog(sh));
    gl.attachShader(p, sh);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('著色器連結：' + gl.getProgramInfoLog(p));
  return p;
}
function renderer() {
  if (R) return R;
  try {
    const cv = new OffscreenCanvas(16, 16);
    const gl = cv.getContext('webgl2', { premultipliedAlpha: true, antialias: true, alpha: true, depth: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('沒有 WebGL2');
    const P = prog(gl, VS, FS), O = prog(gl, OVS, OFS);
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, b64(VERTS), gl.STATIC_DRAW);
    [['aPos', 3, 0], ['aNor', 3, 12], ['aTan', 4, 24], ['aUv', 2, 40]].forEach(([n, c, off]) => {
      const l = gl.getAttribLocation(P, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, 48, off);
    });
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    const idx = b64(INDICES); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    const ovao = gl.createVertexArray(); gl.bindVertexArray(ovao);
    const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    let l = gl.getAttribLocation(O, 'aC'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    const inst = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    for (const [n, off] of [['iA', 0], ['iB', 16]]) { l = gl.getAttribLocation(O, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, off); gl.vertexAttribDivisor(l, 1); }
    gl.bindVertexArray(null);
    R = { cv, gl, P, O, vao, ovao, inst, count: idx.length / 2, tex: null, u: {}, ou: {} };
    for (const n of ['uM', 'uR', 'uView', 'tBase', 'tMR', 'tNor', 'uSky', 'uGround', 'uKeyDir', 'uKeyCol', 'uGlow', 'uAlpha']) R.u[n] = gl.getUniformLocation(P, n);
    for (const n of ['uView', 'uBias']) R.ou[n] = gl.getUniformLocation(O, n);
    // 貼圖：JPEG 位元組直接解碼（不經過網址，不受網頁 CSP 影響）
    Promise.all([TEX_BASE, TEX_MR, TEX_NORMAL].map((d) => createImageBitmap(new Blob([b64(d.slice(d.indexOf(',') + 1))], { type: 'image/jpeg' }))))
      .then((bms) => {
        R.tex = bms.map((bm, i) => {
          const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bm);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          return t;
        });
      }).catch((e) => { R.failed = true; R.err = e; });
  } catch (e) { R = { failed: true, err: e }; }
  return R;
}

// pose = { pos:[x,y,z], q, s }（模型握點 → 畫面像素）；occ = 膠囊清單 [ax,ay,az,ar,bx,by,bz,br] 或 null
function renderHammer(w, h, pose, occ, bias, light, alpha) {
  const r = renderer();
  if (r.failed || !r.tex) return null;
  const { gl, cv } = r;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0); gl.clearDepth(1);
  gl.depthMask(true);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS);
  gl.disable(gl.CULL_FACE);
  const view = [w, h, h * 6];
  if (occ && occ.length) {
    gl.useProgram(r.O);
    gl.uniform3fv(r.ou.uView, view); gl.uniform1f(r.ou.uBias, bias);
    gl.bindVertexArray(r.ovao);
    gl.bindBuffer(gl.ARRAY_BUFFER, r.inst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(occ), gl.DYNAMIC_DRAW);
    gl.colorMask(false, false, false, false);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, occ.length / 8);
    gl.colorMask(true, true, true, true);
  }
  const C = qCols(pose.q), s = pose.s;
  const T = sub(pose.pos, mul(C[2], ZGRIP * s));
  gl.useProgram(r.P);
  gl.uniformMatrix4fv(r.u.uM, false, [...mul(C[0], s), 0, ...mul(C[1], s), 0, ...mul(C[2], s), 0, ...T, 1]);
  gl.uniformMatrix3fv(r.u.uR, false, [...C[0], ...C[1], ...C[2]]);
  gl.uniform3fv(r.u.uView, view);
  gl.uniform3fv(r.u.uSky, light.sky); gl.uniform3fv(r.u.uGround, light.ground);
  gl.uniform3fv(r.u.uKeyDir, [-0.45, -0.75, -0.6]); gl.uniform3fv(r.u.uKeyCol, light.key);
  gl.uniform4fv(r.u.uGlow, light.glow); gl.uniform1f(r.u.uAlpha, alpha);
  r.tex.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
  gl.uniform1i(r.u.tBase, 0); gl.uniform1i(r.u.tMR, 1); gl.uniform1i(r.u.tNor, 2);
  gl.bindVertexArray(r.vao);
  gl.drawElements(gl.TRIANGLES, r.count, gl.UNSIGNED_SHORT, 0);
  gl.bindVertexArray(null);
  return cv;
}

const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [0, 9], [9, 10], [10, 11], [11, 12], [0, 13], [13, 14], [14, 15], [15, 16], [0, 17], [17, 18], [18, 19], [19, 20], [5, 9], [9, 13], [13, 17], [1, 5]];

export default {
  name: 'mjolnir',
  continuous: true,
  blocksOthers: true, // 握著鎚子的時候不觸發別的（往下揮、張手都會被別的反應誤認）
  description: '雷神之鎚：正面張開手掌停 2 秒，鎚子從畫面外飛過來握到手上（3D 模型，握柄藏在拳頭裡）；握著時鎚頭偶爾竄電，用力往下揮＝天上劈下雷擊；舉過頭停 2 秒＝集雷（閃電一直劈在鎚子上），再往下揮＝大雷擊；頭頂畫圈＝鎚子水平甩圈越甩越快，甩著張手＝飛向鏡頭砸一下再飛回來；握拳後張開手或手離開畫面＝鎚子掉下去',
  params: {
    size: '鎚子全長（幾個手掌長），預設 3.8（0.15.1 使用者：太小像玩具）',
    maxLen: '鎚子全長最多幾個畫面高（手很靠近鏡頭時不會大到整支跑出畫面），預設 0.85',
    flyMs: '飛過來要多久（毫秒），預設 700',
    strikeMs: '一次雷擊多久（毫秒），預設 1500',
    dropMs: '放開後掉下去要多久（毫秒），預設 1000',
    leadMs: '往前預測多久補偵測延遲（毫秒），預設 32',
    throwMs: '丟出去到飛回手上要多久（毫秒），預設 1500',
  },
  duration(o, phase) {
    if (phase === 'charge') return Infinity;
    return o.dropMs ?? 1000;
  },

  draw(ctx, w, h, t, o, assets) {
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    const dt = Math.min(0.1, S.last != null ? Math.max(0.001, (now - S.last) / 1000) : 1 / 30);
    S.last = now;
    const phase = assets.phase || 'charge';
    const live = assets.live || {};
    const flyMs = o.flyMs ?? 700;
    renderer();

    // ---- 環境光：畫面上半、下半的平均顏色（每 0.3 秒取一次）----
    if (!S.samp) { S.samp = new OffscreenCanvas(4, 4); S.sctx = S.samp.getContext('2d', { willReadFrequently: true }); }
    if (!S.sky || now - (S.sampAt ?? -1e9) > 300) {
      S.sampAt = now;
      try {
        S.sctx.drawImage(ctx.canvas, 0, 0, 4, 4);
        const d = S.sctx.getImageData(0, 0, 4, 4).data, avg = (r0) => { const c = [0, 0, 0]; for (let i = r0 * 16; i < r0 * 16 + 32; i += 4) for (let k = 0; k < 3; k++) c[k] += d[i + k] / 8 / 255; return c.map((v) => Math.pow(v, 2.2)); };
        S.sky = avg(0); S.ground = avg(2);
      } catch { S.sky ||= [0.35, 0.35, 0.38]; S.ground ||= [0.18, 0.16, 0.14]; }
    }

    // ---- 追手（自適應去抖＋往前預測）----
    const hand = live.hands?.[0];
    if (hand && hand !== S.lastHand) { S.lastHand = hand; track(S, hand.pts, now, hand.sampleAt); }
    const H = S.tr ? handPose(S, w, h, now, dt, o) : null;

    // ---- 鎚子這一格的位置／角度 ----
    const fresh = S.tr && now - S.tr.seen < 700;
    let pose = null, occ = null, bias = 0, alpha = 1;
    if (phase === 'charge') {
      // 目標＝手裡；沒抓到手就用上次的位置（還沒抓過就畫面中間偏右）
      const tgt = H ? { pos: H.grip, q: H.q, s: H.s } : (S.held || { pos: [w * 0.6, h * 0.5, 0], q: qFromCols([1, 0, 0], [0, 0, -1], [0, -1, 0]), s: h * 0.4 / LEN });
      if (H) S.held = tgt;
      if (t < flyMs) {
        if (!S.from) {
          const left = tgt.pos[0] > w / 2 ? 1 : -1; // 從手那一側的畫面外飛進來
          S.from = [tgt.pos[0] > w / 2 ? w * 1.25 : -w * 0.25, Math.max(h * 0.2, tgt.pos[1] - h * 0.15), h * 2];
          S.side = left;
        }
        const e = t / flyMs, ee = Math.pow(e, 1.25);
        const mid = [(S.from[0] + tgt.pos[0]) / 2, Math.max(h * 0.18, Math.min(S.from[1], tgt.pos[1]) - h * 0.08), h * 0.8];
        const pos = [0, 1, 2].map((i) => (1 - ee) * (1 - ee) * S.from[i] + 2 * (1 - ee) * ee * mid[i] + ee * ee * tgt.pos[i]);
        const vel = [0, 1, 2].map((i) => 2 * (1 - ee) * (mid[i] - S.from[i]) + 2 * ee * (tgt.pos[i] - mid[i]));
        // 頭朝前飛（握柄沿著飛行方向、鎚頭在前），一邊慢慢自轉；最後 35% 轉成握在手裡的角度
        const Z = norm(vel), X0 = norm(cross([0, 0, 1], Z)), X = Math.hypot(...X0) > 0.1 ? X0 : [1, 0, 0];
        const qFly = qMul(qFromCols(X, cross(Z, X), Z), qAxis([0, 0, 1], now * 0.006));
        const q = qSlerp(qFly, tgt.q, smooth(e, 0.65, 1));
        pose = { pos, q, s: tgt.s * (0.55 + 0.45 * ee), vel };
        S.flyPos = pos;
      } else {
        if (!S.caught) { S.caught = now; assets.sfx?.('soundCatch', 'thunderCatch'); S.shakeAt = now; S.shakeAmp = 0.012; S.burstAt = now; }
        // 握到的那一下：鎚子被往後帶一點再彈回（有重量）
        const k = (now - S.caught) / 1000, rec = Math.exp(-k * 9) * Math.sin(k * 30) * 0.06;
        const back = S.side ? [S.side * tgt.s * LEN * rec, -tgt.s * LEN * rec * 0.4, 0] : [0, 0, 0];
        pose = { pos: add(tgt.pos, back), q: qMul(tgt.q, qAxis([0, 1, 0], rec * 2)), s: tgt.s };
        // 0.15.1 甩鎚：手在頭頂畫圈 → 鎚子以柄尾為軸、在手旁邊水平甩圈，越甩越快
        const spinOn = live.spinning && !S.thr;
        S.spinK = clamp01((S.spinK ?? 0) + (spinOn ? dt / 0.35 : -dt / 0.3));
        S.spinLvl = clamp01((S.spinLvl ?? 0) + (spinOn ? dt / 3.5 : -dt / 1.2));
        if (S.spinK > 0) {
          S.spinAng = (S.spinAng ?? 0) + (7 + 20 * S.spinLvl) * dt;
          const sq = spinPose(tgt.pos, S.spinAng, tgt.s);
          pose = { pos: lerp3(pose.pos, sq.pos, smooth(S.spinK, 0, 1)), q: qSlerp(pose.q, sq.q, smooth(S.spinK, 0, 1)), s: pose.s };
          if (spinOn && S.spinLvl > 0.15 && now - (S.whooshAt ?? -1e9) > 650 - 300 * S.spinLvl) { S.whooshAt = now; assets.sfx?.('sound', 'hammerWhoosh'); }
        } else S.spinAng = 0;
        // 0.15.1 丟出去：飛向鏡頭砸一下 → 彈開 → 飛回手上
        if (live.throw && live.throw.id !== S.throwId) {
          S.throwId = live.throw.id;
          S.thr = { t0: now, from: { ...pose }, power: 0.5 + 0.5 * (S.spinLvl ?? 0) };
          S.spinK = 0; S.spinLvl = 0;
        }
        if (S.thr) {
          const r = throwPose(S, S.thr, now, w, h, { pos: tgt.pos, q: tgt.q, s: tgt.s }, assets);
          if (r) pose = r; else { S.thr = null; S.caught = now; S.burstAt = now; S.shakeAt = now; S.shakeAmp = 0.015; assets.sfx?.('soundCatch', 'thunderCatch'); }
        }
      }
      if (H && fresh && !S.thr && !(S.spinK > 0.3)) {
        occ = H.fist ? H.occ : null; // 手張開（掌心朝鏡頭）時握柄在掌心前面，不遮
        bias = pose.s * 0.9 + H.palm * 0.05;
      }
      S.lastPose = pose; S.lastPoseAt = now;
    } else {
      // 掉下去：從最後的位置往下掉、翻轉、淡出
      if (!S.drop) {
        const p0 = S.lastPose || { pos: [w / 2, h / 2, 0], q: [0, 0, 0, 1], s: h * 0.4 / LEN };
        S.drop = { p0, t0: now, vx: (Math.random() - 0.5) * h * 0.4, spin: (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 2), ax: norm([Math.random() - 0.5, Math.random() - 0.5, 1]) };
      }
      const D = S.drop, k = (now - D.t0) / 1000;
      pose = { pos: [D.p0.pos[0] + D.vx * k, D.p0.pos[1] - h * 0.25 * k + h * 2.6 * k * k, D.p0.pos[2]], q: qMul(qAxis(D.ax, D.spin * k * k), D.p0.q), s: D.p0.s };
      alpha = 1 - smooth(t, (o.dropMs ?? 1000) * 0.7, o.dropMs ?? 1000);
    }

    // 鎚頭在畫面上的位置（閃電從這裡出來）
    const C = qCols(pose.q);
    const proj = (m) => add(pose.pos, mul(add(add(mul(C[0], m[0]), mul(C[1], m[1])), mul(C[2], m[2] - ZGRIP)), pose.s));
    const head = proj(HEAD_C), headPts = HEAD_PTS.map(proj);
    const headR = pose.s * 2.3;

    // ---- 雷擊（握著時往下揮）----
    const caught = phase === 'charge' && S.caught;
    if (caught && live.strike && live.strike.id !== S.strikeId) {
      S.strikeId = live.strike.id;
      const big = !!live.strike.big;
      S.strike = { t0: now, big, power: Math.max(live.strike.power ?? 0, S.storm ?? 0), sky: [head[0] + (Math.random() - 0.5) * w * 0.25, -h * 0.05], gen: -1 };
      S.shakeAt = now; S.shakeAmp = big ? 0.06 + 0.03 * (live.strike.power ?? 0) : 0.035;
      S.chargeK = 0;
      assets.sfx?.('soundStrike', 'thunderStrike');
    }
    const strikeMs = (o.strikeMs ?? 1500) * (S.strike?.big ? 1.6 : 1);
    const st = S.strike && now - S.strike.t0 < strikeMs ? S.strike : null;
    const sk = st ? (now - st.t0) : Infinity;
    const BIG = st?.big ? 1 : 0;
    // 0.15.1 集雷：舉過頭停 2 秒，天上一道閃電一直劈在鎚子上
    const chargeOn = caught && live.charged && !st && !S.thr;
    if (chargeOn && !(S.chargeK > 0)) assets.sfx?.('soundCharge', 'thunderCharge');
    S.chargeK = clamp01((S.chargeK ?? 0) + (chargeOn ? dt / 0.5 : -dt / 0.3));
    const chK = S.chargeK * alpha;
    // 0.17.1 雷雨：集雷後舉越久，畫面越黑、滿天往下打雷、火花亂噴（3.5 秒到最強）
    const stormT = chargeOn ? smooth(live.chargeMs ?? 0, 0, 3500) : 0;
    S.storm = (S.storm ?? 0) + (stormT - (S.storm ?? 0)) * Math.min(1, dt * (stormT > (S.storm ?? 0) ? 2.5 : 4));
    const storm = S.storm * alpha;
    const chFlick = chK > 0 ? 0.65 + 0.35 * Math.sin(now * 0.05) * Math.sin(now * 0.031 + 1) : 0;
    // 丟出去砸到鏡頭的那一下
    const imp = S.impactAt != null ? now - S.impactAt : Infinity;
    const impK = imp < 1400 ? 1 - smooth(imp, 0, 1400) : 0;
    const impFlash = imp < 700 ? Math.max(...[0, 120, 260].map((p0, i) => (imp >= p0 ? Math.exp(-(imp - p0) / 80) * (i ? 0.7 : 1) : 0))) : 0;
    // 閃光節奏：0、110、240ms 各閃一下，之後慢慢暗下去
    const pulse = st ? Math.max(...(BIG ? [0, 90, 200, 330, 520] : [0, 110, 240]).map((p0, i) => (sk >= p0 ? Math.exp(-(sk - p0) / (BIG ? 90 : 70)) * (i % 2 ? 0.75 : 1) : 0))) : 0;
    const strikeK = st ? 1 - smooth(sk, 250, strikeMs) : 0;
    // 握到那一下的電光
    const burst = S.burstAt != null ? 1 - smooth(now - S.burstAt, 0, 700) : 0;
    // 平常握著：每 1.2～3 秒竄一下電
    if (caught && !st && now > (S.nextCrackle ?? 0)) { S.crackleAt = now; S.nextCrackle = now + 1200 + Math.random() * 1800; }
    const crackle = S.crackleAt != null ? Math.max(0, 1 - (now - S.crackleAt) / 380) : 0;
    const spinGlow = (S.spinLvl ?? 0) * 0.5;
    const spinElec = smooth(S.spinLvl ?? 0, 0.2, 0.55) * smooth(S.spinK ?? 0, 0.3, 1); // 0.17.1 甩一下子之後開始帶電
    const glowK = Math.max(strikeK * 0.9, burst * 0.8, crackle * 0.45, chK * 0.85 * chFlick, spinGlow, spinElec * 0.8, impK * 0.6, phase === 'charge' && t < flyMs ? 0.25 : 0) * alpha;

    // ---- 1. 融進畫面：變暗偏藍（雷雨天）＋鎚子當光源 ----
    const dark = Math.max(strikeK * (0.75 + 0.2 * BIG), burst * 0.35, chK * 0.65, impK * 0.7, spinGlow * 0.6, spinElec * 0.5, caught ? 0.12 : smooth(t, 0, flyMs) * 0.12) * (phase === 'charge' ? 1 : alpha);
    ctx.save();
    if (dark > 0.01) { ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = `rgba(70,90,140,${0.6 * dark})`; ctx.fillRect(0, 0, w, h); }
    // 雷雨：畫面越來越黑（接近夜晚的暴風雨），中間留一點點亮讓人看得到自己
    if (storm > 0.01) {
      ctx.globalCompositeOperation = 'multiply';
      const g = ctx.createRadialGradient(w / 2, h * 0.55, h * 0.2, w / 2, h * 0.55, h * 1.1);
      g.addColorStop(0, `rgba(60,70,105,${0.55 * storm})`); g.addColorStop(1, `rgba(15,18,35,${0.85 * storm})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    const lit = Math.max(pulse * (1.2 + 0.4 * BIG), burst * 0.8, crackle * 0.35, chK * 0.7 * chFlick, spinGlow * 0.6, spinElec * 0.6 * (0.7 + 0.3 * Math.sin(now * 0.07))) * alpha;
    if (lit > 0.01) {
      ctx.globalCompositeOperation = 'lighter';
      const L = h * (0.5 + 0.6 * pulse);
      const g = ctx.createRadialGradient(head[0], head[1], headR * 0.3, head[0], head[1], L);
      g.addColorStop(0, `rgba(170,200,255,${0.32 * lit})`);
      g.addColorStop(0.4, `rgba(90,130,255,${0.16 * lit})`);
      g.addColorStop(1, 'rgba(40,60,200,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();

    // ---- 2. 飛行中的風切殘影（光帶）----
    if (phase === 'charge' && t < flyMs && pose.vel) {
      const v = norm(pose.vel), a = smooth(t, 0, 120) * (1 - smooth(t, flyMs * 0.8, flyMs));
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (let i = 0; i < 7; i++) {
        const p = headPts[(i * 3) % headPts.length], len = h * (0.12 + 0.05 * i % 3);
        ctx.strokeStyle = `rgba(190,210,255,${0.16 * a})`; ctx.lineWidth = headR * 0.18;
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] - v[0] * len, p[1] - v[1] * len); ctx.stroke();
      }
      ctx.restore();
    }

    // 甩鎚：鎚頭走過的圈留下光的殘影＋風切
    if (S.spinK > 0.2 && S.held && (S.spinLvl ?? 0) > 0.05) {
      const k = smooth(S.spinK, 0.2, 1) * (0.35 + 0.65 * S.spinLvl) * alpha;
      const tail = 1.2 + 2.6 * S.spinLvl; // 殘影長度（弧度）
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
      const N = 40;
      const pt = (an) => { const sp = spinPose(S.held.pos, an, S.held.s), Cc = qCols(sp.q); return add(sp.pos, mul(Cc[2], (HEAD_C[2] - ZGRIP) * sp.s)); };
      const P = Array.from({ length: N + 1 }, (_, i) => pt(S.spinAng - tail * (i / N)));
      // 由尾巴往頭畫：越靠近鎚頭越亮；每段只跟下一段接，用 butt 端點（圓端點疊起來會變成一顆顆珠子）
      for (let i = N - 1; i >= 0; i--) {
        const f = Math.pow(1 - i / N, 1.5) * k;
        for (const [lw, col, al] of [[headR * 1.3, '110,150,255', 0.07], [headR * 0.55, '180,205,255', 0.14], [headR * 0.14, '235,245,255', 0.35]]) {
          ctx.strokeStyle = `rgba(${col},${al * f})`; ctx.lineWidth = lw;
          ctx.beginPath(); ctx.moveTo(P[i][0], P[i][1]); ctx.lineTo(P[i + 1][0], P[i + 1][1]); ctx.stroke();
        }
      }
      ctx.restore();
    }

    // ---- 3. 鎚子本體（3D）----
    const light = {
      sky: mul(S.sky, 1.5), ground: mul(S.ground, 1.2),
      key: mul([1, 1, 1.05], 1.4 + 2.2 * Math.max(...S.sky)),
      glow: [0.45, 0.65, 1.0, glowK * 0.9 + pulse * 0.6 * alpha],
    };
    const img = renderHammer(w, h, pose, occ, bias, light, alpha);
    if (img) ctx.drawImage(img, 0, 0, w, h);

    // ---- 4. 閃電（全部光）----
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // 鎚頭的電光暈
    if (glowK > 0.02) {
      const g = ctx.createRadialGradient(head[0], head[1], 0, head[0], head[1], headR * 1.8);
      g.addColorStop(0, `rgba(200,220,255,${0.35 * glowK})`);
      g.addColorStop(0.5, `rgba(90,140,255,${0.18 * glowK})`);
      g.addColorStop(1, 'rgba(40,80,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(head[0], head[1], headR * 1.8, 0, TAU); ctx.fill();
    }
    // 鎚頭表面竄的電弧（每 55ms 換形狀）
    const arcK = Math.max(crackle, burst, strikeK * 0.9, chK, spinGlow * 1.4, spinElec, phase === 'charge' && t < flyMs ? 0.35 : 0) * alpha;
    if (arcK > 0.03) {
      const seed = Math.floor(now / 55);
      if (S.arcSeed !== seed) {
        S.arcSeed = seed;
        const n = Math.round(2 + 6 * arcK);
        S.arcs = Array.from({ length: n }, () => {
          const i = Math.floor(Math.random() * headPts.length), a0 = headPts[i];
          const out = norm(sub(a0, head)), reach = headR * (0.4 + Math.random() * (0.6 + 1.6 * Math.max(burst, strikeK)));
          const ang = Math.atan2(out[1], out[0]) + (Math.random() - 0.5) * 1.6;
          const toHead = Math.random() < 0.35; // 有些是在鎚頭兩點之間跳
          const b = toHead ? headPts[Math.floor(Math.random() * headPts.length)] : [a0[0] + Math.cos(ang) * reach, a0[1] + Math.sin(ang) * reach];
          return { pts: boltPath(a0[0], a0[1], b[0], b[1], 0.35, 4), show: Math.random() < 0.8 };
        });
      }
      const lw = Math.max(1, headR * 0.018);
      for (const a of S.arcs) if (a.show) drawBolt(ctx, a.pts, lw, arcK);
    }
    // 集雷：天上一道（大的＋旁邊細的）閃電一直劈在鎚頭上，每 70ms 換形狀
    if (chK > 0.02) {
      const seed = Math.floor(now / 70);
      if (S.chSeed !== seed) {
        S.chSeed = seed;
        const sx = head[0] + (Math.random() - 0.5) * w * 0.12;
        S.chBolt = boltTree(sx, -h * 0.05, head[0], head[1], h, 3);
        S.chSide = boltTree(head[0] + (Math.random() < 0.5 ? -1 : 1) * w * (0.15 + Math.random() * 0.15), -h * 0.05, head[0], head[1], h, 1);
      }
      for (const [tree, k] of [[S.chBolt, 1], [S.chSide, 0.45]]) {
        // 鎚子會動：每一點依高度往現在的鎚頭平移（天上那端不動）
        const span = tree.end[1] - tree.start[1] || 1;
        const map = (p) => { const u = clamp01((p[1] - tree.start[1]) / span); return [p[0] + (head[0] - tree.end[0]) * u, p[1] + (head[1] - tree.end[1]) * u]; };
        for (const br of tree.branches) drawBolt(ctx, br.pts.map(map), h * 0.0035 * br.w, chK * chFlick * k * br.a);
      }
    }
    // 0.17.1 雷雨：滿天往下打雷（每道活 260ms、閃兩下）、雲裡的閃光、打到地上噴火花
    if (storm > 0.03) {
      S.bolts ||= [];
      if (now > (S.nextBolt ?? 0)) {
        S.nextBolt = now + (420 - 300 * storm) * (0.5 + Math.random());
        const x0 = Math.random() * w, x1 = x0 + (Math.random() - 0.5) * w * 0.35;
        const yEnd = Math.random() < 0.7 ? h * 1.02 : h * (0.45 + Math.random() * 0.35); // 有的劈到地上、有的在半空散開
        S.bolts.push({ t0: now, tree: boltTree(x0, -h * 0.05, x1, yEnd, h, 2 + Math.floor(Math.random() * 3)), w: 0.6 + Math.random() * 0.9 * storm, ground: yEnd > h });
        if (S.bolts.length && Math.random() < 0.35 * storm && now - (S.thunderAt ?? -1e9) > 2200) { S.thunderAt = now; assets.sfx?.('soundStrike', 'thunderStrike'); }
      }
      S.bolts = S.bolts.filter((b) => now - b.t0 < 260);
      for (const b of S.bolts) {
        const a = now - b.t0, k = (Math.exp(-a / 50) + 0.7 * (a > 110 ? Math.exp(-(a - 110) / 60) : 0)) * storm;
        for (const br of b.tree.branches) drawBolt(ctx, br.pts, h * 0.0035 * b.w * br.w, Math.min(1, k) * br.a);
        // 雲裡亮一片＋打到地上的地方亮、噴火花
        const g = ctx.createRadialGradient(b.tree.start[0], 0, 0, b.tree.start[0], 0, h * 0.5);
        g.addColorStop(0, `rgba(170,200,255,${0.25 * Math.min(1, k)})`); g.addColorStop(1, 'rgba(80,120,255,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h * 0.5);
        if (b.ground && a < 40 && S.sparks.length < 200) {
          for (let i = 0; i < 8; i++) { const an = -Math.PI * (0.15 + Math.random() * 0.7), sp = h * (0.3 + Math.random() * 0.8); S.sparks ||= []; S.sparks.push({ x: b.tree.end[0], y: h * 0.99, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, born: now, life: 300 + Math.random() * 500 }); }
        }
      }
      // 空中飄的電火花（小點一閃一閃）
      S.motes ||= [];
      while (S.motes.length < 40 * storm) S.motes.push({ x: Math.random() * w, y: Math.random() * h, born: now, life: 200 + Math.random() * 500 });
      S.motes = S.motes.filter((m) => now - m.born < m.life);
      for (const m of S.motes) {
        const k = Math.sin(((now - m.born) / m.life) * Math.PI) * storm;
        ctx.fillStyle = `rgba(190,215,255,${0.7 * k})`; ctx.beginPath(); ctx.arc(m.x, m.y, h * 0.003, 0, TAU); ctx.fill();
        if (Math.random() < 0.05) drawBolt(ctx, boltPath(m.x, m.y, m.x + (Math.random() - 0.5) * h * 0.08, m.y + (Math.random() - 0.5) * h * 0.08, 0.4, 3), h * 0.0015, k);
      }
    } else { S.bolts = []; S.motes = []; }
    // 0.17.1 甩鎚帶電：甩一下子之後，鎚頭走過的圈上一直竄閃電（沿著殘影跳）
    if (spinElec > 0.03 && S.held) {
      const seed = Math.floor(now / 50);
      if (S.spSeed !== seed) {
        S.spSeed = seed;
        const pt = (an) => { const sp = spinPose(S.held.pos, an, S.held.s), Cc = qCols(sp.q); return add(sp.pos, mul(Cc[2], (HEAD_C[2] - ZGRIP) * sp.s)); };
        S.spBolts = Array.from({ length: 4 }, () => {
          const a0 = S.spinAng - Math.random() * 1.5, a1 = a0 - 0.3 - Math.random() * 1.2;
          const p0 = pt(a0), p1 = pt(a1);
          return boltPath(p0[0], p0[1], p1[0], p1[1], 0.35, 5);
        });
        // 從鎚頭往外竄、往手（柄尾）竄
        S.spBolts.push(boltPath(head[0], head[1], S.held.pos[0], S.held.pos[1], 0.25, 5));
      }
      for (const b of S.spBolts) drawBolt(ctx, b, h * 0.003, spinElec * (0.6 + 0.4 * Math.random()));
    }
    // 丟出去砸到鏡頭：衝擊波、螢幕裂痕（光的細線）、往外竄的閃電
    if (impK > 0) {
      const cx = S.impactXY[0], cy = S.impactXY[1];
      if (!S.cracks) S.cracks = makeCracks(cx, cy, h);
      const ring = smooth(imp, 0, 600);
      drawBolt(ctx, circlePts(cx, cy, h * (0.1 + 0.9 * ring)), h * 0.01, (1 - ring) * 0.9);
      drawBolt(ctx, circlePts(cx, cy, h * (0.05 + 0.55 * ring)), h * 0.005, (1 - ring) * 0.6);
      ctx.restore(); ctx.save();
      // 裂痕：白色細線＋淡藍光，慢慢淡掉
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const c of S.cracks) {
        for (const [lw, col, al] of [[h * 0.006, '150,190,255', 0.18], [h * 0.0018, '255,255,255', 0.85]]) {
          ctx.strokeStyle = `rgba(${col},${al * impK})`; ctx.lineWidth = lw * c.w;
          ctx.beginPath(); ctx.moveTo(c.pts[0][0], c.pts[0][1]); for (const q of c.pts) ctx.lineTo(q[0], q[1]); ctx.stroke();
        }
      }
      ctx.globalCompositeOperation = 'lighter';
      // 0.17.1 砸到鏡頭：大量閃電從撞擊點往四面八方劈到畫面邊緣（主幹＋分岔），竄 0.9 秒
      if (imp < 900) {
        const seed = Math.floor(now / 55);
        if (S.impSeed !== seed) {
          S.impSeed = seed;
          S.impBolts = Array.from({ length: 22 }, (_, i) => {
            const a = (i / 22) * TAU + (Math.random() - 0.5) * 0.3, L = h * (0.45 + Math.random() * 0.75);
            return { tree: boltTree(cx, cy, cx + Math.cos(a) * L, cy + Math.sin(a) * L, h, i % 3 === 0 ? 2 : 1), w: i % 3 === 0 ? 1.4 : 0.8 };
          });
        }
        const k = Math.max(impFlash, 1 - smooth(imp, 100, 900));
        for (const b of S.impBolts) for (const br of b.tree.branches) drawBolt(ctx, br.pts, h * 0.0045 * b.w * br.w, k * br.a);
        // 撞擊點的爆光
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, h * 0.6);
        g.addColorStop(0, `rgba(255,255,255,${0.8 * impFlash})`); g.addColorStop(0.3, `rgba(150,190,255,${0.4 * k})`); g.addColorStop(1, 'rgba(60,100,255,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }
    } else S.cracks = null;
    // 雷擊：天上劈到鎚頭、再從鎚頭分岔劈到地上
    if (st) {
      // 大雷擊（集雷後）：三道主幹從天上匯到鎚頭、更粗、更多分岔、往下五道劈滿整個畫面、閃五次
      const marks = BIG ? [90, 200, 330, 520] : [110, 240];
      const gen = marks.filter((m) => sk >= m).length;
      if (st.gen !== gen) {
        st.gen = gen;
        const skies = BIG ? [st.sky[0], head[0] - w * (0.25 + Math.random() * 0.15), head[0] + w * (0.25 + Math.random() * 0.15)] : [st.sky[0]];
        st.mains = skies.map((x, i) => boltTree(x + (Math.random() - 0.5) * w * 0.05, st.sky[1], head[0], head[1], h, BIG ? (i ? 3 : 6) : 4));
        const n = BIG ? 5 + Math.round(4 * (st.power ?? 0)) : 3; // 雷雨越久，往下的分岔越多
        st.ground = Array.from({ length: n }, (_, i) => boltTree(head[0], head[1], head[0] + (i - (n - 1) / 2) * w * (BIG ? 0.2 : 0.15 + Math.random() * 0.15) + (Math.random() - 0.5) * w * 0.08, h * 1.02, h, BIG ? 3 : 2));
      }
      // 主幹跟著鎚頭（鎚子會動）：每一點依高度往現在的鎚頭平移（天上那端不動）
      const fade = Math.max(pulse, strikeK * 0.35);
      const lw = h * (BIG ? 0.0075 : 0.0045);
      st.mains.forEach((tree, i) => {
        const span = tree.end[1] - tree.start[1] || 1;
        const map = (p) => { const u = clamp01((p[1] - tree.start[1]) / span); return [p[0] + (head[0] - tree.end[0]) * u, p[1] + (head[1] - tree.end[1]) * u]; };
        for (const br of tree.branches) drawBolt(ctx, br.pts.map(map), lw * br.w * (i ? 0.6 : 1), fade * br.a * (i ? 0.8 : 1));
      });
      const groundK = Math.max(pulse * 0.85, strikeK * 0.25) * smooth(sk, 20, 60);
      for (const tr of st.ground) for (const br of tr.branches) drawBolt(ctx, br.pts.map((p) => [p[0] + head[0] - tr.start[0], p[1] + head[1] - tr.start[1]]), lw * 0.8 * br.w, groundK * br.a);
      // 大雷擊：整片天空亮一下（雲裡的閃光）
      if (BIG && pulse > 0.05) {
        const g = ctx.createLinearGradient(0, 0, 0, h * 0.6);
        g.addColorStop(0, `rgba(170,200,255,${0.35 * pulse})`); g.addColorStop(1, 'rgba(80,120,255,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h * 0.6);
      }
      // 打到鎚頭的爆光
      const g = ctx.createRadialGradient(head[0], head[1], 0, head[0], head[1], headR * (3.2 + 1.5 * BIG));
      g.addColorStop(0, `rgba(255,255,255,${0.7 * pulse})`);
      g.addColorStop(0.25, `rgba(160,200,255,${0.4 * Math.max(pulse, strikeK * 0.3)})`);
      g.addColorStop(1, 'rgba(60,100,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(head[0], head[1], headR * (3.2 + 1.5 * BIG), 0, TAU); ctx.fill();
    }
    // 火花（握到、雷擊時從鎚頭噴出、往下掉）
    S.sparks ||= [];
    if (impFlash > 0.5 && S.sparks.length < 260) { // 砸到鏡頭：從撞擊點大量噴火花
      for (let i = 0; i < 24; i++) {
        const a = Math.random() * TAU, sp = h * (0.6 + Math.random() * 1.6);
        S.sparks.push({ x: S.impactXY[0], y: S.impactXY[1], vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, born: now, life: 400 + Math.random() * 600 });
      }
    }
    if ((burst > 0.7 || pulse > 0.6 || impFlash > 0.5) && S.sparks.length < 160) {
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * TAU, sp = h * (0.3 + Math.random() * 0.9);
        S.sparks.push({ x: head[0], y: head[1], vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - h * 0.2, born: now, life: 300 + Math.random() * 500 });
      }
    }
    S.sparks = S.sparks.filter((p) => now - p.born < p.life);
    ctx.lineCap = 'round';
    for (const p of S.sparks) {
      p.vy += h * 2.2 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      const k = 1 - (now - p.born) / p.life;
      ctx.strokeStyle = `rgba(200,225,255,${0.8 * k})`; ctx.lineWidth = Math.max(1, h * 0.0025);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025); ctx.stroke();
    }
    ctx.restore();

    // ---- 5. 閃白＋震動 ----
    const flash = Math.max(pulse * (0.45 + 0.2 * BIG), impFlash * 0.8, burst > 0.85 ? (burst - 0.85) * 2 : 0) * alpha;
    if (flash > 0.01) { ctx.fillStyle = `rgba(215,228,255,${flash})`; ctx.fillRect(0, 0, w, h); }
    if (S.shakeAt != null) {
      const k = 1 - clamp01((now - S.shakeAt) / (S.shakeAmp > 0.07 ? 900 : S.shakeAmp > 0.04 ? 700 : S.shakeAmp > 0.02 ? 450 : 250));
      if (k > 0) shake(ctx, w, h, S, h * S.shakeAmp * k * k);
    }
  },
};

// 使用掌根與四個指根的共同位移，避免單一指節的深度雜訊放大成旋轉。
const ANCHORS = [0, 5, 9, 13, 17];
function center(pts) {
  return [0, 1].map((axis) => ANCHORS.reduce((sum, i) => sum + pts[3 * i + axis], 0) / ANCHORS.length);
}

export function track(S, pts, now, sampleAt = now) {
  const tr = S.tr;
  if (tr && sampleAt <= tr.sampleAt) return; // 隔次推論可能沿用同一份手部資料
  if (pts.length !== 63 || !pts.every(Number.isFinite)) return;
  const c = center(pts);
  if (!tr || sampleAt - tr.sampleAt > 180) {
    S.tr = { tgt: Float32Array.from(pts), c, vel: [0, 0], seen: now, sampleAt, spd: 0 };
    return;
  }
  const gap = Math.max(0.01, (sampleAt - tr.sampleAt) / 1000);
  const velocity = c.map((x, i) => (x - tr.c[i]) / gap);
  const speed = Math.hypot(...velocity);
  // 單幀突然跳到遠處時，等下一次觀測確認。連續移動則照常跟隨。
  if (speed > 4 && speed * gap > 0.16 && !tr.pending) {
    tr.pending = true;
    return;
  }
  tr.pending = false;
  const blend = 1 - Math.exp(-gap / 0.035);
  tr.vel = velocity.map((v, i) => tr.vel[i] + (v - tr.vel[i]) * blend);
  // 同方向連續移動才增加跟手速度，方向反覆的小抖動互相抵消。
  tr.spd = Math.min(speed, Math.hypot(...tr.vel));
  const motion = smooth(tr.spd, 0.085, 0.5);
  for (let i = 0; i < 63; i++) {
    const depth = i % 3 === 2;
    const tau = depth ? 0.085 - 0.05 * motion : 0.066 - 0.060 * motion;
    tr.tgt[i] += (pts[i] - tr.tgt[i]) * (1 - Math.exp(-gap / tau));
  }
  tr.c = c;
  tr.seen = now;
  tr.sampleAt = sampleAt;
}

export function handPose(S, w, h, now, dt, o) {
  const tr = S.tr, age = now - tr.seen;
  if (age > 100 && S.handCache) return S.handCache;
  const pts = Array.from({ length: 21 }, (_, i) => [tr.tgt[3*i] * w, tr.tgt[3*i+1] * h, tr.tgt[3*i+2] * w]);
  const palm = Math.hypot(...sub(pts[9], pts[0]));
  const span = sub(pts[5], pts[17]);
  const U = norm(span);
  const forward = sub(pts[9], pts[0]);
  const axis = sub(forward, mul(U, dot(forward, U)));
  if (palm < 3 || Math.hypot(...span) < palm * 0.18 || Math.hypot(...axis) < palm * 0.2) return S.handCache ?? null;
  const F = norm(axis), N = cross(U, F);
  // 只平移整隻手；限制超前量，急停時立刻撤掉預測。
  const ahead = Math.min(65, Math.max(0, (o.leadMs ?? 32) + age)) / 1000 * smooth(tr.spd, 0.12, 0.4);
  const shift = [tr.vel[0] * w * ahead, tr.vel[1] * h * ahead, 0];
  const offset = mul(shift, Math.min(1, palm * 0.36 / (Math.hypot(...shift) || 1)));
  for (let i = 0; i < pts.length; i++) pts[i] = add(pts[i], offset);
  // 握拳：至少三隻手指的指尖比第二指節離手腕近（有遲滯，不會一直切換）
  const d2 = (a, b) => Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]);
  const curled = [[8, 6], [12, 10], [16, 14], [20, 18]].filter(([t, p]) => d2(t, 0) < d2(p, 0) * (S.fist ? 1.12 : 1.0)).length;
  S.fist = curled >= 3;
  const mcp = [5, 9, 13, 17].reduce((a, i) => add(a, mul(pts[i], 0.25)), [0, 0, 0]);
  const pip = [6, 10, 14, 18].reduce((a, i) => add(a, mul(pts[i], 0.25)), [0, 0, 0]);
  const open = lerp3(mcp, pts[0], 0.3), closed = lerp3(mcp, pip, 0.5);
  const target = Number(S.fist);
  S.curl = (S.curl ?? target) + (target - (S.curl ?? target)) * (1 - Math.exp(-dt / 0.085));
  const gripT = lerp3(open, closed, S.curl);
  const qT = qFromCols(F, N, U);
  // 握點、旋轉、縮放分開處理；快速移動不應放大掌寬與深度的抖動。
  const motion = smooth(tr.spd, 0.085, 0.45);
  const k = 1 - Math.exp(-dt / (0.055 - 0.046 * motion));
  if (!S.grip || Math.hypot(...sub(gripT, S.grip)) > palm * 0.009) {
    S.grip = S.grip ? lerp3(S.grip, gripT, k) : gripT;
  }
  if (!S.q) S.q = qT;
  else {
    const cosine = Math.abs(qT.reduce((sum, x, i) => sum + x * S.q[i], 0));
    const angle = 2 * Math.acos(Math.min(1, cosine));
    if (angle > 0.018) {
      const tau = 0.105 - 0.078 * smooth(angle, 0.04, 0.45);
      S.q = qSlerp(S.q, qT, Math.min(1 - Math.exp(-dt / tau), 9 * dt / angle));
    }
  }
  if (!S.palm) S.palm = palm;
  const change = palm / S.palm - 1;
  if (Math.abs(change) > 0.015) {
    S.palm += S.palm * Math.max(-0.25, Math.min(0.25, change)) * (1 - Math.exp(-dt / 0.1));
  }
  const occ = [];
  for (const [a, b] of BONES) {
    const r = S.palm * (a === 0 || b - a === 4 ? 0.2 : a <= 4 && b <= 4 ? 0.13 : 0.11);
    occ.push(...pts[a], r, ...pts[b], r);
  }
  S.handCache = { grip: S.grip, q: S.q, s: Math.min(S.palm * (o.size ?? 3.8), h * (o.maxLen ?? 0.85)) / LEN, fist: S.fist, occ, palm: S.palm };
  return S.handCache;
}

// 甩鎚：柄尾在手上，鎚子在傾斜的水平面上繞圈（遠的那半圈在上面，看起來是一個橢圓）
function spinPose(hand, ang, s) {
  const Z = norm([Math.cos(ang), -0.32 * Math.sin(ang), Math.sin(ang)]);
  let X = sub([0, -1, 0], mul(Z, -Z[1])); X = norm(X);
  const Y = cross(Z, X);
  return { pos: add(hand, mul(Z, (ZGRIP - ZMIN + 0.4) * s)), q: qFromCols(X, Y, Z), s };
}
// 丟出去：0～out 飛向鏡頭（越來越大、翻轉，最後鎚面正對鏡頭）→ 砸到 → 彈開 → 飛回手上（回傳 null＝回到手上了）
const FACE_Q = qFromCols([0, 0, -1], [0, 1, 0], [1, 0, 0]); // 鎚頭的打擊面朝鏡頭、握柄往右
function throwPose(S, T, now, w, h, hand, assets) {
  const total = 1500, out = 380, back = 620; // 時間（毫秒）
  const k = now - T.t0;
  if (k >= total) return null;
  const s1 = (h * 0.62) / 2.7; // 砸到時鎚面大約 0.6 個畫面高
  const hit = { pos: sub([w * 0.5, h * 0.48, -h * 2], mul([1, 0, 0], (HEAD_C[2] - ZGRIP) * s1)), q: FACE_Q, s: s1 };
  if (k < out) {
    const e = Math.pow(k / out, 1.7);
    const tumble = qAxis([0, 0, 1], (1 - smooth(k / out, 0.4, 1)) * TAU * 1.5 * T.power);
    return { pos: lerp3(T.from.pos, hit.pos, e), q: qMul(qSlerp(T.from.q, hit.q, smooth(k / out, 0, 1)), tumble), s: T.from.s + (s1 - T.from.s) * e };
  }
  if (!T.hit) {
    T.hit = true;
    S.impactAt = now; S.impactXY = [w * 0.5, h * 0.48]; S.cracks = null;
    S.shakeAt = now; S.shakeAmp = 0.09; // 0.17.1 使用者：碰撞感要更大
    assets.sfx?.('soundThrow', 'thunderStrike');
  }
  if (k < back) { // 彈開：往後退、變小一點
    const e = smooth(k, out, back);
    return { pos: add(hit.pos, [0, -h * 0.05 * e, h * 0.5 * e]), q: qSlerp(hit.q, qMul(hit.q, qAxis([0, 1, 0], 0.6)), e), s: s1 * (1 - 0.35 * e) };
  }
  const st = { pos: add(hit.pos, [0, -h * 0.05, h * 0.5]), q: qMul(hit.q, qAxis([0, 1, 0], 0.6)), s: s1 * 0.65 };
  const e = smooth(k, back, total);
  // 飛回來：走一條往上拱的弧線，一邊翻轉，最後轉成握的角度
  const pos = lerp3(st.pos, hand.pos, e);
  pos[1] -= Math.sin(e * Math.PI) * h * 0.15;
  const spin = qAxis([0, 0, 1], (1 - e) * TAU);
  return { pos, q: qSlerp(qMul(st.q, spin), hand.q, smooth(e, 0.5, 1)), s: st.s + (hand.s - st.s) * e };
}
// 螢幕裂痕：從撞擊點往外放射的折線＋兩圈斷斷續續的環
function makeCracks(cx, cy, h) {
  const out = [];
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (Math.random() - 0.5) * 0.4, L = h * (0.25 + Math.random() * 0.45);
    out.push({ pts: boltPath(cx, cy, cx + Math.cos(a) * L, cy + Math.sin(a) * L, 0.12, 4), w: 1.2 });
  }
  for (const R of [h * 0.09, h * 0.2]) {
    for (let i = 0; i < 9; i++) {
      if (Math.random() < 0.3) continue;
      const a0 = (i / 9) * TAU, a1 = a0 + TAU / 9 * (0.6 + Math.random() * 0.35);
      const pts = []; for (let j = 0; j <= 4; j++) { const a = a0 + (a1 - a0) * j / 4, r = R * (0.9 + Math.random() * 0.2); pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
      out.push({ pts, w: 0.8 });
    }
  }
  return out;
}
function circlePts(cx, cy, r) { const p = []; for (let i = 0; i <= 48; i++) { const a = (i / 48) * TAU; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return p; }

// ---- 閃電形狀 ----
// 中點位移：每一層把每段從中間往旁邊推一點，越細的層推越少
function boltPath(x0, y0, x1, y1, rough, depth) {
  let pts = [[x0, y0], [x1, y1]];
  let disp = Math.hypot(x1 - x0, y1 - y0) * rough;
  for (let d = 0; d < depth; d++) {
    const np = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      const off = (Math.random() * 2 - 1) * disp;
      np.push([(a[0] + b[0]) / 2 - (dy / l) * off, (a[1] + b[1]) / 2 + (dx / l) * off], b);
    }
    pts = np; disp *= 0.55;
  }
  return pts;
}
// 主幹＋分岔（分岔再分岔一次），分岔比較細、比較淡
function boltTree(x0, y0, x1, y1, h, nBranch) {
  const main = boltPath(x0, y0, x1, y1, 0.18, 7);
  const branches = [{ pts: main, w: 1, a: 1 }];
  const grow = (from, n, w, a, lvl) => {
    for (let i = 0; i < n; i++) {
      const j = 2 + Math.floor(Math.random() * (from.length * 0.75));
      const p = from[j], q = from[Math.min(from.length - 1, j + 1)];
      const ang = Math.atan2(q[1] - p[1], q[0] - p[0]) + (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.6);
      const L = h * (0.08 + Math.random() * 0.2) * (lvl ? 0.5 : 1);
      const pts = boltPath(p[0], p[1], p[0] + Math.cos(ang) * L, p[1] + Math.sin(ang) * L, 0.3, 5);
      branches.push({ pts, w, a });
      if (!lvl) grow(pts, 1 + Math.floor(Math.random() * 2), w * 0.5, a * 0.6, 1);
    }
  };
  grow(main, nBranch, 0.5, 0.65, 0);
  return { branches, start: [x0, y0], end: [x1, y1] };
}
// 發光的線：同一條路徑畫四次（很粗很淡的藍 → 粗藍 → 亮藍白 → 細白芯）
function drawBolt(ctx, pts, width, a) {
  if (a <= 0.01 || pts.length < 2) return;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const pass = (lw, c, al) => {
    ctx.strokeStyle = `rgba(${c},${al})`; ctx.lineWidth = lw;
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  };
  pass(width * 9, '60,100,255', 0.06 * a);
  pass(width * 3.5, '90,140,255', 0.22 * a);
  pass(width * 1.6, '170,205,255', 0.5 * a);
  pass(width * 0.6, '245,250,255', 0.95 * a);
}

function shake(ctx, w, h, S, amp) {
  if (amp < 0.5) return;
  if (!S.buf || S.buf.width !== w || S.buf.height !== h) { S.buf = new OffscreenCanvas(w, h); S.bctx = S.buf.getContext('2d'); }
  S.bctx.globalCompositeOperation = 'copy';
  S.bctx.drawImage(ctx.canvas, 0, 0);
  const dx = (Math.random() * 2 - 1) * amp, dy = (Math.random() * 2 - 1) * amp;
  const z = 1 + (2 * amp) / Math.min(w, h);
  ctx.drawImage(S.buf, dx - (w * (z - 1)) / 2, dy - (h * (z - 1)) / 2, w * z, h * z);
}

