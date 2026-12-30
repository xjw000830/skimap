# Where We Skiing

**https://whereweskiing.com/** (see "Public page")

A web page for 23 ski resorts: 14 in Colorado with 15 tabs (Aspen Snowmass has two: its mountains are 16 km apart) and 9 in Utah:

| Pass | Colorado | Utah |
|---|---|---|
| Ikon | Eldora, Winter Park, Copper, A-Basin, Steamboat, Snowmass, Aspen (Aspen Mountain, Highlands, Buttermilk) | Snowbird, Alta, Brighton, Solitude, Deer Valley, Snowbasin |
| Epic | Vail, Beaver Creek, Breckenridge, Keystone, Crested Butte, Telluride (partner: 7 days on the full Epic Pass) | Park City |
| Other | Loveland, Monarch | Powder Mountain, Sundance |

- **State** (button at the top): Colorado and Utah, each one on or off, the bar under the word has one part for each, coloured when it is on; the page remembers it. The first visit starts with Colorado. `?state=ut` opens Utah, `?state=co,ut` opens both.
  The offline copy holds the maps of both states. Resorts of Utah lie side by side; a map leaves out the runs of the neighbours
  (step 0 in `tools/edit_geo.py`: by the outlines of the ski areas in OpenStreetMap).
- **Pass** (button at the top): Ikon, Epic, Other; each line of its list switches the resorts of that pass on or off, in the tabs and on
  the Weather tab. The page remembers the choice. A link with `?pass=ikon` or `?pass=ikon,other` opens it directly, so it
  can be sent to friends. The Ikon and Epic logos on the buttons are trademarks of their owners; this page is not
  connected to them.

- **Weather** tab (first tab): one graph per resort, all on one time line and one scale, for the whole weather.gov
  forecast (about 7 days). Parameters overlap in the graph: snow = blue bars, temperature = orange line with dots
  (numbers at its tops and bottoms: where it turns by 2 °F or more), wind = purple band (lower edge steady wind, upper edge gusts; bold number = day's top gust from
  15 mph, thin number = steady wind in the same hour), clouds = grey area (higher = more cloud). Buttons at the top switch each one on or off (remembered); they and the date row stay at the top while scrolling.
  Night hours are shaded blue in the date row and through every graph. The resorts of one pass have a mark in the colour of that pass beside their names. Snow: weather.gov gives 6-hour blocks; each number is the TOTAL for its
  block, not per hour. The line above each graph has the new snow of the 24 h up to about 5 AM (the resort's own report, once a day; "–" when there is none
  or it is older than 36 h) and the forecast total of the next 7 days. From 2 AM until the report of the new
  morning is there, the number is grey and carries its day ("to Tue 5 AM"), so nobody takes it for this morning's; `snow_at` in the data is the time of
  the report. The camera button opens the **snow stake** below the graph: the resort's own live picture, loaded only on a tap and linked to its page. It shows
  the snow since the resort last swept the stake (`stake` in resorts.py: picture, usual clearing time, page). Steamboat and Winter Park stream on YouTube, so theirs is the still of the live stream. Brighton's is the still at Ski Utah. Sundance has no such camera. Below it stands the time of the picture, or of loading when the camera tells none. Two fingers make the picture larger inside its frame; it goes back when both let go. Hover = all values for one hour; click = weather.gov text for that day or night.
- **Map** of each resort: drawn from data in 3D (see "The map" below). Open runs are colored by difficulty, closed runs
  and lifts are thin grey. Hover a run for its status; click it (or a list row) to select it. Drag to move, scroll or
  double-click to zoom (with Shift: out), Cmd + drag (or right-drag) to turn and tilt (drag left = the map turns clockwise), Q / E to turn. On the trackpad of a Mac: pinch to zoom; twist to turn (only Safari tells a page about a twist).
- **Search** box (key `/`): type a run or lift name; click a row to highlight it on the map. `×` or `Esc` clears it.
  Enter takes the first result; on a phone (blue Search key) it only closes the keyboard. Two filters: "Open / All" changes only the list. The buttons "Terrain: All, Groomed, Trees, Moguls, Park"
  changes the list and the map: the open runs of this kind are bold, all other open runs slim (`buildLines` in map3d.js). Each run keeps its color, and closed runs stay as they are. Names follow their lines (bigger and bolder), and a chosen area is filled with its color (`sheet`).
  The button "Terrain" on the map opens the list at these buttons; with a choice it says how many are open, and only its × ends the filter. The signs are our own drawings of what the resorts use (snowcat, trees, orange oval for parks). A search looks at all. A button is there only when the resort has such runs. Where it comes from:
  groomed and moguls: the resort's report (moguls only Winter Park and Deer Valley); park: the report, or "Terrain Park" in the name; trees: the report, the name ("Glade", "... Trees"),
  or an area on the map with 60% forest or more (`woodShare` in map3d.js; so open bowls are not "Trees").
- "What's new" (web/news.js): a card with one moving picture for each new function, once on each device; not for people who are here for the first time, and not while somebody is in a group. "⋮" shows it again.
- **Right column**: the `›` handle on the map's right edge (or key `L`) hides it, so the map gets the full width;
  `‹ Runs & lifts` shows it again. The page remembers the choice. Key `/` also shows it.
- **Side bar** weather: one line (now, wind, snow next 7 days) and a button to the Weather tab.
- **Updated 9:20 PM** button (on the Weather tab and in the corner of the map; or key `R`) fetches new data now. Otherwise data are cached for 10 minutes.

- **Info page**: a tap on the name (top left) opens a small window with two tabs. "About": why this page exists, and two pixel skiers on a slope.
  "Data & safety": the warning (signs, ropes and ski patrol count, not this page), "not connected to the passes or resorts", and all data
  sources with links and licenses. `×`, `Esc` or a tap outside closes it. The small © notes stay on the maps.

- **⋮** (top right): menu with Share, Add to Home Screen (phones, until it is added), Temperature in °F or °C (kept on the device; snow stays in inches) and the version, for example "5.3" (main numbers: `versions.json`; the second number counts the saved changes).
  When a newer version is saved on the device, a dot shows on ⋮ and the menu offers "Update to 5.4": one tap loads it.
  The second number counts the commits, `build_site.py` writes it by itself; the 1 is changed by hand (`number()`) for a big step.
