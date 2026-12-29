// המודלים: כל מתקן נבנה כאן מצורות פשוטות, ומאוחד לגוף אחד כדי שירוץ חלק בטלפון
import * as THREE from "three";
import { ITEMS } from "./data.js?v=2";

export const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
export const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const cache = {}, tmpC = new THREE.Color(), PI = Math.PI, TAU = PI * 2;
const SHIRTS = ["#e2574c", "#f2b134", "#4f9ed9", "#6bb36b", "#a86cc1", "#f08a5d", "#ffffff"], SKIN = ["#f0c6a0", "#c98a5e", "#8a5a3c"];

/* ---------- עט: מצייר צורות לתוך גוף אחד. צבע שמתחיל ב-! זוהר בלילה ---------- */
class Pen {
  constructor() { this.out = { solid: [[], [], []], glow: [[], [], []], rider: [[], [], []] }; this.m = new THREE.Matrix4(); this.layer = null; }
  add(geo, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const mt = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)).premultiply(this.m);
    const q = (geo.index ? geo.toNonIndexed() : geo).applyMatrix4(mt), glow = c[0] === "!";
    const [p, n, k] = this.out[this.layer || (glow ? "glow" : "solid")];
    tmpC.set(glow ? c.slice(1) : c);
    const a = q.attributes.position.array, b = q.attributes.normal.array;
    for (let i = 0; i < a.length; i++) { p.push(a[i]); n.push(b[i]); }
    for (let i = 0; i < a.length; i += 3) k.push(tmpC.r, tmpC.g, tmpC.b);
    return this;
  }
  box(w, h, d, c, x, y, z, rx, ry, rz) { return this.add(new THREE.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz); }
  cyl(a, b, h, c, x, y, z, rx, ry, rz, s = 12) { return this.add(new THREE.CylinderGeometry(a, b, h, s), c, x, y, z, rx, ry, rz); }
  cone(r, h, c, x, y, z, s = 12, ry = 0) { return this.add(new THREE.ConeGeometry(r, h, s), c, x, y, z, 0, ry, 0); }
  ball(r, c, x, y, z, sx = 1, sy = 1, sz = 1, s = 10) { return this.add(new THREE.SphereGeometry(r, s, Math.max(5, s - 3)), c, x, y, z, 0, 0, 0, sx, sy, sz); }
  tor(R, r, c, x, y, z, rx, ry, rz, s = 28) { return this.add(new THREE.TorusGeometry(R, r, 5, s), c, x, y, z, rx, ry, rz); }
  dome(R, c, x, y, z, s = 16) { return this.add(new THREE.SphereGeometry(R, s, 7, 0, TAU, 0, PI / 2), c, x, y, z); }
  // קו בין שתי נקודות
  bar(a, b, r, c, s = 5) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); if (L < .01) return this;
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(L)));
    return this.add(new THREE.CylinderGeometry(r, r, L, s), c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, e.x, e.y, e.z);
  }
  at(x, y, z, ry, fn, rz = 0) { const old = this.m; this.m = old.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, ry, rz)).setPosition(x, y, z)); fn(this); this.m = old; return this; }
  ring(n, R, y, fn) { for (let i = 0; i < n; i++) { const a = i / n * TAU; this.at(Math.sin(a) * R, y, Math.cos(a) * R, a, () => fn(this, i)); } return this; }
  rider(x, y, z, i = 0) { // נראה רק כשהמתקן עובד
    this.layer = "rider"; this.box(.3, .4, .24, SHIRTS[i * 5 % 7], x, y + .2, z); this.ball(.16, SKIN[i % 3], x, y + .54, z, 1, 1, 1, 7); this.layer = null; return this;
  }
  // צינור לאורך מסילה
  tube(P, r, c, side = 0, drop = 0) {
    const glow = c[0] === "!", [p, n, k] = this.out[glow ? "glow" : "solid"]; tmpC.set(glow ? c.slice(1) : c);
    const rings = P.map(q => { const o = q.p.clone().addScaledVector(q.n, side).addScaledVector(q.u, -drop); return [[r, 0], [0, r], [-r, 0], [0, -r]].map(([a, b]) => { const d = q.n.clone().multiplyScalar(a).addScaledVector(q.u, b); return { v: o.clone().add(d).applyMatrix4(this.m), d: d.normalize() }; }); });
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < 4; j++) {
      const A = rings[i][j], B = rings[i][(j + 1) % 4], C = rings[i + 1][j], E = rings[i + 1][(j + 1) % 4];
      for (const w of [A, B, C, B, E, C]) { p.push(w.v.x, w.v.y, w.v.z); n.push(w.d.x, w.d.y, w.d.z); k.push(tmpC.r, tmpC.g, tmpC.b); }
    }
  }
  done() {
    const r = {};
    for (const k in this.out) { const [p, n, c] = this.out[k]; if (!p.length) continue; const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3)); g.computeBoundingSphere(); r[k] = g; }
    return r;
  }
}
export function bakeGeo(key, draw) { if (!cache[key]) { const g = new Pen(); draw(g); cache[key] = g.done(); } return cache[key]; }

class Model {
  constructor(type) { this.type = type; this.root = new THREE.Group(); this.riders = []; this.n = 0; this.tick = null; this.W = ITEMS[type].w * 2; this.D = ITEMS[type].d * 2; }
  part(parent, x, y, z, draw, key) {
    const o = new THREE.Group(); o.position.set(x, y, z); (parent || this.root).add(o);
    if (draw) {
      const g = bakeGeo(this.type + ":" + (key || this.n++), draw);
      for (const k in g) { const m = new THREE.Mesh(g[k], k === "glow" ? glowMat : solidMat); m.castShadow = k !== "glow"; m.receiveShadow = k === "solid"; o.add(m); if (k === "rider") { m.visible = false; this.riders.push(m); } }
    }
    return o;
  }
  // בסיס עם גדר. השוליים נשארים פנויים לתור
  base(g, c = "#d9cbb0", fence = "#ffffff") {
    const w = this.W - 1.5, d = this.D - 1.5;
    g.box(this.W - .1, .06, this.D - .1, "#cfc3ab", 0, .03, 0); g.box(w, .24, d, c, 0, .14, 0);
    for (const s of [-1, 1]) { g.box(w, .07, .07, fence, 0, .75, s * d / 2); g.box(.07, .07, d, fence, s * w / 2, .75, 0); }
    for (let x = -w / 2; x <= w / 2 + .01; x += w / Math.round(w / 1.1)) for (const s of [-1, 1]) g.box(.08, .6, .08, fence, x, .48, s * d / 2);
    for (let z = -d / 2; z <= d / 2 + .01; z += d / Math.round(d / 1.1)) for (const s of [-1, 1]) g.box(.08, .6, .08, fence, s * w / 2, .48, z);
  }
}
const ramp = p => Math.min(1, p * 5, (1 - p) * 5), smooth = x => x * x * (3 - 2 * x);

/* ---------- מסילות ---------- */
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function heights(keys, u) { for (let i = 1; i < keys.length; i++) if (u <= keys[i][0]) { const [a, h] = keys[i - 1], [b, k] = keys[i]; return h + (k - h) * smooth((u - a) / (b - a || 1)); } return keys.at(-1)[1]; }
// מסלול סגור: keys גבהים, loops מיקומי לולאות, inset צמצום בסיבוב השני
function circuit(W, D, keys, { laps = 1, inset = 0, loops = [], R = 1.7, wig = 0, margin = 1.6, bank = 1 } = {}) {
  const N = 220 * laps, raw = [], sg = v => Math.sign(v) * Math.abs(v) ** .62;
  const flat = u => {
    const a = u * laps * TAU, k = laps > 1 ? inset * smooth(Math.min(1, Math.max(0, Math.min((u - .42) / .16, (1 - u) / .12)))) : 0, w = 1 + wig * Math.sin(a * 6);
    return V(sg(Math.sin(a)) * (W / 2 - margin - k) * w, heights(keys, u), sg(Math.cos(a)) * (D / 2 - margin - k) * w);
  };
  let li = 0;
  for (let i = 0; i < N; i++) {
    const u = i / N, p = flat(u), q = flat((u + 1 / N) % 1), t = q.clone().sub(p).setY(0).normalize(), nn = V(-t.z, 0, t.x), r = flat((u + 8 / N) % 1).sub(q).setY(0).normalize();
    const turn = Math.max(-1, Math.min(1, t.clone().cross(r).y * 1.6)) * bank;
    // היסט קטן שמפריד בין הכניסה ללולאה ליציאה ממנה
    let off = 0; loops.forEach(L => { const d = u - L; off += Math.abs(d) < .05 ? .55 * (d < 0 ? -1 : 1) * (1 - Math.abs(d) / .05) : 0; });
    p.addScaledVector(nn, off); raw.push({ p, u: V(0, 1, 0).addScaledVector(nn, -turn * .7).normalize() });
    if (li < loops.length && u + 1 / N > loops[li]) { li++; for (let k = 1; k < 40; k++) { const a = k / 40 * TAU, o = p.clone().addScaledVector(t, Math.sin(a) * R).addScaledVector(nn, 1.1 * k / 40); o.y += R * 1.15 * (1 - Math.cos(a)); raw.push({ p: o, u: V(0, Math.cos(a), 0).addScaledVector(t, -Math.sin(a)), loop: true }); } }
  }
  return finish(raw);
}
function finish(raw) {
  const n = raw.length, len = [0];
  for (let i = 1; i <= n; i++) len.push(len[i - 1] + raw[i % n].p.distanceTo(raw[i - 1].p));
  const L = len[n], M = Math.max(60, Math.round(L / .3)), P = []; let j = 0;
  for (let i = 0; i < M; i++) { const s = i / M * L; while (len[j + 1] < s) j++; const f = (s - len[j]) / (len[j + 1] - len[j] || 1), a = raw[j], b = raw[(j + 1) % n]; P.push({ p: a.p.clone().lerp(b.p, f), u: a.u.clone().lerp(b.u, f).normalize(), loop: a.loop }); }
  P.forEach((q, i) => { q.t = P[(i + 1) % M].p.clone().sub(P[(i + M - 1) % M].p).normalize(); q.n = q.t.clone().cross(q.u).normalize(); q.u = q.n.clone().cross(q.t).normalize(); });
  P.L = L; return P;
}
export { finish as finishTrack };
const mx = new THREE.Matrix4(), bz = new THREE.Vector3();
export function putOnTrack(o, P, s, drop = 0) { // s במרחק. קדימה = +z של הקרון
  const f = ((s / P.L) % 1 + 1) % 1 * P.length, i = Math.floor(f) % P.length, a = P[i], b = P[(i + 1) % P.length], k = f - Math.floor(f);
  o.position.copy(a.p).lerp(b.p, k); bz.copy(a.t).lerp(b.t, k).normalize();
  mx.makeBasis(a.n.clone().negate(), a.u, bz); o.quaternion.setFromRotationMatrix(mx); if (drop) o.position.addScaledVector(a.u, -drop);
}
// לוח זמנים: עלייה איטית, ואחריה מהירות לפי הגובה. launch מתחיל מהר
function timing(P, launch) {
  let top = 0; P.forEach((q, i) => { if (q.p.y > P[top].p.y + .01) top = i; });
  const H = P[top].p.y, T = [0], ds = P.L / P.length;
  for (let i = 0; i < P.length; i++) { let v = !launch && i < top ? 3.2 : Math.sqrt(16 * Math.max(0, H - P[i].p.y) + 14); if (launch && i < 12) v = 3 + i; if (i > P.length - 26) v = Math.min(v, 3 + (P.length - i) * .35); T.push(T[i] + ds / v); }
  return p => { const t = p * T.at(-1); let a = 0, b = T.length - 1; while (b - a > 1) { const m = a + b >> 1; T[m] > t ? b = m : a = m; } return (a + (t - T[a]) / (T[b] - T[a] || 1)) * ds; };
}
function coaster(m, o) {
  const id = o.id || "", key = m.type + id + "#P", P = cache[key] ??= circuit(m.W, m.D, o.keys, o), time = cache[key + "t"] ??= timing(P, o.launch);
  m.part(null, 0, 0, 0, g => {
    if (!o.id) m.base(g, o.ground || "#a9c97b");
    const loop = [...P, P[0]], inv = o.inv, post = o.post || "#ffffff";
    if (o.trough) { g.tube(loop, .5, o.trough, 0, .38); g.tube(loop, .13, o.rail, .52, -.05); g.tube(loop, .13, o.rail, -.52, -.05); }
    g.tube(loop, .07, o.rail, .3); g.tube(loop, .07, o.rail, -.3); if (!o.wood) g.tube(loop, .12, o.spine || o.rail, 0, inv ? -.28 : .28);
    for (let i = 0; i < P.length; i += 3) { const q = P[i], a = q.p.clone().addScaledVector(q.n, .34), b = q.p.clone().addScaledVector(q.n, -.34); g.bar(a.toArray(), b.toArray(), .045, o.wood ? "#8a5c36" : o.spine || o.rail, 4); }
    const step = o.wood ? 5 : 11;
    for (let i = 4; i < P.length; i += step) {
      const q = P[i]; if (q.p.y < .9 || q.u.y < .45) continue; const y = q.p.y - .3;
      if (o.wood) {
        const A = q.p.clone().addScaledVector(q.n, .42), B = q.p.clone().addScaledVector(q.n, -.42);
        g.bar([A.x, .1, A.z], [A.x, y, A.z], .06, "#b98a57", 4); g.bar([B.x, .1, B.z], [B.x, y, B.z], .06, "#b98a57", 4);
        for (let h = 1.1; h < y; h += 1.3) { g.bar([A.x, h, A.z], [B.x, h, B.z], .045, "#c99a66", 4); const z = P[(i + step) % P.length]; if (z.p.y > h + .3) g.bar([A.x, h, A.z], [z.p.x + z.n.x * .42, Math.min(h + 1, z.p.y - .3), z.p.z + z.n.z * .42], .035, "#c99a66", 4); }
      } else if (inv) { const s = q.p.clone().addScaledVector(q.n, 1.05); g.bar([s.x, .1, s.z], [s.x, q.p.y + .7, s.z], .1, post, 6); g.bar([s.x, q.p.y + .7, s.z], [q.p.x, q.p.y + .3, q.p.z], .08, post); }
      else g.bar([q.p.x, .1, q.p.z], [q.p.x, y, q.p.z], .1, post, 6);
    }
    // תחנה
    const z0 = P[0].p.z; g.box(4.2, .5, .8, "#c9b38a", 0, .45, z0 - 1); g.box(4.6, .16, 2.6, o.roof || o.rail, 0, 3, z0 - .3); for (const x of [-2, 2]) g.box(.14, 2.6, .14, "#fff", x, 1.6, z0 - 1.2);
    if (!inv) for (let i = 0; i < 6; i++) g.ball(.09, i % 2 ? "!#ffe08a" : "!#ff9d7a", -2 + i * .8, 3.0, z0 + 1.02, 1, 1, 1, 5);
    o.extra?.(g, P);
  });
  const cars = []; for (let i = 0; i < o.cars; i++) cars.push(m.part(null, 0, 0, 0, i || !o.head ? g => o.car(g, 1) : g => o.head(g), (i || !o.head ? "car" : "head") + id));
  m.tick = (t, p) => { const s = time(p); cars.forEach((c, i) => { putOnTrack(c, P, s - i * o.gap + .01, inv0(o)); if (o.spinCar) c.children.forEach(k => k.rotation.y = t * 2.2 * (i % 2 ? 1 : -1) + i); }); };
  m.tick(0, 0);
}
const inv0 = o => o.inv ? 1.15 : 0;
const cart = (c, c2 = "#2f3548", n = 2) => g => { g.box(.86, .3, 1.15, c, 0, .28, 0); g.box(.86, .42, .16, c, 0, .5, -.5); g.box(.7, .2, .14, c2, 0, .5, .5); for (const s of [-1, 1]) g.box(.1, .16, 1, c2, s * .4, .1, 0); for (let i = 0; i < n; i++) g.rider(n > 1 ? (i - .5) * .4 : 0, .35, -.1, i + 1); };
const nose = (c, c2) => g => { cart(c, c2)(g); g.ball(.42, c, 0, .32, .62, 1, .75, 1.1); g.ball(.09, "!#fff3b0", -.2, .4, 1, 1, 1, 1, 6); g.ball(.09, "!#fff3b0", .2, .4, 1, 1, 1, 1, 6); };

