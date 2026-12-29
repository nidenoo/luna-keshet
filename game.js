import * as THREE from "three";
import { CONFIG, CATS, ITEMS, STAFF, WEATHER, DAYS, DAY_PULL, GOALS } from "./data.js?v=2";
import { build, bakeGeo, solidMat, finishTrack, parkTrain } from "./models.js?v=2";

const $ = id => document.getElementById(id), rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)], clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = n => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US"), num = n => `<span class="num">${n}</span>`;

/* ============ 1. מצב המשחק ============ */
const N = 40, P = 8, T = 2, GATE = { i: 20, j: 39 }, SAVE = "luna-keshet-v1";
const S = {
  cash: CONFIG.startCash, ticket: CONFIG.startTicket, day: 0, time: 0, rep: 55, loan: 0, weather: "sun", next: "sun", ad: 0, show: 0, land: ["2,4", "2,3"], paths: [], objs: [], staff: { cleaner: 0, mechanic: 0, clown: 0, guard: 0, inventor: 0 },
  known: Object.keys(ITEMS).filter(k => !ITEMS[k].rp), research: null, points: {}, goal: 0, total: 0, best: 0, books: [], id: 1,
};
const blankBook = () => ({ ticket: 0, rides: 0, shops: 0, wages: 0, upkeep: 0, build: 0, other: 0, guests: 0 });
let book = blankBook(), complaints = {}, lastComplaints = {}, warming = false;
const objs = new Map(), guests = [], crew = [], litter = new Map(), vandals = () => guests.filter(g => g.rowdy && g.inside);
const occ = new Int32Array(N * N), beauty = new Float32Array(N * N), binNear = new Uint8Array(N * N), K = (i, j) => j * N + i, inside = (i, j) => i >= 0 && j >= 0 && i < N && j < N;
const wx = i => (i - N / 2 + .5) * T, tile = x => Math.floor(x / T + N / 2), owned = (i, j) => inside(i, j) && S.land.includes((i >> 3) + "," + (j >> 3)), isPath = (i, j) => inside(i, j) && occ[K(i, j)] === -1;
const NB = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const complain = k => { complaints[k] = (complaints[k] || 0) + 1; };
function money(n, k) { S.cash += n; if (k) book[k] += n; }

/* ---- מפות מרחק: לכל יעד מחושב פעם אחת כמה צעדים אליו מכל אריח ---- */
let fields = new Map();
function field(t) {
  let f = fields.get(t); if (f) return f;
  f = new Int16Array(N * N).fill(-1); if (occ[t] !== -1) { fields.set(t, f); return f; } f[t] = 0; const q = [t];
  for (let h = 0; h < q.length; h++) { const c = q[h], i = c % N, j = (c - i) / N; for (const [a, b] of NB) if (isPath(i + a, j + b)) { const n = K(i + a, j + b); if (f[n] < 0) { f[n] = f[c] + 1; q.push(n); } } }
  fields.set(t, f); return f;
}
const gateField = () => field(K(GATE.i, GATE.j));
const cells = o => { const r = []; for (let a = 0; a < o.w; a++) for (let b = 0; b < o.d; b++) r.push([o.i + a, o.j + b]); return r; };
function access(o) { // אריח השביל שממנו נכנסים
  const g = gateField(); let best = -1, bd = 1e9;
  for (const [i, j] of cells(o)) for (const [a, b] of NB) if (isPath(i + a, j + b)) { const k = K(i + a, j + b); if (g[k] >= 0 && g[k] < bd) { bd = g[k]; best = k; } }
  return best;
}
function refresh() { // אחרי כל שינוי במפה
  fields = new Map(); beauty.fill(0); binNear.fill(0);
  for (const o of objs.values()) {
    const it = ITEMS[o.type]; o.gate = access(o); if (it.kind !== "decor") { o.s0 = o.gate < 0 ? 0 : nearestS(o); }
    const b = it.beauty || 0, r = o.type === "bin" ? 3 : 2 + (b > 5) + (b > 10), cx = o.i + (o.w - 1) / 2, cy = o.j + (o.d - 1) / 2;
    if (b || o.type === "bin") for (let i = Math.floor(cx - r); i <= cx + r; i++) for (let j = Math.floor(cy - r); j <= cy + r; j++) if (inside(i, j)) { if (b) beauty[K(i, j)] += b; else binNear[K(i, j)] = 1; }
  }
  for (const g of guests) if (g.target && !objs.has(g.target)) release(g);
  score();
}
let V = 0;
function score() { // ערך הפארק. מתקן כפול שווה פחות
  const by = {}; V = 0; let deco = 0;
  for (const o of objs.values()) { const it = ITEMS[o.type]; if (it.kind === "ride" && o.gate >= 0) { const n = by[o.type] = (by[o.type] || 0) + 1; V += it.fun * (1 + .2 * (o.lvl - 1)) * .55 ** (n - 1) * (o.broken ? .3 : 1); } else if (it.kind === "shop" && o.gate >= 0) V += 3; else if (it.beauty) deco += it.beauty * .5; }
  V += Math.min(deco, 15 + V * .25);
}
const fair = () => 5 + V ** .8 * .27;
function demand() { // כמה מבקרים רוצים להיות בפארק
  const r = S.ticket / fair(), price = r < 1 ? 1 + (1 - r) * .45 : Math.max(.02, 1 - (r - 1) * 1.15), hour = S.time / CONFIG.dayLength, night = hour > .72 ? .55 : 1;
  return Math.min(CONFIG.maxGuests, V * .62 * (.3 + S.rep / 72) * price * WEATHER[S.weather].pull * DAY_PULL[S.day % 7] * (S.ad > 0 ? CONFIG.adBoost : 1) * (S.show ? 1.25 : 1) * night);
}

/* ============ 2. סצנה ============ */
let light = false; try { light = localStorage.getItem("luna-boot") === "1" || /[?&]light/.test(location.search); localStorage.setItem("luna-boot", "1"); } catch (e) {}
const renderer = new THREE.WebGLRenderer({ antialias: !light }); let ratio = light ? 1 : Math.min(devicePixelRatio, 2);
renderer.setPixelRatio(ratio); renderer.shadowMap.enabled = !light; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; document.body.prepend(renderer.domElement);
renderer.domElement.addEventListener("webglcontextlost", () => bootFail("הגרפיקה כבדה מדי לטלפון. רעננו, והמשחק יעלה במצב קל."));
const scene = new THREE.Scene(), sky = new THREE.Color("#a9d6e8"); scene.background = sky; scene.fog = new THREE.Fog(sky, 90, 230);
const camera = new THREE.PerspectiveCamera(36, 1, 1, 400), cam = { x: 1, z: 31, d: 46, yaw: .6, ty: .6 };
const hemi = new THREE.HemisphereLight("#fff6e6", "#93a48c", 1.7), sun = new THREE.DirectionalLight("#ffeccb", 2); scene.add(hemi, sun, sun.target); sun.castShadow = true; sun.shadow.mapSize.set(light ? 512 : 1536, light ? 512 : 1536); sun.shadow.bias = -.0012; sun.shadow.normalBias = .05;
const world = new THREE.Group(), landG = new THREE.Group(); scene.add(world, landG);
const plane = (w, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: c })); m.position.set(x, y, z); m.receiveShadow = true; return m; };
scene.add(plane(400, 400, "#7fae62", 0, -.06, 0), plane(400, 9, "#6d7280", 0, -.02, 52), plane(60, 5.4, "#d9cdb4", 1, -.01, 43.6));
const tint = new THREE.MeshLambertMaterial();
function inst(geo, max, mat = solidMat, shadow = true) { const m = new THREE.InstancedMesh(geo, mat === tint ? tint.clone() : mat, max); if (mat === tint) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3); m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m; }
const pathM = inst(bakeGeo("path", g => { g.box(2, .08, 2, "#e8d9b8", 0, 0, 0); for (const x of [-.5, .5]) for (const z of [-.5, .5]) g.box(.92, .1, .92, (x > 0) === (z > 0) ? "#f3e6c8" : "#ecdcb9", x, 0, z); }).solid, N * N, solidMat, false);
const fenceM = inst(bakeGeo("fence", g => { g.box(2, .08, .07, "#fff", 0, .7, 0); g.box(2, .08, .07, "#fff", 0, .35, 0); for (const x of [-.75, -.25, .25, .75]) g.box(.13, .95, .06, "#fff", x, .48, 0); }).solid, 700);
const trashM = inst(bakeGeo("trash", g => { g.box(.24, .1, .18, "#fff", 0, .1, 0, 0, .4); g.cyl(.08, .07, .2, "#d8453c", .25, .12, .16, 1.4); g.box(.16, .04, .16, "#e0a63a", -.22, .08, .2); }).solid, 500, solidMat, false);
const wildM = inst(bakeGeo("wild", g => { g.cyl(.14, .2, 1, "#6f5235", 0, .5, 0, 0, 0, 0, 5); g.ball(1, "#548f4c", 0, 1.8, 0, 1, 1.1, 1, 6); g.ball(.65, "#67a659", .4, 2.5, .2, 1, 1, 1, 5); }).solid, 700);
{ // שער, חניון וכביש
  const G = bakeGeo("gate", g => { for (const s of [-1, 1]) { g.box(1.3, 4.4, 1.3, "#d8453c", s * 2.9, 2.2, 0); g.box(1.5, .3, 1.5, "#fff4dc", s * 2.9, 4.5, 0); g.cone(1, 1.8, "#ffc94d", s * 2.9, 5.5, 0, 8); g.ball(.2, "!#fff3b0", s * 2.9, 6.5, 0); g.box(1.6, 1.8, 1.6, "#4f9ed9", s * 4.7, .9, .3); g.box(1.9, .2, 1.9, "#fff4dc", s * 4.7, 1.9, .3); g.box(.9, .7, .1, "!#ffe9a8", s * 4.7, 1.2, 1.12); }
    ["#e2574c", "#f2913b", "#ffd04a", "#6bb36b", "#4f9ed9", "#8d5fb3"].forEach((c, i) => g.add(new THREE.TorusGeometry(3.3 - i * .24, .13, 6, 24, Math.PI), c, 0, 4.1, 0)); for (let i = 0; i < 9; i++) { const a = i / 8 * Math.PI; g.ball(.12, "!#ffffff", Math.cos(a) * 3.55, 4.1 + Math.sin(a) * 3.55, .1, 1, 1, 1, 5); } });
  for (const k in G) { const m = new THREE.Mesh(G[k], k === "glow" ? new THREE.MeshBasicMaterial({ vertexColors: true }) : solidMat); m.position.set(1, 0, 40.4); m.castShadow = true; scene.add(m); }
  const lot = bakeGeo("lot", g => { for (let i = 0; i < 24; i++) { const x = -34 + i * 2.9, c = ["#d8453c", "#4f9ed9", "#f4f1ea", "#3c4668", "#f2b134", "#6bb36b"][i * 7 % 6]; if (i % 5 === 3) continue; g.box(1.4, .5, 2.7, c, x, .5, 60); g.box(1.2, .45, 1.4, "#2f3a4c", x, .95, 60.1); for (const s of [-1, 1]) for (const z of [-.8, .8]) g.cyl(.3, .3, .2, "#22252c", x + s * .65, .3, 60 + z, 0, 0, Math.PI / 2, 8); } for (let i = 0; i < 30; i++) g.box(2, .02, .16, "#f4f1ea", -87 + i * 6, 0, 52); });
  scene.add(plane(76, 7, "#7f8492", 0, -.015, 60)); const m = new THREE.Mesh(lot.solid, solidMat); m.castShadow = true; scene.add(m);
}
const M4 = new THREE.Matrix4(), QQ = new THREE.Quaternion(), VV = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0), CC = new THREE.Color();
const setAt = (m, x, y, z, ry = 0, s = 1) => { M4.compose(VV.set(x, y, z), QQ.setFromAxisAngle(UP, ry), ONE.set(s, s, s)); m.setMatrixAt(m.count++, M4); };