- **⋮ › Share**: on a phone it opens the share menu (Copy, WhatsApp, WeChat, ...), elsewhere it copies
  the link. The address always names the page on the screen: `?go=vail` opens Vail, `?pass=ikon` the Weather tab of one pass.

## Start

Double-click `Start Ski Prep.command`, or run:

    python3 server.py

Then open http://localhost:8765. Only Python 3 is needed (no extra packages). The programs in `tools/` also need numpy, scipy, Pillow and shapely.

## Public page

https://whereweskiing.com/ runs at Cloudflare. `wrangler.jsonc` and `worker.js` run the page at Cloudflare: it serves the files that `build_site.py` makes, and the small
server `worker.js` gives the newest status and weather of a resort in one small answer (`now/<resort>`, kept for 2 minutes).
The page asks for the resort on the screen, then for all others in one question (`now/<resort>,<resort>,...`), then alone for those that were not ready: the free plan of
Cloudflare counts questions (100,000 a day), not their size.
It also passes on the data of Eldora, Copper, Loveland, Monarch, Snowmass, Aspen, Snowbird, Alta, Brighton, Snowbasin, Powder Mountain and Sundance (`relay/<resort>`), which
do not answer other web pages. The page asks for newer data itself when it is opened, so no timer is needed.
Settings at Cloudflare (Workers Builds, connected to this repository): build command `python3 build_site.py`, deploy command
`npx wrangler deploy`. Every push to `main` builds and publishes again.
A push to the branch `test` (preview command `npx wrangler preview`) makes a test page at its own address and does not touch the public
page. It is called "Ski TEST" and has an orange icon with a wrench (`test_look/`, put in by `build_site.py` for every branch except `main`), so both
can be on a home screen. When the test is good, `test` is merged into `main`.
The list of lifts and runs and the lines on the map come from the last build: when a resort adds a run, it shows after the next push.
The old address https://xjw000830.github.io/skimap/ only sends visitors on, with their chosen pass (`forward/`; its `sw.js`
deletes the copy that phones saved there). `.github/workflows/publish.yml` publishes it when `forward/` changes.
Test: `python3 build_site.py /tmp/site && node tools/check_direct.mjs /tmp/site` compares the page's answers with `sources.py`.

## Visitor numbers

`web/count.js` counts visits; the page shows no numbers, only one line in "Data & safety" says that it counts. Only the owner reads the numbers: `worker.js` gives them out only for
the key `STATS_KEY` (a secret in the Cloudflare settings of the server), or in the Cloudflare dashboard › Storage & databases › D1 › `visits` › tables `days`, `weeks`, `total`. Days and weeks (Monday to Sunday) follow Denver time.

| Column | Meaning |
|---|---|
| `people` | different devices in this period |
| `new_people` | of these, here for the first time |
| `returning_people` | of these, here before (table `total`: came on 2 days or more) |
| `home_screen_app` | opened it from the icon on the home screen |
| `newly_saved` | devices that got the copy that works without signal |
| `visits` | how often it was opened (again within 30 minutes = the same visit) |

The real server load comes from Cloudflare's own counts (GraphQL Analytics API; `load` in `worker.js`), for the owner only: requests, questions to the group stores and saved rows for
each of the last 14 days. It needs two secrets at Cloudflare: `CF_ACCOUNT` (the account number) and `CF_TOKEN` (a token that may only read "Account Analytics"). Without them this part is off.

Table `uses` (`period`, `what`, `n`) tells what people use, for each day, week and all time:

| `what` | Meaning |
|---|---|
| `weather`, `map`, `map_vail` …, `run`, `gps`, `stake`, `terrain`, `share` | devices that opened the Weather page, any map, this map, tapped a run or lift, used their position, opened a snow stake photo, used a terrain filter, tapped Share |
| `friends_see`, `friends_in`, `friends_app` | devices that opened "Share location with friends", were in a group, had Traccar connected |
| `setup_see`, `setup_connect`, `setup_go`, `setup_done` | first set-up of Traccar: devices that opened it, tapped "Connect", tapped "Go live", got the green check. A big fall from one to the next shows where people get stuck |
| `live_go`, `live_ok` | the same on later days: tapped "Go live", got the green check |
| `stop_told`, `stop_late`, `stop_none` | phones with Traccar that were told to stop, that sent on more than a minute after that, that could not be told (each phone once in each group) |
| `groups`, `groups_2`, `group_people` | groups made, groups with 2 or more people, people in all groups |
| `positions`, `min_all`, `min_grey`, `min_app`, `min_app_grey` | positions sent; minutes shared, and how many of them grey (next position later than 3 minutes); the same only for people with Traccar |

A phone counts itself at most once a day for each part, and sends all parts in one question when the page goes away. The group sums come from the
server (`totals` in `groups.js`), when somebody joins and when the group ends; they hold no name, code or place. The test page counts nothing.

The device remembers when it was counted and sends only yes/no marks, so the database holds no name, address or device number. A browser
and the home-screen icon of one iPhone count as two devices, and a phone that deleted the page's data counts as new again.
Visits without signal are not counted. Test: `node tools/check_count.mjs`.

## Reports of problems

`web/report.js` tells our own server (`report` in `worker.js`) when something breaks. Only the owner can read it, with the same key as the visitor numbers.

| Table | One row | Limits |
|---|---|---|
| `errors` | equal errors of one day: `what` (the message), `place` (file:line), `part` (resort or Weather), `version`, `device` (such as "iPhone, Safari 27"), `n` (how many devices) | the same error once a day from each device, at most 5; 200 rows a day |
| `notes` | one sentence from "⋮ › Report a problem": `at`, `text`, `part`, `version`, `device` | 500 letters, 100 a day |

- Both are deleted after 30 days (at the next visit that is counted).
- `clean()` takes web and mail addresses, long numbers (codes, positions), keys and text in quotes out of an error, on the phone and again on the server. So no name, position or group code is in it. A sentence that somebody writes is kept as it is.
- Not reported: no signal, windows that somebody closed, add-ons of the browser (an error whose lines are all from other addresses), a browser that has no 3D (the page says it to the visitor). Without signal a report waits on the phone.
- "The phone stopped the 3D picture and did not give it back": a phone may take the 3D drawing away to get memory. Mostly it comes back by itself; if not after 4 s, the page loads itself again
  (`mapAgain` in `app.js`: at most once in 10 minutes, not while somebody types, not without signal when nothing is saved). Only when that is not possible, it says "The 3D map stopped. Press ↻" and reports it.
  While somebody reads the weather, nothing is said: the next tap on a resort loads the page again. Test: `loseContext()` of `WEBGL_lose_context` on the canvas.