/* ---------- חלקים חוזרים ---------- */
const bulbs = (g, n, R, y, c = ["!#ffe08a", "!#ff8fa3"]) => g.ring(n, R, y, (g, i) => g.ball(.08, c[i % c.length], 0, 0, 0, 1, 1, 1, 5));
const canopy = (g, R, y, h, a, b, n = 12) => { for (let i = 0; i < n; i++) g.add(new THREE.ConeGeometry(R, h, 1 * 3, 1, true, i / n * TAU, TAU / n), i % 2 ? a : b, 0, y + h / 2, 0); g.cyl(R, R, .24, a, 0, y, 0, 0, 0, 0, 24); g.ball(.2, "!#ffd45e", 0, y + h + .1, 0); };
const pony = (g, c, i) => { g.box(.24, .34, .7, c, 0, .75, 0); g.box(.2, .42, .2, c, 0, 1.08, .32); g.box(.16, .18, .34, c, 0, 1.24, .46); g.box(.08, .4, .24, "#e0a63a", 0, 1.12, .2); g.box(.28, .1, .28, "#c0392b", 0, .95, -.05); for (const x of [-.08, .08]) for (const z of [-.26, .26]) g.box(.08, .36, .08, c, x, .42, z); g.cyl(.03, .03, 2.1, "#f1cf6b", 0, 1.3, 0, 0, 0, 0, 5); g.rider(0, .95, -.05, i); };
function hall(m, g, wall, roof, h = 2.6) { m.base(g); const w = m.W - 2.4, d = m.D - 2.4; g.box(w, h, d, wall, 0, h / 2 + .2, 0); g.box(w + .3, .3, d + .3, roof, 0, h + .3, 0); g.box(1, 1.6, .1, "#33283f", 0, 1, d / 2 + .02); return { w, d, h }; }
const tree = (g, x, z, s = 1, c = "#5fa552") => { g.cyl(.1 * s, .14 * s, .8 * s, "#7a5636", x, .4 * s, z, 0, 0, 0, 6); g.ball(.6 * s, c, x, 1.25 * s, z, 1, 1, 1, 7); g.ball(.4 * s, "#76bb60", x + .25 * s, 1.6 * s, z + .1, 1, 1, 1, 6); };
const water = (g, w, d, y = .3, c = "#4fb3d9") => { g.box(w + .3, .2, d + .3, "#d8c7a0", 0, y - .06, 0); g.box(w, .2, d, c, 0, y, 0); };

function ferris(m, R, n, cabin, col, col2) {
  const H = R + 1.4;
  m.part(null, 0, 0, 0, g => { m.base(g); for (const z of [-.75, .75]) for (const s of [-1, 1]) g.bar([s * R * .42, .2, z], [0, H, z], .13, "#f4f1ea", 6); g.cyl(.28, .28, 1.9, col, 0, H, 0, PI / 2); });
  const w = m.part(null, 0, H, 0, g => {
    for (const z of [-.5, .5]) { g.tor(R, .07, col, 0, 0, z, 0, 0, 0, 40); g.tor(R * .55, .05, col2, 0, 0, z, 0, 0, 0, 30); for (let i = 0; i < n; i++) { const a = i / n * TAU; g.bar([0, 0, z], [Math.cos(a) * R, Math.sin(a) * R, z], .04, i % 2 ? col : col2, 4); } }
    for (let i = 0; i < n * 3; i++) { const a = i / n / 3 * TAU; g.ball(.09, ["!#ffe08a", "!#ff8fa3", "!#8fe0ff"][i % 3], Math.cos(a) * R, Math.sin(a) * R, .6, 1, 1, 1, 5); }
  });
  const C = []; for (let i = 0; i < n; i++) { const a = i / n * TAU; C.push(m.part(w, Math.cos(a) * R, Math.sin(a) * R, 0, cabin(i), "cab" + i % 4)); }
  m.tick = t => { w.rotation.z = t * 2.4 / R; C.forEach(c => c.rotation.z = -w.rotation.z); };
}
function swinger(m, H, R, n, c1, c2, lift) {
  m.part(null, 0, 0, 0, g => { m.base(g); g.cyl(.4, .55, H, c1, 0, H / 2, 0); for (let i = 1; i < H; i += 1.6) g.cyl(.52, .52, .2, c2, 0, i, 0); });
  const top = m.part(null, 0, H, 0, g => { canopy(g, R * .72, 0, 1, c1, c2); bulbs(g, 16, R * .73, -.05); }), S = [];
  for (let i = 0; i < n; i++) { const a = i / n * TAU, h = m.part(top, Math.sin(a) * R * .62, -.1, Math.cos(a) * R * .62, null); h.rotation.y = a; S.push(m.part(h, 0, 0, 0, g => { const L = 2.3; g.bar([-.18, 0, 0], [-.18, -L, 0], .018, "#ddd", 3); g.bar([.18, 0, 0], [.18, -L, 0], .018, "#ddd", 3); g.box(.42, .07, .34, c2, 0, -L, 0); g.box(.42, .4, .06, c2, 0, -L + .2, -.17); g.rider(0, -L, 0, i); }, "s" + i % 6)); }
  m.tick = (t, p) => { const k = p ? smooth(ramp(p)) : 0; top.rotation.y = t * 1.5; if (lift) top.position.y = 2.9 + (H - 2.9) * k; S.forEach(s => s.rotation.x = -k * .75); };
}