/* ---- קרקע, גדר ורכבת הפארק ---- */
let train = null, signs = [];
function signTexture(text) { const c = document.createElement("canvas"); c.width = 256; c.height = 128; const x = c.getContext("2d"); x.fillStyle = "#fff6e0"; x.fillRect(0, 0, 256, 128); x.strokeStyle = "#1f7a5c"; x.lineWidth = 10; x.strokeRect(5, 5, 246, 118); x.fillStyle = "#27304a"; x.textAlign = "center"; x.direction = "rtl"; x.font = "bold 40px system-ui, Arial"; x.fillText("למכירה", 128, 54); x.direction = "ltr"; x.fillStyle = "#1f7a5c"; x.fillText(text, 128, 102); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const landPrice = () => Math.round(CONFIG.landCost * CONFIG.landGrow ** (S.land.length - 2) / 100) * 100;
const forSale = () => { const r = []; for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) { if (S.land.includes(a + "," + b)) continue; if (NB.some(([x, y]) => S.land.includes((a + x) + "," + (b + y)))) r.push([a, b]); } return r; };
function drawLand() {
  landG.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); } }); landG.clear(); signs = [];
  for (const k of S.land) { const [a, b] = k.split(",").map(Number); landG.add(plane(16, 16, (a + b) % 2 ? "#9bd077" : "#94c970", (a - 2) * 16, 0, (b - 2) * 16)); }
  const post = new THREE.BoxGeometry(.2, 2, .2);
  for (const [a, b] of forSale()) { const g = new THREE.Group(); g.position.set((a - 2) * 16, 0, (b - 2) * 16); const s = new THREE.Mesh(new THREE.BoxGeometry(4, 2, .2), new THREE.MeshLambertMaterial({ map: signTexture(fmt(landPrice())) })); s.position.y = 2.6; const p = new THREE.Mesh(post.clone(), new THREE.MeshLambertMaterial({ color: "#8a5c36" })); p.position.y = 1; s.castShadow = true; g.add(s, p); landG.add(g); signs.push(g); }
  // עצים על שטח שלא נקנה
  wildM.count = 0; let sd = 7; const r = () => (sd = sd * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 620; i++) { const x = r() * 130 - 65, z = r() * 125 - 78, s = .7 + r() * .7, a = Math.floor((x + 40) / 16), b = Math.floor((z + 40) / 16); if (z > 40 || S.land.includes(a + "," + b) || S.land.some(k => { const [q, w] = k.split(","); return x > (q - 2) * 16 - 11 && x < (q - 2) * 16 + 11 && z > (w - 2) * 16 - 11 && z < (w - 2) * 16 + 11; })) continue; if (a >= 0 && a < 5 && b >= 0 && b < 5 && Math.hypot(x - (a - 2) * 16, z - (b - 2) * 16) < 4) continue; setAt(wildM, x, 0, z, r() * 6, s); }
  wildM.instanceMatrix.needsUpdate = true;
  fenceM.count = 0;
  for (const k of S.land) { const [a, b] = k.split(",").map(Number); NB.forEach(([dx, dz]) => { if (S.land.includes((a + dx) + "," + (b + dz))) return; for (let n = 0; n < 8; n++) { const i = dx ? a * 8 + (dx > 0 ? 7 : 0) : a * 8 + n, j = dz ? b * 8 + (dz > 0 ? 7 : 0) : b * 8 + n; if (dz > 0 && b === 4 && Math.abs(i - GATE.i) < 2) continue; setAt(fenceM, wx(i) + dx, 0, wx(j) + dz, dx ? Math.PI / 2 : 0); } }); }
  fenceM.instanceMatrix.needsUpdate = true; buildTrain();
}
function buildTrain() {
  if (train) { scene.remove(train.g); train.rail.geometry.dispose(); train = null; }
  if (![...objs.values()].some(o => o.type === "station")) return;
  // הליכה סביב גבול השטח, עם הפנים תמיד מימין
  const E = new Map(), L = new Set(S.land), has = (a, b) => L.has(a + "," + b);
  for (const k of S.land) { const [a, b] = k.split(",").map(Number); const add = (x, y, X, Y) => { const q = x + "," + y; (E.get(q) || E.set(q, []).get(q)).push([x, y, X, Y]); }; if (!has(a, b - 1)) add(a, b, a + 1, b); if (!has(a + 1, b)) add(a + 1, b, a + 1, b + 1); if (!has(a, b + 1)) add(a + 1, b + 1, a, b + 1); if (!has(a - 1, b)) add(a, b + 1, a, b); }
  const loop = []; let e = E.get("3,5").find(q => q[2] === 2), first = e;
  do { loop.push(e); const nx = E.get(e[2] + "," + e[3]), dx = e[2] - e[0], dy = e[3] - e[1]; e = nx.length === 1 ? nx[0] : nx.find(q => (q[2] - q[0]) === -dy && (q[3] - q[1]) === dx) || nx[0]; } while (e !== first && loop.length < 120);
  const C = []; loop.forEach((a, n) => { const b = loop[(n + 1) % loop.length], d1 = [a[2] - a[0], a[3] - a[1]], d2 = [b[2] - b[0], b[3] - b[1]]; if (d1[0] === d2[0] && d1[1] === d2[1]) return; const off = 1.7; C.push({ x: (a[2] - 2.5) * 16 + (d1[1] + d2[1]) * off, z: (a[3] - 2.5) * 16 - (d1[0] + d2[0]) * off, d1, d2 }); });
  const raw = [], R = 3; C.forEach((c, n) => { const nx = C[(n + 1) % C.length]; for (let k = 0; k <= 10; k++) { const t = k / 10, a = (1 - t) ** 2, b = t * t; raw.push({ p: new THREE.Vector3(c.x - c.d1[0] * R * a + c.d2[0] * R * b, .1, c.z - c.d1[1] * R * a + c.d2[1] * R * b), u: UP.clone() }); } const ax = c.x + c.d2[0] * R, az = c.z + c.d2[1] * R, bx = nx.x - nx.d1[0] * R, bz = nx.z - nx.d1[1] * R, m = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az))); for (let k = 1; k < m; k++) raw.push({ p: new THREE.Vector3(ax + (bx - ax) * k / m, .1, az + (bz - az) * k / m), u: UP.clone() }); });
  const tr = finishTrack(raw), pos = [], nor = [], col = [], quad = (p, t, n, a, b, len, y, c) => { CC.set(c); const v = (s, f) => [p.x + n.x * s + t.x * f, y, p.z + n.z * s + t.z * f]; for (const [s, f] of [[a, -len], [b, len], [a, len], [a, -len], [b, -len], [b, len]]) { pos.push(...v(s, f)); nor.push(0, 1, 0); col.push(CC.r, CC.g, CC.b); } };
  tr.forEach((q, i) => { if (i % 3 === 0) quad(q.p, q.t, q.n, -.75, .75, .13, .05, "#8a5c36"); quad(q.p, q.t, q.n, .38, .5, .17, .1, "#59606e"); quad(q.p, q.t, q.n, -.5, -.38, .17, .1, "#59606e"); });
  const g = new THREE.BufferGeometry(); for (const [k, a] of [["position", pos], ["normal", nor], ["color", col]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3));
  const mat = solidMat.clone(); mat.side = THREE.DoubleSide; const rail = new THREE.Mesh(g, mat), m = parkTrain(tr), G = new THREE.Group(); G.add(rail, m.root); scene.add(G); train = { g: G, rail, m, t: 0 };
}
function drawPaths() { pathM.count = 0; for (let k = 0; k < N * N; k++) if (occ[k] === -1) setAt(pathM, wx(k % N), .02, wx(Math.floor(k / N))); pathM.instanceMatrix.needsUpdate = true; }

/* ============ 3. בנייה ============ */
const sizeOf = (type, r) => { const it = ITEMS[type]; return r % 2 ? [it.d, it.w] : [it.w, it.d]; };
function canPlace(type, i, j, r) { const [w, d] = sizeOf(type, r); for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) if (!owned(i + a, j + b) || occ[K(i + a, j + b)]) return false; return true; }
function touches(i, j, w, d) { return cells({ i, j, w, d }).some(([a, b]) => NB.some(([x, y]) => isPath(a + x, b + y))); }
const midX = o => (o.i + o.w / 2 - N / 2) * T, midZ = o => (o.j + o.d / 2 - N / 2) * T;
function addObj(type, i, j, r, x = {}) {
  const [w, d] = sizeOf(type, r), it = ITEMS[type], o = { id: S.id++, type, i, j, r, w, d, lvl: 1, cond: 100, price: it.price || 0, broken: false, today: 0, riders: 0, last: 0, ...x, queue: [], on: [], phase: "idle", clock: 0, t: rnd(9), k: 0, gate: -1, serve: [], seats: [null, null] };
  o.m = build(type); o.m.root.position.set(midX(o), 0, midZ(o)); o.m.root.rotation.y = r * Math.PI / 2; world.add(o.m.root); objs.set(o.id, o); for (const [a, b] of cells(o)) occ[K(a, b)] = o.id;
  o.box = new THREE.Box3().setFromObject(o.m.root); o.m.root.updateMatrixWorld(true); return o;
}
function removeObj(o) { for (const g of [...o.queue, ...o.on, ...o.serve.map(s => s.g), ...o.seats].filter(Boolean)) release(g); world.remove(o.m.root); objs.delete(o.id); for (const [a, b] of cells(o)) occ[K(a, b)] = 0; refresh(); if (o.type === "station") buildTrain(); }
function buy(type, i, j, r) {
  const it = ITEMS[type]; if (S.cash < it.cost) return toast("אין מספיק כסף", 1), null; if (!canPlace(type, i, j, r)) return toast("אי אפשר לבנות כאן", 1), null;
  money(-it.cost, "build"); const o = addObj(type, i, j, r); refresh(); if (type === "station") buildTrain(); beep(520, .09); beep(780, .12, .08); if (it.kind !== "decor" && o.gate < 0) toast("אין שביל שמגיע לכאן. חברו אותו לשביל", 1); save(); return o;
}
function setPath(i, j, on) {
  if (!owned(i, j)) return; const k = K(i, j);
  if (on) { if (occ[k] || S.cash < CONFIG.pathCost) return; occ[k] = -1; money(-CONFIG.pathCost, "build"); beep(300, .03); }
  else { if (occ[k] !== -1 || (i === GATE.i && j >= GATE.j - 1)) return; occ[k] = 0; litter.delete(k); }
  refresh(); drawPaths();
}
function buyLand(a, b) { const c = landPrice(); if (S.cash < c) return toast("אין מספיק כסף לחלקה הזו", 1); money(-c, "build"); S.land.push(a + "," + b); drawLand(); beep(440, .1); beep(660, .1, .1); beep(880, .16, .2); toast("החלקה שלכם. אפשר לבנות!"); save(); }

/* ---- תור: עומדים מסביב למתקן ---- */
function perim(o, s, out) { const a = o.w * 2 - .8, b = o.d * 2 - .8, L = 2 * (a + b); s = (s % L + L) % L; let x, z; if (s < a) { x = -a / 2 + s; z = b / 2; } else if (s < a + b) { x = a / 2; z = b / 2 - (s - a); } else if (s < 2 * a + b) { x = a / 2 - (s - a - b); z = -b / 2; } else { x = -a / 2; z = -b / 2 + (s - 2 * a - b); } out.x = midX(o) + x; out.z = midZ(o) + z; return out; }
function nearestS(o) { const gx = wx(o.gate % N), gz = wx(Math.floor(o.gate / N)), L = 2 * (o.w + o.d) * 2 - 3.2, q = {}; let b = 0, bd = 1e9; for (let s = 0; s < L; s += .25) { perim(o, s, q); const d = Math.hypot(q.x - gx, q.z - gz); if (d < bd) { bd = d; b = s; } } return b; }
const maxQ = o => Math.min(Math.floor((2 * (o.w + o.d) * 2 - 3.2) / .55) - 1, ITEMS[o.type].kind === "ride" ? 34 : 12);
const capOf = o => Math.round(ITEMS[o.type].cap * (1 + .25 * (o.lvl - 1))), funOf = o => ITEMS[o.type].fun * (1 + .2 * (o.lvl - 1));
const waitOf = o => o.queue.length / capOf(o) * (ITEMS[o.type].time + 5);