- "The page stopped by itself": the phone closed the page, mostly because of too little memory. The page finds this out at its next start (a mark in `sessionStorage` that a normal end removes).
  It also says whether the position was on, whether the phone was in a group (yes or no, never which one), and roughly how long the page was open. "no map yet" = it stopped before the first map was drawn.
  Not a leak: 12 changes between Vail, Aspen and A-Basin end with the same memory as before (buffers and pictures 65 MB for Vail, 18 MB for A-Basin; measured 2026-12-28). In the simulator a killed page gives this report; closing Safari does not.
- The test page has no database: it checks a report and keeps nothing. `localhost` sends no errors.

Test: `node tools/check_report.mjs`.

## On a phone

- **⋮ › Add to Home Screen** (top right, phones only): Android asks at once; an iPhone does not let a page do this, so
  a window shows the steps for this browser (Safari, Chrome, or a chat app such as WeChat, which must open Safari first).
  Only the browser's own share menu has this function, not the one that a page can open. The name there is "We Skiing".
  The phone keeps the name and icon of that day; everything else updates by itself. Open it once from there with signal. It then
  saves itself and all maps (about 7 MB); "✓ Saved on this device" under the run list says it is ready. The home-screen
  app and Safari keep separate copies; Safari may delete its copy after 7 days without a visit.
- One line at the top of the Weather page ("Save to your Home Screen") and a ring around **⋮** point to this. They show only in a
  phone's browser, from the first visit on. × or a tap on Add to Home Screen ends them for good on that phone.
  An iPhone does not tell a page that it was already added, so the line may show once more in Safari.
- One finger moves the map; two fingers zoom, turn (twist) and tilt (both up or down). Double tap = zoom in, a short tap with two
  fingers = zoom out. Tap a run for its status (it glows at once,
  the card comes 0.3 s later, after the time for a second tap); tap it again to end the choice. When the finger leaves during a movement, the map
  goes on a little and slows down.
- Arrow button: blue dot = you, light circle = accuracy, small pointer = the direction you face (iPhone compass, else
  the direction you move). The box at the top names the nearest run or lift, its status and the ground height. Tap once
  more to turn it off. Dragging the map stops the centring; tap the button to centre again. Grey dot = no news for 30 s.
- The position is used only inside the page and is sent nowhere, unless you are in a group of friends (next part). The page
  cannot follow you while the phone is locked.
- Which run or lift: `web/track.js`. Wild GPS points are left out, a standing dot stays still, and the line is chosen by distance, direction and
  the line before (a lift is boarded at its bottom). On a lift the dot is on its line; on a run it goes to the line when it is closer than 12 m.
  Pale dot = a mountain is in front of it. One GPS stream for the page, off while the page is hidden.
- `node tools/check_track.mjs` plays 2-hour ski days with GPS errors on all 13 maps: right lift 98% of the time (nearest line alone: 91%), right run 95% (87%).
  Made-up skiers; not yet compared with a real ski day.
- Without signal: `web/sw.js` serves the saved page, maps and last status (the page shows the age).
- `sw.js` runs only on the public page, not on port 8765, so edits show at once there. `build_site.py` writes the
  versions into it; phones load the page or the maps again only when they changed.
  For some minutes after a publish, Cloudflare may still send some old files. `sw.js` checks the fingerprint of each file and saves a
  new version only when it is complete; until then the phone keeps the old version and tries again at the next visit.

## Share location with friends

Friends in a group see each other on the map. The button with two people stands under the arrow button, for everybody since version 7.0
(before, it was hidden and needed a double tap on the logo of the info page).

- Create a group, or join with the link or the 6-digit code. No account. A name is enough; this phone remembers it. At most 12
  people; every group ends at 5 PM in Colorado (made from 4 PM on: at 10 PM, for night skiing; from 9 PM on: the next day at 5 PM; `endOf` in `groups.js`).
- **The rule in one line: who is in a group is live.** Friends see the position, until 5 PM, only at a resort. "Leave group" (small, asks once more) is a clean cut: nothing of the group stays on the phone, and only the code brings somebody back.
  (A version with "Stop", "Go live" and "Other group" was on the test page on 2026-12-28: a stopped group that stayed there, with its number on the map button, only confused.)
  The card of the group shows one line and one button (`renderApp` in `web/friends.js`):
  - Yellow "Friends see you only while this page is open and your phone is unlocked": live, without Traccar. Button "Stay live when locked". Yellow on purpose: it is the reason to get Traccar.
  - Green "Your location is live with your friends" (away from a resort: "Ready. Pauses after 10 min outside a resort"): all is well, no button. One line for the whole time, right after Traccar opened. Not in it, on purpose: Traccar, the background, 5 PM.
  - Red "Not live when locked since 2:10 PM" with "Fix it": Traccar should send and does not. The first tap opens Traccar again, the second one connects it again, and then the card also names the switch in the settings.
  - "Paused: you left the resort at 3:40 PM" (10 minutes outside the resort): the button "Resume". Before the first resort: "Paused. Go live at the resort." and "Go live". The map button is grey with the word "Paused", without a number, so people see that the sharing stopped by itself.
    Friends read "Left the resort at 3:40 PM". Only when Traccar really sends on after that: the red line "Traccar is still on".
  - Nobody waits for the first position of Traccar. It comes by itself, up to a minute or so later, and nothing changes on the page.
    When none comes for about 75 to 90 s, the card and the button on the map get red ("Check", "Fix it"). The check is needed most after the first set-up: without "Always" iOS holds back every position of a locked phone ("Permissions" below).
  - Only two waits have a bar and "About 10 s left" (`wait`): step 4 of the set-up on an iPhone (13 s, because iOS asks its last question only then), and after "Fix it". All times are times of the clock and are saved
    (`me.app.run`): they run on while the page is closed or the phone is locked. Each wait has an end: green, or red with "Fix it".
  - The buttons have always the same place (`row`): what to do now, below it "Leave group". Copy and share stand at the top beside the code: they belong to the code.
