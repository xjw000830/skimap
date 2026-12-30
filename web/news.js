/* "What's new": a card with one slide for each new function (not for fixes). For a new note: write new slides (a small moving picture, a title, one short
   line) and give the note a new ID. Each device sees a note once. Not shown: to who is here for the first time (all is new), and while somebody is in a
   group or opens an invitation (then at a later visit). The menu shows it again at any time. This file runs before count.js and app.js, which save things on the device */
const NEWS = (() => {
  const ID = "2026-12-30", KEY = "skiprep.news"; let due = false;
  try { due = Object.keys(localStorage).some((k) => k.startsWith("skiprep.")) && localStorage.getItem(KEY) !== ID; if (!due) localStorage.setItem(KEY, ID); } catch { /* the browser saves nothing: no note */ }
  const sign = (x, y, w, d) => `<svg x="${x}" y="${y}" width="${w}" height="${w * .75}" viewBox="0 0 24 18">${d}</svg>`;
  const tile = (i, t, d, c) => `<g class="tl ${c}"><rect x="${12 + i * 76}" y="151" width="68" height="39" rx="9"/>${sign(35 + i * 76, 154, 22, d)}<text x="${46 + i * 76}" y="184">${t}</text></g>`;
  const run = (d, c, on) => `<path d="${d}" class="w ${on ? "on" : ""}"/><path d="${d}" class="r ${c} ${on ? "on" : ""}"/>`;      // on: a groomed run
  const terrain = () => `<svg viewBox="0 0 320 196" class="gm" aria-hidden="true"><path d="M0 142 70 62 104 88 168 18 214 66 244 46 320 128V200H0z" class="hill"/><path d="M168 18 146 42l12 4 10-6 10 8 14-6z" class="cap"/>
    ${run("M164 24C140 52 150 74 118 94S92 122 84 138", "bl")}${run("M168 24C166 56 186 70 172 98S176 124 170 138", "gr", true)}${run("M173 26C196 50 190 72 214 90S232 122 244 138", "bk")}
    ${run("M72 68C62 92 74 108 52 138", "gr")}${run("M242 52C250 78 268 92 262 112S280 128 284 138", "bl", true)}${run("M150 60C128 84 138 104 122 138", "bl", true)}
    <g class="cat">${sign(-15, -11, 31, `<path d="M7.500 2h8.500l2.500 8v6.500H4v-6h3.500z" fill="#fff"/>` + FEAT[0][2])}</g><g class="sheet"><rect y="143" width="320" height="70" rx="13"/>${tile(0, "All", HILL, "a")}${FEAT.slice(0, 2).map(([, t, d], i) => tile(i + 1, t, d, i ? "" : "b")).join("")}${tile(3, PARK[1], PARK[2], "")}</g>
    <g class="pill a"><rect x="10" y="10" width="88" height="28" rx="14"/>${sign(18, 16.5, 20, HILL)}<text x="43" y="28.500">Terrain</text></g>
    <g class="pill b"><rect x="10" y="10" width="112" height="28" rx="14"/>${sign(18, 16.5, 20, FEAT[0][2])}<text x="43" y="28.500">Groomed</text><path d="m104 20 8 8m0-8-8 8"/></g><circle r="9" class="tap"/></svg>`;
  const at = [[105.59, 39.94], [105.76, 39.88], [106.15, 39.5], [105.87, 39.64], [106.8, 40.46], [106.95, 39.21], [106.82, 39.19], [106.36, 39.61], [106.52, 39.6], [106.07, 39.48], [105.94, 39.58], [106.97, 38.9], [105.9, 39.68]];
  const xy = ([w, n]) => [(36 + (109.05 - w) / 7 * 248).toFixed(1), (22 + (41 - n) / 4 * 152).toFixed(1)];
  const pin = (at, name, c) => { const [x, y] = xy(at); return `<circle cx="${x}" cy="${y}" r="6" class="ring${c}"/><g transform="translate(${x} ${y})"><g class="pin${c}"><path d="M0 0C-4-8-11-12-11-20a11 11 0 0 1 22 0C11-12 4-8 0 0z"/><circle cy="-20" r="4.200"/></g></g><text x="${+x + 16}" y="${+y + 1}" class="nm${c}">${name}</text>`; };
  const resorts = `<svg viewBox="0 0 320 196" class="mo" aria-hidden="true"><rect x="36" y="22" width="248" height="152" rx="4" class="state"/><g class="ridge"><path d="M59 78L70 62L81 78z"/><path d="M66 68L70 62L74 68l-4 2z" class="cap"/><path d="M93 64L104 48L115 64z"/><path d="M100 54L104 48L108 54l-4 2z" class="cap"/><path d="M165 68L176 52L187 68z"/><path d="M172 58L176 52L180 58l-4 2z" class="cap"/><path d="M157 126L168 110L179 126z"/><path d="M164 116L168 110L172 116l-4 2z" class="cap"/><path d="M137 166L148 150L159 166z"/><path d="M144 156L148 150L152 156l-4 2z" class="cap"/><path d="M129 46L140 30L151 46z"/><path d="M136 36L140 30L144 36l-4 2z" class="cap"/></g>
    ${at.map(xy).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" class="dot"/>`).join("")}${pin([106.33, 38.51], "Monarch", "")}${pin([107.84, 37.91], "Telluride", " p2")}<text x="48" y="164" class="co">COLORADO</text></svg>`;
  const slides = [
    { pic: terrain, title: "Find your terrain", text: "Tap <b>Terrain</b> on the map." },
    { pic: () => resorts, title: "2 new resorts", text: "Monarch and Telluride, Colorado." },
  ];
  function show(from = 0) {
    const el = document.querySelector("#news"); let n = from;
    el.innerHTML = `<div class="hd"><h2>What's new</h2><button class="x" aria-label="Close">×</button></div><div class="track">${slides.map((s) => `<section>${s.pic()}<h3>${s.title}</h3><p>${s.text}</p></section>`).join("")}</div>
      <div class="dots">${slides.map(() => "<i></i>").join("")}</div><button class="ok"></button>`;
    const track = el.querySelector(".track"), mark = () => { el.querySelectorAll(".dots i").forEach((d, i) => d.classList.toggle("on", i === n)); el.querySelectorAll("section").forEach((s, i) => s.classList.toggle("now", i === n)); el.querySelector(".ok").textContent = n < slides.length - 1 ? "Next" : "Done"; };
    track.onscroll = () => { const k = Math.round(track.scrollLeft / track.clientWidth); if (k !== n) { n = k; mark(); } };      // also a swipe
    el.onclick = (e) => { if (e.target === el || e.target.closest(".x")) return el.close(); if (!e.target.closest(".ok")) return; if (n === slides.length - 1) return el.close(); track.scrollTo({ left: (n + 1) * track.clientWidth, behavior: "smooth" }); };
    el.showModal(); el.tabIndex = -1; el.focus({ preventScroll: true }); track.scrollLeft = n * track.clientWidth; mark();
  }
  /* once, when the first page stands; `busy`: not a good moment, so at the next visit */
  function start(busy) { if (!due || busy) return; due = false; localStorage.setItem(KEY, ID); show(); }
  return { show, start };
})();