/* ============ 4. מבקרים ============ */
const SH = ["#e2574c", "#f2b134", "#4f9ed9", "#6bb36b", "#a86cc1", "#f08a5d", "#f4f1ea", "#3f8f9a"], SK = ["#f0c6a0", "#e0ac80", "#c98a5e", "#8a5a3c"], HA = ["#2b1d16", "#7a4a24", "#d8a848", "#4a4a55", "#a8432e"];
const KINDS = [{ n: "kid", thrill: 1.5, size: .72, cash: 34, p: .3 }, { n: "family", thrill: 3.5, size: 1, cash: 62, p: .34 }, { n: "teen", thrill: 8, size: .95, cash: 48, p: .26 }, { n: "senior", thrill: 1.5, size: .98, cash: 70, p: .1 }];
function spawn() {
  let r = Math.random(), k = KINDS.find(q => (r -= q.p) < 0) || KINDS[1], f = fair(), side = Math.random() < .5 ? -1 : 1;
  const g = { kind: k, x: 1 + side * rnd(8, 24), z: rnd(42.6, 45), tile: K(GATE.i, GATE.j), ox: rnd(-.6, .6), oz: rnd(-.6, .6), state: "come", cash: (k.cash + V * .02) * rnd(.7, 1.5), hunger: rnd(10, 45), thirst: rnd(10, 45), wc: rnd(0, 35), energy: rnd(75, 100), sick: 0, happy: clamp(62 + (f - S.ticket) / f * 26, 25, 82), thrill: clamp(k.thrill + rnd(-1.5, 1.5), 0, 10), stay: rnd(150, 270), age: 0, rides: {}, last: 0, ry: 0, phase: rnd(9), target: 0, wait: 0, rowdy: Math.random() < .025, shirt: new THREE.Color(pick(SH)), skin: new THREE.Color(pick(SK)), hair: new THREE.Color(pick(HA)), size: k.size * rnd(.94, 1.06), gift: null };
  guests.push(g); return g;
}
function mood(g, n) { g.happy = clamp(g.happy + n, 0, 100); }
function release(g) { // יוצא מתור או ממתקן בחזרה לשביל
  const o = objs.get(g.target); if (o) { const q = o.queue.indexOf(g); if (q >= 0) o.queue.splice(q, 1); }
  g.target = 0; if (g.state !== "come" && g.state !== "gone") g.state = "walk"; g.hide = false; g.to = undefined; g.wait = 0;
}
const NEED = [["sick", 55, "sick", "noaid"], ["wc", 68, "wc", "nowc"], ["thirst", 62, "thirst", "nodrink"], ["hunger", 62, "hunger", "nofood"]];
const open = (o, g) => o.gate >= 0 && !o.broken && field(o.gate)[g.tile] >= 0;
function goTo(g, o) { g.target = o.id; g.to = o.gate; }
function decide(g) {
  if (g.age > g.stay || g.happy < 14 || g.energy < 6) { g.leaving = true; g.target = 0; g.to = K(GATE.i, GATE.j); return; }
  const near = f => { let b = null, bd = 1e9; for (const o of objs.values()) { if (!f(o) || !open(o, g) || o.id === g.avoid) continue; const d = field(o.gate)[g.tile] + o.queue.length * 1.5; if (d < bd) { bd = d; b = o; } } return b; };
  for (const [k, lim, need, word] of NEED) if (g[k] > lim) {
    const o = near(o => { const it = ITEMS[o.type]; return it.kind === "shop" && it.need === need && o.price <= g.cash && o.queue.length < maxQ(o); }); if (o) return goTo(g, o);
    if (!g["c" + k] && k !== "sick") { g["c" + k] = 1; complain(word); mood(g, -7); }
  }
  if (g.energy < 34) { const o = near(o => (ITEMS[o.type].kind === "bench" && o.seats.includes(null)) || (o.type === "coffee" && o.price <= g.cash)); if (o) return goTo(g, o); if (!g.cb) { g.cb = 1; complain("nobench"); mood(g, -3); } }
  if (Math.random() < .13 && g.age > 30) { const o = near(o => ["sweet", "fun"].includes(ITEMS[o.type].need) && o.price < g.cash * .6 && Math.random() < .6 && !(ITEMS[o.type].gift && g.gift === ITEMS[o.type].gift)); if (o) return goTo(g, o); }
  let best = null, bs = 6, full = false;
  for (const o of objs.values()) {
    const it = ITEMS[o.type]; if (it.kind !== "ride" || !open(o, g) || o.id === g.avoid) continue;
    if (g.kind.n === "kid" && it.thrill > 6.5) continue; if (o.queue.length >= maxQ(o)) { full = true; continue; } if (o.price > g.cash) continue;
    const s = funOf(o) * .5 + 22 - Math.abs(it.thrill - g.thrill) * 4 - (g.rides[o.type] || 0) * 13 - field(o.gate)[g.tile] * .35 - waitOf(o) * .55 - o.price * 1.6 - (S.weather === "rain" && it.cat !== "indoor" ? 12 : 0) + (S.weather === "hot" && it.cat === "water" ? 14 : 0) + rnd(-12, 12);
    if (s > bs) { bs = s; best = o; }
  }
  g.avoid = 0; if (best) return goTo(g, best);
  if (full) { complain("queue"); mood(g, -4); } else if (g.age > 40) { g.bored = (g.bored || 0) + 1; mood(g, -2.5); if (g.bored === 3) complain("bored"); }
  const c = pathList[Math.floor(rnd(pathList.length))]; g.to = c !== undefined && field(c)[g.tile] >= 0 ? c : g.tile; g.target = 0; g.idle = rnd(1, 3);
}
let pathList = [];
function step(a, dt, speed) { // צעד לכיוון היעד לפי מפת המרחק. true כשהגיע
  if (occ[a.tile] !== -1 && !a.free) { let b = K(GATE.i, GATE.j), bd = 1e9; for (const p of pathList) { const d = Math.hypot(wx(p % N) - a.x, wx(Math.floor(p / N)) - a.z); if (d < bd) { bd = d; b = p; } } a.tile = b; }
  const tx = wx(a.tile % N) + a.ox, tz = wx(Math.floor(a.tile / N)) + a.oz, dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz), st = speed * dt;
  a.moving = true; if (d > st) { a.x += dx / d * st; a.z += dz / d * st; turn(a, dx, dz, dt); return false; }
  a.x = tx; a.z = tz; const f = field(a.to), v = f[a.tile]; if (v === 0 || v < 0) return true;
  const i = a.tile % N, j = (a.tile - i) / N, o = []; for (const [x, y] of NB) if (isPath(i + x, j + y) && f[K(i + x, j + y)] === v - 1) o.push(K(i + x, j + y)); a.tile = o.length ? pick(o) : a.tile; return false;
}
function turn(a, dx, dz, dt) { const w = Math.atan2(dx, dz); let d = w - a.ry; d = Math.atan2(Math.sin(d), Math.cos(d)); a.ry += d * Math.min(1, dt * 9); }
const spot = {};
function updateGuest(g, dt) {
  if (g.state === "come") { const tx = wx(GATE.i) + g.ox, tz = g.z > 41.3 && Math.abs(g.x - tx) > .3 ? g.z : 39, dx = tx - g.x, dz = tz - g.z, d = Math.hypot(dx, dz) || 1, st = CONFIG.guestSpeed * dt; g.moving = true; turn(g, dx, dz, dt); g.x += dx / d * Math.min(st, d); g.z += dz / d * Math.min(st, d); if (g.z <= 39.2) { g.state = "walk"; g.inside = true; g.tile = K(GATE.i, GATE.j); money(S.ticket, "ticket"); book.guests++; S.total++; if (S.ticket > fair() * 1.15) complain("ticket"); decide(g); } return; }
  if (g.state === "gone") { g.moving = true; g.z = Math.min(44, g.z + dt * CONFIG.guestSpeed * (g.z < 43 ? 1 : 0)); if (g.z >= 43) { g.x += g.side * dt * CONFIG.guestSpeed; turn(g, g.side, 0, dt); } else turn(g, 0, 1, dt); if (Math.abs(g.x) > 30) g.dead = true; return; }
  g.age += dt; g.hunger += dt * .42; g.thirst += dt * (S.weather === "hot" ? 1 : .58); g.wc += dt * .3; g.energy -= dt * .3; if (g.sick > 0) g.sick -= dt * .8;
  if (g.hunger > 88 || g.thirst > 88 || g.wc > 90) mood(g, -dt * .7); if (S.weather === "rain" && g.gift !== "hat" && !g.hide) mood(g, -dt * .14);
  if (g.state === "walk") {
    if (g.idle > 0) { g.idle -= dt; g.moving = false; if (g.idle <= 0 && !g.leaving) decide(g); return; }
    if (g.to === undefined) decide(g);
    const dirt = litter.get(g.tile) || 0; if (dirt > .8) { mood(g, -dt * .9 * Math.min(3, dirt)); if (!g.cd) { g.cd = 1; complain("dirt"); } } mood(g, dt * Math.min(.55, beauty[g.tile] * .03));
    if (g.trash && Math.random() < dt * .16) { g.trash = false; if (!binNear[g.tile] || g.rowdy) litter.set(g.tile, (litter.get(g.tile) || 0) + 1); }
    if (g.rowdy && Math.random() < dt * .08) litter.set(g.tile, (litter.get(g.tile) || 0) + 1);
    if (step(g, dt, CONFIG.guestSpeed * (.8 + g.size * .2))) {
      if (g.leaving) { g.state = "gone"; g.inside = false; g.side = Math.random() < .5 ? -1 : 1; S.rep += (g.happy - S.rep) * (S.total < 60 ? .05 : .022); return; }
      const o = objs.get(g.target); if (!o) { if (!(g.idle > 0)) decide(g); return; }
      if (o.gate !== g.tile || o.broken) { release(g); g.avoid = o.id; g.idle = .3; return; }
      const it = ITEMS[o.type];
      if (it.kind === "bench") { const n = o.seats.indexOf(null); if (n < 0) { release(g); g.idle = .5; return; } o.seats[n] = g; g.state = "sit"; g.seat = n; g.wait = 8; return; }
      if (o.queue.length >= maxQ(o)) { complain("queue"); mood(g, -2); release(g); g.avoid = o.id; g.idle = .4; return; }
      o.queue.push(g); g.state = "queue"; g.wait = 0;
    }
  } else if (g.state === "queue") {
    const o = objs.get(g.target); if (!o) return release(g); const n = o.queue.indexOf(g); perim(o, o.s0 + n * .55, spot); const dx = spot.x - g.x, dz = spot.z - g.z, d = Math.hypot(dx, dz), st = 2.6 * dt; g.moving = d > .06;
    if (d > st) { g.x += dx / d * st; g.z += dz / d * st; turn(g, dx, dz, dt); } else { g.x = spot.x; g.z = spot.z; turn(g, midX(o) - g.x, midZ(o) - g.z, dt); }
    g.wait += dt; if (g.wait > 14) mood(g, -dt * (g.cheer > 0 ? .05 : .32)); if (g.cheer > 0) g.cheer -= dt;
    if (g.wait > 55 + g.happy * .3) { complain("queue"); mood(g, -6); release(g); g.avoid = o.id; }
  } else if (g.state === "sit") { const o = objs.get(g.target); g.moving = false; if (o) { const c = Math.cos(o.r * Math.PI / 2), s = Math.sin(o.r * Math.PI / 2), l = (g.seat - .5) * .75; g.x = midX(o) + l * c; g.z = midZ(o) - l * s; g.ry = o.r * Math.PI / 2; } g.energy = Math.min(100, g.energy + dt * 6); if ((g.wait -= dt) <= 0) { if (o) o.seats[g.seat] = null; mood(g, 2); g.x = wx(g.tile % N); g.z = wx(Math.floor(g.tile / N)); release(g); } }
}
/* ---- מתקנים ודוכנים ---- */
function pay(o, g, k) { if (o.price > 0) { g.cash -= o.price; money(o.price, k); o.today += o.price; } }
function exitGuest(o, g) { g.hide = false; g.tile = o.gate; perim(o, o.s0 - 1.1, spot); g.x = spot.x; g.z = spot.z; g.target = 0; g.state = "walk"; g.to = undefined; g.last = o.type; }
function updateRide(o, dt) {
  const it = ITEMS[o.type];
  if (o.broken) { o.k = Math.max(0, o.k - dt * 2); return; }
  if (o.phase === "idle") {
    if (o.queue.length && o.gate >= 0) { o.clock += dt; if (o.queue.length >= capOf(o) || o.clock > 4.5) { const n = o.queue.splice(0, capOf(o)); for (const g of n) { pay(o, g, "rides"); g.state = "ride"; g.hide = true; o.on.push(g); } o.phase = "run"; o.clock = 0; o.dur = it.time; } }
  } else {
    o.clock += dt; if (o.clock >= o.dur) {
      for (const g of o.on) { const seen = g.rides[o.type] || 0, match = 1 - Math.abs(it.thrill - g.thrill) * .09; mood(g, Math.max(-6, (5 + funOf(o) * .1) * match * .66 ** seen)); g.rides[o.type] = seen + 1; g.energy -= 1 + it.thrill * .4; if (it.thrill > 6 && Math.random() < .16) g.sick = 60; const fp = it.fun * .11; if (o.price > fp) { mood(g, -(o.price - fp) * 1.2); if (Math.random() < .3) complain("price"); } exitGuest(o, g); }
      o.riders += o.on.length; o.on.length = 0; o.phase = "idle"; o.clock = 0; o.cond = Math.max(0, o.cond - (.55 + it.thrill * .07)); if (!warming && Math.random() < ((100 - o.cond) / 100) ** 2 * .1) breakDown(o);
    }
  }
}
function breakDown(o) { o.broken = true; for (const g of [...o.queue]) { mood(g, -5); release(g); g.avoid = o.id; } complain("broken"); toast(`${ITEMS[o.type].name}: תקלה. ${S.staff.mechanic ? "איש תחזוקה בדרך" : "צריך לשכור איש תחזוקה"}`, 1); score(); }
function updateShop(o, dt) {
  const it = ITEMS[o.type]; while (o.queue.length && o.serve.length < Math.round(it.cap * (1 + .25 * (o.lvl - 1)))) { const g = o.queue[0], base = it.price; if (o.price > base * 1.9 * (.8 + g.happy / 250) || o.price > g.cash) { complain("price"); mood(g, -4); release(g); g.avoid = o.id; continue; } o.queue.shift(); g.state = "shop"; g.hide = it.need === "wc" || !!it.meal || o.type === "gifts"; o.serve.push({ g, t: it.time }); }
  for (let n = o.serve.length - 1; n >= 0; n--) { const s = o.serve[n]; if ((s.t -= dt) > 0) continue; o.serve.splice(n, 1); const g = s.g; pay(o, g, "shops"); o.riders++; if (it.price) money(-it.price * .3, "shops"); if (o.price > it.price * 1.35) { mood(g, -3); if (Math.random() < .4) complain("price"); } else mood(g, 2);
    if (it.need === "wc") { g.wc = 0; mood(g, 2); } if (it.need === "sick") { g.sick = 0; mood(g, 6); } if (it.need === "thirst" || it.meal) { g.thirst = 0; g.wc += 16; g.trash = true; } if (it.need === "hunger") { g.hunger = Math.max(0, g.hunger - (it.fill || 80)); g.thirst += it.meal ? 0 : 14; g.wc += 10; g.trash = true; } if (it.need === "sweet") { g.hunger -= 14; mood(g, S.weather === "hot" ? 7 : 4); g.trash = true; } if (it.need === "energy") { g.energy = Math.min(100, g.energy + 45); g.wc += 10; } if (it.need === "fun") { mood(g, 5); g.gift = it.gift; } exitGuest(o, g); }
}

