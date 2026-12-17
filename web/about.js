/* The info page: opens with a tap on the logo. One entry in TABS = one tab, so a new tab (for example "Support") is one more entry.
 * The pictures (about/) are loaded when the page is opened the first time, not at the start of the app. */
"use strict";
(() => {
  const link = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
  // the hill is drawn here (its colour follows light and dark mode), the skiers and their tracks are the animated picture on top, in the same squares
  const scene = `<svg class="hill" viewBox="0 0 204 276" aria-hidden="true"><path d="M0 276V34H6V33H18V32H31V31H48V30H72V29H139V30H163V31H180V32H193V33H204V276z"/></svg><picture><source media="(prefers-reduced-motion: reduce)" srcset="about/ski.png"><img src="about/ski.webp" width="204" height="276"
    alt="Pixel drawing: a snowy slope. A skier in a pink jacket comes down with fast turns and passes a friend in a light blue jacket, who makes slow snowplough turns. Their tracks stay in the snow"></picture>`;
  // the text stands in the sky, the slope goes to the lower edge of the card: nothing cuts the skiers off
  const ABOUT = `<p class="one">Made by a skier who got tired of keeping a dozen tabs open just to check runs, lifts and weather. Enjoy&nbsp;:)</p>
    <div class="scene">${scene}</div>`;

  // [what, source with link, licence]
  const SOURCES = [
    ["Runs and lifts on the map", link("https://www.openstreetmap.org/copyright", "© OpenStreetMap contributors"), `Data under the ${link("https://opendatacommons.org/licenses/odbl/1-0/", "Open Database License (ODbL)")}`],
    ["Forest on the map", link("https://esa-worldcover.org", "© ESA WorldCover project 2021"), `Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. ${link("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")}; changed for this map. Eldora, Winter Park and Copper: OpenStreetMap`],
    ["Shape of the mountains", link("https://registry.opendata.aws/terrain-tiles/", "Terrain Tiles on AWS"), "3DEP, SRTM and GMTED2010 terrain data courtesy of the U.S. Geological Survey"],
    ["Weather", link("https://www.weather.gov", "National Weather Service"), "Forecast from weather.gov; the graphs are made by this page"],
    ["Open runs, lifts and snow: Vail, Beaver Creek, Breckenridge, Keystone, Crested Butte", link("https://github.com/jacobschulman/ski-run-scraper", "Ski Run Scraper"), "A public project by Jacob Schulman (MIT License)"],
    ["Open runs, lifts and snow: the other resorts", [["https://www.winterparkresort.com", "Winter Park"], ["https://www.steamboat.com", "Steamboat"], ["https://www.arapahoebasin.com", "A-Basin"], ["https://www.eldora.com", "Eldora"],
      ["https://www.coppercolorado.com", "Copper"], ["https://www.aspensnowmass.com", "Aspen Snowmass"], ["https://skiloveland.com", "Loveland"]].map((x) => link(...x)).join(", "), "The public reports of the resorts"],
    ["Program for the 3D map", link("https://threejs.org", "three.js"), "MIT License"],
    ["Letters of the logo", link("https://fonts.google.com/specimen/Anybody", "Anybody"), "SIL Open Font License"],
  ];
  const DATA = `<div class="txt">
      <div class="warn"><b>The mountain decides, not this page</b><p>Lift status, snow and weather can be late or wrong. Always follow the signs, the ropes and the ski patrol.</p></div>
      <p>Not connected to Ikon Pass, Epic Pass or the resorts; their names and logos belong to them.</p>
      <h3>Your position</h3>
      <p>It stays on your phone. Only in a group of friends, and only while this page is open, your name and newest position (with speed and direction) go to our server (at Cloudflare). Everybody in the group sees them.
        If you connect the free app Traccar Client, it also sends your position while your phone is locked, until you leave the group, drive home or stop the app. Without a group, our server throws these positions away at once.
        To stop the app for you, our server may keep the message address of your phone (for up to 30 days) and send “stop” through Traccar's own message service.
        They are deleted when you leave the group, or 10 minutes after you leave the resort; a position at the latest after 2 hours, the group with everything in it at 5 PM (a group for night skiing at 10 PM).</p>
      <h3>Where the data come from</h3>
      <dl>${SOURCES.map(([what, who, how]) => `<div><dt>${what}</dt><dd>${who}<small>${how}</small></dd></div>`).join("")}</dl>
    </div>`;

  const TABS = [["about", "About", ABOUT], ["data", "Data &amp; safety", DATA]];

  const box = document.querySelector("#about"), logo = document.querySelector(".brand");
  function build() {                                        // the logo is a copy of the one in the top bar, so the test app shows its own sign here too
    box.innerHTML = `<header><span class="mark" aria-hidden="true">${logo.innerHTML}</span><div role="tablist">${TABS.map(([id, name]) => `<button role="tab" id="t-${id}" aria-controls="p-${id}">${name}</button>`).join("")}</div>
        <button class="x" aria-label="Close" title="Close (Esc)"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
      <div class="pages">${TABS.map(([id, , html]) => `<section role="tabpanel" id="p-${id}" aria-labelledby="t-${id}" tabindex="-1" hidden>${html}</section>`).join("")}</div>`;
  }
  function pick(id, focus) {
    for (const [k] of TABS) {
      const t = box.querySelector(`#t-${k}`), on = k === id;
      t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; box.querySelector(`#p-${k}`).hidden = !on;
      if (on && focus) t.focus();
    }
    box.dataset.tab = id;
  }
  function tidy() {                                         // a text block with two straight edges: takes the letter size with the smallest gaps between the words on this screen
    const p = box.querySelector(".one"), t = p.firstChild, words = [...t.data.matchAll(/[^ \n]+/g)], g = document.createRange();
    let best = [1e9, 16];
    for (let px = 17.5; px >= 14.5; px -= .25) {
      p.style.fontSize = `${px}px`;
      let top, end, gap = 0;
      for (const w of words) {
        g.setStart(t, w.index); g.setEnd(t, w.index + w[0].length);
        const q = g.getBoundingClientRect();
        if (Math.abs(q.top - top) < 4) gap = Math.max(gap, (q.left - end) / px);
        top = q.top; end = q.right;
      }
      if (gap < best[0] - .02) best = [gap, px];
    }
    p.style.fontSize = `${best[1]}px`;
  }
  addEventListener("resize", () => { if (box.open) tidy(); });
  function open() {
    if (!box.firstChild) build();
    pick(TABS[0][0]); box.querySelectorAll("section").forEach((s) => { s.scrollTop = 0; });
    box.showModal(); tidy(); box.focus();                          // not the first tab: Safari would draw a ring around it
  }
  logo.addEventListener("click", open);
  let keys = false;                                         // the ring is for people who move with the keyboard; Safari draws it after a tap too
  document.addEventListener("keydown", (e) => { if (/^(Tab|Enter| |Arrow.*)$/.test(e.key)) { keys = true; logo.classList.remove("quiet"); } }, true);
  document.addEventListener("pointerdown", () => { keys = false; }, true);
  box.addEventListener("close", () => {                     // Safari does not give a tapped button the focus, so it would not come back by itself
    logo.classList.toggle("quiet", !keys); logo.focus({ preventScroll: true });
  });
  let down = null;                                          // closes after a tap outside, but not when a press only ends there (marking text)
  box.addEventListener("pointerdown", (e) => { down = e.target; });
  box.addEventListener("click", (e) => {
    e.stopPropagation();                                    // the app behind does not react to taps and keys in here
    const t = e.target.closest("[role=tab]");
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