- **The next ski days:** type the 6 digits, tap "Open" when Safari asks, come back. The last digit joins, and Traccar opens by itself when it is set up (`auto`; tested in Safari in the simulator with a small app that has Traccar's links).
  When Safari does not open it, the yellow line has the button. The first position after the tap is enough then; only the first set-up and "Fix it" need a position from the background (`strict`).
- The details (top of `groups.js`):
  - Page open (screen on): it sends the position and gets the others every 10 s. Only after 20,000 positions in one group (a very busy day): every 60 s.
  - Phone locked, with Traccar Client: a position every 100 m or every minute (iPhone), or every 30 seconds (Android), also when the person stands still.
    So grey means: no signal, the phone or Traccar is off, or a friend without Traccar whose page is closed.
  - On the map: a friend's dot is in colour while the position is less than 3 minutes old, then grey. The list says "live" (under 30 s) or "4 min ago".
  - Between two answers a coloured dot moves on along the lift or run, at most 90 m (`ahead` in `web/track.js`).
- While live, the button with two people is green, with a slow ring and the word "Sharing" under it.
- Away from a resort the server keeps no position at all: the list says "Not at a resort", and the first position inside a resort makes the person live. So a group can be made at home in the morning.
- 10 minutes of Traccar before any resort (at home, on the road, the evening before) = paused too (since 2026-12-29, decided by the owner): friends see nothing of that, it only costs battery and questions. The list says "Not at a resort", the card "Paused. Go live at the resort." with the button "Go live";
  a paused phone cannot tell that it arrived, so somebody has to open the page once at the resort (the card is open then, when the page loads). Whoever has only the page, without Traccar, is not paused before the resort. "Go live" at home gives 10 minutes more.
- 10 minutes outside the resort = gone home: the position is deleted, the list says "Left the resort at 3:40 PM", and the helper app is told to stop (`home` in `groups.js`).
  This is final for the group: no other resort and no way back starts it again, only the button "Resume" (`do: "again"`; a locked phone could not start Traccar anyway). The own resort is the first one where
  somebody stays for 15 minutes, so driving past Loveland on I-70 in the morning does not count. Its area is 3 km larger than the lifts: parking lots, the village, and linked resorts (Alta and Snowbird).
  "Leave group" (`do: "leave"`) deletes the person and the position at once (without signal: as soon as there is signal again), and Traccar is told to stop. To join another group leaves the old one too.
- 6 digits = 1,000,000 codes. So that nobody can try them all, one internet connection gets 20 wrong codes an hour (`Door` in `worker.js`); the number
  of wrong codes is kept for one hour. A person who joins is always in the list, so nobody can watch unseen.
- The server keeps only the newest position of each person (with speed and direction), for at most 2 hours, never a track.
- `worker.js` answers at `/group`. Each group has its own small store at Cloudflare (a "Durable Object"), made at the first question and
  empty again when the group ends. The test page has its own groups. Code, key and position are never in an address; the log of
  each question is switched off in `wrangler.jsonc` (errors are still logged).
- Cost (`tools/ski_day.mjs`: 6 hours, all with the helper app, a look of one minute every 10 minutes): about 1,000 questions, 1,000 saved rows and 1,700 to 1,800
  questions to the small stores for each person and day. The free plan of Cloudflare (100,000 of each a day) is enough for about 75 skiers with 4 hours each on one day
  (10 friends: 18% of it); the plan for $5 a month for many more.
  The real numbers of each day are on the owner's private page ("Visitor numbers" below).
- Places for each day (`RULE.today`, `RULE.net` in `groups.js`; counted by `Door` in `worker.js`), so that the free plan is never used up: no new groups after 60 people on one day, nobody
  new after 75, so the last places are for friends of groups that exist already. From one internet connection: 15 and 25. Who is in a group stays in it. A place is not used by a wrong code
  or by a person who comes back to the same group. All starts again at midnight UTC (5 PM in Colorado, 6 PM in summer).
  This stops one person or a simple script. It does not stop a large attack: the free limit can then still be used up, and groups stop until midnight UTC.
  Over the free limit the group gets no answers until 5 PM (midnight UTC); the maps and the lift status still work.
- **Position with a locked phone.** A web page gets no position then. Who wants it also installs the free app Traccar Client (iPhone, Android).
  The page sets it up with a link, starts it with "Go live" and stops it with "Leave group". The app sends `POST /live` with its own secret and the position;
  `Phone` in `worker.js` is the address book: secret -> code of today's group (deleted when the person leaves, or when the group ends). Height and battery are dropped.
  - Settings (read in the source of Traccar Client 10, `traccar-client-sdk`): iPhone `distance=100`, `interval=60` (seconds); Android `distance=0`, `interval=30`; both `stop_detection=false`,
    `heartbeat=0`, `accuracy=high`, `buffer=false` (no old positions later). The app sends when either the distance or the time is reached (`LocationFilter.kt`). On Android
    a distance makes the GPS itself wait for it, so a person who stands still would send nothing; that is why only the time counts there.
    `stop_detection` must stay off: the phone's motion sensor calls a chairlift "at rest", then the app turns GPS off after 60 s, and on an iPhone it wakes up only
    for walking, running, cycling or driving, or some time after leaving the place. On a real ski day (2026-12-21) friends were grey for 30 to 40 minutes with it.
    GPS never pauses now, so the battery goes down faster than on that day (iPhone, 10 AM to 3 PM: 93% to 50%); how much is not measured yet.
    The app cannot be slowed down by the server, so these values decide the load. A new value in `groups.js` makes the page ask each phone to connect again.
  - Links: `org.traccar.client://config?...` (Traccar asks "Apply new configuration?", OK; "Enjoying Traccar Client?" can cover it after a second, so the second "Fix it" connects again), `org.traccar.client://action/start` and `.../action/stop`.
    It posts a form to `/live`: id, lat, lon, timestamp (seconds), accuracy, speed (knots), bearing, battery.
  - Set-up on the page: 1 get the app, 2 "Connect", 3 "Go live", then allow location (next point). Only the button of the step to do now shows; "×" goes back to the group.
    Each step has a title that starts with a verb, one line that says first where and then what ('Traccar asks “Apply new configuration?” Tap OK.'), and one button: people read no more than that, and they know how to come back. Only an app itself can call its location question,
    so our page can prepare people but not ask for Traccar.
  - **The switch "Continuous tracking" in Traccar itself** (source of 10.3.1: `main_screen.dart`, `preferences.dart`; `Tracker.kt` of its SDK 1.1.5). It does the same as our link `action/start`.
    - Turned on before "Connect": Traccar sends to the demo server of its maker (`http://demo.traccar.org:5055`, not encrypted) with a random number as its name, every 300 s or 75 m, and it uses battery.
      "Connect" then gives it our address, and it goes on with it.
    - Turned on after "Connect": it sends to us. The page notices the first position (`linked` in `web/friends.js`), skips "Go live" and starts the test of step 4.
    - Turned off: nothing is sent; the button on the map gets red after 3 minutes, and "Fix it" starts it again.
  - **Permissions** (source of Traccar Client 10.3.1, `IosLocationSource.kt`, `Permissions.kt`; the iPhone part also tested on 2026-12-23 in the simulator with a small app
    that has the same settings, phone locked):
    - iPhone: Traccar asks iOS for "Always" (`requestAlwaysAuthorization`). iOS then shows a first question without "Always", and our page cannot change that:
      - "Allow Once": sends at once, also locked, until sharing stops (tested: about 6 minutes, mostly locked, never older than 57 s). iOS asks again at the next "Go live", so about once a ski day.
      - "Allow While Using App": iOS holds back every position from the background ("ProvisionalIntermediation" in its log) until a second question is answered. In the simulator that came only on the
        Home Screen, not over Safari or a locked screen; on the user's iPhone it did not come at all while they went between the page and Traccar (recording of 2026-12-23). Until then friends see this person grey.
      - Settings › Apps › Traccar Client › Location › Always: never asks at "Go live", and Traccar can also start again by itself after a restart of the phone.
      - The second question: "Change to Always Allow" sends at once, also locked. "Keep Only While Using" sends only after Traccar was opened once more, so one more "Go live", then also locked.
      - A page cannot make the second question come, and Safari opens no link to the Settings app ("address is invalid"; `App-prefs:`, `settings-navigation:` and `app-settings:` tried, simulator, iOS 27.3).
    - Whoever answered the questions once is never told to answer them again: the set-up counts as done after its last step (`home`, `ready`), not only when the check behind it worked. "Go live" names the question only before Traccar sent its first position (`may`).
    - So the page works with every answer (many users just tap one); only the last question has a picture of the best one. The set-up has 4 steps: get the app, connect, close Traccar and open it again (not on the test page), and "Go live" with the test (`first`, `testing`, `again`, `testView` in `web/friends.js`).
      All steps look the same: the icon of Traccar, a title, one instruction with the words to tap in bold, one button (`step`).
      A green check comes only when nothing is left to do; before, people saw a check and then one more step. Step 4:
      1. Back from Traccar: a bar "Setting up…", 13 s on an iPhone. On later days no bar: the green line at once.
         Whoever comes back to the page sees no warning before the first new answer of the server (`judged`): before, old news showed a wrong card for half a second.
      2. First time on an iPhone, when the bar is full: two still pictures, "Return to the Home Screen" and "Tap Change to Always Allow" (`LAST`; a moving picture was hard to understand). On the Home Screen the second question comes. Who goes there earlier by themself gets the
         question there too, if it is more than about 12 s after Traccar. Step 4 has no "Later" or "Back"; who closes the card (×) finds "Stay live when locked" in the group, and it goes on there. After "Allow Once" it is not needed.
         Why 13 s (log of `locationd` in the simulator, and the recording of 2026-12-23): iOS counts Traccar as "in use" for 10 s after it left the screen; after that it needs one new position; and it asks only at
         the moment somebody arrives on the Home Screen. Who arrives too early waits there for nothing (8 s after Traccar: no question in 16 s; the next arrival: at once).
      3. Back from the Home Screen: the green line at once. The page still checks, unseen, that a position from the background comes (up to 60 s after the last one).
      4. None in 75 s after the last one ("Keep Only While Using"): the red line with "Fix it" (opens Traccar once more, which is enough). After that also: Settings › Apps › Traccar Client › Location: Always.
      5. No position at all, not even while Traccar was open ("Don't Allow"): the page says so after 20 s and names the setting. Only in the first set-up: later, a Traccar that
         runs already sends once a minute, so in a new group the first position can take 60 s. Then the page waits the full 90 s before any warning (2026-12-27: it blamed the setting after 20 s, wrongly).
         The second "Fix it" connects Traccar again and does not only start it: Safari and the Home Screen app of one iPhone have separate memories, so each has its own secret for Traccar.
         Traccar knows only the one that was connected last; with the other one every position goes to nobody, and "Go live" can never help. Connecting again gives Traccar the secret of this window, our address and the settings.
      Known gap: who locks the phone from this page before the second question is grey for friends until they open the page again (red "Check", then the picture).
      The whole way was green on a real iPhone on 2026-12-23, with an earlier version of these cards.
    - While Traccar is not started, or the set-up is not finished, the group shows the yellow line (`only`).
    - Android (step 4 is only the bar, up to 90 s): needs all four: precise location, location "all the time", physical activity, notifications. If one is missing, Traccar asks again at each start, and without
      "all the time" it does not start. Without notifications Android may stop it.
    - The page itself: Safari asks again after each reload (tested in the simulator), unless Settings › Apps › Safari › Location is "Allow". When Traccar is live and the page has no permission yet, the page does not ask (`locate` in `web/friends.js`). While Safari asks "Open in Traccar?", the page waits with its own question: one at a time.
  - Traccar on, but no position for 3 minutes: the button on the map is red with the word "Check", and the card says since when, with "Fix it" below.
  - **Stop and ask from outside** (off until the key is there): with the owner's key of traccar.org as the secret `TRACCAR_KEY` at Cloudflare, the server tells the app "stop" when the
    person taps "Leave group", drives home, or the group ends, again after 15 minutes if it still sends; and "send your position now" when somebody looks at a friend whose app is silent for 3 minutes, at most every 15 minutes.
    The key is free: it stands on the account page of traccar.org (registered users); its maker wrote in the forum that thousands of messages a day would be too many.
    First proof on a real iPhone, 2026-12-28: after "Leave group" Traccar turned off by itself, in the background. An hour before it had not: Traccar was deleted and installed again, and most likely the server still had the old address.
    Open: does a message reach a locked iPhone in a car, and how an iPhone treats many messages (it allows only a few an hour, none after the app was swiped away).
    The app gives its message address to our server only when it starts (`push_service.dart`: once, right at the start), so this works from the second start on. On the first day it starts before
    it knows our server; so after "Connect" the set-up says "Restart Traccar: swipe Traccar closed, then open it again".
    **The address is the proof** (since 2026-12-29, decided by the owner; before, people tapped "I closed Traccar"): until it is here, "Go live" is grey (`need`, `proof` in `web/friends.js`). When it did not come 5 s after somebody is back on the page, a red line says "Traccar did not restart. Try again." When it comes
    later, the page goes on by itself. "Go live" may not come before that: it brings the location questions and the wait of step 4. For one day it did, and whoever had not closed Traccar went back from step 4 to 3, waited again, and saw the picture of a question that was answered already (recording of 2026-12-29).
    The step has no button that opens Traccar: the words "open it again" and a button "Open Traccar again" were two ways for one thing, and confusing. A try = somebody left this page in this step and came back.
    After 2 tries everybody goes on, because some phones never send it: no signal at that moment (Traccar tries once for each start), or an Android phone without Google services. They have the red line below.
    People who were set up before get the same step at their next "Go live" or "Join", but only when the server does not know their address. Who is live already is not asked. Without the key (test page) the step does not exist. Nothing else from outside can stop it: it takes orders only from a message or from a link that somebody taps, and it ignores what our server answers.
    Who answers "Apply new configuration?" fast can be quicker than the app's registration at the message service; then the address comes to us already the first time, and the page leaves this step out by itself.
    After Traccar was deleted (`noApp` in `web/friends.js`), the page takes a new secret: under the old one the server still has the address of the deleted app, so the step could be left out wrongly.
    In a new group the page does not trust its own memory that Traccar is on (2026-12-28: a green line for 75 s without Traccar on the phone): yellow until the first position, except when one came a moment ago in the group before (`enter`).
    A message that was sent proves nothing: the page believes it only after 2.5 minutes without a position (`SURE` in `worker.js`), and says nothing until then. The same check runs for a phone that cannot be told, and for somebody who turned Traccar off by hand (`/stopped`: the times `told`, `check`, `still`; no position, deleted after a day).
    If it still sends: a red line under the tabs, "Traccar is still on" with "Stop Traccar", on every page, also Weather (`renderStill` in `web/friends.js`). It goes away when Traccar is off.
    `stop_told`, `stop_late` (it sent on more than a minute later) and `stop_none` (no message address) in the owner's numbers show how often it works; `stop_addr` = new addresses, `stop_gone` and `stop_bad` = messages that the service refused (the reason is in Cloudflare's log).
  - A speed limit for the app: it sends every 100 m, a skier every 8 s or slower, a car every 4 s. It has no setting for "at most every 8 s" (`LocationFilter.kt`), but it sends one position at a time, so the server
    answers late when somebody is faster than 30 mph (`hold` in `worker.js`): at a resort after 8 s, on the road after 30 s, without a group after 45 s. The dot of a car is then up to a minute behind.
  - Without it, the red line comes at the next visit. Positions without a group are thrown away with one question each (a store is asked every 5 minutes; once a minute when the phone can be told to stop, to see if that worked).
  - `node tools/ski_day.mjs` plays ski days on real runs through the real `worker.js` and counts questions and saved rows.