/* ============ 5. צוות ============ */
function syncCrew() { for (const k in S.staff) { let c = crew.filter(a => a.role === k); while (c.length < S.staff[k]) { const a = { role: k, x: wx(GATE.i), z: wx(GATE.j), tile: K(GATE.i, GATE.j), ox: rnd(-.4, .4), oz: rnd(-.4, .4), ry: 0, phase: 0, size: 1.05, shirt: new THREE.Color(STAFF[k].c), skin: new THREE.Color(pick(SK)), hair: new THREE.Color(STAFF[k].c), to: K(GATE.i, GATE.j), work: 0 }; crew.push(a); c.push(a); } while (c.length > S.staff[k]) { const a = c.pop(); crew.splice(crew.indexOf(a), 1); } } }
function updateCrew(a, dt) {
  if (a.work > 0) { a.work -= dt; a.moving = false; if (a.work <= 0) { if (a.role === "cleaner") { litter.delete(a.tile); } if (a.role === "mechanic") { const o = objs.get(a.job); if (o) { if (o.broken) { o.broken = false; score(); toast(`${ITEMS[o.type].name} חזר לעבוד`); } o.cond = 100; } a.job = 0; } a.busy = false; a.to = a.tile; } return; }
  if (!a.busy) {
    const f = field(a.tile); let b = -1, bd = 1e9;
    if (a.role === "cleaner") { for (const [t, n] of litter) { if (f[t] < 0 || crew.some(c => c !== a && c.role === "cleaner" && c.busy && c.to === t)) continue; const d = f[t] - n * 2; if (d < bd) { bd = d; b = t; } } }
    if (a.role === "mechanic") { for (const o of objs.values()) { if (ITEMS[o.type].kind !== "ride" || o.gate < 0 || f[o.gate] < 0 || (!o.broken && o.cond > 72) || crew.some(c => c !== a && c.job === o.id)) continue; const d = f[o.gate] - (o.broken ? 500 : 0) + o.cond * .5; if (d < bd) { bd = d; b = o.gate; a.job = o.id; } } }
    if (a.role === "clown") { let m = 4; for (const o of objs.values()) if (o.gate >= 0 && f[o.gate] >= 0 && o.queue.length > m && !crew.some(c => c !== a && c.role === "clown" && c.busy && c.to === o.gate)) { m = o.queue.length; b = o.gate; a.job = o.id; } }
    if (a.role === "guard") { for (const g of vandals()) if (!g.leaving && !g.hide && f[g.tile] >= 0 && f[g.tile] < bd) { bd = f[g.tile]; b = g.tile; a.job = g; } }
    if (b >= 0) { a.busy = true; a.to = b; } else if (a.to === a.tile || a.to === undefined) a.to = pick(pathList);
  }
  if (step(a, dt, CONFIG.staffSpeed)) {
    if (!a.busy) { a.to = undefined; return; }
    if (a.role === "guard") { const g = a.job; if (g && Math.hypot(g.x - a.x, g.z - a.z) < 5 && !g.leaving) { release(g); g.leaving = true; g.to = K(GATE.i, GATE.j); } a.busy = false; a.job = null; }
    else if (a.role === "clown") { a.work = 7; const o = objs.get(a.job); o?.queue.forEach(g => { g.cheer = 14; mood(g, 3); }); }
    else a.work = a.role === "cleaner" ? .9 : 5;
  }
}

/* ============ 6. ימים, מחקר ומשימות ============ */
const wages = () => Object.entries(S.staff).reduce((n, [k, q]) => n + q * STAFF[k].wage, 0), upkeep = () => [...objs.values()].reduce((n, o) => n + (ITEMS[o.type].up || 0), 0), interest = () => Math.round(S.loan * CONFIG.loanRate);
const total = b => b.ticket + b.rides + b.shops + b.wages + b.upkeep + b.other, WORDS = { queue: "התורים ארוכים מדי", ticket: "הכניסה יקרה", price: "המחירים בפנים מוגזמים", dirt: "השבילים מלוכלכים", nowc: "אין שירותים", nodrink: "אין איפה לשתות", nofood: "אין איפה לאכול", nobench: "אין איפה לשבת", bored: "אין מספיק מתקנים בשבילי", broken: "מתקנים מקולקלים" };
function rollWeather() { let r = Math.random(); for (const k in WEATHER) if ((r -= WEATHER[k].p) < 0) return k; return "sun"; }
function endDay() {
  money(-wages(), "wages"); money(-upkeep(), "upkeep"); if (S.loan) money(-interest(), "other"); const t = total(book); S.best = Math.max(S.best, t); S.books.unshift({ day: S.day, ...book, sum: t }); S.books.length = Math.min(S.books.length, 7);
  toast(`סוף יום ${DAYS[S.day % 7]}: ${t >= 0 ? "רווח" : "הפסד"} ${num(fmt(Math.abs(t)))}`, t < 0); lastComplaints = complaints; complaints = {}; book = blankBook(); for (const o of objs.values()) { o.last = o.today; o.today = 0; }
  S.day++; S.time = 0; S.weather = S.next; S.next = rollWeather(); if (S.ad > 0) S.ad--; S.show = 0; if (S.cash < 0) toast("אתם במינוס. קחו הלוואה, העלו מחיר או צמצמו צוות", 1); save();
}
const nextResearch = () => Object.keys(ITEMS).filter(k => !S.known.includes(k)).sort((a, b) => ITEMS[a].rp - ITEMS[b].rp);
function research(dt) { if (!S.research) { S.research = nextResearch()[0] || null; if (!S.research) return; } const k = S.research; S.points[k] = (S.points[k] || 0) + dt * (.22 + S.staff.inventor * .8); if (S.points[k] >= ITEMS[k].rp) { S.known.push(k); delete S.points[k]; S.research = nextResearch()[0] || null; toast(`המצאה חדשה: ${ITEMS[k].name}`); [523, 659, 784].forEach((f, i) => beep(f, .12, i * .1)); } }
function stats() { const L = [...objs.values()], rides = L.filter(o => ITEMS[o.type].kind === "ride" && o.gate >= 0); return { rides: rides.length, kinds: new Set(rides.map(o => o.type)).size, shops: L.filter(o => ITEMS[o.type].cat === "food" && o.gate >= 0).length, staff: S.staff, has: t => L.some(o => o.type === t && o.gate >= 0), cat: c => new Set(rides.filter(o => ITEMS[o.type].cat === c).map(o => o.type)).size, total: S.total, plots: S.land.length, rep: S.rep, now: guests.filter(g => g.inside).length, best: S.best, research: S.known.length - Object.values(ITEMS).filter(i => !i.rp).length }; }
const goalDone = () => S.goal < GOALS.length && GOALS[S.goal].test(stats());
let arrive = 0, slow = 0;
const nudged = {};
function advise() { const now = S.day * CONFIG.dayLength + S.time, say = (k, t) => { if ((nudged[k] ?? -999) + 200 < now) { nudged[k] = now; toast(t, 1); return true; } }; const top = Object.entries(complaints).filter(([k]) => WORDS[k] && k !== "broken").sort((a, b) => b[1] - a[1])[0]; if (top && top[1] > 6) say(top[0], `המבקרים אומרים: ${WORDS[top[0]]}`); }
function tick(dt) {
  S.time += dt; if (S.time >= CONFIG.dayLength && !warming) endDay();
  const pop = guests.reduce((n, g) => n + (g.state !== "gone"), 0), want = demand(); arrive += dt * (V > 0 ? Math.max(0, want - pop) * .03 + want / 230 : 0); while (arrive > 1) { arrive--; if (pop < CONFIG.maxGuests && isPath(GATE.i, GATE.j)) spawn(); }
  for (const g of guests) updateGuest(g, dt); for (let i = guests.length - 1; i >= 0; i--) if (guests[i].dead) { guests[i] = guests[guests.length - 1]; guests.pop(); }
  for (const o of objs.values()) { const k = ITEMS[o.type].kind; if (k === "ride") updateRide(o, dt); else if (k === "shop") updateShop(o, dt); }
  for (const a of crew) updateCrew(a, dt); if (!warming) research(dt);
  if ((slow -= dt) <= 0) { slow = 1; pathList = []; for (let k = 0; k < N * N; k++) if (occ[k] === -1 && gateField()[k] >= 0) pathList.push(k); if (!warming) advise(); }
}

