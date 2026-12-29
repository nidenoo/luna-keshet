// בוט בדיקה: בונה ומנהל לבד ומחזיר נתוני איזון. לא נטען במשחק עצמו.
window.bot = (days, style = "smart") => {
  const g = game, S = g.S, log = [], t0 = performance.now(), count = f => [...g.objs.values()].filter(f).length, has = t => count(o => o.type === t);
  const paths = () => { // רשת שבילים בכל חלקה: שדרה לאורך ולרוחב
    for (const k of S.land) { const [a, b] = k.split(",").map(Number); for (let n = 0; n < 8; n++) { g.setPath(20 - (a !== 2) * 0 + (a - 2) * 8, b * 8 + n, true); g.setPath(a * 8 + n, b * 8 + 4, true); } }
  };
  const place = type => { if (g.ITEMS[type].cost > S.cash) return false; for (let r = 0; r < 2; r++) for (let j = 39; j >= 0; j--) for (let i = 0; i < 40; i++) { const [w, d] = g.sizeOf(type, r); if (g.canPlace(type, i, j, r) && g.touches(i, j, w, d)) return !!g.buy(type, i, j, r); } return null; };
  paths();
  let think = 0, day = S.day, end = S.day + days, room = true; const spd = 1 / 15;
  while (S.day < end) {
    if ((think -= spd) <= 0) {
      think = 3; if (g.goalDone()) g.claim(); const pop = g.guests.length, bill = g.wages() + g.upkeep(), reserve = Math.max(150, bill * .8), free = S.cash - reserve;
      if (style === "smart") S.ticket = Math.round(g.fair()); if (style === "greedy") S.ticket = Math.round(g.fair() * 1.5);
      if (style !== "idle" || S.day < 1) {
        const rides = count(o => g.ITEMS[o.type].kind === "ride"), want = [];
        if (!has("ponies")) want.push("ponies"); else if (!has("drinks")) want.push("drinks"); else if (!has("cups")) want.push("cups"); else if (!has("burger")) want.push("burger"); else if (!has("wc")) want.push("wc");
        if (has("bench") < pop / 14) want.push("bench"); if (has("bin") < pop / 10) want.push("bin"); if (has("drinks") < pop / 45) want.push("drinks"); if (has("burger") < pop / 60) want.push("burger"); if (has("wc") < pop / 60) want.push("wc"); if (has("icecream") < pop / 80) want.push("icecream"); if (has("flowers") < pop / 12) want.push("flowers");
        const hire = (k, n) => { if (S.staff[k] < n && free > 400) { S.cash -= 100; S.staff[k]++; g.syncCrew(); } };
        if (style !== "nostaff") { hire("cleaner", 1 + Math.floor(pop / 45)); hire("mechanic", Math.ceil(rides / 5)); if (pop > 50) hire("clown", 1 + Math.floor(pop / 120)); if (pop > 90) hire("guard", 1); if (pop > 40) hire("inventor", 1 + Math.floor(pop / 100)); }
        const next = S.known.filter(k => g.ITEMS[k].kind === "ride" && !has(k)).sort((a, b) => g.ITEMS[b].fun / g.ITEMS[b].cost ** .6 - g.ITEMS[a].fun / g.ITEMS[a].cost ** .6);
        for (const w of want) if (g.ITEMS[w].cost < free) { if (place(w) === null) room = false; }
        for (const n of next) if (g.ITEMS[n].cost < free) { if (place(n) === null) room = false; else break; }
        if (!room && free > g.landPrice()) { const L = g.forSale().sort((a, b) => b[1] - a[1] || Math.abs(a[0] - 2) - Math.abs(b[0] - 2)); if (L.length) { g.buyLand(...L[0]); paths(); room = true; } }
      }
    }
    const book = { ...g.setBook() }; g.tick(spd);
    if (S.day !== day) { day = S.day; const b = S.books[0]; log.push(`d${day} $${Math.round(S.cash)} p${Math.round(b.sum)} (t${b.ticket} f${Math.round(b.shops)} w${b.wages} u${b.upkeep}) in${b.guests} now${g.guests.length} V${Math.round(g.V)} tk${S.ticket} rep${Math.round(S.rep)} rides${count(o => g.ITEMS[o.type].kind === "ride")} L${S.land.length} lit${g.litter.size} brk${count(o => o.broken)} g${S.goal}`); }
  }
  return { style, ms: Math.round(performance.now() - t0), log, said: { ...g.complaints } };
};
