/* A group of friends who see each other on the map. Create or join with a link or a code; everybody sees the same list.
 * Only here a position leaves the phone: every 10 seconds (60 in a very busy group: the server says it), only while this phone is in a group and the page is on the screen.
 * With a locked phone a web page gets no position. So who wants that also installs the free app Traccar Client: it sends the position to
 * our server (POST /live). This page sets it up with links (org.traccar.client://...), starts it ("Go live") and stops it ("Leave group";
 * or the server does it, when it can: see worker.js). In a group = live, until "Leave group", 5 PM or the way home. Between two positions the dots move on along the run or lift (track.js).
 * The server (rules: groups.js) keeps only the newest position; leaving the group deletes it at once. Loaded before app.js, which
 * has the helpers used here ($, esc, S, M3, toast, ...).
 * The button is there for everybody since version 7.0. The server gives only so many places a day (RULE.today and RULE.net in groups.js). */
"use strict";
const Friends = (() => {
  const EVERY = 10e3, TICK = 5e3, LIVE = 3 * 60e3, NOW = 30e3;          // ask the server; coloured on the map until 3 min, then grey; "live" in the list until 30 s
  const COLORS = ["#8b3fd9", "#d9480f", "#0c8599", "#d6249f", "#7a4a21", "#5c7a00", "#a80f2d", "#37414f", "#b07d00", "#6475f0", "#00805a"], YOU = "#1a73e8";
  /* kept on this phone: key = the secret that tells the server who asks; name; code of the group; left = groups the server still has to hear about;
     app = the helper app: key = its secret, m = its settings (setup below), code = the group that knows it, on = started, ok = a position came through, remote = the server can stop it,
     run = the times of the wait that is on the screen, still = it sends on after the end, fix = how often "Fix it" was tapped, away = somebody left this page in the step "Restart Traccar", check = since when they are back (the page looks if the address came), tries = how often it did not come */
  const me = (() => { try { return JSON.parse(localStorage.getItem("skiprep.friends")) || {}; } catch { return {}; } })();
  const save = () => localStorage.setItem("skiprep.friends", JSON.stringify(me));
  const F = { people: [], you: 0, at: 0, form: "start", invite: null, pos: null, blocked: false, lost: false, home: me.home, edit: false, sure: false, sel: null, watch: null, busy: false, next: EVERY, asked: 0, metres: 100, minute: 60, android: 30, heard: null, tapped: 0, fresh: false, due: 0, ready: 0, from: 0, seen: 0, last: false, back: false, later: false, ...me.app?.run };
  const keep = () => { if (me.app) { const { tapped, from, ready, due, fresh, back } = F; me.app.run = { tapped, from, ready, due, fresh, back }; } save(); };       // so somebody can close the page during a wait, and it goes on where it was
  const off = () => !!F.home;                                           // "Paused": 10 minutes outside a resort, the group still runs. "early" = was at no resort yet

  /* an invitation: ...#g=427183&by=Ben. The part after # is never sent to a server */
  function readLink() {
    const p = new URLSearchParams(location.hash.slice(1)), code = cleanCode(p.get("g"));
    if (code) sessionStorage.setItem("skiprep.invite", JSON.stringify({ code, by: (p.get("by") || "").slice(0, 20) }));       // a new version may load the page again
    F.invite = JSON.parse(sessionStorage.getItem("skiprep.invite") || "null");
    return !!code;
  }
  const cleanCode = (t) => { const c = String(t ?? "").replace(/\D/g, ""); return c.length === 6 ? c : null; };
  const nice = (c) => `${c.slice(0, 3)} ${c.slice(3)}`;
  const forget = () => { F.invite = null; sessionStorage.removeItem("skiprep.invite"); };
  readLink();
  let wired = false;

  const secret = () => [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, "0")).join("");

  /* ---------- the server ---------- */
  async function ask(what, code, name, twin) {
    if (!me.key) { me.key = secret(); save(); }
    const live = me.app && (what === "leave" || what === "create" || what === "again" || me.app.code !== code || waiting() && testing() || need()) ? me.app.key : undefined;       // once in each group, during each test, and until Traccar told its address: another window of this phone may have told the group its own
    const pos = F.pos && what !== "leave" && (what === "again" || !off()) ? { ...F.pos, age: Math.max(0, Date.now() - F.posAt) } : undefined;
    let r; try {
      r = await fetch("group", { method: "POST", body: JSON.stringify({ do: what, code, key: me.key, live, name, pos, twin }), signal: AbortSignal.timeout(10e3) });
    } catch { throw new Error("net"); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.why || "net");
    if (live && what !== "leave") { me.app.code = d.code; me.app.remote = d.remote; me.app.can = d.can; save(); }
    return d;
  }
  function take(d) {                                                    // the newest list from the server
    const old = F.people, first = !F.at, known = new Set(old.map((p) => p.n)), now = new Set(d.people.map((p) => p.n));
    if (F.lost && testing() && !F.fresh && F.tapped && F.due < Date.now() + 75e3) { F.from = Date.now(); F.due = F.from + 75e3; keep(); }       // signal again during a wait: the full time again
    F.at = Date.now(); F.lost = false; F.you = d.you; F.next = d.next || EVERY; me.ends = F.at + d.left; save(); F.metres = d.metres || F.metres; F.minute = d.minute || F.minute; F.android = d.android || F.android;
    F.heard = d.heard == null ? null : F.at - d.heard; globalThis.Used?.("friends_in"); if (F.heard) globalThis.Used?.("friends_app");
    /* Somebody turned on "Continuous tracking" in Traccar itself, the natural thing to do there: it sends already, so "Go live" is not needed. The same test follows */
    if (me.app && !me.app.on && !me.app.ok && me.app.linked && me.app.m === setup() && F.heard > me.app.linked && !need()) {
      Object.assign(me.app, { on: true, test: F.heard }); delete me.app.linked; F.from = F.tapped = Date.now(); F.due = F.tapped + 90e3; F.ready = F.tapped + 13e3; F.fresh = document.hidden; keep(); globalThis.Used?.("setup_go"); if (opened()) { render(); fit(); }
    }
    if (ready() && !me.app.on && !off() && F.tapped && F.heard > F.tapped && !(F.form === "app" && need())) { me.app.on = true; delete me.app.still; F.due = 0; if (F.form === "app") F.form = "start"; keep(); if (opened()) { render(); fit(); } }       // it sends, whatever this page thinks: "Open" was tapped late
    if (F.tapped && testing() && (F.heard > F.tapped || strict() && F.heard > me.app.test + 60e3)) { globalThis.Used?.(me.app.ok ? "live_ok" : "setup_done"); me.app.ok = true; for (const k of ["test", "home", "fix"]) delete me.app[k]; F.due = 0; keep(); F.form = F.form === "app" ? "start" : F.form; if (opened()) { render(); fit(); } }
    if (me.app?.test && !me.app.may && F.heard > me.app.test) { me.app.may = true; save(); }
    if (F.watch == null && !F.blocked) locate();                        // after the test above: when Traccar just sent, no question of the browser is needed
    F.people = d.people.map((p) => ({ ...p, at: F.at - p.age, gone: p.left != null ? F.at - p.left : null, me: p.n === d.you, color: p.n === d.you ? YOU : COLORS[(p.n - 1) % COLORS.length] }))
      .sort((a, b) => b.me - a.me || a.name.localeCompare(b.name));
    const home = F.people.find((p) => p.me)?.gone != null, just = home && !F.home, back = F.home && !home; F.home = me.home = home && (F.people.find((p) => p.me).early ? "early" : true); save(); if (just && F.form === "app") F.form = "start";       // me.home: a page that opens again is "Paused" from the first moment
    if ((just || back) && opened() && !F.edit && F.form === "start") { render(); fit(); } if (just) { locate(); appOff(); }
    if (first) return;
    const came = d.people.filter((p) => !known.has(p.n)), went = old.filter((p) => !now.has(p.n)), names = (l) => l.map((p) => p.name).join(", ");
    if (opened()) return;                                               // the list shows it
    if (came.length) toast(`${names(came)} joined`, 3500, "ok"); else if (went.length) toast(`${names(went)} left`);
  }
  const told = (code) => { me.left = (me.left || []).filter((c) => c !== code); save(); };
  async function goodbye(code) {                                        // tell the server that I left; kept until it knows -> true
    try { await ask("leave", code); } catch (e) { if (e.message === "net") return false; }       // else the group is gone anyway
    told(code); appOff(); return true;
  }
  async function sync() {
    for (const c of me.left || []) goodbye(c);                          // left without signal
    const code = me.code;
    if (!code || document.hidden || F.busy) return;
    if (Date.now() > me.ends) return over();                            // 5 PM: also without signal
    if (F.blocked) locate();                                            // allowed in the settings in the meantime?
    F.busy = true; F.asked = Date.now();
    try { const d = await ask("sync", code); if (me.code === code) take(d); }
    catch (e) { if (me.code === code) { if (e.message === "gone") over(); else F.lost = true; } }       // F.lost: this page has no connection
    F.busy = false; draw();
  }
  function enter(d, auto) {                                                   // created or joined
    const runs = appLive();                                             // from the group before, when somebody goes straight to another one
    me.code = d.code; save(); forget(); F.at = 0; F.form = "start"; F.twin = false; F.err = ""; F.home = false; take(d); if (!auto) locate();
    /* "on" is only what this page remembers: Traccar can be stopped or deleted since then (2026-12-28: green in a new group, and no Traccar on the phone). Green needs a proof: a position a moment ago in the other group, or the first
     * one here (take() sees it and sets "on"). Until then the yellow line and its button, which opens Traccar */
    if (me.app?.on && ready() && !auto) { F.from = F.tapped = Date.now(); F.fresh = false; F.due = 0; if (runs) { me.app.test = F.tapped; F.due = F.tapped + 75e3; } else { me.app.on = false; for (const k of ["test", "still"]) delete me.app[k]; } keep(); }
    if (IPHONE || ANDROID) new Image().src = "traccar.png";              // the picture of the set-up, before somebody opens it on a weak signal
    render(); renderButton(); putUp();
  }
  function reset() { delete me.code; delete me.ends; delete me.home; delete me.app?.code; save(); Object.assign(F, { people: [], at: 0, form: "start", lost: false, home: false, edit: false, sure: false, sel: null, heard: null }); locate(); draw(); render(); if (opened()) fit(); }
  /* Traccar after the end: the server tells it to stop when it can. That it is really off shows only when no position came for a while (the server says when to ask again).
   * Until then the page says nothing: only when Traccar really sends on, a red line comes, on every page */
  let later;
  const stillOn = () => !!(me.app?.on && me.app.still && !(me.code && !off()));
  function renderStill() {                                              // a red line under the tabs: one place for all pages, also Weather. It stays until Traccar is off
    const el = $("#still"), on = stillOn(); if (el.hidden === !on) return; el.hidden = !on; if (!on) return;
    el.innerHTML = `${SIGNS.bad}<span>Traccar is still on</span><button>Stop Traccar</button>`; el.querySelector("button").onclick = stopApp;
  }
  function appOut() { me.app.on = false; delete me.app.still; save(); renderButton(); render(); if (opened()) fit(); }
  async function appOff() {
    clearTimeout(later); if (!me.app?.on || F.closing || me.code && !off()) return;       // F.closing: "Leave" is opening Traccar at this moment
    if (document.hidden) return;                                        // it asks again when somebody looks
    try {
      const r = await fetch("group", { method: "POST", body: JSON.stringify({ do: "stopped", live: me.app.key }), signal: AbortSignal.timeout(5e3) }); if (!r.ok) throw 0; const d = await r.json(); if (!me.app?.on || me.code && !off()) return; if (d.stopped) return appOut();
      if (d.wait) { later = setTimeout(appOff, d.wait + 2e3); return; }
    } catch { later = setTimeout(appOff, 60e3); return; }               // no signal: nobody knows
    me.app.still = true; save(); renderButton(); later = setTimeout(appOff, 5e3);       // and again: somebody may turn it off by hand
  }
  function over() { reset(); appOff(); toast("Group ended, locations deleted", 6000); }
  /* "Leave group" (asks once more): a clean cut. Nothing stays on this phone, the server deletes the person and the position at once (or when there is signal again). Back only with the code */
  async function leave() {
    const code = me.code, link = me.app?.on && !me.app.remote; me.left = [...(me.left || []), code];
    for (const k of ["test", "still"]) delete me.app?.[k]; F.tapped = F.due = 0; F.fresh = F.back = false; keep(); reset();
    if (link) { F.closing = true; setTimeout(() => { F.closing = false; appOff(); }, 20e3); }       // nobody can tell Traccar from outside: this page opens it
    const bye = goodbye(code); if (link) stopApp();
    if (await bye) toast("You left the group", 3000, "ok"); else toast("No signal: friends still see your last location", 6000, "warn");
  }
  /* "Resume" / "Go live": for somebody who is "Paused" (10 minutes outside a resort), back without the code. Never by itself: Traccar was stopped, and a locked phone cannot start it */
  async function resume() {
    F.home = false; let d;
    try { d = await ask("again", me.code); } catch (e) { F.home = true; if (e.message === "gone") return over(); return toast("No connection. Try again.", 3500, "bad"); }
    clearTimeout(later); if (me.app) { me.app.on = false; delete me.app.still; } save(); const go = ready() && !need(); if (go) { F.fresh = true; F.tapped = Date.now(); } take(d);
    if (go) startApp(true); else if (ready()) toStep(); locate(); if (!ready()) { draw(); render(); if (opened()) fit(); }
  }
  const WHY = { gone: "No group has this code. Groups end at 5 PM.", full: "This group is full (12 people).", name: "Type your name first.",
    net: "No connection. Try again.", code: "A code has 6 digits.", wait: "Too many wrong codes. Try again in 1 hour.",
    busy: "Sharing is full for today. Try again tomorrow.", many: "Too many people on this Wi-Fi today. Turn Wi-Fi off and try again." };
  async function go(what, twin = "ask") {                                             // the buttons "Create a group" and "Join"
    const typed = $("#friends [name=code]"), name = F.twin ? me.name : $("#friends [name=who]").value.trim(), code = what === "create" ? undefined : F.form === "code" ? cleanCode(typed ? typed.value : F.typed) : F.invite.code;
    const show = (why) => {                                             // the form stays as it is, so the keyboard stays open
      F.err = why; const p = $("#friends .bad"); if (!p) return; p.textContent = why && (WHY[why] || WHY.net); p.hidden = !why;
      $("#friends").querySelectorAll(".big").forEach((b) => { b.disabled = !!F.wait; }); $("#friends .six")?.classList.toggle("wrong", why === "code" || why === "gone");
    };
    const bad = (why) => {
      show(why); if (why === "gone" && typed) { typed.value = F.typed = ""; boxes(); }
      const box = why === "name" ? $("#friends [name=who]") : why === "code" || why === "gone" ? typed : null; if (box?.isConnected) startTyping(box);
    };
    if (name) { me.name = name; save(); }
    if (typed) F.typed = typed.value;
    if (!name) return bad("name");
    if (what === "join" && !code) return bad("code");
    if (F.wait) return; F.wait = true; show("");
    const before = me.code; if (code) told(code);                       // back to a group that I left: no late goodbye
    try {
      const d = await ask(what, code, name, twin); F.wait = false;
      if (before && before !== d.code) me.left = [...(me.left || []), before];       // only one group at a time
      if (off() && me.app) me.app.on = false;                             // not live in the old group: Traccar was told to stop
      const shut = need(), auto = what === "join" && ready() && !shut && !appLive() && d.left < 12 * 3600e3;       // set up before, and the group is for today: to join = to go live, also when locked. Also when Traccar was never stopped yesterday: a second start does no harm
      if (auto) { F.fresh = true; F.tapped = Date.now(); }
      enter(d, auto); sync(); if (auto) { startApp(true); locate(); } else if (shut && what === "join" && ready() && !me.app.on) toStep();
    }
    catch (e) { F.wait = false; if (e.message !== "twin") return bad(e.message); F.twin = true; document.activeElement?.blur?.(); render(); fit(); }
  }
  function boxes() {                                                    // the code as 6 boxes: one real field lies on them, so paste, delete and the number keys work as usual
    const q = $("#friends [name=code]"); if (!q) return;
    const t = q.value.replace(/\D/g, "").slice(0, 6); if (q.value !== t) q.value = t;
    q.parentNode.querySelectorAll("i").forEach((b, i) => { b.textContent = t[i] || ""; b.classList.toggle("now", i === Math.min(t.length, 5)); });
    return t;
  }
  async function rename() {
    const name = $("#friends [name=who]").value.trim(); if (!name) return;
    me.name = name; save(); F.edit = false; render(); putUp();
    try { take(await ask("sync", me.code, name)); } catch { toast("No connection: name not sent", 3500, "bad"); }
    draw();
  }

  /* ---------- my own position, only while in a group ---------- */
  /* This page's own position. When Traccar sends it already, the page does not ask "Allow location?" again at each visit: it takes its own only when that is
   * allowed without a question (then friends get it every 10 s while the page is open, not every 100 m or minute) */
  const appLive = () => !!me.app?.on && !off() && !!F.heard && Date.now() - F.heard < LIVE;
  const appQuiet = () => !!me.code && !!me.app?.on && !!F.at && !off() && !F.lost && judged() && !waiting() && !(appLive() && !testing());       // Traccar should send and does not: friends see me grey when this page closes
  const judged = () => F.lost || F.at >= F.seen;                         // F.seen = when this page came back on the screen: until the first answer after that, its news is old, and it warns of nothing
  const allowed = async () => { try { return (await navigator.permissions.query({ name: "geolocation" })).state === "granted"; } catch { return false; } };
  async function locate() {
    if (off()) { F.watch?.(); F.watch = F.pos = null; return; }       // not live: this page takes no position either
    if (me.code && F.watch == null && F.fresh && Date.now() - F.tapped < 20e3 && !await allowed()) return;       // the phone just asks "Open Traccar?": one question at a time. After the next answer of the server
    if (me.code && F.watch == null && !F.blocked && me.app?.on && (!F.at || appLive() && !testing()) && !await allowed()) return;       // after each answer of the server it looks again
    if (me.code && F.watch == null && navigator.geolocation) {
      F.watch = Track.gps.on((p) => {
        const first = !F.pos || Date.now() - F.posAt > 60e3; F.blocked = false;
        F.pos = { lat: p.lat, lon: p.lon, acc: p.acc, v: p.v, h: p.h }; F.posAt = p.t;
        if (first) sync();                                              // else with the next question
      }, (e) => { if (e.code === 1) { F.blocked = true; F.pos = null; F.watch?.(); F.watch = null; renderPeople(); } });
    } else if (!me.code) { F.watch?.(); Object.assign(F, { watch: null, pos: null, blocked: false }); }
  }

  /* ---------- the helper app: position with a locked phone ---------- */
  const IPHONE = /iPhone|iPad|iPod/.test(navigator.userAgent) || /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1, ANDROID = /Android/.test(navigator.userAgent);
  /* The last step on an iPhone: two still pictures, "go to the Home Screen" and the answer to tap. The other answers work too, with one more tap later (README.md, "Permissions") */
  const SWIPE = Math.max(screen.width, screen.height) / Math.min(screen.width, screen.height) > 2;       // else the picture has a Home button (iPhone SE); the words fit both
  const LAST = `<div class="laststep"><h3>Last step</h3><div class="two-pics" aria-hidden="true">
    <div><b>1</b><div class="phone${SWIPE ? "" : " button"}"><i class="grid"></i>${SWIPE ? '<svg viewBox="0 0 24 40"><path d="M12 38V5M3 14l9-10 9 10"/></svg>' : ""}<i class="home"></i></div></div>
    <div><b>2</b><div class="phone wide"><div class="ask"><p>Allow “Traccar Client” to also use your location?</p><span>Keep Only While Using</span><span class="yes">Change to Always Allow</span></div></div></div></div>
    <ol><li><span>Return to the <strong>Home Screen</strong></span></li><li><span>Tap <strong>Change to Always Allow</strong></span></li></ol></div>`;
  const STORE = IPHONE ? "https://apps.apple.com/app/id843156974" : "https://play.google.com/store/apps/details?id=org.traccar.client";
  /* Open Traccar. A web page cannot ask whether an app is installed; it only sees whether it went away. Still here after 2.5 s: Traccar is
   * not on this phone (Safari says "cannot open the page"), and `gone` runs. If the page goes away a little later (a slow tap on "Open in
   * Traccar?"), `back` undoes it: within 15 s, not after a tap on this page (to the App Store) and not on a reload. */
  function openApp(path, gone, back) {
    const t = Date.now(); let left = false, missed = false;
    const look = () => {
      if (!document.hidden) return; left = true; document.removeEventListener("visibilitychange", look);
      if (missed && !unloading && Date.now() - t < 15e3) { missed = false; back?.(); }
    };
    const stop = () => { missed = false; document.removeEventListener("visibilitychange", look); document.removeEventListener("pointerdown", stop, true); };
    document.addEventListener("visibilitychange", look);
    setTimeout(() => { if (!left && !document.hidden) { missed = true; gone?.(); document.addEventListener("pointerdown", stop, true); } }, 2500);
    setTimeout(stop, 15e3);
    location.href = `org.traccar.client://${path}`;
  }
  let unloading = false; addEventListener("pagehide", () => { unloading = true; }); addEventListener("pageshow", () => { unloading = false; });       // a reload, not an app link (that also fires "beforeunload")
  /* Traccar is gone: set it up again, from the first step. With a new secret: for the old one the server still has the message address of the deleted Traccar, so it would think that it can stop the new one, and the page would leave out "Restart Traccar" */
  function noApp() {
    const was = { ...me.app }, tapped = F.tapped; me.app = { key: secret(), code: me.app.code, can: me.app.can }; F.gone = true; F.tapped = F.due = 0; keep();
    if (me.code && !off()) { F.form = "app"; if (opened()) { render(); fit(); } else open(); } else { render(); renderButton(); toast("Traccar is not on this phone", 3500, "warn"); }
    return () => { me.app = was; save(); F.gone = false; F.tapped = tapped; render(); renderButton(); if (opened()) fit(); };
  }
  /* The settings, read in the source of Traccar Client 10 (traccar-client-sdk): a position after `distance` m or `interval` s, whichever comes first
   * (iPhone). Android's GPS waits for the distance, so somebody who stands still would send nothing: there only the time counts.
   * Stop detection is off: it takes a chairlift for rest, turns GPS off and often does not wake up for half an hour. See "Position with a locked phone" in README.md */
  const rule = () => (ANDROID ? { distance: 0, interval: F.android } : { distance: F.metres, interval: F.minute });
  const setup = () => `${rule().distance}/${rule().interval}/always`;       // another value: the page asks to connect again
  const gotApp = () => { globalThis.Used?.("setup_see"); me.app ||= { key: secret() }; F.gone = false; me.app.got = true; save(); sync(); setTimeout(() => { F.form = "app"; render(); fit(); }, 1500); };       // to the App Store: the next button is there when this page comes back. The group must know the app before its first position
  function setUpApp() {
    globalThis.Used?.("setup_connect"); me.app.m = setup(); me.app.linked = Date.now(); if (me.app.ok) me.app.home = true;       // connected again: the iPhone asked its last question long ago
    me.app.on = false; for (const k of ["ok", "test", "code", "away", "check"]) delete me.app[k]; me.app.tries = -1;       // -1: the way back from "Connect" is no try to restart
     F.tapped = F.due = 0; keep(); F.gone = false; renderApp(); refit(); let undo;
    openApp("config?" + new URLSearchParams({ url: `${location.origin}/live`, id: me.app.key, accuracy: "high", ...rule(), heartbeat: 0, stop_detection: false, buffer: false }), () => { undo = noApp(); }, () => undo?.());
  }
  /* The wait after each "Go live". The first time (and after "Fix it") a position counts only when it was sent after this page came back, so while Traccar is in the background: only that
   * proves that a locked phone works (`strict`). Why: README.md, "Permissions". Later days: the first position after the tap is enough, so it takes a few seconds, not a minute.
   * me.app.test = when "Go live" was tapped, until a position came; me.app.home = the last step was done (iPhone: LAST; Android: back from Traccar); me.app.may = Traccar sent once, so its first location question was answered; F.due = until when a position may still come;
   * Away for long (phone locked, another app): a position sent a minute or more after the tap is the same proof, because then Traccar was in the background too. So whoever comes back late finds the
   * green line and not a new wait. All times are times of the clock: they run on while this page is closed or the phone is locked.
   * F.ready = when the iPhone can ask its last question: 10 s after Traccar left the screen, and a new position. It asks only at the moment somebody arrives on the Home Screen, so nobody may go there too early */
  const testing = () => !!me.app?.on && (!!me.app.test || !me.app.ok), strict = () => !me.app.ok || me.app.fix > 0;
  const again = () => {
    if (document.hidden) { if (F.last && opened()) { me.app.home = true; F.back = true; keep(); } if (need() && F.form === "app") { me.app.away = true; save(); } return; }       // away from the last step: on the Home Screen
    F.seen = Date.now(); if (me.app?.away) { delete me.app.away; F.from = me.app.check = Date.now(); keep(); render(); if (opened()) fit(); }
    if (F.back) { F.back = false; F.from = Date.now(); F.due = Math.max(F.from + 15e3, (F.heard || F.tapped) + 75e3); keep(); render(); if (opened()) fit(); }       // Traccar sends 60 s after its last position, or at once when that is over
    if (!F.fresh || !testing()) return; F.fresh = false; if (!IPHONE) me.app.home = true; F.from = Date.now(); if (strict()) F.tapped = F.from; F.due = F.from + (strict() ? 90e3 : 75e3); F.ready = F.from + 13e3; keep(); if (F.form === "app") F.form = "start"; if (opened()) { render(); fit(); }       // once after "Go live", not at each look at the page
  };
  const waiting = () => Date.now() < F.due && !(F.heard > F.tapped);       // just tapped "Go live", and no position since: an older one does not count
  const first = () => !!me.code && !!me.app?.on && !!me.app.test && !me.app.ok && IPHONE && !me.app.home && me.app.m === setup() && !off() && !F.later;       // an iPhone has a step 4 in the set-up; F.later = the person closed the card (×): the yellow line then opens it again
  /* Every wait looks the same: what happens, a bar, how long it still takes, and what to do meanwhile. `to` = when it is over at the latest in a normal case; then there are
   * a few seconds more (F.due), and after that always an end: the green check, or "Fix it" */
  const wait = (text, to, hint) => { F.to = to; return `<p class="what">${text}</p><div class="bar" role="progressbar" aria-label="${text}"><i></i></div><p class="hint"><span data-left></span>${hint}</p>${row()}`; };
  function testView() {
    if (F.lost) return note("warn", "No signal. It continues by itself.") + row();
    const gap = rule().interval * 1e3, sent = F.heard > me.app.test - 75e3, ok = me.app.ok;          // sent: Traccar has a position at all; 75 s: it leaves out a position within 60 s of its last one
    if (IPHONE && !ok && !me.app.home) {
      if (F.at && judged() && !sent && Date.now() - F.tapped > 20e3) return broken(true);       // "Don't Allow"
      if (F.fresh || Date.now() < F.ready || !sent || !judged()) return wait("Setting up…", F.ready, "Keep this page open.");
      return F.later ? only() : LAST;                                   // the picture comes by itself when the iPhone is ready. Who went to the Home Screen before, got the question there
    }
    if (F.fresh) return '<p class="what">Opening Traccar…</p>' + row();
    /* Nobody waits for the first position: it comes by itself, also with a locked phone. When none comes, this card and the button on the map get red. Only after "Fix it" somebody wants to know if it helped */
    if (!me.app.fix && (waiting() || !judged())) return good();
    if (waiting() || !judged()) return wait("Checking…", strict() ? Math.max(F.from + 10e3, (F.heard > F.from - gap ? F.heard : F.from) + gap + 5e3) : F.from + gap, "");
    return broken();
  }
  /* One card for every trouble with Traccar, and one button. Its first tap opens Traccar again (enough after a restart of the phone, or after "Keep Only While Using"); the second one connects it again: its question "Apply new configuration?" is easy to miss under "Enjoying Traccar Client?"
   * (Safari and the Home Screen app of one iPhone have separate memories, so Traccar may know only the other one, README.md); if that does not help either, the place of the switch in the settings is shown */
  const broken = (denied) => note("bad", `Not live when locked${me.app.ok && F.heard ? ` since ${clock(F.heard)}` : ""}`) + (denied || me.app.fix > 1 ? `<p class="tapit">${IPHONE ? "Settings › Apps › Traccar Client › Location: <b>Always</b>" : "Settings › Apps › Traccar Client › Location: <b>Allow all the time</b>"}</p>` : "") + row('<button class="big" data-do="fix">Fix it</button>');
  function repair() {
    const n = me.app.fix = (me.app.fix || 0) + 1; F.heard = null;
    if (me.app.m !== setup() || n === 2) { delete me.app.m; me.app.on = false; save(); F.form = "app"; render(); fit(); return; }
    if (me.app.ok || me.app.home) me.app.home = true; startApp();
  }
  /* auto: after "Join" or "Go live" of a phone that is set up. When Traccar does not open then (Safari can refuse it without a tap), that is no trouble: the yellow line has the button */
  function startApp(auto) {
    let undo; globalThis.Used?.(me.app.ok ? "live_go" : "setup_go"); Object.assign(me.app, { on: true, test: Date.now() }); for (const k of ["linked", "still"]) delete me.app[k];
    F.from = F.tapped = Date.now(); F.due = F.tapped + 90e3; F.ready = F.tapped + 13e3; F.fresh = true; F.heard = null; F.gone = F.later = false; keep(); renderButton(); render(); if (opened()) fit();
    const not = () => { const { test } = me.app; me.app.on = false; delete me.app.test; keep(); draw(); if (opened()) fit(); return () => { Object.assign(me.app, { on: true, test }); keep(); draw(); if (opened()) fit(); }; };
    openApp("action/start", () => { undo = auto === true ? not() : noApp(); }, () => undo?.());
  }
  function stopApp() {                                                  // it counts only when the other app really opened: this page went away soon, and came back (a reload does not come back)
    const t = Date.now(); let went = false;
    const look = () => {
      if (document.hidden && (went = Date.now() - t < 30e3)) return;
      document.removeEventListener("visibilitychange", look);
      if (went && !document.hidden) { F.closing = false; appOut(); }
    };
    document.addEventListener("visibilitychange", look);
    let undo; openApp("action/stop", () => { if (!F.closing) undo = noApp(); }, () => undo?.());       // gone: nothing sends any more, so nothing to stop
  }
  const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4l2.9 2.9 6-6.3"/></svg>';
  /* The buttons of the group, always in the same place: first what to do now (if anything), then "Leave group", small, and it asks once more */
  const steps = () => F.form === "app" || first();           // the set-up covers the card
  /* Traccar tells our server its message address only when it starts, and without that nobody can stop it on the way home. So it must start once more after "Connect": people close it and open it again by themselves, and "Go live" is grey until the
   * address is here (remote): the address is the proof. The page has no button that opens Traccar here: a button "Open Traccar again" under the words "open it again" was confusing (the owner, 2026-12-29). When somebody comes back and it is not here after 5 s, a red line says so.
   * After 2 tries "Go live" opens anyway: some phones never send it (no signal at that moment, Android without Google services). "Go live" may not come earlier: it brings the location questions and the wait, so whoever had not closed Traccar
   * went back from step 4 to 3, and then waited again for a question that was answered already (recording of 2026-12-29).
   * need: the server has the key for such messages (can; not on the test page) and no address. Also for people who were set up before December 28, 2026, at their next "Go live" */
  const need = () => !!me.app?.can && !me.app.remote && me.app.m === setup() && !((me.app.tries || 0) >= 2);
  const toStep = () => { F.gone = F.later = false; for (const k of ["away", "check"]) delete me.app?.[k]; F.form = "app"; save(); render(); fit(); sync(); };
  function proof() {                                                    // once a second while the page looks
    if (!me.app?.check || !me.code) return; const t = me.app.check;
    if (need()) { if (Date.now() - F.asked > 1800) sync(); if (Date.now() < t + 5e3 || F.at < t + 3e3) return; me.app.tries = (me.app.tries || 0) + 1; }       // a new answer of the server, and still no address
    delete me.app.check; save(); renderApp(); refit();                 // not render(): the same button must stay under the finger
  }
  const row = (main = "") => (steps() ? main : `${main && `<div class="pair">${main}</div>`}<button class="out" data-do="sure">Leave group</button>`);
  const SURE = '<p class="what">Leave the group?</p><p class="hint">Friends will not see you any more.</p><div class="pair"><button class="big red" data-do="leave">Leave</button><button class="big two" data-do="cancel">Stay</button></div>';
  /* All is well: one line, the same from the first moment on. Nothing about Traccar, the background or 5 PM: people only want to know that friends see them. Away from a resort "live" would be wrong */
  const good = () => `<p class="okay">${CHECK}${F.people.find((p) => p.me)?.away ? "Ready. Pauses after 10 min outside a resort" : "Your location is live with your friends"}</p>${row()}`;
  /* Paused. After skiing: the list says since when. Before the resort: somebody has to come back to this page there, because a paused phone cannot tell that it arrived */
  const RESUME = () => (F.home === "early" ? note("warn", "Paused. Go live at the resort.") : "") + row(`<button class="big green" data-do="resume">${F.home === "early" ? "Go live" : "Resume"}</button>`);
  /* Yellow, on purpose: the reason to get Traccar. One button for all: the first time to the set-up, later straight to Traccar */
  const only = () => note("warn", "Friends see you only while this page is open and your phone is unlocked.") + row('<button class="big" data-do="stay">Stay live when locked</button>');
  /* Set up, and the server has no new rule. The person is ready after the last step (home), not only when the check behind it worked (ok, a minute later): who left the first group
   * before that, was sent to step 3 again in the next one, "tap Allow While Using App", and Traccar asked nothing (recording of 2026-12-28) */
  const ready = () => !!(me.app?.ok || me.app?.home) && me.app.m === setup();
  function renderApp() {                                                // in the group: one line and one button
    const el = $("#app"); if (!el) return;
    const on = me.app?.on && !off(), set = me.app?.m === setup(), set4 = steps();
    if (!set4 && on && set && !testing() && !F.lost && !judged() && !appLive() && el.innerHTML) return;       // just back on the screen: its news is old, the first answer comes in a moment
    const shut = need() && F.form === "app", all = IPHONE || me.app?.can !== false ? 4 : 3;       // "Restart Traccar"; without the key this step is not there, so an Android phone has 3
    const now = shut ? 3 : first() || set && me.app.can ? 4 : set ? 3 : me.app?.got || me.app?.ok ? 2 : 1;       // connected, with the rule of today; the step to do now. Only this one shows: nobody reads three
    const step = (title, line, button) => `<img class="appicon" src="traccar.png" alt="" width="52" height="52"><p class="what">${title}</p><p class="hint">${line}</p>${button}`;       // each step: a title that starts with a verb, one instruction, one button. All steps look the same, and the words to tap are bold
    const html = F.sure && !set4 ? SURE : !IPHONE && !ANDROID ? off() ? RESUME() : row()             // a computer has no helper app
      : set4 ? `${F.gone ? note("bad", "Traccar did not open. Get it first.") : shut && F.lost ? note("warn", "No signal. It continues by itself.") : shut && me.app.tries > 0 && !me.app.check ? note("bad", "Traccar did not restart. Try again.") : ""}${ready() ? "" : `<div class="steps" aria-label="Step ${now} of ${all}">${[1, 2, 3, 4].slice(0, all).map((n) => `<b class="${n < now ? "done" : n === now ? "now" : ""}">${n < now ? CHECK : n}</b>`).join("<i></i>")}</div>`}${
        now === 1 ? step("Get Traccar", "Install the free app <b>Traccar Client</b>.", `<a class="big" href="${STORE}" target="_blank" rel="noopener" data-do="getApp">Open ${IPHONE ? "App Store" : "Google Play"}</a>`)
        : shut ? step("Restart Traccar", "Swipe Traccar <b>closed</b>, then <b>open</b> it again.", `<button class="big" disabled>${me.app.check ? "Checking…" : "Go live"}</button>`)
        : now === 2 ? step("Connect Traccar", "In Traccar, tap <b>OK</b> for the new configuration.", '<button class="big" data-do="setUpApp">Connect</button>')
        : first() ? testView()
        : step("Start sharing", me.app.may || me.app.home ? "This turns Traccar on." : IPHONE ? "In Traccar, tap <b>Allow While Using App</b>." : "In Traccar, allow everything, location <b>all the time</b>.", '<button class="big green" data-do="startApp">Go live</button>')}`       // Android: README.md, "Permissions"
      : off() ? RESUME()
      : on && !set ? broken() : on && testing() ? testView() : on && F.lost ? row() : on && appQuiet() ? broken()
      : on ? good() : only();
    F.last = html.includes(LAST); $("#friends").classList.toggle("last", F.last);       // the last step stands alone: no list, no other buttons
    const same = el.dataset.is === html + (html.includes("data-left") ? F.to : ""); if (!same) { el.innerHTML = html; el.dataset.is = html + (html.includes("data-left") ? F.to : ""); }       // not again and again under a finger
    const time = el.querySelector("[data-left]"), left = Math.ceil((F.to - Date.now()) / 1e3); if (!time) return;
    time.textContent = F.fresh ? "" : left > 0 ? `About ${Math.ceil(left / 5) * 5} s left. ` : "A few more seconds. "; if (same) return;
    const bar = el.querySelector(".bar i"), from = Math.min(F.from, F.to - 1); bar.style.animationDuration = `${F.to - from}ms`; bar.style.animationDelay = `${from - Date.now()}ms`;       // it goes on where it was when the card opens again
  }

  /* ---------- words ---------- */
  const letter = (p) => [...p.name][0]?.toUpperCase();
  const age = (p) => Date.now() - p.at, look = (p) => (age(p) < LIVE ? "live" : "old");       // old = grey
  const span = (ms) => { const m = Math.round(ms / 60e3); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`; };
  const ago = (p) => (age(p) < NOW ? "<em>live</em>" : `${span(Math.max(age(p), 60e3))} ago`);
  function resortAt(p) {                                                // the resort within 10 km, or null
    let best = null, bd = 10;
    for (const k in S.resorts) for (const [lat, lon] of S.resorts[k].at || []) {      // the middle of each of its lifts: resorts in Utah lie side by side
      const d = Math.hypot((p.lat - lat) * 111, (p.lon - lon) * 111 * Math.cos(lat * Math.PI / 180));
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }
  function place(p) {                                                   // -> { k: resort or null, text (safe) }
    const n = onMap() ? (M3.track(p.n, fix(p)), M3.where(p.n)) : null;
    const at = n && (n.d < 2000 || n.lot != null) ? placeName(n, p.acc) : null;
    if (at) {
      const name = at.name, up = n.lift && p.v > 1 && age(p) < LIVE ? Math.round((n.left - p.v * age(p) / 1e3) / p.v / 60) : null;
      return { k: S.cur, text: n.lift && n.on && !at.lot ? `${name}${up == null ? "" : up > 0 ? `, top in ${up} min` : ", near the top"}` : at.near ? `Near ${name}` : name };
    }
    const k = resortAt(p);
    return { k, text: k ? `At ${esc(shortName(k))}` : "Not at a resort" };
  }
  const onMap = () => S.cur !== "weather" && !!M3?.itemsOnMap(S.cur), clock = (t) => fmt(t, { hour: "numeric", minute: "2-digit" });
  const mine = (p) => p.me && F.pos && Date.now() - F.posAt < LIVE;      // my own newest position is here, not at the server
  const fix = (p) => (mine(p) ? { ...F.pos, t: F.posAt } : { lat: p.lat, lon: p.lon, acc: p.acc, v: p.v ?? null, h: p.h ?? null, t: Math.round(p.at / 1e3) * 1e3 });       // whole seconds: the same position stays the same
  const where = (p) => (p.gone != null && p.early ? "Not at a resort" : p.gone != null ? `${p.me ? "Paused: you left" : "Left"} the resort at ${clock(p.gone)}` : p.lat != null ? `${place(p).text} · ${ago(p)}` : p.away ? "Not at a resort" : p.me && F.blocked ? "Location is blocked" : p.me ? "Looking for your location…" : "No location yet");

  /* ---------- the sheet ---------- */
  const ICONS = {
    pals: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.6"/><path d="M2.5 20c.4-4 3-6 6.5-6s6.1 2 6.5 6M16 4.700a3.6 3.6 0 0 1 0 6.600M18 14.500c2 .8 3.2 2.6 3.5 5.5"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.500V6A2.5 2.5 0 0 0 13 3.500H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.500h2.5"/></svg>',
    share: '<svg viewBox="0 0 24 24"><path d="M12 14.500V3M8 6.500L12 2.800l4 3.700M8 10H6.500A1.500 1.500 0 0 0 5 11.500v8A1.500 1.500 0 0 0 6.500 21h11a1.500 1.500 0 0 0 1.500-1.500v-8a1.500 1.500 0 0 0-1.500-1.500H16"/></svg>',
    pen: '<svg viewBox="0 0 24 24"><path d="M4 20l1-4L16.5 4.500a2 2 0 0 1 3 3L8 19z"/></svg>',
  };
  const opened = () => $("#panel").classList.contains("fr") && listOpen();
  function putUp() {                                                    // a phone: half way up, or to the top when a form does not fit in the half (small phones)
    if (!sheet()) return;
    measure(); putSheet("half");
  }
  /* The card is as high as what is in it (at most nearly the whole screen; then the list of people scrolls). style.css: --up = how far down its upper edge stands */
  function measure() {
    const p = $("#panel"), el = $("#friends"), css = getComputedStyle(el), gap = parseFloat(css.rowGap) || 0;
    const parts = [...el.children].filter((x) => x.offsetParent), foot = parseFloat(css.getPropertyValue("--under")) || 0;
    const need = $("#grip").offsetHeight + parseFloat(css.paddingTop) + 14 + foot + parts.reduce((h, x) => h + (x.id === "people" ? x.scrollHeight : x.offsetHeight) + gap, -gap);
    const up = Math.max(90, Math.round(p.offsetHeight - need));       // 90: a strip of the map stays free, for messages (placeToast)
     if (+p.dataset.up === up) return false;
    p.dataset.up = up; p.style.setProperty("--up", `${up}px`); return true;
  }
  const refit = () => { const c = $("#panel").classList; if (sheet() && opened() && !c.contains("typing") && !c.contains("drag") && measure()) fitList(); };       // somebody joined, or a line came or went
  const fit = () => { if (!$("#panel").classList.contains("typing")) putUp(); };        // another form: another height
  function open() { globalThis.Used?.("friends_see"); $("#panel").classList.add("fr"); const old = Date.now() - F.asked > EVERY; if (old) F.seen = Date.now(); render(); if (sheet()) putUp(); else showPanel(true); if (old) sync(); }
  function close() { $("#panel").classList.remove("fr"); F.later ||= F.last || first(); F.edit = F.twin = F.sure = false; F.err = ""; F.form = "start"; if (sheet()) showPanel(false); else renderList(); }
  const nameBox = () => `<label>Your name<input name="who" maxlength="20" autocomplete="given-name" autocapitalize="words" spellcheck="false" enterkeyhint="go" value="${esc(me.name)}"></label>`;
  const note = (kind, text) => `<p class="note ${kind}">${SIGNS[kind]}<span>${text}</span></p>`;       // a line in the card, with the same signs as toast()
  const error = () => `<p class="bad" role="alert"${F.err ? "" : " hidden"}>${F.err ? SIGNS.bad + (WHY[F.err] || WHY.net) : ""}</p>`;
  const head = (t, more = "") => `<div class="hd"><h3>${t}</h3>${more}<button class="x" data-do="close" aria-label="Close" title="Close">×</button></div>`;
  const hour = () => +fmt(Date.now(), { hour: "2-digit", hourCycle: "h23" });
  const LIVELINE = '<p class="live">See each other live on the map.</p>';
  const PRIVATE = () => `<p class="muted">Friends see you only at a resort. Groups end at 5 PM, and all locations are deleted.${
    hour() < 16 ? "" : hour() < 21 ? " A group that you make now is for night skiing: it ends at 10 PM." : " A group that you make now ends tomorrow at 5 PM."}</p>`;
  function render() {
    const el = $("#friends"); if (!el || !$("#panel").classList.contains("fr")) return;
    const wait = F.wait ? " disabled" : ""; F.last = false; el.classList.remove("last");
    if (F.twin) {                                                       // Safari and the Home Screen app count as two people: else two dots for one person
      el.innerHTML = head("Is that you?") + `<p><b>${esc(me.name)}</b> is already in this group.</p>${error()}
        <button class="big" data-do="twinYes"${wait}>Yes, that's me</button><button class="big two" data-do="twinNo"${wait}>No, I'm another ${esc(me.name)}</button>`;
    } else if (F.invite && F.invite.code !== me.code) {
      el.innerHTML = head(F.invite.by ? `${esc(F.invite.by)} invites you` : "Join the ski group") + `${LIVELINE}${me.code ? "<p>You leave your other group.</p>" : ""}${nameBox()}${error()}
        <button class="big" data-do="join"${wait}>Join</button><button class="big two" data-do="no">Not now</button>${PRIVATE()}`;
    } else if (me.code && (F.form === "app" || first())) {
      el.innerHTML = head("Stay live when locked") + '<div id="app"></div><p class="muted once">You do this only once.</p>';
      renderApp();
    } else if (me.code) {
      el.innerHTML = head("Your group", `<button class="code" data-do="copy" aria-label="Copy the code ${nice(me.code)}" title="Copy the code">${nice(me.code)}${ICONS.copy}</button><button class="code" data-do="invite" aria-label="Send the link to friends" title="Send the link to friends">${ICONS.share}</button>`) + '<div id="people"></div><div id="app"></div>';
      renderPeople(); renderApp();
    } else if (F.form === "code") {
      el.innerHTML = head("Join with a code") + nameBox() + `<label>Code<span class="six"><input name="code" inputmode="numeric" autocomplete="off" enterkeyhint="go" value="${esc(F.typed)}">${"<i></i>".repeat(6)}</span></label>${error()}
        <button class="big" data-do="join"${wait}>Join</button><button class="big two" data-do="back">Back</button>`;
      boxes();
    } else {
      el.innerHTML = head("Share location with friends") + `${LIVELINE}${nameBox()}${error()}
        <button class="big" data-do="create"${wait}>Create a group</button><button class="big two" data-do="code">Join with a code</button>${PRIVATE()}`;
    }
  }
  function renderPeople() {                                             // only the list: the rest stays, also a name that is being typed
    const el = $("#people"); if (!el || F.edit && el.querySelector("input")) return;
    const top = el.scrollTop, warn = F.lost ? `No connection. Last update: ${fmt(F.at, { hour: "numeric", minute: "2-digit" })}.`
      : F.blocked && !(me.app?.on && F.heard && Date.now() - F.heard < LIVE) ? "Location is blocked: friends cannot see you. Allow it in your phone's settings." : "";
    el.innerHTML = (warn ? note("bad", warn) : "") + F.people.map((p) => {
      const face = `<i class="face ${p.lat != null ? look(p) : "gone"}" style="--c:${p.color}">${esc(letter(p))}</i>`;
      if (p.me && F.edit) return `<form class="pal">${face}<input name="who" maxlength="20" aria-label="Your name" enterkeyhint="done" value="${esc(me.name || p.name)}"><button class="save">Save</button></form>`;
      return `<div class="pal"><button class="to" data-n="${p.n}"${p.lat == null ? " disabled" : ""}>${face}<span><b>${esc(p.name)}</b>${p.me ? " (you)" : ""}<small>${where(p)}</small></span></button>${
        p.me ? `<button class="pen" data-do="edit" aria-label="Change your name" title="Change your name">${ICONS.pen}</button>` : ""}</div>`;
    }).join("") + (F.people.length === 1 ? `<p class="muted alone">Nobody else is here yet. Send your friends the code.</p>` : "");
    el.scrollTop = top;
  }
  function renderButton() {
    const b = $("#pals"); b.hidden = false;
    renderStill(); const live = me.code && !off(), paused = me.code && !live, word = paused ? "Paused" : live ? (appQuiet() ? "Check" : "Sharing") : "";
    b.innerHTML = ICONS.pals + (live && F.people.length ? `<b>${F.people.length}</b>` : "") + (word && `<i>${word}</i>`);
    for (const [name, on] of Object.entries({ on: live, quiet: live && appQuiet(), paused })) b.classList.toggle(name, !!on);       // no group: only the picture; on: green, a slow ring and the word "Sharing", so nobody forgets it; quiet: red and "Check", the helper app does not send; paused: grey
    b.setAttribute("aria-label", live ? `Sharing your location with your group, ${F.people.length} people` : me.code ? "Paused: your location is not shared" : "Share location with friends");
  }

  /* ---------- the map ---------- */
  const drawMap = () => onMap() && M3.setFriends(F.people.filter((p) => p.lat != null)      // I look like my friends, also with the position button on
    .map((p) => { const f = fix(p); return { ...f, n: p.n, mine: p.me, name: p.me ? "You" : p.name, letter: letter(p), color: p.color, sec: p.me || look(p) === "old" ? 0 : Math.max(0, (Date.now() - f.t) / 1e3), most: F.metres * .9, look: look(p), on: p.n === F.sel }; }));
  function draw() {                                                     // after news, and when a map is loaded
    renderButton(); renderPeople(); renderApp(); refit(); drawMap();
    if (F.sel != null) { const p = F.people.find((x) => x.n === F.sel); if (p?.lat != null && $("#info .palinfo")) info(p); else F.sel = null; }
  }
  const info = (p) => showInfo(`<div class="pop palinfo"><h4><i class="face ${look(p)}" style="--c:${p.color}">${esc(letter(p))}</i>${esc(p.name)}</h4><div class="meta">${where(p)}</div></div>`);
  async function pick(n, fly = true) {                                  // a tap on a name in the list, or on a friend on the map
    const p = F.people.find((x) => x.n === n); if (p?.lat == null) return;
    const { k } = place(p);
    if (!k) return toast(`${p.me ? "You are" : `${p.name} is`} not at a resort`);
    if (sheet()) showPanel(false);
    if (k !== S.cur) { await show(k); if (S.cur !== k) return; }
    select(null); F.sel = n; info(p); draw();
    if (fly) M3?.goTo(p.lat, p.lon, n);
  }

  const invite = () => share(new URL(`?go=${S.cur}#g=${me.code}&by=${encodeURIComponent(me.name || "")}`, location.href).href);
  const DO = { close: () => { if (!me.code || !steps()) return close(); F.later = first(); F.form = "start"; render(); fit(); }, setUpApp, startApp, stopApp, leave, resume, fix: repair, getApp: gotApp,
    stay: () => { if (testing() && !me.app.ok) { F.later = false; render(); fit(); } else if (ready() && !need()) startApp(); else toStep(); },
    sure: () => { F.sure = true; renderApp(); refit(); }, cancel: () => { F.sure = false; renderApp(); refit(); },
    create: () => go("create"), join: () => go("join"), twinYes: () => go("join", "yes"), twinNo: () => go("join", "no"), invite, code: () => { F.form = "code"; F.err = F.typed = ""; keepName(); render(); startTyping($(`#friends [name=${me.name ? "code" : "who"}]`)); }, back: () => { F.form = "start"; F.err = ""; keepName(); render(); fit(); },
    no: () => { forget(); if (me.code) render(); else close(); }, 
    edit: () => { F.edit = true; renderPeople(); const b = $("#people input"); startTyping(b); b.select(); },
    copy: () => navigator.clipboard?.writeText(nice(me.code)).then(() => toast("Code copied", 2000, "ok"), () => {}) };
  const keepName = () => { const v = $("#friends [name=who]")?.value.trim(); if (v) { me.name = v; save(); } };

  function start() { renderButton(); wire(); }                 // from app.js, before the first view
  function wire() {
    if (wired) return; wired = true;
    $("#pals").onclick = () => (opened() ? close() : open());
    const el = $("#friends");
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button, a[data-do]"); if (!b) return;
      if (b.dataset.do) DO[b.dataset.do](); else if (b.dataset.n) pick(+b.dataset.n);
    });
    el.addEventListener("input", (e) => {                               // the last digit = Join
      if (e.target.name !== "code") return;
      $("#friends .six").classList.remove("wrong"); if (boxes().length === 6) go("join");
    });
    el.addEventListener("submit", (e) => { e.preventDefault(); rename(); });
    el.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.target.form && e.target.matches("input")) { e.preventDefault(); const code = el.querySelector("[name=code]"); if (code && e.target !== code && !code.value) code.focus(); else el.querySelector(".big").click(); } if (e.key === "Escape" && F.edit) { F.edit = false; e.target.blur(); renderPeople(); } });
    el.addEventListener("focusin", (e) => { if (e.target.matches("input")) startTyping(e.target); }); el.addEventListener("focusout", stopTyping);
    addEventListener("hashchange", () => { if (readLink()) { history.replaceState(null, "", address()); open(); } });
    addEventListener("online", sync); again(); document.addEventListener("visibilitychange", () => { again(); sync(); appOff(); });
    setInterval(() => { if (Date.now() - F.asked > (waiting() ? TICK : F.next) - TICK / 2) sync(); }, TICK);       // as often as the server says; every 5 s for 90 s after "Go live", so the check comes soon
    setInterval(() => { if (!document.hidden) proof(); if (!document.hidden && opened() && (testing() || me.app?.check)) { renderApp(); refit(); if ($("#pals").classList.contains("quiet") !== appQuiet()) renderButton(); } if (!document.hidden && F.people.some((p) => p.v > 1 || p.me)) drawMap(); }, 1000);       // the dots move on between two answers
    if (F.invite && F.invite.code === me.code) { forget(); open(); } else if (F.invite) open(); else if (me.code && (testing() || F.home === "early")) open(); else if (!me.code || off()) appOff();               // the helper app was forgotten?
    renderButton(); locate(); sync();
  }
  return { start, draw, pick, invited: () => !!F.invite, sharing: () => !!me.code };
})();