/* ============ 7. ציור ============ */
const legM = inst(new THREE.BoxGeometry(.15, .42, .18).translate(0, -.12, 0), 920, new THREE.MeshLambertMaterial({ color: "#3b4460" }), false), bodyM = inst(new THREE.CapsuleGeometry(.23, .32, 2, 7), 460, tint), headM = inst(new THREE.SphereGeometry(.22, 8, 6), 460, tint, false), hairM = inst(new THREE.SphereGeometry(.24, 8, 4, 0, 7, 0, 1.5), 460, tint, false), ballM = inst(new THREE.SphereGeometry(.28, 8, 7), 460, tint, false), hatM = inst(bakeGeo("hat", g => { g.cyl(.42, .42, .05, "#f2d08a", 0, 0, 0); g.dome(.24, "#f2d08a", 0, 0, 0, 8); g.cyl(.25, .25, .06, "#e2574c", 0, .04, 0); }).solid, 460, solidMat, false), warnM = inst(bakeGeo("warn", g => { g.cone(.5, .9, "!#ff5a4a", 0, 0, 0, 3); g.box(.1, .35, .5, "!#ffffff", 0, 0, 0); }).glow, 60, new THREE.MeshBasicMaterial({ vertexColors: true }), false);
const PM = [legM, bodyM, headM, hairM, ballM, hatM];
const fru = new THREE.Frustum(), fruM = new THREE.Matrix4(), fruB = new THREE.Sphere(new THREE.Vector3(), 2.5); let frameN = 0;
function person(a, dt) {
  fruB.center.set(a.x, 1, a.z); if (bodyM.count >= 460 || !fru.intersectsSphere(fruB)) return; // מי שמחוץ למסך לא מצויר
  if (a.moving) a.phase += dt * 11; const s = a.size, sw = a.moving ? Math.sin(a.phase) : 0, sit = a.state === "sit" ? .12 : 0, y = Math.abs(sw) * .05 + sit, c = Math.cos(a.ry), n = Math.sin(a.ry), at = (m, l, h, f) => setAt(m, a.x + (l * c + f * n) * s, (h + y) * s, a.z + (-l * n + f * c) * s, a.ry, s);
  at(legM, -.11, .36, sw * .16); at(legM, .11, .36, -sw * .16); bodyM.setColorAt(bodyM.count, a.shirt); at(bodyM, 0, .8, 0); headM.setColorAt(headM.count, a.skin); at(headM, 0, 1.3, 0); hairM.setColorAt(hairM.count, a.hair); at(hairM, 0, 1.34, -.03);
  if (a.gift === "balloon") { ballM.setColorAt(ballM.count, a.shirt); at(ballM, .3, 2.2 + Math.sin(a.phase * .3) * .06, 0); } if (a.gift === "hat") at(hatM, 0, 1.46, 0);
}
const rainG = new THREE.BufferGeometry(), RN = 500; { const a = new Float32Array(RN * 6); for (let i = 0; i < RN; i++) { const x = rnd(-40, 40), y = rnd(0, 30), z = rnd(-40, 40); a.set([x, y, z, x + .1, y - .9, z], i * 6); } rainG.setAttribute("position", new THREE.BufferAttribute(a, 3)); }
const rain = new THREE.LineSegments(rainG, new THREE.LineBasicMaterial({ color: "#dcecf5", transparent: true, opacity: .55 })); rain.frustumCulled = false; rain.visible = false; scene.add(rain);
const FW = 700, fwP = new Float32Array(FW * 3).fill(-99), fwC = new Float32Array(FW * 3), fwV = Array.from({ length: FW }, () => ({ x: 0, y: 0, z: 0, l: 0 })), fwG = new THREE.BufferGeometry(); fwG.setAttribute("position", new THREE.BufferAttribute(fwP, 3)); fwG.setAttribute("color", new THREE.BufferAttribute(fwC, 3)); const fw = new THREE.Points(fwG, new THREE.PointsMaterial({ size: .8, vertexColors: true, fog: false })); fw.frustumCulled = false; scene.add(fw); let fwN = 0, fwT = 0;
function fireworks(dt, on) { if (on && (fwT -= dt) <= 0) { fwT = rnd(.4, .9); const x = cam.x + rnd(-14, 14), y = rnd(13, 20), z = cam.z + rnd(-16, 2); CC.set(pick(SH)); beep(rnd(90, 150), .2, 0, .05); for (let i = 0; i < 60; i++) { const k = fwN++ % FW, a = rnd(6.28), b = Math.acos(rnd(-1, 1)), v = rnd(4, 6.5); fwP.set([x, y, z], k * 3); fwC.set([CC.r, CC.g, CC.b], k * 3); fwV[k] = { x: Math.sin(b) * Math.cos(a) * v, y: Math.cos(b) * v, z: Math.sin(b) * Math.sin(a) * v, l: 1.5 }; } } fw.visible = false; for (let k = 0; k < FW; k++) { const v = fwV[k]; if (v.l <= 0) { fwP[k * 3 + 1] = -99; continue; } fw.visible = true; v.l -= dt; v.y -= dt * 3; fwP[k * 3] += v.x * dt; fwP[k * 3 + 1] += v.y * dt; fwP[k * 3 + 2] += v.z * dt; } fwG.attributes.position.needsUpdate = fwG.attributes.color.needsUpdate = true; }
const DAY = new THREE.Color("#a9d6e8"), GREY = new THREE.Color("#a3b3bd"), DUSK = new THREE.Color("#e8a77c"), NIGHT = new THREE.Color("#26305c");
function draw(dt, sdt) {
  fru.setFromProjectionMatrix(fruM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  PM.forEach(m => m.count = 0); for (const g of guests) if (!g.hide) person(g, sdt); for (const a of crew) person(a, sdt); PM.forEach(m => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
  trashM.count = 0; for (const [k, n] of litter) for (let q = 0; q < Math.min(3, Math.ceil(n)) && trashM.count < 499; q++) setAt(trashM, wx(k % N) + Math.sin(k * 7 + q * 2) * .6, .02, wx(Math.floor(k / N)) + Math.cos(k * 3 + q * 2.4) * .6, k + q); trashM.instanceMatrix.needsUpdate = true;
  warnM.count = 0;
  for (const o of objs.values()) {
    if (o.broken && warnM.count < 59) setAt(warnM, midX(o), Math.min(o.box.max.y + 1.2, 9) + Math.sin(performance.now() / 250) * .2, midZ(o), performance.now() / 500, 1.4);
    if (!o.m.tick) continue; const run = o.phase === "run"; o.k = run ? Math.min(1, o.k + sdt * 1.2) : Math.max(0, o.k - sdt * .9); if (o.m.always) o.t += sdt; else o.t += sdt * o.k * (run ? Math.min(1, (o.dur - o.clock) * .8 + .1) : 1);
    if (run || o.k > 0 || o.m.always) o.m.tick(o.t, run ? Math.min(.9999, o.clock / o.dur) : 0); o.m.riders.forEach(r => r.visible = run);
  }
  warnM.instanceMatrix.needsUpdate = true;
  if (train) { train.t += sdt * 5; train.m.tick(train.t); const run = [...objs.values()].some(o => o.type === "station" && o.phase === "run"); train.m.riders.forEach(r => r.visible = run); }
  // אור לפי שעה ומזג אוויר
  const h = S.time / CONFIG.dayLength, n = clamp((h - .72) / .1, 0, 1) * clamp((1 - h) / .05, 0, 1), dusk = clamp(1 - Math.abs(h - .72) / .1, 0, 1); sky.copy(S.weather === "sun" || S.weather === "hot" ? DAY : GREY).lerp(DUSK, dusk * .7).lerp(NIGHT, n); scene.fog.color.copy(sky);
  hemi.intensity = 1.75 - n * .95; sun.intensity = (S.weather === "rain" ? 1 : S.weather === "cloud" ? 1.4 : 2.1) * (1 - n * .8); sun.color.set(S.weather === "hot" ? "#ffdf9e" : "#ffeccb").lerp(CC.set("#8fa4e8"), n);
  rain.visible = S.weather === "rain"; if (rain.visible) { const a = rainG.attributes.position; for (let i = 0; i < RN; i++) { let y = a.getY(i * 2) - dt * 28; if (y < 0) y += 30; a.setY(i * 2, y); a.setY(i * 2 + 1, y - .9); } a.needsUpdate = true; rain.position.set(cam.x, 0, cam.z); }
  fireworks(dt, S.show && h > .78);
  cam.yaw += (cam.ty - cam.yaw) * Math.min(1, dt * 8); aim(); signs.forEach(s => s.rotation.y = cam.yaw); const r = Math.min(60, cam.d * .62), sc = sun.shadow.camera; if (Math.abs(sc.right - r) > 1) { sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 1; sc.far = 190; sc.updateProjectionMatrix(); } const q = r / 40; sun.target.position.set(Math.round(cam.x / q) * q, 0, Math.round(cam.z / q) * q); sun.position.copy(sun.target.position).add(VV.set(-32, 70, 30));
  if (frameN++ % 3 === 0) renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera);
}
function aim() { const p = .92; camera.position.set(cam.x + Math.sin(cam.yaw) * Math.cos(p) * cam.d, Math.sin(p) * cam.d, cam.z + Math.cos(cam.yaw) * Math.cos(p) * cam.d); camera.lookAt(cam.x, 1, cam.z); camera.updateMatrixWorld(); }
function resize() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 44 : 34; camera.updateProjectionMatrix(); } addEventListener("resize", resize); resize();

/* ---- תמונות לקטלוג ---- */
const thumbs = {}, tScene = new THREE.Scene(), tCam = new THREE.PerspectiveCamera(28, 1.35, .5, 200), TW = 216, TH = 160; tScene.background = new THREE.Color("#8fc3d6"); { const l = new THREE.DirectionalLight("#fff0d6", 2.4); l.position.set(-4, 9, 6); tScene.add(new THREE.HemisphereLight("#fff", "#9fb08c", 1.8), l); } const tRT = new THREE.WebGLRenderTarget(TW, TH, { samples: light ? 0 : 4 });
function thumb(type) {
  if (thumbs[type]) return thumbs[type]; const m = build(type); m.tick?.(1.3, .3); tScene.add(m.root); const b = new THREE.Box3().setFromObject(m.root), c = b.getCenter(new THREE.Vector3()), r = b.getBoundingSphere(new THREE.Sphere()).radius; tCam.position.set(c.x + r * 1.5, c.y + r * 1.5, c.z + r * 2.7); tCam.lookAt(c); tCam.updateMatrixWorld();
  const sh = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false; renderer.setRenderTarget(tRT); renderer.render(tScene, tCam); const px = new Uint8Array(TW * TH * 4); renderer.readRenderTargetPixels(tRT, 0, 0, TW, TH, px); renderer.setRenderTarget(null); renderer.shadowMap.enabled = sh; tScene.remove(m.root);
  const cv = document.createElement("canvas"); cv.width = TW; cv.height = TH; const x = cv.getContext("2d"), im = x.createImageData(TW, TH); for (let y = 0; y < TH; y++) for (let i = 0; i < TW; i++) { const s = ((TH - 1 - y) * TW + i) * 4, d = (y * TW + i) * 4; for (let k = 0; k < 3; k++) im.data[d + k] = 255 * (px[s + k] / 255) ** .4545; im.data[d + 3] = 255; } x.putImageData(im, 0, 0); return thumbs[type] = cv.toDataURL("image/jpeg", .85);
}

