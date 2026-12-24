/* The info page: opens with a tap on the logo. One entry in TABS = one tab, so a new tab (for example "Support") is one more entry.
 * The moving slope (slope.js and about/) is loaded when the page is opened the first time, not at the start of the app. */
"use strict";
(() => {
  const link = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
  // the hill is drawn here (its colour follows light and dark mode), the people, the dog and their tracks are the moving picture on top (slope.js), in the same squares
  const scene = `<svg class="hill" viewBox="0 0 204 276" aria-hidden="true"><path d="M0 276V34H6V33H18V32H31V31H48V30H72V29H139V30H163V31H180V32H193V33H204V276z"/></svg><canvas width="204" height="276" role="img"
    aria-label="Pixel drawing: a snowy slope. A skier in a pink jacket makes fast turns, a friend in a light blue jacket makes slow snowplough turns, a snowboarder in a yellow jacket comes down with a dog, and a snowboarder in a violet jacket makes wide turns. Their tracks stay in the snow. A tap on somebody makes them fall and stand up again"></canvas>`;
  // the first words are a trail sign on top of the hill, as at a resort: one white board on two posts, easy, harder and expert run.
  // [words, colour of the run, its mark around the point 0 0, where the arrow points: 0 = forward, 90 = right, -90 = left]
  const WORDS = [["Made by a skier tired of keeping", "#0c6b3d", "M-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0z", 90], ["a dozen tabs open to check", "#1c4fa3", "M-4.7-4.7h9.4v9.4h-9.4z", -90], ["runs, lifts and weather. Enjoy :)", "#17191f", "M-4-5.8L-.2 0L-4 5.8L-7.8 0zM4-5.8L7.8 0L4 5.8L.2 0z", 0]];
  function sign() {
    const box = (x, y, w, h, c) => `<path fill="${c}" d="M${x} ${y}h${w}v${h}h${-w}z"/>`;
    let o = [0, 180].map((x) => box(x, 0, 4, 190, "#24463c") + box(x, 0, 1, 190, "#47705f")).join("") + box(4, 1, 176, 47, "#f7f9fc") + box(4, 48, 176, 1, "#aebcd2");      // the posts are longer: the hill in front covers their ends
    WORDS.forEach(([text, c, mark, way], n) => {
      const y = 3 + n * 15, mid = y + 6;
      o += box(22, y, 156, 13, c) + `<path class="run" fill="${c}" transform="translate(13 ${mid + .5})" d="${mark}"/><path class="way" transform="translate(172 ${mid + .5}) rotate(${way})" d="M0 4V-3.6M-3-.8L0-3.8L3-.8"/>` + `<text x="26" y="${y + 9.8}">${text}</text>`;
    });
    return `<svg class="trailsign" viewBox="0 0 184 49" role="img" aria-label="${WORDS.map((w) => w[0]).join(" ")}">${o}</svg>`;
  }
  // the slope goes to the lower edge of the card: nothing cuts the people off
  const ABOUT = `<div class="sky">${sign()}</div>
    <div class="scene">${scene}</div>`;

  // [what, source with link, licence]
  const SOURCES = [
    ["Runs and lifts on the map", link("https://www.openstreetmap.org/copyright", "© OpenStreetMap contributors"), `Data under the ${link("https://opendatacommons.org/licenses/odbl/1-0/", "Open Database License (ODbL)")}`],
    ["Forest on the map", link("https://esa-worldcover.org", "© ESA WorldCover project 2021"), `Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. ${link("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")}; changed for this map. Eldora, Winter Park and Copper: OpenStreetMap`],
    ["Shape of the mountains", link("https://registry.opendata.aws/terrain-tiles/", "Terrain Tiles on AWS"), "3DEP, SRTM and GMTED2010 terrain data courtesy of the U.S. Geological Survey"],
    ["Weather", link("https://www.weather.gov", "National Weather Service"), "Forecast from weather.gov; the graphs are made by this page"],
    ["Open runs, lifts and snow: Vail, Beaver Creek, Breckenridge, Keystone, Crested Butte, Park City", link("https://github.com/jacobschulman/ski-run-scraper", "Ski Run Scraper"), "A public project by Jacob Schulman (MIT License)"],
    ["Open runs, lifts and snow: the other resorts", [["https://www.winterparkresort.com", "Winter Park"], ["https://www.steamboat.com", "Steamboat"], ["https://www.arapahoebasin.com", "A-Basin"], ["https://www.eldora.com", "Eldora"],
      ["https://www.coppercolorado.com", "Copper"], ["https://www.aspensnowmass.com", "Aspen Snowmass"], ["https://skiloveland.com", "Loveland"],
      ["https://www.snowbird.com", "Snowbird"], ["https://www.alta.com", "Alta"], ["https://www.brightonresort.com", "Brighton"], ["https://www.solitudemountain.com", "Solitude"],
      ["https://www.deervalley.com", "Deer Valley"], ["https://www.snowbasin.com", "Snowbasin"], ["https://powdermountain.com", "Powder Mountain"], ["https://www.sundanceresort.com", "Sundance"]].map((x) => link(...x)).join(", "), "The public reports of the resorts"],
    ["Program for the 3D map", link("https://threejs.org", "three.js"), "MIT License"],
    ["Letters of the logo", link("https://fonts.google.com/specimen/Anybody", "Anybody"), "SIL Open Font License"],
  ];
  const em = (e) => `<span class="em" aria-hidden="true">${e}</span>`, head = (e, text) => `<h3>${em(e)}${text}</h3>`;       // a sign before the text, only for the eye
  const POSITION = [
    ["📱", "<b>Not in a group:</b> it stays on your phone."],
    ["👥", "<b>In a group:</b> everybody in it sees your name and newest position (with speed and direction). Your phone sends them to our server (at Cloudflare) while this page is open."],
    ["🔒", "<b>With the free app Traccar Client:</b> it also sends while your phone is locked, until you leave the group, drive home or stop the app. Without a group, our server throws these positions away at once."],
    ["🗑️", "<b>We delete it</b> when you leave the group, or 10 minutes after you leave the resort; at the latest after 2 hours. The group with everything in it goes at 5 PM (a group for night skiing at 10 PM)."],
    ["✋", "<b>To stop Traccar for you,</b> our server may keep the message address of your phone (for up to 30 days) and send “stop” through Traccar's own message service."],
  ];
  const DATA = `<div class="txt">
      <div class="warn">${em("⚠️")}<div><b>The mountain decides, not this page</b><p>Lift status, snow and weather can be late or wrong. Always follow the signs, the ropes and the ski patrol.</p></div></div>
      ${head("📍", "Your position")}
      <ul>${POSITION.map(([e, text]) => `<li>${em(e)}<span>${text}</span></li>`).join("")}</ul>
      ${head("📊", "What we count")}
      <p>We count how often parts of this page are used. We save no name, position or device number with it.</p>
      <p>When something breaks, the page sends us the error, the version, the type of phone and the open resort, also without a name or position. So does “Report a problem” in the menu, with your words. We delete both after 30 days.</p>
      ${head("🎫", "Not an official page")}
      <p>Not connected to Ikon Pass, Epic Pass or the resorts; their names and logos belong to them.</p>
      ${head("🗺️", "Where the data come from")}
      <dl>${SOURCES.map(([what, who, how]) => `<div><dt>${what}</dt><dd>${who}<small>${how}</small></dd></div>`).join("")}</dl>
    </div>`;

  const TABS = [["about", "About", ABOUT], ["data", "Data &amp; safety", DATA]];

  const box = document.querySelector("#about"), logo = document.querySelector(".brand");
  function build() {                                        // the logo is a copy of the one in the top bar, so the test app shows its own sign here too
    box.innerHTML = `<i class="veil"></i><header><span class="mark" aria-hidden="true">${logo.innerHTML}</span><div role="tablist">${TABS.map(([id, name]) => `<button role="tab" id="t-${id}" aria-controls="p-${id}">${name}</button>`).join("")}</div>
        <button class="x" aria-label="Close" title="Close (Esc)"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
      <div class="pages">${TABS.map(([id, , html]) => `<section role="tabpanel" id="p-${id}" aria-labelledby="t-${id}" tabindex="-1" hidden>${html}</section>`).join("")}</div>`;
  }
  function pick(id, focus) {
    for (const [k] of TABS) {
      const t = box.querySelector(`#t-${k}`), on = k === id;
      t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; box.querySelector(`#p-${k}`).hidden = !on;
      if (on && focus) t.focus();
    }
    box.dataset.tab = id; move();
  }
  let slope = null;                                         // the moving picture; it rests when nobody can see it
  function move() { if (box.open && box.dataset.tab === "about" && !document.hidden) slope?.play(); else slope?.stop(); }
  document.addEventListener("visibilitychange", move);
  function load() {
    const s = document.createElement("script"); s.src = "slope.js";
    s.onload = () => Slope.begin(box.querySelector("canvas")).then((v) => { slope = v; move(); }).catch(() => {});      // without it the hill is empty, the text is still there
    document.head.append(s);
  }
  function open() {
    if (!box.firstChild) { build(); load(); }
    pick(TABS[0][0]); box.querySelectorAll("section").forEach((s) => { s.scrollTop = 0; });
    box.showModal(); move(); box.focus();                          // not the first tab: Safari would draw a ring around it
  }
  logo.addEventListener("click", open);
  let keys = false;                                         // the ring is for people who move with the keyboard; Safari draws it after a tap too
  document.addEventListener("keydown", (e) => { if (/^(Tab|Enter| |Arrow.*)$/.test(e.key)) { keys = true; logo.classList.remove("quiet"); } }, true);
  document.addEventListener("pointerdown", () => { keys = false; }, true);
  box.addEventListener("close", () => {
    move();
    // Safari does not give a tapped button the focus, so it would not come back by itself
    logo.classList.toggle("quiet", !keys); logo.focus({ preventScroll: true });
  });
  let lastTap = 0;
  let down = null;                                          // closes after a tap outside, but not when a press only ends there (marking text)
  box.addEventListener("pointerdown", (e) => { down = e.target; });
  box.addEventListener("click", (e) => {
    e.stopPropagation();                                    // the app behind does not react to taps and keys in here
    const t = e.target.closest("[role=tab]");
    if (e.target.closest(".mark")) {                       // the secret switch for "Share location with friends": two taps on the logo within 0.4 s
      if (e.timeStamp - lastTap < 400) { lastTap = 0; box.close(); Friends.toggle(); } else lastTap = e.timeStamp;
    }
    if (t) pick(t.id.slice(2)); else if (e.target.closest(".x") || (e.target === box && down === box)) box.close();
  });
  box.addEventListener("keydown", (e) => {
    e.stopPropagation();
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], i = TABS.findIndex(([k]) => k === box.dataset.tab);
    if (step && e.target.role === "tab") pick(TABS[(i + step + TABS.length) % TABS.length][0], true);
  });
  box.addEventListener("touchmove", (e) => {                // only the text scrolls; a finger beside it must not move the page behind
    let s = e.target; while (s !== box && !(s.scrollHeight > s.clientHeight && getComputedStyle(s).overflowY === "auto")) s = s.parentElement;
    if (s === box && e.cancelable && e.touches.length === 1) e.preventDefault();
  }, { passive: false });
})();