- `groups.js` has the rules. Check (also of the server): `node tools/check_groups.mjs`.
- Test without a resort: `http://localhost:8765/try` shows two phones, fake friends on real runs (a group with the code 123 456 is always there), and buttons for no signal,
  blocked location, a locked phone and later times.

## Data sources

| Data | Source |
|---|---|
| Lift/run status, Winter Park, Steamboat, A-Basin, Deer Valley, Solitude | `mtnpowder.com/feed?resortId=…` (the resorts' own report feed) |
| Lift/run status, Eldora, Copper, Snowbird | `api.eldora.com` / `api.coppercolorado.com` / `api.snowbird.com` (`/api/v1/dor/drupal/lifts`, `/trails`, `/snow-reports`) |
| Lift/run status, Vail, Beaver Creek, Breckenridge, Keystone, Crested Butte, Telluride, Park City | the public project [Ski Run Scraper](https://github.com/jacobschulman/ski-run-scraper) by Jacob Schulman (`data/<resort>/terrain/latest.json`, every 15 minutes; `snow/latest.json` = the resort's snow report, once a day about 5:30 AM) |
| Lift/run status, Snowmass, Aspen | `aspensnowmass.com/AspenSnowmass/{LiftStatus,GroomingReport,SnowReport}/Feed?mountain=…` (the feeds behind the resort's own report pages) |
| Lift/run status, Loveland | the public report page `skiloveland.com/trail-lift-report/` (read from its tables) |
| Lift/run status and snow, Monarch | the public conditions page `skimonarch.com/conditions/` (read from its tables) |
| Lift/run status, Alta, Snowbasin, Sundance | the data inside their report pages `alta.com/lift-terrain-status`, `snowbasin.com/the-mountain/mountain-report/`, `sundanceresort.com/mountain-report/` (says nothing about grooming) |
| Lift/run status, Brighton, Powder Mountain | the data behind their report pages: `brightonresort.com/api/reportpal`, `powdermountain.com/api/conditions` |
| Run/lift shapes, buildings, roads | OpenStreetMap via Overpass API, saved in `data/osm_*.json`, `data/base_*.json` |
| Forest | Eldora, Winter Park, Copper: OpenStreetMap; all others: ESA WorldCover 2021 (satellite, 10 m) |
| Elevation | AWS Terrain Tiles |
| Weather | `api.weather.gov` points → forecast (day/night text), hourly (short text), grid data (hourly temperature, feels-like, wind, gusts, sky cover, snowfall blocks) |

## Files

- `server.py` – local web server and cache
- `build_site.py` – writes the public page as plain files (same answers as `server.py`)
- `sources.py` – reads the resort feeds and weather.gov. `note` = the resort's own words about a run ("Open to A-Road"), shown in the info card: Eldora and Copper
  write notes, Winter Park and Steamboat put them into the status ("Upper Open"); the other resorts send none
- `matcher.py` – matches resort names to OSM names (exact → aliases → variants → close spelling)
- `aliases.json` – hand-made name links for names that differ a lot. Add one here if a run is "not on map".
- `resorts.py` – resort list, pass, map area, weather point
- `fetch_osm.py` – re-download run shapes (once per season): `python3 fetch_osm.py`
- `tools/` – builds the map data (see "The map"); `tools/terrain.py` holds the shared ground helpers
- `trailmaps/<resort>/<map>/source.*` (only on the owner's computer; copyrighted, so not in the repository) – the resorts' own painted maps (PDF or image), only to look at when a run is
  placed by hand. The program does not read them.
- `web/app.js` – the page: tabs, weather graphs, list, my location
- `web/about.js` – the info page. One entry in `TABS` = one tab; a new tab (for example "Support") is one more entry
- `web/slope.js` – its moving slope (12 pictures per second on a canvas). Every run is random: line, turns, speed and pause; a new line keeps away from
  the others. A tap makes a person fall and stand up again; the dog rolls in the snow. The snowboarders, the dog and all falls are small 3D figures made
  of balls; the two skiers are drawings. It loads when the window opens first and rests when nobody sees it. People who switched off motion see a still picture
- `web/about/` – the drawings of the two skiers: `people.webp` (all poses in one picture, 105 KB) and `people.json` (their places). The slope makes every
  size from them. The films and the programs that made the drawings are on the owner's computer, not in the repository
- `web/map3d.js` – the map
- `web/track.js` – clean GPS, the right run or lift, dots that move on
- `web/friends.js` – the group of friends: button, list, own position
- `groups.js` – rules of a group; `tools/try/` – its test page (needs Node)
- `web/lib/` – three.js 0.160.0 (MIT license), an unchanged copy, so the map does not depend on another site
- `web/gen/<resort>.bin` – the map data of a resort, one small file (format: see `tools/gen_3d.py`)
- `web/sw.js` – keeps the page and maps on the phone for use without signal
- `web/places.json` – peaks, bases and area names on the map

## Trail map sources

| Resort | Map(s) | Source |
|---|---|---|
| Copper | main, Copper Bowl, Spaulding | PDFs from the user (resort website) |
| Eldora | mountain | PDF from the user |
| Winter Park | mountain | PDF from the user |
| A-Basin | Frontside & Beavers, Zuma Bowl | arapahoebasin.com/trail-maps (one PDF) |
| Steamboat | mountain | steamboat.com mountain report (2400 px image, 2026-27) |

## Notes

- 4026 of the 4301 runs and lifts on the resorts' lists are on the maps. The rest (mostly learning carpets and small
  park features) show a "not on map" tag in the list.
- Weather is for one weather.gov grid point per resort (about 2.5 km cell). Its elevation is shown on the page.

## The map (web/map3d.js)

An original map drawn from data instead of the resort's painting, so every run is at its real place:
terrain from elevation tiles, runs and lifts from OpenStreetMap, status live from the resort. The page draws it in
WebGL (three.js): flat snow shading with the sun at the viewer's front-left, faint contour lines, ridge lines, forests
(thinner in glades; trees appear when zoomed in), run lines with a white edge, names with the resort's difficulty sign
placed in the straightest free stretch of each line, and red blocks for lifts. An arrow beside each name shows the way:
lifts go up, runs go down (from the heights of the two ends; on flat lines, the direction in which OpenStreetMap draws them).
The lift card has a sign for the kind of lift, drawn after Copper's trail map (a white box with a red edge; a chair hangs from a hook and has one person for each seat, a magic carpet one person on a sloping belt, a gondola is a cabin with windows), and words ("High-speed quad chair"); from
the resort's own word, else from OpenStreetMap (type and seats). Only runs and lifts on the resort's own
list are drawn.

Add a resort:

1. Put its pass, feed, map area and bearing into `resorts.py`.
2. Download the data: `python3 fetch_osm.py <resort>` (runs and lifts), `python3 tools/fetch_dem.py <resort>`
   (elevation), `python3 tools/fetch_base.py <resort>` (boundary, buildings, parking lots, roads). When OpenStreetMap
   has little forest there: `python3 tools/fetch_cover.py <resort>` (tree cover from satellite).
3. Optional, when OpenStreetMap differs from the resort's map:
   - `data/edits.json`: OSM pieces to drop, to rename, to show without status, or to draw as a zone;
   - `data/lots.json`: names of parking lots as on the resorts' own maps, where OSM has an old name or none; `drop` = summer lots that lie under a run in winter (used by `tools/gen_base.py`). A resort's `tilt` in `resorts.py` = a steeper first view (Snowbird: the hill across the road hides the lift bases);
   - `data/trace_spec.json` + `python3 tools/trace_runs.py <resort>`: runs that OSM lacks, placed from the
     painted map ("along a lift", "between two runs", "down the fall line", "around learning lifts").
4. `python3 tools/gen_3d.py <resort>` builds `web/gen/<resort>.bin`. It first applies the edits and cuts Upper/Lower
   runs in two (`tools/edit_geo.py`, which writes `data/geo_<resort>.json`; the server matches names against that file).
5. Optional: add its peaks, bases and area names to `web/places.json` (see the comment in that file).
6. Restart the server.

Notes:
- Forest: a hole in an OpenStreetMap forest is a clearing, except a hole over 0.5 km2 holding 5 or more runs.
  That is a mapper cutting the whole ski area out of the forest (Eldora), so the forest stays and only the run
  corridors are cleared.
- Glades are lines or zones as the resort's painted map draws them. A zone is a dashed outline (run color,
  grey when closed) over the trees, filled lightly with that color when open; the forest inside
  is thinner. Its name always stands inside the outline: level when there is room (one line or two), else along the zone (`placeArea`).
- Upper/Lower: when the resort lists "X (U)" and "X (L)" with their own status but OSM has one run X, the run is
  cut where another run or lift crosses it, nearest to half way (tools/edit_geo.py prints each cut).
- Upper/Middle/Lower (Vail's Riva Ridge and others): one OSM run is cut by height into equal steps, and each cut moves to a
  crossing when one is near. So the cut places are about right, not exact.
- Telluride at night: its feed writes "Closed" for each lift when it stops in the afternoon, and gives no hours. So from 3 PM to 9:30 AM a closed lift that was
  open at the last look before 1 PM of that ski day (`lifts/<day>.ndjson` of the project) counts as open, "stopped for the night" (`telluride_ran`, `ranThatDay`).
  Checked with Dec 21-29, 2026: this gives exactly the lifts that ran on each day.
- Telluride: compared with its painted map of 2024-25. Its feed gives one time that is always "now", so its new snow counts as today's from 6 AM.
  The cuts of Lower Galloping Goose are guesses. "Zipper" in the feed is taken as "Zipper Rock" in OpenStreetMap, because the feed lists it among the runs of Palmyra Peak.
- Monarch: its park Steel City is "Never Summer" in OpenStreetMap (the old name, see skimonarch.com/steel-city). Its page gives no hours of the lifts, so at night it shows the status of the day.
  Its parking lots are drawn by hand after a USGS aerial photo (public domain). Not on the map: the tubing park. Not compared with its painted map.
- Traced runs are hand placed, so they are about right, not exact. Not on the painted maps, so not drawn:
  Copper's Bucksaw, Kid's Arena, Tubing Hill, Easy Road Traverse; Eldora's Caribou Crossing; A-Basin's Black Forest,
  Upper and Middle Columbine; Steamboat's Bonanza and Easy Rider carpets.
- Live data on the public page: the files api/live/*.json are only as new as the last build. web/direct.js gets newer data in
  two ways: first from our own server (`now/<resort>` in worker.js, which runs the same direct.js), and when that fails from the
  sources themselves: weather.gov, mtnpowder.com, the Ski Run Scraper project, and `relay/<resort>` for Eldora, Copper,
  Loveland, Monarch, Snowmass, Aspen, Snowbird, Alta, Brighton, Snowbasin, Powder Mountain and Sundance, whose servers do not answer other web pages. When all fail, the page shows its last data and their age.
  direct.js repeats rules of sources.py; check both with
  `python3 build_site.py /tmp/site && node tools/check_direct.mjs /tmp/site` (and once more with `now` at the end).
- Light on phones: the ground has a point every 12 m and the forest one every 3 m (finer steps could not be seen), and only the
  squares of 1.5 km that are in view are drawn. Trees are made when one first zooms in.
- `tools/mac_update.sh` started the updates of the old GitHub page from a Mac. It is no longer needed;
  `tools/mac_update.sh remove` takes it away from a Mac where it is installed.
- Night lift status: after the lifts stop, the word in the feed changes. Winter Park writes "Closed" for every lift;
  A-Basin and Steamboat write "Scheduled" for lifts that run the next day. The number StatusId is the dot on the
  resorts' own pages: 0 = green (stopped for the night), 1 = red (closed all day). Green lifts count as open, with a
  note under the counts. Checked against the dots of A-Basin (9 of 9) and Steamboat (24 of 24) on 2026-12-15.
- Epic resorts: the resorts' own pages do not answer programs, and this page does not go around that. If the project above
  stops, the page shows the age of the last status and warns after 3 hours. "Scheduled" = the lift runs
  on the next ski day; outside its hours it counts as open, with a note. Breckenridge's boundary gates are left out.
- Loveland: its report does not show short stops during the day, and it has no base depth. A run below two lifts counts as
  open when one of the two tables says so.
- Aspen Snowmass: the Aspen tab joins the reports of three mountains; its snow numbers are the highest of the three. At night
  Highlands writes "Closed" for every lift. Then a lift counts as open when its area has open runs, but only when that gives the
  same count as the report's own number of open lifts; else the word of the feed stays.
- The painted trail maps of Snowmass, Aspen, Vail, Beaver Creek, Breckenridge, Keystone, Crested Butte and Loveland were not compared with these maps.
- Labels: each label belongs to a ground point and keeps its size. While the map moves, every label follows its point
  and turns with its run in each frame (no stretching). The places are checked a few times a second during the move: a
  label that still fits stays; only labels that no longer fit fade out, and new ones fade in.
- Which names are shown depends on the zoom (SHOW in web/map3d.js, metres a pixel): over 8.8 only bases, areas and peaks;
  then open lifts and open runs; under 5 parking lots, peak heights and second lines; under 4 closed lifts; under 2.6
  closed runs. A chosen run or lift may always show its name. Names are 80% of full size far out, 100% under 3 m a pixel.
- Where a name goes: a base box stands beside its village, joined by a pin; an area name may stand at up to 49 places in
  the inner part of its own area. The place that covers the fewest lines wins (open lines count more), and a name keeps
  its place until another one is clearly better. No names under the buttons over the map.
- Phone header: one row of places that slides sideways; under each name its new snow of the past 24 h, or "closed".
- Open lifts are drawn thinner when zoomed out (60% at 9 metres a pixel, the whole resort on a phone), full width from 3.
- Refresh: the resorts on the screen are asked first, each one is drawn when its answer arrives, and the button counts them.
  On a map only the numbers change; the map, the search and the chosen run stay. The other resorts follow without a sign.
  When the page opens, the copy saved on the device is shown at once, then newer data.
- A tap on a weather graph opens the numbers of that hour under the graph; a finger that starts on the line moves it
  while the page stays still (anywhere else it scrolls), at the edge of the screen the graphs scroll on; the next tap anywhere closes it. With a mouse:
  point to read an hour, click for the forecast text.
- Phone list: a sheet over the map. Its low part (grip, lifts and runs open, new snow, base) is always visible; pull it up to half or
  full height, push it down, or tap the grip. At half and full height the list scrolls; the grip and the rows above the list move the sheet. While you type a search, the sheet shows only the box and the results, above the keyboard. The map does not move while the sheet does.
- Parking lots: grey with a white curb and white lines, no cars; a blue "P" sign with the OSM name when zoomed in. The map area of each resort (`resorts.py`)
  reaches into the village, so that the main lots lie inside the 300 m at the edge where the map fades out.
- Copper's Upper/Lower Enchanted Forest follow the painted map (one above the other between Hallelujah Ridge and
  Wheeler Creek), not OSM: the "region" placement in data/trace_spec.json.
- Houses (`tools/houses.py`): OpenStreetMap has their outlines, but seldom a height (2%) or a roof. The height comes from the ground area; the outline is cut
  into rectangular wings, and each wing gets a pitched roof with snow. Shops get flat roofs, garages open decks. They are drawn 1.5x their real height
  (painted maps also enlarge them), as one mesh. Buildings and small streets over 500 m from every run and lift are left out. The boundary is the
  OSM `landuse=winter_sports` outline.
- `aliases.json` may name OpenStreetMap ids ("way/123") when the resort splits one long OSM run into parts
  (Winter Park's Village Way: Bowl, Switchyard, Switchyard to Mountain Road, Mountain Road, Tunnel to Parkway,
  Parkway Bypass; split at the Switchyard run, High Lonesome Express, the tunnel and Upper Parkway).

Map data © OpenStreetMap contributors (Open Database License). Forest of all resorts except Eldora, Winter Park and Copper: © ESA WorldCover project 2021 /
Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium (CC BY 4.0). Elevation: AWS Terrain Tiles. Forecast: National Weather Service.
This is a personal project. It is not made or checked by the resorts: always follow the signs and ropes on the mountain.