/* ============ 8. צליל והודעות ============ */
let audio = null, muted = false; try { muted = localStorage.getItem("luna-mute") === "1"; } catch (e) {}
function beep(f, len = .08, at = 0, vol = .07) { if (warming || muted || !audio) return; const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at; o.type = "triangle"; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + len); }
addEventListener("pointerdown", () => { audio ??= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === "suspended") audio.resume(); });
function toast(t, bad) { if (warming) return; const d = document.createElement("div"); d.innerHTML = t; if (bad) { d.className = "bad"; beep(180, .14); } const b = $("toasts"); if ([...b.children].some(c => c.innerHTML === t)) return; b.append(d); while (b.children.length > 2) b.firstChild.remove(); setTimeout(() => d.remove(), 4200); }

/* ============ 9. שליטה במגע ============ */
const ray = new THREE.Raycaster(), ground = new THREE.Plane(UP, 0), ndc = new THREE.Vector2(), hitV = new THREE.Vector3();
function groundAt(x, y, out = hitV) { ndc.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(ndc, camera); return ray.ray.intersectPlane(ground, out); }
let mode = null; // null | {t:"place",type,i,j,r} | {t:"path",erase}
let selected = null, ghost = null; const ghostMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: .72 }), foot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: .55, depthWrite: false })); foot.visible = false; scene.add(foot);
function setGhost() { if (ghost) { scene.remove(ghost); ghost = null; } foot.visible = false; if (mode?.t !== "place") return; const m = build(mode.type); m.root.traverse(o => { if (o.isMesh && !m.riders.includes(o)) { o.material = ghostMat; o.castShadow = false; } }); ghost = m.root; scene.add(ghost); moveGhost(mode.i, mode.j); }
function moveGhost(i, j) { const [w, d] = sizeOf(mode.type, mode.r); mode.i = clamp(i, 0, N - w); mode.j = clamp(j, 0, N - d); const o = { i: mode.i, j: mode.j, w, d }, ok = canPlace(mode.type, mode.i, mode.j, mode.r); ghost.position.set(midX(o), .05, midZ(o)); ghost.rotation.y = mode.r * Math.PI / 2; foot.visible = true; foot.scale.set(w * 2, 1, d * 2); foot.position.set(midX(o), .1, midZ(o)); mode.ok = ok; mode.linked = touches(mode.i, mode.j, w, d); foot.material.color.set(!ok ? "#e0392e" : mode.linked || ITEMS[mode.type].kind === "decor" ? "#3fd07f" : "#ffc94d"); ghostMat.color.set(ok ? "#ffffff" : "#ff9d95"); placeUI(); }
function placeUI() {
  $("place").hidden = !mode; $("bar").hidden = !!mode; if (!mode) return; const B = $("placeBtns"), btn = (t, f, c = "", dis) => { const b = document.createElement("button"); b.textContent = t; b.className = c; b.disabled = !!dis; b.onclick = f; B.append(b); }; B.innerHTML = "";
  if (mode.t === "place") { const it = ITEMS[mode.type], poor = S.cash < it.cost; $("placeText").innerHTML = `<b>${it.name}</b> ${num(fmt(it.cost))}<br>${poor ? "אין מספיק כסף" : !mode.ok ? "אין כאן מקום. גררו למקום אחר" : mode.linked || it.kind === "decor" ? "מתאים. גררו כדי להזיז" : "לא נוגע בשביל. אפשר לבנות ולחבר אחר כך"}`; btn("בנייה כאן", () => { const o = buy(mode.type, mode.i, mode.j, mode.r); if (!o) return; if (it.w * it.d === 1 && it.kind !== "shop") { const s = [[1, 0], [0, 1], [-1, 0], [0, -1]].find(([a, b]) => canPlace(mode.type, mode.i + a, mode.j + b, 0)) || [0, 0]; moveGhost(mode.i + s[0], mode.j + s[1]); } else setMode(null); }, "", !mode.ok || poor); btn("סיבוב", () => { mode.r = (mode.r + 1) % 4; moveGhost(mode.i, mode.j); }, "soft"); btn("סיום", () => setMode(null), "soft"); }
  else { $("placeText").innerHTML = `<b>${mode.erase ? "מחיקת שביל" : "שביל חדש"}</b> ${mode.erase ? "" : num(fmt(CONFIG.pathCost)) + " לאריח"}<br>אצבע אחת מציירת, שתי אצבעות מזיזות את המפה`; btn(mode.erase ? "חזרה לציור" : "מחיקה", () => { mode.erase = !mode.erase; placeUI(); }, "soft"); btn("סיום", () => setMode(null)); }
}
function setMode(m) { mode = m; if (m) closeSheet(); setGhost(); placeUI(); if (!m) save(); }
function startPlace(type) { // מחפש מקום פנוי שנוגע בשביל, קרוב למרכז המסך
  const ci = tile(cam.x), cj = tile(cam.z); let best = null, bs = 1e9; for (let r = 0; r < 2; r++) { const [w, d] = sizeOf(type, r); for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { if (!canPlace(type, i, j, r)) continue; const s = Math.hypot(i + w / 2 - ci, j + d / 2 - cj) + (touches(i, j, w, d) ? 0 : 25) + r * .5; if (s < bs) { bs = s; best = { i, j, r }; } } } best ??= { i: ci, j: cj, r: 0 }; setMode({ t: "place", type, ...best }); cam.x = midX({ i: best.i, w: 2 }); cam.z = midZ({ j: best.j, d: 2 });
}
const ptr = new Map(); let drag = null, pinch = null, moved = 0, lastPaint = null; const el = renderer.domElement;
el.addEventListener("pointerdown", e => {
  try { el.setPointerCapture(e.pointerId); } catch (x) {} ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = ptr.size > 1 ? 99 : 0;
  if (ptr.size === 1) { const p = groundAt(e.clientX, e.clientY); if (!p) return; drag = { x: p.x, z: p.z }; if (mode?.t === "place") { const [w, d] = sizeOf(mode.type, mode.r), i = tile(p.x), j = tile(p.z); drag.ghost = i >= mode.i - 1 && i <= mode.i + w && j >= mode.j - 1 && j <= mode.j + d; drag.di = i - mode.i; drag.dj = j - mode.j; } if (mode?.t === "path") { lastPaint = [tile(p.x), tile(p.z)]; drag.wait = performance.now(); drag.solo = true; } }
  else { const [a, b] = [...ptr.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.d }; const p = groundAt((a.x + b.x) / 2, (a.y + b.y) / 2); drag = p && { x: p.x, z: p.z }; }
});
function paint(x, y) { const p = groundAt(x, y); if (!p) return; const i = tile(p.x), j = tile(p.z); let [a, b] = lastPaint || [i, j]; for (let n = 0; n < 60; n++) { setPath(a, b, !mode.erase); if (a === i && b === j) break; if (Math.abs(i - a) > Math.abs(j - b)) a += Math.sign(i - a); else b += Math.sign(j - b); } lastPaint = [i, j]; }
el.addEventListener("pointermove", e => {
  const q = ptr.get(e.pointerId); if (!q) return; moved += Math.abs(e.clientX - q.x) + Math.abs(e.clientY - q.y); q.x = e.clientX; q.y = e.clientY; if (!drag || moved < 7) return;
  if (ptr.size === 1 && mode?.t === "path") { if (performance.now() - drag.wait > 70) paint(q.x, q.y); return; }
  if (ptr.size === 1 && drag.ghost) { const p = groundAt(q.x, q.y); if (p) { const i = tile(p.x) - drag.di, j = tile(p.z) - drag.dj; if (i !== mode.i || j !== mode.j) moveGhost(i, j); } return; }
  let x = q.x, y = q.y; if (ptr.size > 1) { const [a, b] = [...ptr.values()]; x = (a.x + b.x) / 2; y = (a.y + b.y) / 2; if (pinch) cam.d = clamp(pinch.z * pinch.d / Math.max(30, Math.hypot(a.x - b.x, a.y - b.y)), 16, 105); aim(); }
  const p = groundAt(x, y); if (p) { cam.x = clamp(cam.x + clamp(drag.x - p.x, -12, 12), -42, 42); cam.z = clamp(cam.z + clamp(drag.z - p.z, -12, 12), -42, 48); aim(); }
});
const up = e => { const q = ptr.get(e.pointerId); ptr.delete(e.pointerId); if (!q) return; if (ptr.size) { pinch = null; const r = [...ptr.values()][0], p = groundAt(r.x, r.y); drag = p && { x: p.x, z: p.z, wait: performance.now() + 300 }; lastPaint = null; return; } if (drag?.solo && moved >= 9 && mode?.t === "path" && e.type === "pointerup") paint(q.x, q.y); drag = null; if (moved < 9 && e.type === "pointerup") tap(q.x, q.y); };
el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up); el.addEventListener("wheel", e => { cam.d = clamp(cam.d * (1 + e.deltaY * .001), 16, 105); }, { passive: true });
function tap(x, y) {
  const p = groundAt(x, y)?.clone(); if (!p) return; const i = tile(p.x), j = tile(p.z);
  if (mode?.t === "path") return setPath(i, j, !mode.erase); if (mode?.t === "place") { const [w, d] = sizeOf(mode.type, mode.r); return moveGhost(i - (w >> 1), j - (d >> 1)); }
  let best = null, bd = 1e9; for (const o of objs.values()) { if (!ray.ray.intersectBox(o.box, VV)) continue; const h = ray.intersectObject(o.m.root, true)[0]; if (h && h.distance < bd) { bd = h.distance; best = o; } } // קודם פגיעה מדויקת, ואז לפי האריח
  best ??= inside(i, j) ? objs.get(occ[K(i, j)]) : null;
  if (best) return openObj(best); if (inside(i, j) && !owned(i, j)) { const a = i >> 3, b = j >> 3; if (forSale().some(q => q[0] === a && q[1] === b)) return openSheet("land", a + "," + b); } closeSheet();
}