/* ---------- המתקנים ---------- */
const M = {
  beetle(m) { coaster(m, { keys: [[0, .8], [.12, .8], [.34, 2.4], [.5, 1], [.65, 1.7], [.8, .9], [.92, .8], [1, .8]], rail: "#d8453c", spine: "#8c2f2a", cars: 4, gap: 1.15, head: g => { cart("#d8453c")(g); g.ball(.5, "#2f3548", 0, .5, .7); for (const s of [-1, 1]) { g.ball(.13, "#fff", s * .2, .7, 1.1); g.ball(.06, "#222", s * .2, .7, 1.22); } }, car: g => { cart("#d8453c")(g); for (const s of [-1, 1]) for (const z of [-.3, .2]) g.ball(.11, "#2f3548", s * .43, .32, z, .4, 1, 1, 6); }, extra: g => g.ring(5, .9, 0, (g, i) => { g.cyl(.03, .03, 1, "#4f9a5a", 0, .7, 0, 0, 0, 0, 4); g.ball(.22, SHIRTS[i], 0, 1.25, 0, 1, .6, 1, 6); }) }); },
  mine(m) { coaster(m, { keys: [[0, .8], [.06, .8], [.2, 4.4], [.32, 2], [.42, 3.4], [.54, 1.1], [.64, 2.6], [.76, 1], [.86, 1.8], [.95, .8], [1, .8]], laps: 2, inset: 1.7, wood: true, ground: "#d3b483", rail: "#7a7f8c", roof: "#7a5636", bank: .5, cars: 5, gap: 1.2, head: g => { cart("#6b4a2f", "#8d93a8")(g); g.cyl(.2, .2, .2, "!#ffe08a", 0, .5, .66, PI / 2); }, car: cart("#6b4a2f", "#8d93a8"), extra: g => { g.ball(1.2, "#b98a57", 0, .5, 0, 1.4, 1.5, 1, 7); g.ball(.8, "#a87848", 1.5, .4, .4, 1, 1.3, 1, 6); g.box(1.1, 1.1, .1, "#2b1d16", -.1, .7, 1.12); g.bar([-.75, .1, 1.2], [-.75, 1.4, 1.2], .1, "#7a5636"); g.bar([.55, .1, 1.2], [.55, 1.4, 1.2], .1, "#7a5636"); g.bar([-.95, 1.4, 1.2], [.75, 1.4, 1.2], .12, "#7a5636"); } }); },
  bob(m) { coaster(m, { keys: [[0, 1], [.06, 1], [.2, 5.4], [.34, 3.8], [.48, 2.9], [.62, 2.1], [.78, 1.4], [.94, 1], [1, 1]], laps: 2, inset: 1.6, ground: "#e8f1f5", trough: "#ffffff", rail: "#7fc4e0", spine: "#cfe6ee", post: "#9fb6c4", cars: 2, gap: 2, bank: 1.3, car: g => { g.ball(.45, "#2f7fd6", 0, .3, .1, .9, .7, 2); g.box(.2, .2, .7, "#ffc94d", 0, .55, .55); for (let i = 0; i < 3; i++) g.rider(0, .4, .2 - i * .42, i); }, extra: g => { for (const [x, z, h] of [[-1, 0, 1.8], [.6, .3, 1.4], [1.9, -.2, 1.1]]) { g.cone(h * .45, h, "#4f9a7a", x, .3 + h / 2, z, 7); g.cone(h * .26, h * .5, "#fff", x, .45 + h * .78, z, 7); } } }); },
  cork(m) { coaster(m, { keys: [[0, .8], [.1, .8], [.27, 8.6], [.35, 1], [.62, 1], [.72, 3.6], [.82, 1], [.9, 1.8], [.96, .8], [1, .8]], loops: [.41, .495, .58], R: 1.55, rail: "#3fa66b", spine: "#f4f1ea", post: "#2f6f58", cars: 5, gap: 1.2, head: nose("#3fa66b", "#ffd45e"), car: cart("#3fa66b", "#ffd45e") }); },
  night(m) { coaster(m, { keys: [[0, .8], [.05, .8], [.2, 6.8], [.3, 2.2], [.4, 5], [.5, 1.2], [.6, 3.6], [.7, 1.1], [.82, 2.4], [.95, .8], [1, .8]], laps: 2, inset: 1.8, ground: "#3b3f63", rail: "!#5fe3ff", spine: "!#ff5fa2", post: "#4a4f78", roof: "#22284a", cars: 5, gap: 1.2, head: nose("#22284a", "#ff5fa2"), car: g => { cart("#22284a", "#5fe3ff")(g); for (const s of [-1, 1]) g.box(.05, .06, 1.1, "!#7bff9d", s * .46, .3, 0); } }); },
  twin(m) {
    const k = h => [[0, .8], [.07, .8], [.24, h], [.34, 1.4], [.44, h * .62], [.54, 1.1], [.65, h * .42], [.76, 1], [.86, 2], [.95, .8], [1, .8]];
    coaster(m, { keys: k(8.4), wood: true, rail: "#d8453c", roof: "#a8503a", bank: .6, cars: 5, gap: 1.2, head: nose("#d8453c", "#fff"), car: cart("#d8453c", "#fff") }); const a = m.tick;
    coaster(m, { id: "b", margin: 3.3, keys: k(7.2), wood: true, rail: "#2f7fd6", roof: "#2f5f9e", bank: .6, cars: 5, gap: 1.2, head: nose("#2f7fd6", "#fff"), car: cart("#2f7fd6", "#fff") }); const b = m.tick;
    m.tick = (t, p) => { a(t, p); b(t, p); };
  },
  rocket(m) { coaster(m, { launch: true, keys: [[0, .8], [.18, .8], [.315, 17], [.345, 17], [.48, .9], [.62, .9], [.74, 3], [.86, 1], [1, .8]], rail: "#f4f1ea", spine: "#d8453c", post: "#8d93a8", roof: "#d8453c", cars: 3, gap: 1.35, head: g => { cart("#f4f1ea", "#d8453c")(g); g.ball(.42, "#d8453c", 0, .35, .7, .9, .8, 1.8); }, car: g => { cart("#f4f1ea", "#d8453c")(g); for (const s of [-1, 1]) { g.cyl(.13, .17, .5, "#8d93a8", s * .5, .35, -.45, PI / 2); g.ball(.12, "!#ffb347", s * .5, .35, -.74, 1, 1, 1.4, 6); } } }); },
  edge(m) { coaster(m, { keys: [[0, .8], [.04, .8], [.17, 19], [.19, 19], [.27, .9], [.35, 12], [.43, 1], [.5, 8.5], [.57, 1.1], [.64, 6.4], [.71, 1.1], [.78, 4.4], [.85, 1.1], [.91, 2.4], [.96, .8], [1, .8]], laps: 2, inset: 2.4, rail: "#1f9b8a", spine: "#27304a", post: "#e9eef5", roof: "#27304a", cars: 8, gap: 1.2, head: nose("#27304a", "#3fe0c8"), car: cart("#1f9b8a", "#27304a"), extra: g => { water(g, 7, 4, .32, "#3f9fc0"); g.ball(1.1, "#8d8a94", 0, .6, 0, 1.5, 1.6, 1, 7); } }); },
  // ---- תוספות לשאר הקטגוריות ----
  trucks(m) {
    const P = cache["trucks#P"] ??= circuit(m.W, m.D, [[0, .3], [1, .3]], { margin: 1.7, bank: 0 });
    m.part(null, 0, 0, 0, g => { m.base(g, "#a9d08a", "#e8892b"); for (const q of P) g.box(1, .05, .4, "#6d7280", q.p.x, .29, q.p.z, 0, Math.atan2(q.t.x, q.t.z)); g.box(1.6, 1, .9, "#f2b134", 0, .75, 0); g.box(1.8, .14, 1.1, "#d8453c", 0, 1.3, 0); });
    const C = [0, 1, 2, 3, 4].map(i => m.part(null, 0, 0, 0, g => { const c = SHIRTS[i]; g.box(.6, .3, 1.1, c, 0, .3, 0); g.box(.58, .42, .3, c, 0, .6, .36); g.box(.5, .2, .04, "!#d5f3fb", 0, .64, .53); for (const x of [-.32, .32]) for (const z of [-.34, .34]) g.cyl(.16, .16, .12, "#222", x, .16, z, 0, 0, PI / 2, 8); g.rider(0, .42, -.15, i); }, "t" + i));
    m.tick = t => C.forEach((c, i) => putOnTrack(c, P, t * 2 + i * P.L / 5)); m.tick(0);
  },
  turtles(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#bfe0b0", "#3fa66b"); g.cyl(2.1, 2.1, .24, "#d8c7a0", 0, .3, 0, 0, 0, 0, 24); g.cyl(1.95, 1.95, .26, "#4fb3d9", 0, .31, 0, 0, 0, 0, 24); g.cyl(.4, .6, .8, "#9a948a", 0, .7, 0, 0, 0, 0, 7); g.ball(.35, "!#d9f4ff", 0, 1.2, 0); });
    const r = m.part(null, 0, .44, 0, null), C = [0, 1, 2, 3, 4].map(i => { const a = i / 5 * TAU, c = m.part(r, Math.sin(a) * 1.35, 0, Math.cos(a) * 1.35, g => { g.ball(.45, i % 2 ? "#3f8a4f" : "#8a9a3f", 0, .08, 0, 1, .55, 1.15); g.ball(.17, "#8fd19a", 0, .18, .6, 1, 1, 1, 7); for (const s of [-1, 1]) { g.ball(.13, "#8fd19a", s * .42, 0, .25, 1.3, .4, .8, 5); g.ball(.04, "#222", s * .08, .25, .73, 1, 1, 1, 5); } g.rider(0, .25, -.05, i); }, "t" + i % 2); c.rotation.y = a + PI / 2; return c; });
    m.tick = t => { r.rotation.y = t * .6; C.forEach((c, i) => c.position.y = Math.sin(t * 2.4 + i * 2) * .05); };
  },
  climb(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#d8b98a", "#a86cc1"); for (const [x, h, c] of [[-1.6, 2, "#e2574c"], [0, 2.6, "#4f9ed9"], [1.6, 1.7, "#6bb36b"]]) { for (const a of [-.4, .4]) for (const b of [-.4, .4]) g.box(.1, h, .1, "#8a5c36", x + a, h / 2 + .2, b); g.box(.95, .1, .95, "#c9a26b", x, h * .6, 0); g.add(new THREE.ConeGeometry(.8, .7, 4), c, x, h + .5, 0, 0, PI / 4); } for (const s of [-1, 1]) g.box(.8, .08, .6, "#c9a26b", s * .8, 1.35, 0); for (let i = 0; i < 5; i++) { g.bar([-2.1, .3 + i * .22, -.4], [-2.1, .3 + i * .22, .4], .03, "#f2b134"); } g.box(.5, .08, 1.3, "#f2b134", 0, .9, .8, .9); });
    const K = [0, 1, 2, 3].map(i => m.part(null, 0, 0, 0, g => g.rider(0, 0, 0, i), "k" + i)); m.tick = t => K.forEach((k, i) => { const a = Math.sin(t * .7 + i * 1.7); k.position.set(a * 1.7, 1.42 + Math.abs(Math.sin(t * 5 + i)) * .12, i % 2 ? .2 : -.2); });
  },
  wave(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#cfe0f2", "#2f7fd6"); g.ring(24, 1.75, .3, (g, i) => { const h = .5 + Math.sin(i / 24 * TAU * 3) * .35; g.box(.5, h, .8, i % 2 ? "#2f7fd6" : "#5fa8e8", 0, h / 2, 0); }); g.cyl(.5, .7, 1.4, "#ffd45e", 0, 1, 0); g.ball(.4, "!#fff3b0", 0, 1.9, 0); });
    const C = Array.from({ length: 9 }, (_, i) => m.part(null, 0, 0, 0, g => { g.box(.75, .3, .6, i % 2 ? "#e2574c" : "#ffd45e", 0, .16, 0); g.box(.75, .4, .1, "#f4f1ea", 0, .42, -.26); g.rider(-.18, .2, 0, i); g.rider(.18, .2, 0, i + 3); }, "c" + i % 2));
    m.tick = t => C.forEach((c, i) => { const a = t * 1.7 + i / 9 * TAU; c.position.set(Math.sin(a) * 1.75, .85 + Math.sin(a * 3) * .35, Math.cos(a) * 1.75); c.rotation.set(0, a + PI / 2, 0); }); m.tick(0);
  },
  carpet(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#ecd9b0", "#8d5fb3"); for (const s of [-1, 1]) { g.box(.5, 3.2, .5, "#8d5fb3", s * 2.3, 1.8, -.7); g.dome(.5, "#ffd45e", s * 2.3, 3.4, -.7, 10); g.cone(.12, .5, "#ffd45e", s * 2.3, 4.05, -.7); } });
    const a = [-1, 1].map(s => m.part(null, s * 2, 2.6, -.5, g => { g.bar([0, 0, 0], [0, -1.7, 0], .12, "#ffd45e", 6); g.cyl(.25, .25, .25, "#ffd45e", 0, 0, 0, 0, 0, PI / 2); }, "arm")), c = m.part(null, 0, .9, 0, g => { g.box(3.6, .14, 1.2, "#c0392b", 0, 0, 0); g.box(3.2, .16, .8, "#ffd45e", 0, 0, 0); g.box(2.8, .18, .5, "#8d5fb3", 0, 0, 0); for (let i = 0; i < 12; i++) for (const s of [-1, 1]) g.box(.03, .2, .05, "#ffd45e", s * 1.82, -.1, -.5 + i * .09); for (let i = 0; i < 10; i++) g.rider(-1.4 + i % 5 * .7, .1, i < 5 ? -.3 : .25, i); });
    m.tick = (t, p) => { const r = p ? Math.sin(p * PI) * 0 + p * TAU * 5 * (p > .9 ? 1 : 1) : 0, x = Math.sin(r) * 1.7, y = -Math.cos(r) * 1.7; c.position.set(x * .35, 2.6 + y, 0); a.forEach(k => k.rotation.x = -r * 1); };
  },
  skybike(m) {
    const P = cache["skybike#P"] ??= circuit(m.W, m.D, [[0, 1.6], [.25, 3.4], [.5, 2.8], [.75, 3.4], [1, 1.6]], { bank: 0 });
    m.part(null, 0, 0, 0, g => { m.base(g, "#a9d08a"); g.tube([...P, P[0]], .13, "#f4f1ea"); for (let i = 5; i < P.length; i += 13) g.bar([P[i].p.x, .1, P[i].p.z], [P[i].p.x, P[i].p.y, P[i].p.z], .1, "#5f86c9", 6); g.box(2.6, 1.3, .7, "#c9b38a", 0, .85, P[0].p.z - .8); tree(g, -2, 0, 1.2); tree(g, 1.8, .3, 1); g.ball(.7, "#9a948a", 0, .4, -.3, 1.3, .8, 1, 6); });
    const C = [0, 1, 2, 3, 4, 5].map(i => m.part(null, 0, 0, 0, g => { g.box(.8, .16, .7, SHIRTS[i % 5], 0, .3, 0); g.box(.8, .5, .1, SHIRTS[i % 5], 0, .55, -.3); g.cyl(.2, .2, .1, "#333", 0, .2, .4, 0, 0, PI / 2, 10); for (let k = 0; k < 4; k++) g.box(.24, .04, .9, k % 2 ? "#fff" : SHIRTS[i % 5], -.36 + k * .24, 1.4, 0); for (const s of [-1, 1]) g.bar([s * .4, .4, -.3], [s * .4, 1.4, -.3], .03, "#ddd"); g.rider(-.2, .36, 0, i); g.rider(.2, .36, 0, i + 2); }, "b" + i % 5)); m.tick = t => C.forEach((c, i) => putOnTrack(c, P, t * 2 + i * P.L / 6)); m.tick(0);
  },
  rotor(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#d7d0c2", "#e8892b"); g.cyl(.9, 1.2, .5, "#3c4668", 0, .5, 0, 0, 0, 0, 16); });
    const a = m.part(null, 0, .9, 0, null), r = m.part(a, 0, 0, 0, g => { g.cyl(1.9, 1.7, .2, "#3c4668", 0, 0, 0, 0, 0, 0, 24); g.ring(24, 1.9, .75, (g, i) => { g.box(.52, 1.4, .08, i % 2 ? "#e8892b" : "#fff4dc", 0, 0, 0); if (i % 2) g.ball(.07, "!#ffe08a", 0, .75, 0, 1, 1, 1, 5); }); g.ring(12, 1.65, .25, (g, i) => g.rider(0, 0, 0, i)); }); m.tick = (t, p) => { r.rotation.y = t * 4.5; const k = p ? smooth(Math.max(0, Math.min(1, p * 4 - .8, (1 - p) * 4 - .4))) : 0; a.rotation.x = k * .6; a.position.y = .9 + k * 1; };
  },
  hammer(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#d3cbe0", "#d8453c"); for (const s of [-1, 1]) g.bar([s * 1.6, .2, -.7], [0, 5.2, -.5], .2, "#27304a", 8); g.cyl(.4, .4, .7, "#ffd45e", 0, 5.2, -.3, PI / 2); });
    const a = m.part(null, 0, 5.2, .15, g => { g.bar([0, 1.6, 0], [0, -3.4, 0], .18, "#d8453c", 8); g.box(1, .7, .6, "#27304a", 0, 1.8, 0); for (let i = 0; i < 8; i++) g.ball(.08, i % 2 ? "!#ffe08a" : "!#ff8fa3", 0, 1 - i * .5, .22, 1, 1, 1, 5); }), c = m.part(a, 0, -3.8, 0, g => { g.box(1.5, 1, .9, "#ffd45e", 0, 0, 0); g.box(1.6, .14, 1, "#d8453c", 0, .55, 0); g.box(1.2, .4, .04, "!#d5f3fb", 0, .15, .46); for (let i = 0; i < 3; i++) g.rider(-.42 + i * .42, -.3, .5, i); });
    m.tick = (t, p) => { a.rotation.z = p ? (p < .3 ? Math.sin(p / .3 * TAU * 1.5) * p * 5 : smooth((p - .3) / .7) * TAU * 3) : 0; c.rotation.y = 0; };
  },
  tornado(m) {
    const arc = x => .75 + x * x * .62; m.part(null, 0, 0, 0, g => { m.base(g, "#cde3df", "#1f9b8a"); const L = []; for (let i = 0; i <= 20; i++) { const x = -2.1 + i * .21; L.push([x, arc(x)]); } for (const z of [-.6, .6]) for (let i = 0; i < 20; i++) g.bar([...L[i], z], [...L[i + 1], z], .1, "#1f9b8a"); for (const s of [-1, 1]) for (const z of [-.6, .6]) g.bar([s * 2.1, .2, z], [s * 2.1, arc(2.1), z], .1, "#f4f1ea"); });
    const c = m.part(null, 0, arc(0), 0, null), d = m.part(c, 0, .35, 0, g => { g.cyl(1.25, 1.1, .2, "#27304a", 0, 0, 0, 0, 0, 0, 20); g.tor(1.25, .1, "!#5fe3c8", 0, .1, 0, PI / 2); g.cone(.45, 1.1, "#ffd45e", 0, .6, 0); g.ring(10, .95, .1, (g, i) => { g.box(.4, .5, .1, "#1f9b8a", 0, .25, -.15); g.rider(0, 0, .05, i); }); }); m.tick = (t, p) => { const x = p ? Math.sin(p * TAU * 5) * 1.75 * ramp(p) : 0; c.position.set(x, arc(x), 0); c.rotation.z = Math.atan(1.24 * x); d.rotation.y = t * 2.6; };
  },
  bumpboat(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#bcd9c0", "#f2b134"); water(g, m.W - 2.2, m.D - 2.2, .32); });
    const C = [0, 1, 2, 3, 4, 5].map(i => m.part(null, 0, .45, 0, g => { g.tor(.42, .2, SHIRTS[i], 0, .05, 0, PI / 2, 0, 0, 14); g.cyl(.4, .4, .1, "#333", 0, 0, 0); g.cyl(.1, .1, .3, "#ddd", 0, .15, -.5); g.rider(0, .08, 0, i); }, "b" + i)); m.tick = t => C.forEach((c, i) => { c.position.set(Math.sin(t * (.45 + i * .06) + i * 2.1) * (m.W / 2 - 1.9), .45 + Math.sin(t * 3 + i) * .04, Math.cos(t * (.56 - i * .04) + i * 1.3) * (m.D / 2 - 1.9)); c.rotation.y = t * .8 + i; }); m.tick(0);
  },
  waves(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#f0dfae", "#2f7fd6"); g.box(m.W - 2.2, .2, m.D - 2.8, "#4fb3d9", 0, .3, -.3); g.box(m.W - 2.2, 1.4, .5, "#2f7fd6", 0, .9, -m.D / 2 + 1.2); for (let i = 0; i < 4; i++) { const x = -2.7 + i * 1.8; g.cyl(.04, .04, 1.5, "#fff", x, .9, 2.5, 0, 0, 0, 5); g.cone(.65, .4, SHIRTS[i], x, 1.7, 2.5, 8); g.box(.4, .14, .8, "#fff", x + .5, .35, 2.4); } });
    const W = [0, 1, 2].map(i => m.part(null, 0, .4, 0, g => { g.add(new THREE.CylinderGeometry(.35, .35, m.W - 2.4, 8), "#6cc6e6", 0, 0, 0, 0, 0, PI / 2, 1, 1, 1); g.box(m.W - 2.4, .06, .16, "!#eefbff", 0, .33, 0); }, "w")), K = [0, 1, 2, 3, 4, 5].map(i => m.part(null, -2.8 + i * 1.1, .3, 0, g => { g.tor(.26, .09, SHIRTS[i], 0, .16, 0, PI / 2, 0, 0, 10); g.rider(0, 0, 0, i); }, "k" + i));
    const f = t => W.forEach((w, i) => { const q = (t * .25 + i / 3) % 1; w.position.z = -2.2 + q * 3.6; w.position.y = .42 - q * .36; }); m.tick = t => { f(t); K.forEach((k, i) => { k.position.y = .32 + Math.abs(Math.sin(t * 2.3 + i)) * .22; k.position.z = -.8 + Math.sin(t * .6 + i * 2) * .8; }); }; m.tick(0);
  },
  plunge(m) { coaster(m, { keys: [[0, .7], [.12, .7], [.3, 7.5], [.4, 7.5], [.49, .7], [1, .7]], bank: 0, ground: "#8cbf78", trough: "#4fb3d9", rail: "#e8892b", spine: "#e8892b", post: "#f4f1ea", roof: "#e8892b", cars: 1, gap: 1, car: g => { g.box(1.3, .4, 2.2, "#ffd45e", 0, .35, 0); g.box(1.36, .1, 2.3, "#e8892b", 0, .56, 0); g.ball(.6, "#ffd45e", 0, .35, 1.05, 1.05, .6, .8); for (let i = 0; i < 9; i++) g.rider(-.4 + i % 3 * .4, .4, .6 - Math.floor(i / 3) * .6, i); }, extra: g => { water(g, m.W - 4, m.D - 4.2, .3); tree(g, -2.6, .4, 1.1, "#3f8a4a"); } }); },
  tilt(m) { m.part(null, 0, 0, 0, g => { m.base(g, "#b9dba0", "#4f9ed9"); g.at(0, 3.5, 0, .12, g => { g.box(3, 1.8, 2, "#ffd9a0", 0, 0, 0); g.box(3.3, .2, 2.3, "#6bb36b", 0, 1, 0); g.box(.6, 1, .08, "#8d5fb3", 0, .45, 1.02); for (const s of [-1, 1]) g.box(.6, .6, .08, "!#bfe8f5", s * .95, .1, 1.02); g.box(.35, .7, .35, "#c8694a", .9, -1.8, 0); g.cyl(.08, .08, .6, "#7a5636", -1.2, 1.4, .6); }, PI + .1); g.add(new THREE.ConeGeometry(2.1, 1.5, 4), "#d8453c", 0, 1.85, 0, PI, PI / 4, 0, 1.05, 1, .75); g.box(1, 1.1, .5, "#27304a", 1.9, .8, .5); }); },
  laser(m) { m.part(null, 0, 0, 0, g => { const { w, d, h } = hall(m, g, "#27304a", "#1b2238", 2.4); for (let i = 0; i < 5; i++) g.bar([-w / 2, .5 + i * .4, d / 2 + .05], [w / 2, 2.1 - i * .4, d / 2 + .05], .035, i % 2 ? "!#ff5a7a" : "!#5fffa8", 4); g.box(1, 1.6, .14, "#11151f", 0, 1, d / 2 + .06); g.tor(.55, .08, "!#ff5a7a", 0, h + 1, 0); g.ball(.18, "!#5fffa8", 0, h + 1, 0); for (const s of [-1, 1]) { g.box(.06, .5, .06, "!#ff5a7a", 0, h + 1 + s * .6, 0); g.box(.5, .06, .06, "!#ff5a7a", s * .6, h + 1, 0); } }); },
  deep(m) {
    m.part(null, 0, 0, 0, g => { const { w, d, h } = hall(m, g, "#2f6f8f", "#1d4a63", 2.3); for (let i = 0; i < 5; i++) if (i !== 2) { g.cyl(.42, .42, .1, "#ffd45e", -w / 2 + .9 + i * (w - 1.8) / 4, 1.4, d / 2 + .02, PI / 2, 0, 0, 16); g.cyl(.33, .33, .12, "!#7fdcf0", -w / 2 + .9 + i * (w - 1.8) / 4, 1.4, d / 2 + .03, PI / 2, 0, 0, 16); } for (let i = 0; i < 6; i++) g.cone(.18, .9 + i % 3 * .3, i % 2 ? "#e2574c" : "#f08db0", -3.2 + i * 1.28, h + .9, -.9, 6); });
    const s = m.part(null, 0, 3.5, .3, g => { g.ball(.6, "#ffd45e", 0, 0, 0, 1.7, .9, .9); g.cyl(.25, .3, .4, "#ffd45e", 0, .6, 0); g.bar([0, .7, 0], [0, 1.2, 0], .05, "#e8892b"); g.bar([0, 1.2, 0], [.25, 1.2, 0], .05, "#e8892b"); for (const x of [-.4, .1, .6]) g.cyl(.14, .14, .1, "!#d5f3fb", x, .05, .52, PI / 2); g.box(.08, .6, .16, "#e8892b", -1.08, 0, 0); }); m.tick = t => { s.position.y = 3.5 + Math.sin(t * 1.5) * .15; s.rotation.z = Math.sin(t) * .06; };
  },
  ponies(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#f3dcc0", "#e2574c"); });
    const r = m.part(null, 0, .3, 0, g => { g.cyl(2.1, 2.1, .16, "#f7e7c6", 0, .1, 0, 0, 0, 0, 24); g.cyl(.4, .4, 2.4, "#e2574c", 0, 1.3, 0); canopy(g, 2.25, 2.5, 1.1, "#e2574c", "#fff4dc"); bulbs(g, 18, 2.27, 2.45); });
    const P = []; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, h = m.part(r, Math.sin(a) * 1.55, 0, Math.cos(a) * 1.55, null); h.rotation.y = a + PI / 2; P.push(m.part(h, 0, 0, 0, g => pony(g, ["#fff", "#d9b48a", "#8c6a52", "#e8d8c8"][i % 4], i), "h" + i % 4)); }
    m.tick = t => { r.rotation.y = t * .9; P.forEach((p, i) => p.position.y = Math.sin(t * 3 + i * 2) * .18); };
  },
  bigcar(m) {
    m.part(null, 0, 0, 0, g => m.base(g, "#efd9e4", "#c98bd0"));
    const r = m.part(null, 0, .3, 0, g => { for (const y of [.1, 2.7]) g.cyl(3, 3, .18, "#fbeed8", 0, y, 0, 0, 0, 0, 28); g.cyl(.7, .7, 5.2, "#8d5fb3", 0, 2.6, 0); g.ring(12, 2.9, 0, g => g.cyl(.06, .06, 5, "#f1cf6b", 0, 2.6, 0, 0, 0, 0, 5)); canopy(g, 3.25, 5.2, 1.7, "#8d5fb3", "#ffe9b8", 16); bulbs(g, 24, 3.25, 5.15); bulbs(g, 24, 3.05, 2.6); g.ring(10, 2.1, 2.7, (g, i) => { g.box(.7, .4, .5, i % 2 ? "#4f9ed9" : "#e2574c", 0, .3, 0); g.rider(0, .3, 0, i); }); });
    const P = []; for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, h = m.part(r, Math.sin(a) * 2.2, 0, Math.cos(a) * 2.2, null); h.rotation.y = a + PI / 2; P.push(m.part(h, 0, 0, 0, g => pony(g, ["#fff", "#c9a27a", "#6d5344", "#f0e2d0"][i % 4], i), "h" + i % 4)); }
    m.tick = t => { r.rotation.y = t * .7; P.forEach((p, i) => p.position.y = Math.sin(t * 3 + i * 2) * .16); };
  },
  bouncy(m) {
    m.part(null, 0, 0, 0, g => m.base(g, "#9ccf86", "#f2b134"));
    const c = m.part(null, 0, .25, 0, g => { g.box(2.1, .5, 2.1, "#f2b134", 0, .25, 0); g.box(2, 1.1, .28, "#e2574c", 0, .9, -.9); for (const s of [-1, 1]) { g.box(.28, .7, 1.8, "#4f9ed9", s * .92, .8, 0); for (const z of [-1, 1]) { g.cyl(.26, .26, 1.5, "#e2574c", s * .92, 1, z * .9); g.cone(.36, .6, "#4f9ed9", s * .92, 2.05, z * .9); } } });
    const K = [0, 1, 2].map(i => m.part(null, (i - 1) * .5, .75, (i % 2) * .5 - .1, g => g.rider(0, 0, 0, i), "k" + i));
    m.tick = (t, p) => { c.scale.y = 1 + Math.sin(t * 7) * .04 * (p > 0); K.forEach((k, i) => k.position.y = .75 + Math.abs(Math.sin(t * 4 + i * 2)) * .7); };
  },
  slide(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#f1e3c4", "#4f9ed9"); for (let i = 0; i < 6; i++) g.cyl(.62 - i * .04, .66 - i * .04, .75, i % 2 ? "#fff" : "#e2574c", 0, .6 + i * .75, 0); g.cone(.8, .9, "#e2574c", 0, 5.2, 0); g.ball(.18, "!#ffe08a", 0, 5.7, 0); const a = []; for (let i = 0; i <= 50; i++) { const k = i / 50, b = k * TAU * 2.2; a.push([Math.sin(b) * 1.0, 4.2 - k * 3.8, Math.cos(b) * 1.0]); } for (let i = 0; i < 50; i++) { g.bar(a[i], a[i + 1], .22, "#f2b134", 5); } });
    const K = [0, 1, 2].map(i => m.part(null, 0, 0, 0, g => g.rider(0, 0, 0, i), "k" + i));
    m.tick = t => K.forEach((k, i) => { const q = (t * .3 + i / 3) % 1, b = q * TAU * 2.2; k.position.set(Math.sin(b), 4.35 - q * 3.8, Math.cos(b)); });
  },
  planes(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#bfe0ee", "#4f9ed9"); g.cyl(.7, .9, 1, "#f2b134", 0, .7, 0); });
    const r = m.part(null, 0, 1.3, 0, g => { g.cyl(.5, .5, .6, "#e2574c", 0, 0, 0); g.ball(.5, "!#ffd45e", 0, .6, 0); }), A = [];
    for (let i = 0; i < 6; i++) { const h = m.part(r, 0, 0, 0, null); h.rotation.y = i / 6 * TAU; A.push(m.part(h, 0, 0, 0, g => { const c = SHIRTS[i % 5]; g.bar([0, 0, 0], [0, 0, 1.7], .06, "#fff"); g.at(0, 0, 1.75, PI / 2, g => { g.ball(.36, c, 0, 0, 0, .8, .8, 1.7); g.box(1.3, .06, .34, "#fff", 0, 0, .1); g.box(.5, .06, .2, "#fff", 0, .1, -.52); g.box(.06, .34, .2, c, 0, .25, -.52); g.box(.6, .08, .03, "#444", 0, 0, .64); g.rider(0, .1, 0, i); }); }, "p" + i % 5)); }
    m.tick = (t, p) => { r.rotation.y = t * 1.1; const k = p ? ramp(p) : 0; A.forEach((a, i) => a.rotation.x = -k * (.35 + .22 * Math.sin(t * 1.6 + i))); };
  },
  tramp(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#b9dba0", "#a86cc1"); for (const x of [-1.4, 0, 1.4]) { g.cyl(.62, .62, .08, "#2f3548", x, .7, 0, 0, 0, 0, 16); g.tor(.64, .09, SHIRTS[Math.round(x + 2)], x, .7, 0, PI / 2); g.ring(4, .6, .4, g => g.cyl(.04, .04, .5, "#888", 0, 0, 0, 0, 0, 0, 4)); g.m = new THREE.Matrix4(); } });
    const K = [-1.4, 0, 1.4].map((x, i) => m.part(null, x, .75, 0, g => g.rider(0, 0, 0, i), "k" + i));
    m.tick = t => K.forEach((k, i) => { const a = Math.abs(Math.sin(t * 2.6 + i)); k.position.y = .75 + a * 1.7; k.rotation.y = t * 2; });
  },
  frog(m) { dropTower(m, 5, .5, "#6bb36b", "#f2b134", (p, t) => p ? Math.abs(Math.sin(p * PI * 4)) * (1 - p * .3) : 0); },
  drop(m) { dropTower(m, 13, .7, "#d8453c", "#f4f1ea", p => p < .62 ? smooth(p / .62) : p < .72 ? 1 : p < .82 ? 1 - ((p - .72) / .1) ** 2 * .92 : .08 * (1 - (p - .82) / .18)); },
  tower(m) {
    m.part(null, 0, 0, 0, g => { m.base(g); g.cyl(.35, .5, 13, "#f4f1ea", 0, 6.5, 0); for (let i = 0; i < 6; i++) g.cyl(.48, .48, .3, "#4f9ed9", 0, 2 + i * 2, 0); g.ball(.35, "!#ff6b5e", 0, 13.2, 0); });
    const c = m.part(null, 0, 1.2, 0, g => { g.cyl(1.15, .85, .5, "#4f9ed9", 0, -.3, 0, 0, 0, 0, 20); g.cyl(1.15, 1.15, .7, "!#c9ecf7", 0, .3, 0, 0, 0, 0, 20); g.cyl(.9, 1.2, .3, "#fff", 0, .8, 0, 0, 0, 0, 20); });
    m.tick = (t, p) => { c.position.y = 1.2 + 10.6 * (p ? smooth(Math.min(1, p * 3.2, (1 - p) * 3.2)) : 0); c.rotation.y = t * .5; };
  },
  kidtrain(m) {
    const P = cache["kidtrain#P"] ??= circuit(m.W, m.D, [[0, .42], [1, .42]], { wig: .05, bank: 0 });
    m.part(null, 0, 0, 0, g => { m.base(g, "#a9d08a", "#f2b134"); const l = [...P, P[0]]; g.tube(l, .05, "#7a7f8c", .28); g.tube(l, .05, "#7a7f8c", -.28); for (let i = 0; i < P.length; i += 2) g.box(.9, .06, .16, "#8a5c36", P[i].p.x, .33, P[i].p.z, 0, Math.atan2(P[i].t.x, P[i].t.z)); tree(g, -1.8, 0, 1.2); tree(g, 1.6, -.5, 1.4, "#4f9a5a"); tree(g, .2, .7, .9); g.box(1.6, 1, 1, "#f7e3b5", 0, .7, -.8); g.add(new THREE.ConeGeometry(1.3, .8, 4), "#e2574c", 0, 1.6, -.8, 0, PI / 4); });
    trainOn(m, P, 4, 1.35, "#d8453c", 2.4);
  },
  station(m) {
    m.part(null, 0, 0, 0, g => { m.base(g); g.box(4, .4, 1.9, "#c9b38a", 0, .4, 0); g.box(3, 1.6, 1.2, "#f7e3b5", 0, 1.3, -.2); g.box(4.4, .2, 2.4, "#3f7f6a", 0, 2.4, 0); g.add(new THREE.ConeGeometry(1.9, 1.1, 4), "#3f7f6a", 0, 3, 0, 0, PI / 4, 0, 1.2, 1, .7); g.cyl(.4, .4, .1, "!#fff6d6", 0, 3, .95, PI / 2); g.box(.04, .3, .04, "#333", 0, 3.1, 1.02); for (const x of [-2, 2]) g.box(.14, 1.8, .14, "#fff", x, 1.5, .9); g.box(.8, 1.1, .1, "#6b4a2f", 0, 1.1, .42); for (const x of [-1, 1]) g.box(.5, .5, .06, "!#ffe9a8", x, 1.5, .42); });
  },
  cups(m) {
    m.part(null, 0, 0, 0, g => m.base(g, "#cfe6e0", "#e889a8"));
    const r = m.part(null, 0, .3, 0, g => { g.cyl(2.15, 2.15, .14, "#f7d9e3", 0, .07, 0, 0, 0, 0, 28); g.cyl(.4, .5, .5, "#f4f1ea", 0, .4, 0); g.ball(.5, "#fff", 0, .85, 0, 1, .85, 1); g.cone(.16, .3, "#e889a8", 0, 1.35, 0); g.bar([.4, .8, 0], [.85, 1.15, 0], .09, "#fff"); g.tor(.28, .06, "#fff", -.55, .85, 0); }), C = [];
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; C.push(m.part(r, Math.sin(a) * 1.5, .15, Math.cos(a) * 1.5, g => { const c = ["#e2574c", "#4f9ed9", "#f2b134"][i % 3]; g.cyl(.6, .6, .05, "#fff", 0, .05, 0, 0, 0, 0, 16); g.cyl(.52, .36, .5, c, 0, .32, 0, 0, 0, 0, 16); g.cyl(.55, .55, .06, "#fff", 0, .57, 0, 0, 0, 0, 16); g.tor(.17, .045, c, .56, .34, 0, 0, 0, 0, 12); g.rider(-.2, .4, 0, i); g.rider(.2, .4, 0, i + 1); }, "c" + i % 3)); }
    m.tick = t => { r.rotation.y = t * .8; C.forEach((c, i) => c.rotation.y = -t * 3 * (i % 2 ? 1 : .7)); };
  },
  ferris(m) { ferris(m, 3.6, 10, i => g => { const c = ["#e2574c", "#f2b134", "#4f9ed9", "#6bb36b"][i % 4]; g.cyl(.5, .36, .45, c, 0, -.75, 0, 0, 0, 0, 10); g.cone(.6, .35, c, 0, .02, 0, 10); g.cyl(.03, .03, .8, "#fff", 0, -.4, 0, 0, 0, 0, 4); g.rider(0, -.75, 0, i); }, "#ffffff", "#e889a8"); },
  mega(m) { ferris(m, 5.6, 16, i => g => { g.ball(.5, "!#bfe8f5", 0, -.3, 0, 1, .85, 1.4); g.box(.7, .1, 1, "#f4f1ea", 0, -.72, 0); }, "#e9eef5", "#5f86c9"); },
  bumper(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#4b5063", "#f2b134"); const w = m.W - 2, d = m.D - 2; for (const x of [-1, 1]) for (const z of [-1, 1]) g.box(.2, 2.6, .2, "#f2b134", x * w / 2, 1.5, z * d / 2); for (const s of [-1, 1]) { g.box(w + .5, .4, .2, "#e2574c", 0, 2.9, s * (d / 2 + .1)); g.box(.2, .4, d + .5, "#e2574c", s * (w / 2 + .1), 2.9, 0); } for (let i = 0; i < 12; i++) g.ball(.09, i % 2 ? "!#ffe08a" : "!#8fe0ff", -w / 2 + i * w / 11, 2.9, d / 2 + .24, 1, 1, 1, 5); });
    const C = []; for (let i = 0; i < 7; i++) C.push(m.part(null, 0, .3, 0, g => { const c = SHIRTS[i % 6]; g.cyl(.45, .5, .22, "#222", 0, .14, 0, 0, 0, 0, 12); g.box(.7, .3, .9, c, 0, .35, 0); g.bar([0, .4, -.4], [0, 2.3, -.4], .02, "#999", 3); g.rider(0, .4, -.05, i); }, "c" + i % 6));
    m.tick = t => C.forEach((c, i) => { const f = s => [Math.sin(s * (.5 + i * .07) + i * 2.1) * (m.W / 2 - 1.8), Math.cos(s * (.63 - i * .04) + i * 1.3) * (m.D / 2 - 1.7)], a = f(t), b = f(t + .05); c.position.x = a[0]; c.position.z = a[1]; c.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]); });
  },
  chairs(m) { swinger(m, 4.4, 2.6, 12, "#e2574c", "#fff0cf"); },
  sky(m) { swinger(m, 15, 2.8, 12, "#5f86c9", "#f4f1ea", true); },
  octopus(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#d6c5e8", "#8d5fb3"); g.cyl(.7, 1, .8, "#5b3f86", 0, .6, 0); });
    const r = m.part(null, 0, 1.3, 0, g => { g.ball(.85, "#a86cc1", 0, .4, 0, 1, 1.15, 1); for (const s of [-1, 1]) { g.ball(.2, "#fff", s * .3, .7, .68); g.ball(.1, "#222", s * .3, .7, .85); } }), A = [];
    for (let i = 0; i < 8; i++) { const h = m.part(r, 0, 0, 0, null); h.rotation.y = i / 8 * TAU; const a = m.part(h, 0, 0, 0, g => g.bar([0, 0, .4], [0, 0, 2], .12, "#a86cc1", 6), "arm"); A.push([a, m.part(a, 0, 0, 2, g => { g.cyl(.42, .3, .4, ["#f2b134", "#6bb36b"][i % 2], 0, .05, 0); g.rider(0, .05, 0, i); }, "c" + i % 2)]); }
    m.tick = (t, p) => { r.rotation.y = t; const k = p ? ramp(p) : 0; A.forEach(([a, c], i) => { a.rotation.x = -.05 - k * (.35 + .35 * Math.sin(t * 2 + i * PI / 2)); c.rotation.x = -a.rotation.x; c.rotation.y = t * 2.5; }); };
  },
  balloon(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#a9d08a"); g.cyl(1.2, 1.2, .15, "#c9b38a", 0, .33, 0, 0, 0, 0, 20); });
    const b = m.part(null, 0, .4, 0, g => { for (let i = 0; i < 10; i++) g.add(new THREE.SphereGeometry(1.75, 3, 10, i / 10 * TAU, TAU / 10), ["#e2574c", "#f2b134", "#fff4dc", "#4f9ed9", "#6bb36b"][i % 5], 0, 4.1, 0, 0, 0, 0, 1, 1.12, 1); g.cone(.8, .8, "#e2574c", 0, 2.4, 0, 12); g.box(.9, .6, .9, "#b98a57", 0, .3, 0); for (const x of [-.4, .4]) for (const z of [-.4, .4]) g.bar([x, .6, z], [x * 1.3, 2.3, z * 1.3], .025, "#6b4a2f", 3); g.rider(-.2, .4, 0, 1); g.rider(.2, .4, .1, 2); });
    const rope = m.part(null, 0, .3, 0, g => g.cyl(.03, .03, 1, "#6b4a2f", 0, .5, 0, 0, 0, 0, 4));
    m.tick = (t, p) => { const h = p ? 7 * smooth(Math.min(1, p * 3, (1 - p) * 3)) : 0; b.position.set(Math.sin(t * .7) * h * .05, .4 + h, 0); rope.scale.y = h + .1; };
  },
  golf(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#8fc97a", "#fff"); [[-2, .8, 2.2, 1], [1.4, 1, 3, .9], [-1.2, -.9, 3.2, 1], [2, -.9, 1.8, 1.2]].forEach(([x, z, w, d], i) => { g.box(w, .06, d, "#5fae5a", x, .3, z); g.cyl(.02, .02, 1, "#fff", x + w * .3, .8, z, 0, 0, 0, 4); g.box(.3, .2, .02, SHIRTS[i], x + w * .3 + .15, 1.2, z); g.box(w, .12, .06, "#b98a57", x, .34, z - d / 2); }); g.cyl(.35, .5, 1.5, "#f7e3b5", 0, 1, 0); g.cone(.5, .5, "#e2574c", 0, 2, 0); });
    const f = m.part(null, 0, 1.7, .5, g => { for (let i = 0; i < 4; i++) g.at(0, 0, 0, 0, g => g.box(.16, 1, .04, "#fff", 0, .5, 0), i * PI / 2); });
    m.part(null, 0, 0, 0, g => { [[-2.4, .8], [1, 1], [-.5, -.9], [2.2, -.8]].forEach(([x, z], i) => g.rider(x, .4, z, i)); });
    m.tick = t => f.rotation.z = t;
  },
  karts(m) {
    const P = cache["karts#P"] ??= circuit(m.W, m.D, [[0, .3], [1, .3]], { wig: .09, margin: 2, bank: 0 });
    m.part(null, 0, 0, 0, g => { m.base(g, "#9cc97f", "#e2574c"); for (let i = 0; i < P.length; i++) { const q = P[i], a = Math.atan2(q.t.x, q.t.z); g.box(1.5, .06, .45, "#555a68", q.p.x, .3, q.p.z, 0, a); for (const s of [-1, 1]) if (i % 2) g.box(.12, .12, .34, i % 4 === 1 ? "#e2574c" : "#fff", q.p.x + q.n.x * s * .78, .34, q.p.z + q.n.z * s * .78, 0, a); } g.box(.12, 2, .12, "#333", -.2, 1.3, P[0].p.z - 1); g.box(.12, 2, .12, "#333", -.2, 1.3, P[0].p.z + 1); for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) g.box(.1, .25, .28, (i + j) % 2 ? "#fff" : "#222", -.2, 2.1 + j * .25, P[0].p.z - 1 + i * .28); tree(g, 0, 0, 1.2); });
    const C = [0, 1, 2, 3, 4, 5].map(i => m.part(null, 0, 0, 0, g => { g.box(.5, .16, .85, SHIRTS[i], 0, .16, 0); for (const x of [-.32, .32]) for (const z of [-.3, .3]) g.cyl(.13, .13, .12, "#222", x, .13, z, 0, 0, PI / 2, 8); g.rider(0, .2, -.1, i); }, "k" + i));
    m.tick = (t, p) => C.forEach((c, i) => { putOnTrack(c, P, t * (4.6 + i * .16) - i * 1.1); c.position.x += Math.sin(i * 3 + t * .4) * .2; });
    m.tick(0, 0);
  },
  ship(m) { boat(m, "#a8623a", "#f2b134", p => p ? Math.sin(p * TAU * 4.5) * 1.05 * ramp(p) : 0); },
  looper(m) { boat(m, "#5b3f86", "#e2574c", p => p ? (p < .35 ? Math.sin(p / .35 * TAU * 2) * p * 5 : (smooth((p - .35) / .65)) * TAU * 3) : 0, 4.3); },
  wheel(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#c5cbe0", "#5f86c9"); g.box(1.6, .5, 1.6, "#3c4668", 0, .5, 0); });
    const arm = m.part(null, 0, .7, 1, g => g.bar([0, 0, 0], [0, .2, -1], .22, "#e2574c", 8)), w = m.part(arm, 0, .3, -1, g => { g.cyl(.6, .6, .3, "#f2b134", 0, 0, 0); g.tor(1.9, .08, "#fff", 0, .1, 0, PI / 2); g.ring(12, 0, 0, g => g.bar([0, 0, 0], [0, .1, 1.9], .05, "#5f86c9", 4)); g.ring(10, 1.9, .1, (g, i) => { g.box(.65, .36, .5, i % 2 ? "#e2574c" : "#f2b134", 0, .1, 0); g.ball(.08, "!#fff0a8", 0, .1, .3, 1, 1, 1, 5); g.rider(0, .15, 0, i); }); });
    m.tick = (t, p) => { w.rotation.y = t * 3; arm.rotation.x = p ? smooth(Math.min(1, Math.max(0, p * 4 - .5), Math.max(0, (1 - p) * 4 - .3))) * 1.25 : 0; };
  },
  topspin(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#d7d0c2", "#e8892b"); for (const s of [-1, 1]) { g.box(.45, 4, .7, "#e8892b", s * 2.05, 2.2, 0); g.box(.5, .4, .8, "#fff", s * 2.05, 4.3, 0); } });
    const a = m.part(null, 0, 3.6, 0, g => { for (const s of [-1, 1]) { g.box(.2, 2.6, .35, "#3c4668", s * 1.7, -.7, 0); g.cyl(.3, .3, .3, "!#ffe08a", s * 1.75, 0, 0, 0, 0, PI / 2); } }), b = m.part(a, 0, -1.9, 0, g => { g.box(3.2, .2, .8, "#c0392b", 0, 0, 0); g.box(3.2, .7, .16, "#c0392b", 0, .4, -.35); g.box(3.2, .7, .16, "#c0392b", 0, .4, .35); for (let i = 0; i < 6; i++) { g.rider(-1.3 + i * .52, .1, .05, i); } });
    m.tick = (t, p) => { a.rotation.x = p ? Math.sin(p * PI) * 0 + smooth(p) * TAU * 3 : 0; b.rotation.x = p ? Math.sin(p * TAU * 3) * 1.6 * ramp(p) - a.rotation.x * (1 - ramp(p)) : 0; };
  },
  claw(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#cbbfd6", "#5b3f86"); for (const z of [-1.4, 1.4]) for (const s of [-1, 1]) g.bar([s * 2.2, .2, z], [0, 6.2, z * .5], .18, "#5b3f86", 8); g.cyl(.4, .4, 1.8, "#f2b134", 0, 6.2, 0, PI / 2); });
    const a = m.part(null, 0, 6.2, 0, g => { g.bar([0, 0, 0], [0, -4.4, 0], .17, "#f4f1ea", 8); for (let i = 1; i < 8; i++) g.ball(.1, i % 2 ? "!#8fe0ff" : "!#ff8fa3", 0, -i * .55, .18, 1, 1, 1, 5); }), b = m.part(a, 0, -4.6, 0, g => { g.cyl(.4, .6, .5, "#5b3f86", 0, 0, 0); g.tor(1.25, .16, "#f2b134", 0, 0, 0, PI / 2); g.ring(10, 1.25, 0, (g, i) => { g.box(.4, .6, .1, "#5b3f86", 0, .2, -.05); g.rider(0, 0, .16, i); }); g.ring(4, 0, 0, g => g.bar([0, 0, 0], [0, 0, 1.25], .08, "#f4f1ea")); });
    m.tick = (t, p) => { a.rotation.z = p ? Math.sin(p * TAU * 4) * 1.75 * smooth(ramp(p)) : 0; b.rotation.y = t * 2.4; };
  },
  sling(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#d9d3c7", "#d8453c"); for (const s of [-1, 1]) { g.bar([s * 1.9, .2, 0], [s * 2.1, 11, 0], .16, "#d8453c", 8); g.bar([s * 1.9, .2, -1], [s * 2, 7, 0], .09, "#fff"); g.ball(.3, "!#ffe08a", s * 2.1, 11, 0); } });
    const c = m.part(null, 0, .9, 0, g => { g.tor(.62, .06, "#f2b134", 0, 0, 0); g.tor(.62, .06, "#f2b134", 0, 0, 0, 0, PI / 2); g.box(.9, .12, .4, "#333", 0, -.3, 0); g.rider(-.22, -.25, 0, 1); g.rider(.22, -.25, 0, 3); });
    const R = [-1, 1].map(s => [s, m.part(null, s * 2.05, 11, 0, g => g.cyl(.03, .03, 1, "#eee", 0, -.5, 0, 0, 0, 0, 4), "rope")]);
    m.tick = (t, p) => { const y = p < .15 ? 0 : 10.5 + 7 * Math.exp(-(p - .15) * 3) * Math.cos((p - .15) * 17 + PI * .85) * (p < .25 ? (p - .15) * 10 : 1), e = p > .8 ? (1 - p) * 5 : 1; c.position.y = .9 + (p ? y * smooth(e) * (p < .15 ? 0 : Math.min(1, (p - .15) * 9)) : 0); c.rotation.x = p > .15 ? p * 30 * e : 0; R.forEach(([s, r]) => { const dx = -s * 2.05, dy = c.position.y - 11, L = Math.hypot(dx, dy); r.scale.y = L; r.rotation.z = Math.atan2(dx, -dy); }); };
  },
  // ---- רכבות הרים ----
  worm(m) { coaster(m, { keys: [[0, .8], [.16, .8], [.36, 2.8], [.5, 1.1], [.62, 2.2], [.75, 1], [.86, 1.5], [.95, .8], [1, .8]], rail: "#5fae5a", spine: "#3f8a4a", cars: 5, gap: 1.15, head: g => { cart("#8fd14f")(g); g.ball(.55, "#8fd14f", 0, .55, .75); for (const s of [-1, 1]) { g.ball(.15, "#fff", s * .2, .75, 1.2); g.ball(.07, "#222", s * .2, .75, 1.33); g.bar([s * .2, 1, .7], [s * .35, 1.45, .7], .03, "#333"); g.ball(.1, "!#ff6b5e", s * .35, 1.5, .7); } }, car: g => { cart("#f2b134")(g); }, extra: g => { tree(g, -1.6, 0); tree(g, 1.4, .3, 1.2); } }); },
  mouse(m) { coaster(m, { keys: [[0, .8], [.05, .8], [.18, 5], [.3, 4.8], [.36, 3.6], [.5, 3.6], [.56, 4.2], [.63, 2.2], [.72, 2.5], [.8, 1], [.87, 1.8], [.96, .8], [1, .8]], laps: 2, inset: 1.5, wig: .045, bank: .1, rail: "#d8453c", spine: "#8c2f2a", post: "#f2d9a0", cars: 3, gap: 1.9, car: g => { cart("#8d93a8")(g); for (const s of [-1, 1]) g.cyl(.2, .2, .06, "#f0a6b8", s * .28, .9, -.5, PI / 2); g.cone(.16, .3, "#f0a6b8", 0, .4, .7); } }); },
  wood(m) { coaster(m, { keys: [[0, .8], [.05, .8], [.2, 7.2], [.24, 7.2], [.34, 1.2], [.43, 5], [.52, 1.4], [.6, 3.8], [.68, 1.2], [.76, 2.9], [.84, 1.1], [.9, 1.8], [.96, .8], [1, .8]], laps: 2, inset: 1.9, wood: true, rail: "#c9ced8", roof: "#a8503a", cars: 6, gap: 1.2, head: nose("#c0392b", "#f1cf6b"), car: cart("#c0392b", "#f1cf6b"), bank: .6 }); },
  spin(m) { coaster(m, { keys: [[0, .8], [.05, .8], [.2, 5.6], [.3, 5], [.4, 1.6], [.5, 3.8], [.62, 1.3], [.72, 2.6], [.85, 1.1], [.95, .8], [1, .8]], laps: 2, inset: 1.6, rail: "#f2b134", spine: "#a86cc1", post: "#a86cc1", cars: 4, gap: 2, spinCar: true, car: g => { g.cyl(.62, .5, .34, "#4f9ed9", 0, .34, 0, 0, 0, 0, 14); g.tor(.62, .06, "#fff", 0, .5, 0, PI / 2, 0, 0, 16); g.rider(-.25, .3, 0, 1); g.rider(.25, .3, 0, 2); g.rider(0, .3, .25, 4); } }); },
  loop(m) { coaster(m, { keys: [[0, .8], [.1, .8], [.27, 8], [.36, 1], [.6, 1], [.7, 3.2], [.8, 1], [.9, 1.6], [.96, .8], [1, .8]], loops: [.44, .555], R: 2, rail: "#2f7fd6", spine: "#ffd45e", post: "#f4f1ea", cars: 5, gap: 1.25, head: nose("#ffd45e", "#2f7fd6"), car: cart("#ffd45e", "#2f7fd6") }); },
  splash(m) { coaster(m, { keys: [[0, .8], [.06, .8], [.24, 7.4], [.33, 7], [.42, .6], [.52, .5], [.62, 4], [.72, 1.2], [.8, 2.4], [.9, 1], [1, .8]], laps: 2, inset: 1.7, ground: "#8cc3a0", rail: "#1f9bb5", spine: "#ffffff", post: "#d5edf2", cars: 4, gap: 1.4, head: nose("#1f9bb5", "#fff"), car: cart("#1f9bb5", "#fff"), extra: g => water(g, m.W - 3.4, m.D - 3.4, .32) }); },
  hang(m) { coaster(m, { keys: [[0, 2.3], [.08, 2.3], [.25, 9], [.35, 2.6], [.55, 2.6], [.67, 5], [.78, 2.5], [.88, 3.4], [.96, 2.3], [1, 2.3]], loops: [.43], R: 1.9, inv: true, rail: "#3a3350", spine: "#7a4fc0", post: "#c9b8ec", roof: "#3a3350", cars: 6, gap: 1.05, car: g => { g.box(.5, .1, .5, "#3a3350", 0, 1, 0); g.box(.1, .5, .1, "#3a3350", 0, .75, 0); g.box(1.2, .14, .4, "#7a4fc0", 0, .2, 0); g.box(1.2, .6, .1, "#7a4fc0", 0, .5, -.2); g.box(.7, .05, .4, "#3a3350", .85, .75, -.1, 0, 0, .25); g.box(.7, .05, .4, "#3a3350", -.85, .75, -.1, 0, 0, -.25); g.rider(-.3, .1, .05, 1); g.rider(.3, .1, .05, 2); } }); },
  launch(m) { coaster(m, { launch: true, keys: [[0, .8], [.2, .8], [.33, 12], [.36, 12], [.48, 1], [.66, 1], [.76, 4], [.86, 1.2], [.95, .8], [1, .8]], loops: [.57], R: 2, rail: "#e8332a", spine: "#22262f", post: "#3b404d", cars: 4, gap: 1.3, head: nose("#22262f", "#e8332a"), car: cart("#22262f", "#e8332a"), roof: "#22262f" }); },
  dive(m) { coaster(m, { keys: [[0, .8], [.08, .8], [.26, 11.5], [.33, 11.3], [.375, .7], [.46, .7], [.58, 6], [.66, 1.2], [.76, 1.2], [.86, 2.4], [.95, .8], [1, .8]], loops: [.7], R: 1.7, rail: "#e8892b", spine: "#7a4420", post: "#f0dfc0", cars: 3, gap: 1.5, car: g => { g.box(1.8, .3, .9, "#7a4420", 0, .3, 0); g.box(1.8, .5, .14, "#e8892b", 0, .6, -.4); g.add(new THREE.ConeGeometry(.3, .5, 4), "#f2d04a", 0, .4, .65, PI / 2); for (let i = 0; i < 4; i++) g.rider(-.66 + i * .44, .4, 0, i); } }); },
  hyper(m) { coaster(m, { keys: [[0, .8], [.04, .8], [.18, 14.5], [.2, 14.5], [.28, .9], [.36, 9], [.44, 1], [.51, 7], [.58, 1.1], [.65, 5.2], [.72, 1.1], [.79, 3.6], [.86, 1.1], [.91, 2], [.96, .8], [1, .8]], laps: 2, inset: 2.1, rail: "#b8339a", spine: "#ffd45e", post: "#f7e9f3", cars: 7, gap: 1.2, head: nose("#ffd45e", "#b8339a"), car: cart("#b8339a", "#ffd45e"), roof: "#b8339a" }); },
  // ---- מים ----
  swans(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#a9d08a", "#fff"); g.add(new THREE.CylinderGeometry(1, 1, .16, 28), "#d8c7a0", 0, .3, 0, 0, 0, 0, 3.1, 1, 2.1); g.add(new THREE.CylinderGeometry(1, 1, .18, 28), "#4fb3d9", 0, .32, 0, 0, 0, 0, 2.95, 1, 1.95); g.ball(.5, "#a9d08a", 0, .4, 0, 1.4, .4, 1); tree(g, 0, 0, .9); });
    const S = [0, 1, 2, 3, 4].map(i => m.part(null, 0, .4, 0, g => { g.ball(.42, "#fff", 0, .15, 0, .8, .6, 1.3); g.bar([0, .3, .4], [0, .9, .5], .07, "#fff"); g.ball(.14, "#fff", 0, .95, .55); g.cone(.06, .16, "#e8892b", 0, .93, .74); g.rider(0, .2, -.05, i); }, "s" + i % 3));
    m.tick = t => S.forEach((s, i) => { const a = t * .35 + i / 5 * TAU; s.position.set(Math.sin(a) * 2.2, .4 + Math.sin(t * 2 + i) * .03, Math.cos(a) * 1.35); s.rotation.y = a + PI / 2; });
    m.tick(0);
  },
  wslide(m) {
    const curves = [["#f2b134", 0], ["#e2574c", 1], ["#6bb36b", 2]].map(([c, i]) => { const a = []; for (let k = 0; k <= 40; k++) { const q = k / 40, b = q * TAU * (1 + i * .4); a.push([-1.9 + q * 4 + Math.sin(b) * .5, 4.6 - i * .5 - (4 - i * .5) * q ** .8, -1 + i * .95 + Math.cos(b) * .35 - .35]); } return [c, a]; });
    m.part(null, 0, 0, 0, g => { m.base(g, "#efe0b8", "#4f9ed9"); g.at(1.9, 0, 0, 0, g => water(g, 1.9, 3.8, .34)); g.box(1, 4.6, 3, "#fff", -2.4, 2.5, 0); g.box(1.2, .2, 3.2, "#4f9ed9", -2.4, 4.9, 0); for (const [c, a] of curves) for (let i = 0; i < 40; i++) g.bar(a[i], a[i + 1], .24, c, 6); });
    const K = curves.map(([, a], i) => [a, m.part(null, 0, 0, 0, g => g.rider(0, .1, 0, i), "k" + i)]);
    m.tick = t => K.forEach(([a, k], i) => { const q = (t * .4 + i * .33) % 1, f = q * 39.9, n = Math.floor(f); k.position.set(...a[n]); });
  },
  flume(m) {
    const P = cache["flume#P"] ??= circuit(m.W, m.D, [[0, .7], [.2, .7], [.45, 5], [.56, 5], [.68, .6], [1, .7]], { bank: 0 });
    m.part(null, 0, 0, 0, g => { m.base(g, "#8cbf78", "#b98a57"); const l = [...P, P[0]]; g.tube(l, .42, "#8a5c36", 0, .3); g.tube(l, .3, "#4fb3d9", 0, .1); for (let i = 0; i < P.length; i += 7) if (P[i].p.y > 1.1) g.bar([P[i].p.x, .1, P[i].p.z], [P[i].p.x, P[i].p.y - .5, P[i].p.z], .12, "#8a5c36", 6); g.at(-1.6, 0, 0, 0, g => { g.ball(1.5, "#9a948a", 0, .6, 0, 1.2, 1.5, .7, 7); g.ball(1, "#aaa59a", 1.6, .5, .1, 1.2, 1.2, .8, 7); }); tree(g, 2.6, 0, 1.3, "#3f8a4a"); });
    const B = [0, 1, 2, 3, 4].map(i => m.part(null, 0, 0, 0, g => { g.cyl(.32, .32, 1.3, "#a8703f", 0, .2, 0, PI / 2, 0, 0, 8); g.box(.4, .1, 1, "#5e3d20", 0, .42, 0); g.rider(0, .35, .25, i); g.rider(0, .35, -.25, i + 2); }, "b"));
    m.tick = t => B.forEach((b, i) => putOnTrack(b, P, t * 3.2 + i * P.L / 5)); m.tick(0);
  },
  rapids(m) {
    const P = cache["rapids#P"] ??= circuit(m.W, m.D, [[0, .4], [1, .4]], { wig: .1, margin: 2, bank: 0 });
    m.part(null, 0, 0, 0, g => { m.base(g, "#8cbf78", "#b98a57"); const l = [...P, P[0]]; g.tube(l, 1, "#cdb98d", 0, .92); g.tube(l, .82, "#55b9de", 0, .66); for (let i = 0; i < P.length; i += 9) { const q = P[i], s = i % 2 ? 1.05 : -1.05; g.ball(.35, "#9a948a", q.p.x + q.n.x * s, .4, q.p.z + q.n.z * s, 1, .8, 1.2, 6); if (i % 27 === 0) g.ball(.16, "!#f4fcff", q.p.x + q.n.x * .4, .52, q.p.z + q.n.z * .4, 1.6, .5, 1, 5); } g.ball(1.7, "#9a948a", 0, .5, 0, 1.4, 1.3, .8, 7); g.cone(1, 2.6, "#4f9a5a", -1.4, 2.6, 0, 7); g.cone(.9, 2.2, "#5fae5a", 1.2, 2.2, .2, 7); });
    const B = [0, 1, 2, 3, 4].map(i => m.part(null, 0, 0, 0, g => { g.tor(.55, .2, i % 2 ? "#e2574c" : "#f2b134", 0, .22, 0, PI / 2, 0, 0, 14); g.cyl(.45, .45, .1, "#333", 0, .14, 0); g.ring(4, .3, .15, (g, k) => g.rider(0, 0, 0, i + k)); }, "b" + i % 2));
    m.tick = t => B.forEach((b, i) => { putOnTrack(b, P, t * 2.6 + i * P.L / 5); b.rotation.set(0, t * 1.3 + i, 0); b.position.y += Math.sin(t * 5 + i) * .06; }); m.tick(0);
  },
  // ---- מקורה ----
  mirror(m) { m.part(null, 0, 0, 0, g => { const { w, d, h } = hall(m, g, "#c9b8ec", "#7a4fc0", 2.2); for (let i = 0; i < 5; i++) if (i !== 2) g.box(.5, 1.5, .08, "!#d5f3fb", -w / 2 + .4 + i * (w - .8) / 4, 1.2, d / 2 + .02); g.box(2.2, .7, .16, "#f2b134", 0, h + .7, d / 2); for (let i = 0; i < 6; i++) g.ball(.09, "!#fff3b0", -1 + i * .4, h + .7, d / 2 + .1, 1, 1, 1, 5); }); },
  arcade(m) { m.part(null, 0, 0, 0, g => { const { w, d, h } = hall(m, g, "#2f3560", "#1f2342", 2.3); g.box(w * .9, .5, .1, "!#ff5fa2", 0, h - .1, d / 2 + .04); g.box(w * .8, .1, .12, "!#5fe3ff", 0, h - .5, d / 2 + .04); for (const s of [-1, 1]) { g.box(.8, 1.1, .08, "!#ffd45e", s * 1.2, 1, d / 2 + .03); } g.at(0, h + .9, 0, 0, g => { g.box(1, .9, .3, "!#7bff9d", 0, 0, 0); g.box(.2, .2, .32, "#1f2342", -.22, .12, 0); g.box(.2, .2, .32, "#1f2342", .22, .12, 0); }); }); },
  haunt(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#6f7a5a", "#4a4456"); g.box(4.2, 3, 2.6, "#5d5470", 0, 1.7, -.2); g.add(new THREE.ConeGeometry(3.1, 1.8, 4), "#3a3350", 0, 4, -.2, 0, PI / 4, 0, 1.05, 1, .75); for (const s of [-1, 1]) { g.cyl(.6, .65, 4.2, "#6b6180", s * 2.2, 2.2, .6, 0, 0, 0, 8); g.cone(.85, 1.7, "#3a3350", s * 2.2, 5.1, .6, 8); g.box(.36, .5, .1, "!#c6ff6b", s * 2.2, 3.2, 1.2); g.box(.5, .7, .1, "!#ffb347", s * 1, 2.3, 1.12); } g.box(1.1, 1.7, .12, "#1c1826", 0, 1.1, 1.12); g.bar([2.4, .2, -1.6], [2.6, 1.8, -1.5], .1, "#4a3a2c"); });
    const G = m.part(null, 0, 3, 1.5, g => { g.ball(.35, "!#eefcff", 0, 0, 0, 1, 1.2, 1); g.cone(.36, .5, "!#eefcff", 0, -.3, 0, 8); g.ball(.06, "#222", -.12, .08, .32); g.ball(.06, "#222", .12, .08, .32); });
    m.tick = (t, p) => { G.visible = p > 0; G.position.set(Math.sin(t) * 2, 3 + Math.sin(t * 2.3) * .7, 1.7); };
  },
  cinema(m) { m.part(null, 0, 0, 0, g => { const { d, h } = hall(m, g, "#a8323a", "#7a1f28", 3); g.box(3, 1.4, .14, "!#bfe8f5", 0, h - .4, d / 2 + .04); g.box(3.3, .14, .2, "#f1cf6b", 0, h + .4, d / 2 + .05); g.box(2.2, .3, .9, "#f1cf6b", 0, 2, d / 2 + .3); for (let i = 0; i < 6; i++) g.ball(.08, "!#fff3b0", -1 + i * .4, 2, d / 2 + .78, 1, 1, 1, 5); }); },
  dome(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#59608a", "#aab4e8"); g.cyl(2, 2.1, .9, "#e9eef5", 0, .7, 0, 0, 0, 0, 24); g.dome(2, "#33407a", 0, 1.1, 0, 24); for (let i = 0; i < 26; i++) { const a = i * 2.4, e = .15 + (i * .37 % 1) * 1.2; g.ball(.06, i % 3 ? "!#fff3b0" : "!#8fe0ff", Math.cos(a) * Math.cos(e) * 2, 1.1 + Math.sin(e) * 2, Math.sin(a) * Math.cos(e) * 2, 1, 1, 1, 4); } g.box(1, 1, .3, "#22284a", 0, .8, 2.05); });
    const r = m.part(null, 0, 3.6, 0, g => { g.ball(.4, "#f2b134", 0, 0, 0); g.tor(.68, .07, "!#ffd9a0", 0, 0, 0, 1.2); }); m.tick = t => r.rotation.y = t;
  },
  aqua(m) { m.part(null, 0, 0, 0, g => { const { w, d, h } = hall(m, g, "#e4f1f4", "#2f7f9e", 2.2); g.cyl(d / 2, d / 2, w * .8, "!#69c8e6", 0, h + .3, 0, 0, 0, PI / 2, 20); for (const s of [-1, 1]) g.box(1.4, 1.2, .1, "!#3fa9cf", s * 1.6, 1.4, d / 2 + .03); for (let i = 0; i < 5; i++) g.at(-1.7 + i * .85, h + .7, d / 2 - .1, 0, g => { g.ball(.2, ["#f2b134", "#e2574c", "#fff"][i % 3], 0, 0, 0, 1.5, 1, .6, 6); g.box(.04, .26, .2, "#e8892b", .32, 0, 0); }); }); },
  stage(m) {
    m.part(null, 0, 0, 0, g => { m.base(g, "#b9cf9a", "#d64f8b"); g.box(4.4, .6, 1.8, "#8a5c36", 0, .5, -1); g.box(4.6, 2.6, .2, "#5b2a5e", 0, 2, -1.9); for (const s of [-1, 1]) { g.box(.7, 2.6, .5, "#d64f8b", s * 2.1, 2, -1.5); g.cyl(.1, .1, 3.4, "#ccc", s * 2.4, 1.9, -.1); } g.box(5.2, .3, 2.2, "#d64f8b", 0, 3.6, -1); for (let i = 0; i < 7; i++) g.ball(.13, ["!#ffe08a", "!#8fe0ff", "!#ff8fa3"][i % 3], -2.1 + i * .7, 3.4, .1, 1, 1, 1, 6); for (let r = 0; r < 2; r++) { g.box(4.4, .14, .3, "#c9a26b", 0, .6, .7 + r * .7); for (let i = 0; i < 8; i++) g.rider(-1.9 + i * .54, .6, .7 + r * .7, i + r); } });
    const a = [-1, 0, 1].map(i => m.part(null, i * 1.1, .85, -.9, g => { g.box(.36, .5, .26, "#ffd45e", 0, .45, 0); g.ball(.18, "#f0c6a0", 0, .88, 0); g.cone(.2, .3, "#d64f8b", 0, 1.15, 0, 8); g.box(.3, .3, .2, "#333", 0, .12, 0); }, "actor"));
    m.tick = (t, p) => a.forEach((k, i) => { k.position.y = .85 + (p ? Math.abs(Math.sin(t * 4 + i)) * .35 : 0); k.rotation.y = p ? Math.sin(t * 2 + i) : 0; });
  },
  // ---- שירותים ונוף ----
  wc(m) { m.part(null, 0, 0, 0, g => { g.box(3.8, .08, 1.9, "#cfc3ab", 0, .04, 0); g.box(3, 1.7, 1.1, "#dceaf0", 0, .9, 0); g.box(3.3, .2, 1.4, "#4f7fa8", 0, 1.85, 0); g.box(.5, 1.2, .06, "#4f9ed9", -.8, .7, .56); g.box(.5, 1.2, .06, "#e889a8", .8, .7, .56); for (const [x, c] of [[-.8, "#4f9ed9"], [.8, "#e889a8"]]) { g.ball(.12, c, x, 2.5, .3); g.cone(.18, .4, c, x, 2.2, .3, 8); } }); },
  aid(m) { m.part(null, 0, 0, 0, g => { g.box(1.9, .08, 1.9, "#cfc3ab", 0, .04, 0); g.box(1.2, 1.4, 1.1, "#fff", 0, .75, 0); g.box(1.4, .16, 1.3, "#3fa66b", 0, 1.5, 0); g.box(.2, .6, .1, "!#3fd07f", 0, 2, 0); g.box(.6, .2, .1, "!#3fd07f", 0, 2, 0); }); },
  bench(m) { m.part(null, 0, 0, 0, g => { g.box(1.5, .1, .5, "#b0713c", 0, .42, 0); g.box(1.5, .4, .08, "#b0713c", 0, .75, -.24); for (const s of [-1, 1]) g.box(.1, .4, .46, "#4a4f5c", s * .6, .2, 0); }); },
  bin(m) { m.part(null, 0, 0, 0, g => { g.cyl(.3, .26, .7, "#3f7f6a", 0, .36, 0); g.cyl(.34, .34, .1, "#f2b134", 0, .75, 0); g.dome(.3, "#3f7f6a", 0, .78, 0, 10); }); },
  lamp(m) { m.part(null, 0, 0, 0, g => { g.cyl(.12, .2, .3, "#3b404d", 0, .15, 0); g.cyl(.06, .07, 2.6, "#3b404d", 0, 1.4, 0, 0, 0, 0, 6); for (const s of [-1, 1]) { g.bar([0, 2.5, 0], [s * .45, 2.6, 0], .04, "#3b404d"); g.ball(.2, "!#ffeeb5", s * .45, 2.45, 0, 1, 1, 1, 8); } }); },
  oak(m) { m.part(null, 0, 0, 0, g => tree(g, 0, 0, 1.5)); },
  pine(m) { m.part(null, 0, 0, 0, g => { g.cyl(.12, .16, .7, "#7a5636", 0, .35, 0, 0, 0, 0, 6); g.cone(.85, 1.3, "#3f8a4f", 0, 1.2, 0, 8); g.cone(.65, 1.1, "#4b9a5a", 0, 1.9, 0, 8); g.cone(.42, .9, "#5aac68", 0, 2.5, 0, 8); }); },
  palm(m) { m.part(null, 0, 0, 0, g => { for (let i = 0; i < 6; i++) g.cyl(.12, .15, .55, i % 2 ? "#a87f4f" : "#97703f", Math.sin(i * .25) * .2, .28 + i * .5, 0, 0, 0, 0, 7); g.at(.2, 3.1, 0, 0, g => g.ring(7, 0, 0, g => { g.bar([0, 0, 0], [0, .25, .7], .07, "#4fa555"); g.bar([0, .25, .7], [0, -.25, 1.3], .06, "#5fb563"); })); g.ball(.12, "#7a5636", .3, 2.95, .1); }); },
  bush(m) { m.part(null, 0, 0, 0, g => { g.box(.9, .24, .9, "#c98a5e", 0, .12, 0); g.ball(.48, "#4f9a5a", 0, .6, 0, 1, 1, 1, 9); g.ball(.34, "#5fae66", 0, 1.2, 0, 1, 1, 1, 8); g.ball(.2, "#76bb70", 0, 1.62, 0, 1, 1, 1, 7); }); },
  flowers(m) { m.part(null, 0, 0, 0, g => { g.box(1.6, .2, 1.6, "#d9c7a5", 0, .1, 0); g.box(1.4, .22, 1.4, "#6b4a2f", 0, .13, 0); for (let i = 0; i < 25; i++) { const x = (i % 5 - 2) * .27, z = (Math.floor(i / 5) - 2) * .27; g.ball(.12, ["#e2574c", "#f2b134", "#e889a8", "#fff", "#a86cc1"][Math.max(Math.abs(i % 5 - 2), Math.abs(Math.floor(i / 5) - 2)) * 2 % 5], x, .38, z, 1, .8, 1, 5); } }); },
  rock(m) { m.part(null, 0, 0, 0, g => { g.ball(.6, "#9a948a", -.2, .3, 0, 1, .8, .9, 6); g.ball(.4, "#aaa59a", .4, .2, .3, 1, .8, 1, 6); g.ball(.2, "#6bb36b", -.5, .15, .5, 1.3, .6, 1, 5); }); },
  flags(m) { m.part(null, 0, 0, 0, g => { [["#e2574c", -.5], ["#f2b134", 0], ["#4f9ed9", .5]].forEach(([c, x], i) => { const h = 2.4 + i % 2 * .5; g.cyl(.04, .04, h, "#f4f1ea", x, h / 2, 0, 0, 0, 0, 5); g.add(new THREE.ConeGeometry(.24, .7, 3), c, x + .35, h - .25, 0, 0, 0, -PI / 2, 1, 1, .2); }); }); },
  statue(m) { m.part(null, 0, 0, 0, g => { g.box(1.1, .4, 1.1, "#d9d3c7", 0, .2, 0); g.box(.7, .7, .7, "#e9e4da", 0, .7, 0); g.at(0, 1.75, 0, 0, g => { for (let i = 0; i < 5; i++) g.at(0, 0, 0, 0, g => g.add(new THREE.ConeGeometry(.24, .75, 4), "#f1c04a", 0, .4, 0, 0, 0, 0, 1, 1, .5), i / 5 * TAU); g.ball(.3, "#f1c04a", 0, 0, 0, 1, 1, .5); }); }); },
  fountain(m) {
    m.part(null, 0, 0, 0, g => { g.cyl(1.7, 1.8, .5, "#e4dccb", 0, .25, 0, 0, 0, 0, 24); g.cyl(1.5, 1.5, .1, "#58bfe3", 0, .5, 0, 0, 0, 0, 24); g.cyl(.2, .3, 1.2, "#e4dccb", 0, .9, 0); g.cyl(.8, .4, .24, "#e4dccb", 0, 1.5, 0, 0, 0, 0, 18); g.cyl(.7, .7, .06, "#58bfe3", 0, 1.63, 0, 0, 0, 0, 18); });
    const j = m.part(null, 0, 1.6, 0, g => { g.ring(8, 0, 0, g => { g.bar([0, 0, 0], [0, .7, .3], .05, "!#d9f4ff", 4); g.bar([0, .7, .3], [0, -.9, 1], .04, "!#d9f4ff", 4); }); g.cone(.12, 1.2, "!#eefbff", 0, .6, 0, 6); });
    m.always = true; m.tick = t => { j.scale.set(1, .9 + Math.sin(t * 5) * .1, 1); j.rotation.y = t * .3; };
  },
  pond(m) { m.part(null, 0, 0, 0, g => { g.add(new THREE.CylinderGeometry(1.7, 1.75, .16, 20), "#bfae88", 0, .08, 0); g.add(new THREE.CylinderGeometry(1.5, 1.5, .18, 20), "#4fb3d9", 0, .09, 0); for (let i = 0; i < 5; i++) g.cyl(.22, .22, .04, "#5fae5a", Math.sin(i * 2.2) * .9, .2, Math.cos(i * 2.2) * .8, 0, 0, 0, 8); g.ball(.12, "#f4a6c0", .5, .28, -.6); g.ball(.3, "#9a948a", -1.4, .2, .8, 1, .7, 1, 6); g.ball(.36, "#4f9a5a", 1.3, .3, -1, 1, 1, 1, 7); }); },
  clock(m) { m.part(null, 0, 0, 0, g => { g.box(2.4, .5, 2.4, "#d9d3c7", 0, .25, 0); g.box(1.4, 5, 1.4, "#c8694a", 0, 3, 0); for (const x of [-.7, .7]) for (const z of [-.7, .7]) g.box(.2, 5, .2, "#f0dfc0", x, 3, z); g.box(1.8, 1.5, 1.8, "#f0dfc0", 0, 6.1, 0); for (let i = 0; i < 4; i++) g.at(0, 6.1, 0, i * PI / 2, g => { g.cyl(.55, .55, .08, "!#fff6d6", 0, 0, .92, PI / 2, 0, 0, 16); g.box(.06, .4, .03, "#333", 0, .15, .98); g.box(.28, .06, .03, "#333", .1, 0, .98); }); g.add(new THREE.ConeGeometry(1.45, 1.9, 4), "#3f7f6a", 0, 7.8, 0, 0, PI / 4); g.ball(.14, "!#ffd45e", 0, 8.8, 0); }); },
};
function dropTower(m, H, R, c1, c2, f) {
  m.part(null, 0, 0, 0, g => { m.base(g, "#d7d0c2", c1); for (const x of [-1, 1]) for (const z of [-1, 1]) g.box(.13, H, .13, c1, x * R * .6, H / 2, z * R * .6); for (let y = .8; y < H; y += 1) for (const s of [-1, 1]) { g.bar([-R * .6, y, s * R * .6], [R * .6, y + .8, s * R * .6], .04, c2, 4); g.bar([s * R * .6, y, -R * .6], [s * R * .6, y + .8, R * .6], .04, c2, 4); } g.box(R * 2, .4, R * 2, c1, 0, H, 0); g.ball(.25, "!#ff6b5e", 0, H + .4, 0); });
  const c = m.part(null, 0, .7, 0, g => { for (let i = 0; i < 4; i++) g.at(0, 0, 0, i * PI / 2, g => { g.box(R * 2 + .3, .14, .4, c2, 0, 0, R + .1); g.box(R * 2 + .3, .7, .1, c1, 0, .4, R - .06); g.box(R * 2, .06, .06, "!#ffe08a", 0, .82, R); for (const s of [-1, 1]) g.rider(s * R * .5, .06, R + .15, i + s + 1); }); });
  m.tick = (t, p) => c.position.y = .7 + (H - 2) * f(p, t);
}
function boat(m, c1, c2, f, H = 4.2) {
  m.part(null, 0, 0, 0, g => { m.base(g, "#cfe0e6", c2); for (const z of [-1, 1]) for (const s of [-1, 1]) g.bar([s * 1.7, .2, z], [0, H, z], .13, c2, 6); g.cyl(.2, .2, 2.2, "#f4f1ea", 0, H, 0, PI / 2); });
  const b = m.part(null, 0, H, 0, g => { for (const s of [-1, 1]) g.bar([0, 0, 0], [s * 1.2, -2.6, 0], .08, "#f4f1ea"); g.box(3, .5, 1, c1, 0, -2.9, 0); g.box(2.4, .3, .8, c1, 0, -3.25, 0); for (const s of [-1, 1]) { g.box(.8, .5, .9, c1, s * 1.7, -2.65, 0, 0, 0, s * .5); g.bar([s * 1.95, -2.5, 0], [s * 2.4, -1.7, 0], .1, c2); g.ball(.18, "!#ffe08a", s * 2.42, -1.6, 0); } g.box(3.1, .1, 1.1, c2, 0, -2.65, 0); for (let i = 0; i < 5; i++) for (const z of [-.25, .25]) g.rider(-1.2 + i * .6, -2.7, z, i + (z > 0 ? 2 : 0)); });
  m.tick = (t, p) => b.rotation.z = f(p);
}
const engine = c => g => { g.box(.6, .16, 1.2, "#2f3548", 0, .2, 0); g.cyl(.26, .26, .75, c, 0, .52, .2, PI / 2); g.box(.58, .62, .42, c, 0, .6, -.38); g.box(.7, .08, .56, "#f2b134", 0, .95, -.38); g.cyl(.12, .07, .3, "#2f3548", 0, .9, .42); g.ball(.09, "!#fff3b0", 0, .55, .6, 1, 1, 1, 6); for (const s of [-1, 1]) for (const z of [-.35, .05, .42]) g.cyl(.15, .15, .06, "#f2b134", s * .3, .16, z, 0, 0, PI / 2, 10); };
const wagon = c => g => { g.box(.7, .34, 1.05, c, 0, .4, 0); g.box(.76, .06, 1.1, "#fff", 0, .6, 0); for (const s of [-1, 1]) for (const z of [-.3, .3]) { g.cyl(.12, .12, .06, "#2f3548", s * .3, .14, z, 0, 0, PI / 2, 8); } g.rider(0, .35, .22, 1); g.rider(0, .35, -.25, 2); };
function trainOn(m, P, n, gap, c, speed) {
  const C = [m.part(null, 0, 0, 0, engine(c), "eng")]; for (let i = 1; i <= n; i++) C.push(m.part(null, 0, 0, 0, wagon(SHIRTS[i % 5]), "w" + i));
  m.tick = t => C.forEach((k, i) => putOnTrack(k, P, t * speed - i * gap)); m.tick(0);
}
// הרכבת שמקיפה את הפארק
export function parkTrain(P) { const m = new Model("station"); trainOn(m, P, 5, 1.9, "#2f7f6a", 1); m.root.children.forEach(c => c.scale.setScalar(1.5)); return m; }