/* ============ 10. מסכים ============ */
let sheet = null, tab = {}, uiSig = ""; const TABS = { build: CATS, manage: [["money", "כספים"], ["mine", "המתקנים שלי"], ["staff", "צוות"], ["mood", "מבקרים"], ["lab", "מחקר"], ["ads", "פרסום"], ["goals", "משימות"], ["set", "הגדרות"]] };
function openSheet(n, arg) { sheet = { n, arg }; $("sheet").hidden = false; $("sheet").classList.toggle("low", n === "obj" || n === "land"); renderSheet(true); }
function closeSheet() { sheet = null; selected = null; $("sheet").hidden = true; }
function openObj(o) { selected = o; openSheet("obj"); }
const act = {}; let actN = 0; const A = f => { const k = "a" + actN++; act[k] = f; return `data-a="${k}"`; };
$("sBody").onclick = e => { const b = e.target.closest("[data-a]"); if (b && !b.disabled) { act[b.dataset.a]?.(); if (sheet) renderSheet(true); } };
const row = (t, s, r) => `<div class="row"><div><b>${t}</b><small>${s}</small></div>${r}</div>`, stepper = (v, dn, upp) => `<div class="step"><button class="soft" aria-label="פחות" ${A(dn)}>−</button><span class="num">${v}</span><button class="soft" aria-label="יותר" ${A(upp)}>+</button></div>`, meter = (v, c) => `<div class="meter"><i style="width:${clamp(v, 0, 100)}%;${c ? "background:" + c : ""}"></i></div>`, hue = v => v > 65 ? "#1f7a5c" : v > 40 ? "#e0a020" : "#c23b31";
const ticketRow = () => { const r = S.ticket / fair(); return row("מחיר כניסה", `${r > 1.3 ? "יקר מאוד. רבים מוותרים" : r > 1.08 ? "קצת יקר ביחס לפארק" : r > .8 ? "מחיר הוגן" : "זול. המבקרים מרוצים, אבל אתם מפסידים"}. שווי הוגן: ${num(fmt(fair()))}`, stepper(fmt(S.ticket), () => S.ticket = Math.max(0, S.ticket - 1), () => S.ticket = Math.min(300, S.ticket + 1))); };
const minutes = k => { const m = (ITEMS[k].rp - (S.points[k] || 0)) / (.22 + S.staff.inventor * .8) / 60; return m < 1 ? "פחות מדקה" : `כ-${Math.ceil(m)} דק׳`; };
const copies = k => [...objs.values()].filter(o => o.type === k), seen = {}; // כל העותקים של מתקן בפארק
function showOnMap(k) { const L = copies(k); if (!L.length) return; const o = L[(seen[k] = (seen[k] ?? -1) + 1) % L.length]; cam.x = midX(o); cam.z = midZ(o); cam.d = Math.min(cam.d, 45); openObj(o); } // כל לחיצה עוברת לעותק הבא
const VIEW = {
  build() {
    const c = tab.build, all = Object.keys(ITEMS).filter(k => ITEMS[k].cat === c), by = f => (a, b) => ITEMS[a][f] - ITEMS[b][f], open = all.filter(k => S.known.includes(k)).sort(by("cost")), shut = all.filter(k => !S.known.includes(k)).sort(by("rp"));
    const card = k => { const it = ITEMS[k], ok = S.known.includes(k), now = S.research === k, n = copies(k).length; return `<button class="item ${ok ? S.cash < it.cost ? "poor" : "" : "lock"}" ${A(() => { if (ok) return startPlace(k); S.research = k; toast(`החוקרים עובדים על ${it.name}`); })}><img alt="" data-t="${k}" ${thumbs[k] ? `src="${thumbs[k]}"` : ""}><b>${it.name}</b><small>${it.info}<br>${it.kind === "ride" ? `עוצמה ${num(it.thrill + "/10")}, ${it.cap} מושבים, ` : ""}גודל ${num(it.w + "×" + it.d)}</small><span class="cost">${ok ? "" : "מחיר: "}${num(fmt(it.cost))}</span>${n ? `<span class="tag have">יש לכם: ${n}</span>` : ok && it.kind === "ride" ? `<span class="tag">עוד לא בניתם</span>` : ""}${ok ? "" : `<span class="tag ${now ? "on" : ""}">${now ? "במחקר" : "נעול. לחצו למחקר"}, ${minutes(k)}</span>`}</button>`; };
    return `<div class="grid">${open.length ? `<h3 class="sec">אפשר לבנות עכשיו <small>${open.length}</small></h3>${open.map(card).join("")}` : ""}${shut.length ? `<h3 class="sec">נפתחים במחקר <small>${shut.length}. חוקרים אחד בכל פעם, ואז אפשר לקנות</small></h3>${shut.map(card).join("")}` : ""}</div>`;
  },
  mine() {
    const cat = k => CATS.find(c => c[0] === ITEMS[k].cat)[1], keys = Object.keys(ITEMS), rides = keys.filter(k => ITEMS[k].kind === "ride"), have = rides.filter(k => copies(k).length), miss = rides.filter(k => S.known.includes(k) && !copies(k).length).sort((a, b) => ITEMS[a].cost - ITEMS[b].cost), shops = keys.filter(k => ITEMS[k].kind === "shop" && copies(k).length);
    const mine = k => { const L = copies(k), bad = L.filter(o => o.broken).length; return row(`${ITEMS[k].name} ${num("×" + L.length)}`, cat(k) + (bad ? `. מקולקלים עכשיו: ${bad}` : ""), `<button class="soft" ${A(() => showOnMap(k))}>במפה</button>`); };
    const head = (t, n) => `<h3 class="sec">${t} <small>${n}</small></h3>`;
    return `<div class="stats"><div>סוגים שבניתם<b>${have.length}</b></div><div>פתוחים ולא בניתם<b>${miss.length}</b></div><div>עוד במחקר<b>${rides.filter(k => !S.known.includes(k) && !copies(k).length).length}</b></div></div>`
      + (have.length ? head("יש לכם בפארק", have.length) + `<p><small>מתקן נוסף מאותו סוג מושך פחות מבקרים ממתקן חדש</small></p>` + have.map(mine).join("") : "")
      + (miss.length ? head("פתוחים, ועוד לא בניתם", miss.length) + miss.map(k => row(ITEMS[k].name, `${cat(k)}, ${num(fmt(ITEMS[k].cost))}`, `<button ${A(() => startPlace(k))}>בנייה</button>`)).join("") : "")
      + (shops.length ? head("אוכל, חנויות ושירותים", shops.length) + shops.map(mine).join("") : "");
  },
  money() { const B = [{ ...book, sum: total(book), now: 1 }, ...S.books].slice(0, 4), r = (n, k) => `<tr><td>${n}</td>${B.map(b => `<td class="${b[k] < 0 ? "neg" : ""}">${fmt(b[k])}</td>`).join("")}</tr>`; return ticketRow() + row("הלוואה מהבנק", `חוב: ${num(fmt(S.loan))}, ריבית ליום: ${num(fmt(interest()))}`, `<div class="step"><button class="soft" style="padding:0 10px;font-size:14px" ${S.loan ? "" : "disabled"} ${A(() => { const n = Math.min(S.loan, CONFIG.loanStep); if (S.cash < n) return toast("אין מספיק כסף להחזיר", 1); S.loan -= n; S.cash -= n; })}>החזרה</button><button style="padding:0 10px;font-size:14px" ${S.loan >= CONFIG.loanMax ? "disabled" : ""} ${A(() => { S.loan += CONFIG.loanStep; S.cash += CONFIG.loanStep; })}>עוד ${num("$5,000")}</button></div>`) + `<table><tr><th></th>${B.map(b => `<th>${b.now ? "היום" : DAYS[b.day % 7]}</th>`).join("")}</tr>${r("כניסה", "ticket")}${r("מתקנים", "rides")}${r("אוכל וחנויות", "shops")}${r("שכר", "wages")}${r("תפעול", "upkeep")}${r("פרסום וריבית", "other")}<tr class="sum"><td>רווח</td>${B.map(b => `<td class="${b.sum < 0 ? "neg" : ""}">${fmt(b.sum)}</td>`).join("")}</tr>${r("בנייה", "build")}</table><p><small>שכר ותפעול יורדים בסוף היום: ${num(fmt(wages() + upkeep()))}</small></p>`; },
  staff() { return Object.entries(STAFF).map(([k, s]) => row(s.name, `${s.info}<br>שכירה ${num(fmt(s.hire))}, שכר ליום ${num(fmt(s.wage))}`, stepper(S.staff[k], () => { if (S.staff[k]) { S.staff[k]--; syncCrew(); } }, () => { if (S.cash < s.hire) return toast("אין מספיק כסף", 1); money(-s.hire, "other"); S.staff[k]++; syncCrew(); beep(600, .08); }))).join("") + `<p><small>סך השכר ליום: ${num(fmt(wages()))}</small></p>`; },
  mood() { const I = guests.filter(g => g.inside), av = f => I.length ? I.reduce((n, g) => n + f(g), 0) / I.length : 0, m = {}; for (const c of [complaints, lastComplaints]) for (const k in c) m[k] = (m[k] || 0) + c[k]; const L = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 6), bar = (n, v) => row(n, meter(v, hue(v)), num(Math.round(v))); return `<div class="stats"><div>בפארק עכשיו<b>${I.length}</b></div><div>היום<b>${book.guests}</b></div><div>מאז הפתיחה<b>${S.total.toLocaleString("en-US")}</b></div></div>` + bar("מוניטין הפארק", S.rep) + bar("שביעות רצון עכשיו", av(g => g.happy)) + bar("שובע", 100 - av(g => clamp(g.hunger, 0, 100))) + bar("רוויה", 100 - av(g => clamp(g.thirst, 0, 100))) + bar("אנרגיה", av(g => clamp(g.energy, 0, 100))) + `<div class="row"><div><b>מה אומרים, היום ואתמול</b></div></div>` + (L.length ? `<table>${L.map(([k, n]) => `<tr><td>${WORDS[k] || k}</td><td>${n}</td></tr>`).join("")}</table>` : "<p><small>אין תלונות בינתיים</small></p>"); },
  lab() { const k = S.research, spd = .22 + S.staff.inventor * .8; return (k ? row("במחקר: " + ITEMS[k].name, `${ITEMS[k].info}${meter((S.points[k] || 0) / ITEMS[k].rp * 100)}`, num(Math.ceil((ITEMS[k].rp - (S.points[k] || 0)) / spd / 60) + "′")) : "<p>הכול כבר הומצא!</p>") + (S.staff.inventor ? "" : row("אין ממציאים", "המחקר מתקדם לאט. ממציא אחד מאיץ אותו יותר מפי ארבעה", `<button ${A(() => tab.manage = "staff")}>לצוות</button>`)) + nextResearch().filter(q => q !== k).map(q => row(ITEMS[q].name, `${CATS.find(c => c[0] === ITEMS[q].cat)[1]}. ${ITEMS[q].info}<br>מחיר ${num(fmt(ITEMS[q].cost))}, מחקר ${minutes(q)}`, `<button class="soft" ${A(() => S.research = q)}>לחקור</button>`)).join(""); },
  ads() { return row("קמפיין פרסום", `פי ${num(CONFIG.adBoost)} מבקרים למשך ${CONFIG.adDays} ימים${S.ad ? `. פעיל עוד ${S.ad} ימים` : ""}`, `<button ${S.ad || S.cash < CONFIG.adCost ? "disabled" : ""} ${A(() => { money(-CONFIG.adCost, "other"); S.ad = CONFIG.adDays; toast("הפרסומת עלתה לאוויר"); })}>${num(fmt(CONFIG.adCost))}</button>`) + row("מופע זיקוקים הערב", `מושך קהל, ומשמח את מי שנשאר${S.show ? ". מוזמן להיום" : ""}`, `<button ${S.show || S.time > CONFIG.dayLength * .75 || S.cash < CONFIG.showCost ? "disabled" : ""} ${A(() => { money(-CONFIG.showCost, "other"); S.show = 1; toast("הזיקוקים יתחילו כשיחשיך"); })}>${num(fmt(CONFIG.showCost))}</button>`) + row("מזג האוויר", `היום ${WEATHER[S.weather].name}, מחר ${WEATHER[S.next].name}. בגשם באים פחות, ומתקנים מקורים מבוקשים. בחום רוצים מים ושתייה`, "") + row("ימי השבוע", "בשישי ובשבת מגיע הקהל הגדול ביותר", ""); },
  goals() { const s = stats(); return GOALS.map((g, i) => i > S.goal + 3 ? "" : row(g.name, i < S.goal ? "הושלם" : i === S.goal ? (g.bar ? `${num(g.bar(s).map(v => v.toLocaleString("en-US")).join(" / "))}${meter(g.bar(s)[0] / g.bar(s)[1] * 100)}` : "המשימה הנוכחית") : "בהמשך", i === S.goal && g.test(s) ? `<button ${A(claim)}>קבלת ${num(fmt(g.prize))}</button>` : `<span class="num">${i < S.goal ? "✓" : fmt(g.prize)}</span>`)).join(""); },
  set() { return row("צליל", muted ? "כבוי" : "פועל", `<button class="soft" ${A(() => { muted = !muted; try { localStorage.setItem("luna-mute", muted ? "1" : "0"); } catch (e) {} })}>${muted ? "הפעלה" : "השתקה"}</button>`) + row("פארק חדש", resetAsk ? "הפארק הנוכחי יימחק. אין דרך חזרה" : "מתחילים מהתחלה", `<button class="${resetAsk ? "bad" : "soft"}" ${A(() => { if (!resetAsk) { resetAsk = true; return; } wiped = true; localStorage.removeItem(SAVE); location.reload(); })}>${resetAsk ? "כן, למחוק" : "איפוס"}</button>`); },
  land() { const [a, b] = sheet.arg.split(",").map(Number), c = landPrice(); return `<p>חלקה של ${num("8×8")} אריחים. כל חלקה נוספת עולה יותר.</p><div class="acts"><button ${S.cash < c ? "disabled" : ""} ${A(() => { buyLand(a, b); closeSheet(); })}>קנייה ב-${num(fmt(c))}</button></div>`; },
  obj() {
    const o = selected, it = ITEMS[o.type]; if (!objs.has(o.id)) { closeSheet(); return ""; } const sell = Math.round(it.cost * CONFIG.sellBack * (it.kind === "ride" ? .6 + o.cond / 250 : 1) * (1 + .3 * (o.lvl - 1))), upc = Math.round(it.cost * .4 * o.lvl), rep = Math.round(it.cost * .05 + 30); let h = "";
    if (it.kind === "ride" || it.kind === "shop") h += `<p style="margin:8px 0 0">${o.broken ? "מקולקל. לא עובד עד שיתקנו" : o.gate < 0 ? "אין שביל שמגיע לכאן" : it.info}</p><div class="stats"><div>בתור<b>${o.queue.length}</b></div><div>${it.kind === "ride" ? "רוכבים" : "לקוחות"} בסך הכול<b>${o.riders.toLocaleString("en-US")}</b></div><div>הכנסה היום<b class="num">${fmt(o.today)}</b></div>${it.kind === "ride" ? `<div>מצב טכני<b>${Math.round(o.cond)}%</b></div><div>המתנה<b>${Math.round(waitOf(o))} שנ׳</b></div><div>רמה<b>${o.lvl}</b></div>` : ""}</div>`; else h += `<p>${it.info}</p>`;
    if (it.kind === "ride") h += row("מחיר לסיבוב", o.price ? o.price > it.fun * .11 ? "יקר למתקן הזה" : "מחיר סביר, נוסף על הכניסה" : "חינם. כלול בכרטיס הכניסה", stepper(fmt(o.price), () => o.price = Math.max(0, o.price - 1), () => o.price = Math.min(60, o.price + 1))); if (it.price) h += row("מחיר", o.price > it.price * 1.35 ? "המבקרים מתלוננים על המחיר" : `מחיר מקובל: ${num(fmt(it.price))}. עלות: ${num("$" + (it.price * .3).toFixed(1))}`, stepper(fmt(o.price), () => o.price = Math.max(0, o.price - 1), () => o.price = Math.min(99, o.price + 1)));
    h += `<div class="acts">`; if (o.broken) h += `<button ${S.cash < rep ? "disabled" : ""} ${A(() => { money(-rep, "other"); o.broken = false; o.cond = 100; score(); })}>תיקון דחוף ${num(fmt(rep))}</button>`; if ((it.kind === "ride" || it.price) && o.lvl < 3) h += `<button ${S.cash < upc ? "disabled" : ""} ${A(() => { money(-upc, "build"); o.lvl++; score(); beep(700, .1); toast(`${it.name} שודרג לרמה ${o.lvl}`); })}>שדרוג ${num(fmt(upc))}</button>`; h += `<button class="soft" ${A(() => { money(sell, "build"); removeObj(o); closeSheet(); beep(260, .12); save(); })}>מכירה ${num(fmt(sell))}</button></div>`; return h;
  },
};
let resetAsk = false, wiped = false;
function claim() { if (!goalDone()) return; const g = GOALS[S.goal]; S.goal++; S.cash += g.prize; toast(`משימה הושלמה: ${num("+" + fmt(g.prize))}`);[523, 659, 784, 1046].forEach((f, i) => beep(f, .12, i * .09)); save(); }
function renderSheet(force) {
  if (!sheet) return; const T0 = TABS[sheet.n]; if (T0) tab[sheet.n] ??= T0[0][0]; const view = sheet.n === "manage" ? tab.manage : sheet.n; actN = 0; const html = VIEW[view](); if (!sheet) return; $("sCash").textContent = fmt(S.cash); $("sTitle").textContent = sheet.n === "build" ? "מה בונים?" : sheet.n === "manage" ? "ניהול הפארק" : sheet.n === "land" ? "קרקע למכירה" : ITEMS[selected.type].name;
  $("sTabs").hidden = !T0; if (T0) { const sig = sheet.n + tab[sheet.n]; if ($("sTabs").dataset.s !== sig) { $("sTabs").dataset.s = sig; $("sTabs").innerHTML = T0.map(([k, n]) => `<button role="tab" data-k="${k}" aria-selected="${tab[sheet.n] === k}">${n}</button>`).join(""); $("sTabs").querySelector("[aria-selected=true]").scrollIntoView({ inline: "center", block: "nearest" }); } }
  if (html !== uiSig || force) { uiSig = html; const t = $("sBody").scrollTop; $("sBody").innerHTML = html; $("sBody").scrollTop = t; }
  moreHint();
}
function moreHint() { const b = $("sBody"); $("more").hidden = b.scrollHeight - b.clientHeight - b.scrollTop < 40; }
$("sBody").addEventListener("scroll", moreHint, { passive: true }); $("more").firstChild.onclick = () => $("sBody").scrollBy({ top: $("sBody").clientHeight * .75, behavior: "smooth" });
$("sTabs").onclick = e => { const b = e.target.closest("[data-k]"); if (!b) return; tab[sheet.n] = b.dataset.k; resetAsk = false; $("sBody").scrollTop = 0; renderSheet(true); };
$("sClose").onclick = closeSheet; $("sheet").onclick = e => { if (e.target === $("sheet")) closeSheet(); };
$("bBuild").onclick = () => openSheet("build"); $("bManage").onclick = () => openSheet("manage"); $("bPath").onclick = () => setMode({ t: "path" }); $("bLand").onclick = () => { const L = forSale(); if (!L.length) return toast("כל הקרקע כבר שלכם"); cam.d = Math.max(cam.d, 74); toast(`לחצו על שלט "למכירה". מחיר חלקה: ${num(fmt(landPrice()))}`); };
$("ticket").onclick = () => { tab.manage = "money"; openSheet("manage"); }; $("goal").onclick = () => { if (goalDone()) claim(); else { tab.manage = "goals"; openSheet("manage"); } };
$("zin").onclick = () => cam.d = clamp(cam.d * .8, 16, 105); $("zout").onclick = () => cam.d = clamp(cam.d * 1.25, 16, 105); $("turn").onclick = () => cam.ty += Math.PI / 2;
let speed = 1, paused = false; $("speed").onclick = () => { speed = speed % 3 + 1; hud(); }; $("pause").onclick = () => { paused = !paused; $("pause").textContent = paused ? "המשך" : "עצירה"; };
function hud() {
  $("cash").textContent = fmt(S.cash); $("cash").classList.toggle("red", S.cash < 0); $("ticket").innerHTML = `כניסה ${num(fmt(S.ticket))}`; $("pGuests").textContent = `${guests.filter(g => g.inside).length} מבקרים`; $("pHappy").textContent = `מוניטין ${Math.round(S.rep)}`; $("pDay").textContent = `יום ${DAYS[S.day % 7]}, ${WEATHER[S.weather].name}`; $("speed").innerHTML = num("×" + speed);
  const g = GOALS[S.goal], d = goalDone(); $("goal").hidden = !g; if (g) { $("goal").classList.toggle("done", d); $("goal").innerHTML = d ? `${g.name}. לחצו לקבלת ${num(fmt(g.prize))}` : `משימה: ${g.name}`; }
}