/* ---------- דוכנים ---------- */
const topper = {
  drinks: g => { g.cyl(.3, .22, .7, "#e2574c", 0, .35, 0); g.cyl(.32, .32, .07, "#fff", 0, .72, 0); g.bar([.05, .7, 0], [.2, 1.15, 0], .035, "#f2b134"); },
  burger: g => { g.cyl(.42, .42, .16, "#d99a4e", 0, .1, 0); g.cyl(.46, .46, .1, "#6b3d22", 0, .24, 0); g.cyl(.48, .48, .06, "#6bb36b", 0, .33, 0); g.dome(.44, "#e0a75a", 0, .36, 0, 12); },
  icecream: g => { g.add(new THREE.ConeGeometry(.24, .7, 10), "#d9a45e", 0, .35, 0, PI); g.ball(.28, "#f7a8c0", 0, .8, 0); g.ball(.22, "#fff4dc", 0, 1.1, 0); g.ball(.07, "#d8332a", 0, 1.32, 0); },
  popcorn: g => { g.cyl(.32, .22, .6, "#e2574c", 0, .3, 0, 0, 0, 0, 8); for (let i = 0; i < 9; i++) g.ball(.12, "#fff3c4", Math.sin(i * 2.4) * .2, .65 + (i % 3) * .08, Math.cos(i * 2.4) * .2, 1, 1, 1, 5); },
  pizza: g => { g.cyl(.55, .55, .08, "#d99a4e", 0, .5, 0, 1.2, 0, 0, 18); g.cyl(.47, .47, .1, "#f4c04e", 0, .5, .01, 1.2, 0, 0, 18); for (const [x, y] of [[0, .7], [-.22, .4], [.24, .42], [.02, .3]]) g.ball(.09, "#c23a26", x, y, .1, 1, 1, .5, 6); },
  falafel: g => { g.dome(.42, "#ecd3a0", 0, .1, 0, 12); g.add(new THREE.SphereGeometry(.42, 12, 6, 0, TAU, PI / 2, PI / 2), "#ecd3a0", 0, .42, 0); for (let i = 0; i < 4; i++) g.ball(.15, "#8a5a2c", -.25 + i * .17, .62, 0); g.ball(.1, "#6bb36b", .1, .74, .1); },
  candy: g => { g.cyl(.03, .05, .7, "#fff", 0, .35, 0); g.ball(.38, "#f7a8d0", 0, .9, 0); g.ball(.26, "#fac0de", .18, 1.1, .05); },
  coffee: g => { g.cyl(.32, .24, .5, "#fff", 0, .3, 0); g.tor(.15, .04, "#fff", .34, .32, 0); g.cyl(.28, .28, .04, "#6b3d22", 0, .55, 0); },
  balloons: g => { [["#e2574c", -.3, .9], ["#f2b134", .3, .8], ["#4f9ed9", 0, 1.3], ["#6bb36b", -.05, .7]].forEach(([c, x, y]) => { g.ball(.26, c, x, y, 0, 1, 1.2, 1, 8); g.bar([x, y - .3, 0], [0, 0, 0], .012, "#fff", 3); }); },
  hats: g => { g.cyl(.55, .55, .06, "#f2d08a", 0, .3, 0, 0, 0, 0, 16); g.dome(.32, "#f2d08a", 0, .32, 0, 12); g.cyl(.33, .33, .08, "#e2574c", 0, .38, 0); },
};
const STALL = { drinks: "#e2574c", burger: "#e8892b", icecream: "#f08db0", popcorn: "#d8453c", pizza: "#4f9a5a", falafel: "#3f8f7a", candy: "#b98be0", coffee: "#7a5636", balloons: "#4f9ed9", hats: "#e0a63a" };
for (const k in STALL) M[k] = m => { m.part(null, 0, 0, 0, g => {
  const c = STALL[k]; g.box(1.9, .08, 1.9, "#cfc3ab", 0, .04, 0); g.box(1.2, .8, 1, c, 0, .46, 0); g.box(1.3, .08, 1.15, "#fff6e4", 0, .88, 0); for (const x of [-.55, .55]) g.box(.08, 1, .08, "#fff", x, 1.3, -.4); g.box(1.2, 1, .06, "#f7e9cf", 0, 1.3, -.44);
  for (let i = 0; i < 5; i++) g.box(.3, .08, 1.35, i % 2 ? "#fff" : c, -.6 + i * .3, 1.86, .05, .18); g.ball(.18, "#f0c6a0", 0, 1.4, -.1); g.box(.34, .36, .22, "#fff", 0, 1.08, -.1); g.box(.3, .08, .28, c, 0, 1.56, -.08);
  g.at(0, 1.95, 0, 0, topper[k]);
}); };
M.cafeteria = m => { m.part(null, 0, 0, 0, g => { g.box(5.8, .1, 3.8, "#d9cbb0", 0, .05, 0); g.box(4.6, 1.9, 1.5, "#fff0d2", 0, 1, -.6); g.box(4.9, .24, 1.9, "#d8453c", 0, 2.05, -.6); for (let i = 0; i < 12; i++) g.box(.4, .08, .9, i % 2 ? "#fff" : "#d8453c", -2.2 + i * .4, 1.75, .45, .35); for (const x of [-1.3, .1, 1.5]) g.box(1, .7, .06, "!#ffe9a8", x, 1.15, .17); g.at(0, 2.2, -.6, 0, g => { g.box(2, .8, .14, "#f2b134", 0, .5, 0); g.cyl(.3, .3, .08, "#fff", 0, .5, .1, PI / 2); g.box(.06, .5, .06, "#888", -.5, .5, .1); g.box(.06, .5, .06, "#888", .5, .5, .1); }); for (const x of [-1.8, 0, 1.8]) { g.cyl(.36, .36, .06, "#fff", x, .6, 1); g.cyl(.04, .04, 1.6, "#b98a57", x, .85, 1, 0, 0, 0, 5); g.cone(.75, .4, "#d8453c", x, 1.75, 1, 8); } }); };
M.gifts = m => { m.part(null, 0, 0, 0, g => { g.box(3.8, .1, 3.8, "#d9cbb0", 0, .05, 0); g.box(2.5, 1.8, 2.3, "#f7e3b5", 0, 1, 0); g.box(2.8, .2, 2.6, "#8d5fb3", 0, 2, 0); for (const s of [-1, 1]) g.box(.7, .8, .06, "!#ffe9a8", s * .75, 1.1, 1.17); g.box(.6, 1.3, .08, "#8d5fb3", 0, .75, 1.16); g.at(0, 2.1, 0, 0, g => { g.box(1, .8, 1, "#e2574c", 0, .4, 0); g.box(.2, .84, 1.04, "#ffd45e", 0, .4, 0); g.box(1.04, .84, .2, "#ffd45e", 0, .4, 0); g.tor(.2, .06, "#ffd45e", -.2, .95, 0); g.tor(.2, .06, "#ffd45e", .2, .95, 0); }); }); };

export function build(type) { const m = new Model(type); M[type](m); return m; }