/* ============ 11. שמירה ולולאה ============ */
function save() { if (wiped || warming) return; const paths = []; for (let k = 0; k < N * N; k++) if (occ[k] === -1) paths.push(k); try { localStorage.setItem(SAVE, JSON.stringify({ ...S, paths, book, objs: [...objs.values()].map(o => [o.type, o.i, o.j, o.r, { lvl: o.lvl, cond: Math.round(o.cond), price: o.price, broken: o.broken, today: o.today, riders: o.riders }]) })); } catch (e) {} }
function load() { let s = null; try { s = JSON.parse(localStorage.getItem(SAVE)); } catch (e) {} if (s) { Object.assign(S, s, { id: 1 }); S.staff = { cleaner: 0, mechanic: 0, clown: 0, guard: 0, inventor: 0, ...s.staff }; book = { ...blankBook(), ...s.book }; S.known = [...new Set([...S.known, ...Object.keys(ITEMS).filter(k => !ITEMS[k].rp)])]; for (const k of s.paths) occ[k] = -1; for (const [t, i, j, r, x] of s.objs) if (ITEMS[t]) addObj(t, i, j, r, x); } else for (let j = GATE.j; j > 28; j--) occ[K(GATE.i, j)] = -1; S.objs = []; S.paths = []; refresh(); drawLand(); drawPaths(); syncCrew(); return !!s; }
function warm() { // פותחים פארק שכבר עובד, בלי לשנות כסף או מוניטין
  const keep = JSON.stringify([S.cash, S.rep, S.time, S.total, book, S.points]), today = [...objs.values()].map(o => [o, o.today, o.riders, o.cond]); warming = true; const n = Math.min(CONFIG.maxGuests, demand()); for (let t = 0, k = 0; t < 45; t += .1) { if (k < n && guests.length < n) { const g = spawn(); g.z = 39.5; g.x = 1; g.stay = rnd(60, 260); k++; } tick(.1); } warming = false;
  [S.cash, S.rep, S.time, S.total, book, S.points] = JSON.parse(keep); today.forEach(([o, a, b, c]) => { o.today = a; o.riders = b; o.cond = c; }); complaints = {}; litter.clear();
}
if (load() && V > 0) warm();
let last = performance.now(), uiT = 0, saveT = 0, thumbT = 0, fpsN = 0, fpsT = 0;
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - last) / 1000, dt = Math.min(.1, raw); last = now; const sdt = paused ? 0 : dt * speed; if (sdt) for (let k = 0; k < speed; k++) tick(dt); draw(dt, sdt);
  if ((uiT -= dt) <= 0) { uiT = .3; hud(); if (sheet && sheet.n !== "build" && ptr.size === 0) renderSheet(); if (sheet?.n === "build") $("sCash").textContent = fmt(S.cash); }
  if ((saveT += dt) > 8) { saveT = 0; save(); }
  if (sheet?.n === "build" && now - thumbT > 40) { const im = $("sBody").querySelector("img:not([src])"); if (im) { thumbT = now; im.src = thumb(im.dataset.t); } }
  if (raw < .5) { fpsN++; fpsT += raw; if (fpsT > 4) { const f = fpsN / fpsT; fpsN = fpsT = 0; if (f < 27 && document.visibilityState === "visible" && !sheet) { if (ratio > 1) { ratio = Math.max(1, ratio - .35); renderer.setPixelRatio(ratio); } else if (renderer.shadowMap.enabled) { renderer.shadowMap.enabled = false; sun.castShadow = false; } } } }
}
addEventListener("pagehide", save); document.addEventListener("visibilitychange", () => { if (document.hidden) save(); last = performance.now(); });
hud(); requestAnimationFrame(t => { last = t; frame(t); booted = true; $("boot").style.display = "none"; try { localStorage.removeItem("luna-boot"); } catch (e) {} });
window.game = {  wipe() { wiped = true; localStorage.removeItem(SAVE); location.reload(); }, S, objs, guests, crew, litter, cam, tick, buy, canPlace, setPath, buyLand, landPrice, forSale, stats, claim, goalDone, fair, demand, syncCrew, touches, sizeOf, thumb, draw, addObj, refresh, drawPaths, occ, K, wages, upkeep, ITEMS, get V() { return V; }, get complaints() { return complaints; }, pause: v => paused = v, setBook: () => book };
