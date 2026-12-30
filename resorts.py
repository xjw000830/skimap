"""Resort settings: pass, status feed, map area, and weather point.

state = "ut" for Utah; without it, Colorado. The page shows one state at a time.
pass = the season pass that the resort belongs to ("ikon", "epic" or "other"); the page sorts the resorts by it.

bbox = (south, west, north, east), from the OSM ski-area outline plus a small margin.
       It reaches into the ski village: the main parking lots lie 300 m or more inside, because the map fades out over the last 300 m.
wx = a point near the upper mountain, used for the weather.gov forecast.
bearing = compass direction shown as "up" on the map at the start, so it faces like the resort's trail map.
          Set from the average uphill direction of the lifts in OpenStreetMap (lifts are drawn bottom -> top),
          rounded to 5 degrees.
stake = the snow stake: img = its newest picture at the resort's own camera service, or the still that YouTube makes of the resort's live stream
        (Steamboat, Winter Park; a new stream has a new id: Winter Park's page has the current one), cleared = when
        the snow is swept off, so the picture shows the snow since then; page = the resort's page with the camera. The times are from the resorts
        (Winter Park, Loveland, Eldora, Aspen Snowmass, Crested Butte, Breckenridge) or from the camera names at opensnow.com (Dec 2026).
        The page loads a picture straight from there and only on a tap; nothing is copied.
        No "cleared": the resort does not say when (Snowbird, Deer Valley, Brighton, Park City, Telluride: only "daily"; its Pow Cam was off line on 2026-12-28). Snowbasin's time is from skiutah.com/webcams.
        Brighton: its own page has only a video, so this is the still of the same camera at Ski Utah, the club of the Utah resorts.
        Park City has two; this is the one at 9,200 ft near the Summit House (the other: parkcitycvsnowstake, Canyons, 8,600 ft).
        No stake at all: Sundance has no such camera (Dec 2026); "Snow Stake" in its list is a run.
        light = how much brighter the page shows it: the camera of A-Basin is set too dark (white snow = 115 of 255).
        shape = width/height when it is not 16/9, so the page keeps the right space free before the picture is there.
"""
RESORTS = {
    "eldora": {
        "name": "Eldora", "pass": "ikon", "feed": ("powdr", "https://api.eldora.com/api/v1/dor/drupal"),
        "bbox": (39.926, -105.616, 39.956, -105.570),
        "wx": (39.937, -105.597), "bearing": 230,
        "stake": {"img": "https://watch.hdrelay.io/api/public/poster/cam_eldora___snow_stake_1792456287972", "cleared": "4:30 PM",
                  "page": "https://www.eldora.com/the-mountain/current-conditions/webcams/"},
    },
    "winterpark": {
        "name": "Winter Park", "pass": "ikon", "feed": ("mtnpowder", 5),
        "bbox": (39.828, -105.820, 39.914, -105.745),
        "wx": (39.865, -105.785), "bearing": 195,
        "stake": {"img": "https://i.ytimg.com/vi/yj-5Q1vBMaA/maxresdefault_live.jpg", "cleared": "4 PM",
                  "page": "https://www.winterparkresort.com/the-mountain/mountain-cams"},
    },
    "copper": {
        "name": "Copper Mountain", "pass": "ikon", "feed": ("powdr", "https://api.coppercolorado.com/api/v1/dor/drupal"),
        "bbox": (39.449, -106.196, 39.506, -106.130),
        "wx": (39.470, -106.168), "bearing": 205,
        "stake": {"img": "https://img.hdrelay.com/frames/fb469125-f1f3-459f-aeb4-98cb674e395f/default/last.jpg", "cleared": "4 AM", "shape": "4/3",
                  "page": "https://www.coppercolorado.com/the-mountain/webcams/"},
    },
    "abasin": {
        "name": "Arapahoe Basin", "pass": "ikon", "feed": ("mtnpowder", 93),
        "bbox": (39.6085, -105.897, 39.651, -105.852),
        "wx": (39.628, -105.879), "bearing": 155,
        "stake": {"img": "https://watch.hdrelay.io/api/public/poster/cam_arapahoe_basin_snow_stake_camera_1790623452872", "cleared": "5 AM", "light": 1.7,
                  "page": "https://www.arapahoebasin.com/mountain-cams/"},
    },
    "steamboat": {
        "name": "Steamboat", "pass": "ikon", "feed": ("mtnpowder", 6),
        "bbox": (40.425, -106.820, 40.487, -106.730),
        "wx": (40.453, -106.770), "bearing": 100,
        "stake": {"img": "https://i.ytimg.com/vi/lKc9xwndUK4/maxresdefault_live.jpg", "cleared": "5 AM",
                  "page": "https://www.steamboat.com/the-mountain/mountain-cams"},
    },
    "snowmass": {
        "name": "Snowmass", "pass": "ikon", "feed": ("aspen", {"Snowmass": None}),
        "bbox": (39.153, -106.992, 39.227, -106.909),
        "wx": (39.172, -106.966), "bearing": 190,
        "stake": {"img": "https://g1.ipcamlive.com/player/snapshot.php?alias=5c6d8ba5a8388", "cleared": "4 PM",
                  "page": "https://www.aspensnowmass.com/four-mountains/snowmass/mountain-cams/snow-stake-time-lapse"},
    },
    "aspen": {                          # three mountains close together; Snowmass is 5 km further west
        "name": "Aspen", "pass": "ikon", "feed": ("aspen", {"AspenMountain": "Aspen Mountain", "AspenHighlands": "Highlands", "Buttermilk": "Buttermilk"}),
        "bbox": (39.125, -106.892, 39.2115, -106.801),
        "wx": (39.153, -106.821), "bearing": 195,
        "stake": {"img": "https://g1.ipcamlive.com/player/snapshot.php?alias=5c8193f8ba576", "cleared": "4 PM",
                  "page": "https://www.aspensnowmass.com/four-mountains/aspen-mountain/mountain-cams/aspen-mountain-snow-stake"},
    },
    "vail": {
        "name": "Vail", "pass": "epic", "feed": ("epic", "vail"),
        "bbox": (39.555, -106.4125, 39.6495, -106.290),
        "wx": (39.605, -106.357), "bearing": 180,
        "stake": {"img": "https://player.brownrice.com/snapshot/vailsnowsummit", "cleared": "5 AM",
                  "page": "https://www.vail.com/the-mountain/mountain-conditions/mountain-cams.aspx"},
    },
    "beavercreek": {
        "name": "Beaver Creek", "pass": "epic", "feed": ("epic", "beavercreek"),
        "bbox": (39.557, -106.583, 39.641, -106.490),
        "wx": (39.583, -106.517), "bearing": 190,
        "stake": {"img": "https://player.brownrice.com/snapshot/bcsnowstake2", "cleared": "5 AM",
                  "page": "https://www.beavercreek.com/the-mountain/mountain-conditions/mountain-cams.aspx"},
    },
    "breckenridge": {
        "name": "Breckenridge", "pass": "epic", "feed": ("epic", "breckenridge"),
        "bbox": (39.447, -106.117, 39.503, -106.038),
        "wx": (39.470, -106.084), "bearing": 245,
        "stake": {"img": "https://cache.snow.com/Mtncams/BreckSnowStake.jpg", "cleared": "5 AM",
                  "page": "https://www.breckenridge.com/the-mountain/mountain-conditions/mountain-cams.aspx"},
    },
    "keystone": {
        "name": "Keystone", "pass": "epic", "feed": ("epic", "keystone"),
        "bbox": (39.535, -105.9755, 39.613, -105.901),
        "wx": (39.5797, -105.9415), "bearing": 180,
        "stake": {"img": "https://cache.snow.com/Mtncams/KeySnowStake.jpg", "cleared": "6 AM",
                  "page": "https://www.keystoneresort.com/the-mountain/mountain-conditions/mountain-cams.aspx"},
    },
    "crestedbutte": {
        "name": "Crested Butte", "pass": "epic", "feed": ("epic", "crestedbutte"),
        "bbox": (38.873, -106.974, 38.9195, -106.913),
        "wx": (38.888, -106.942), "bearing": 150,
        "stake": {"img": "https://player.brownrice.com/snapshot/crestedbuttesnowstake", "cleared": "5:45 AM",
                  "page": "https://www.skicb.com/the-mountain/mountain-conditions/mountain-cams.aspx"},
    },
    "telluride": {                      # an Epic partner; the feed comes through the same project as Vail's resorts
        "name": "Telluride", "pass": "epic", "feed": ("epic", "telluride"),
        "bbox": (37.879, -107.871, 37.945, -107.807),
        "wx": (37.905, -107.830), "bearing": 170,
        "stake": {"img": "https://g1.ipcamlive.com/player/snapshot.php?alias=powcam", "page": "https://tellurideskiresort.com/webcams/"},
    },
    "loveland": {
        "name": "Loveland", "pass": "other", "feed": ("loveland", "https://skiloveland.com/trail-lift-report/"),
        "bbox": (39.660, -105.929, 39.697, -105.871),
        "wx": (39.6797, -105.9057), "bearing": 230,
        "stake": {"img": "https://cams.skiloveland.com/snowcam/snowcam.jpg", "cleared": "4 PM", "shape": "4/3",
                  "page": "https://skiloveland.com/webcams/"},
    },
    "monarch": {
        "name": "Monarch", "pass": "other", "feed": ("monarch", "https://skimonarch.com/conditions/"),
        "bbox": (38.4905, -106.3615, 38.5315, -106.3205),
        "wx": (38.507, -106.342), "bearing": 225,
        "stake": {"img": "https://webcam.io/webcams/z7Arw9/latest.jpg", "cleared": "5:30 AM", "page": "https://skimonarch.com/conditions/cams/"},      # "Powder Cam"
    },
    # ---------- Utah ----------
    "snowbird": {
        "name": "Snowbird", "state": "ut", "pass": "ikon", "feed": ("powdr", "https://api.snowbird.com/api/v1/dor/drupal"),
        "bbox": (40.541, -111.688, 40.5945, -111.611),
        "wx": (40.562, -111.652), "bearing": 155, "tilt": 50,      # the hill across the road hides the lift bases below 40
        "stake": {"img": "https://img.hdrelay.com/frames/8611e276-7ee5-42c0-b8cd-d9e1890e1cd4/default/last.jpg", 
                  "page": "https://www.snowbird.com/the-mountain/webcams/snowstake-webcam/"},
    },
    "alta": {
        "name": "Alta", "state": "ut", "pass": "ikon", "feed": ("alta", "https://www.alta.com/lift-terrain-status"),
        "bbox": (40.557, -111.66, 40.6085, -111.5885),
        "wx": (40.573, -111.628), "bearing": 155,
        "stake": {"img": "https://alta-webcams.sfo3.cdn.digitaloceanspaces.com/Collins_Snow_Stake.jpg", "cleared": "4 AM and 4 PM", 
                  "page": "https://www.alta.com/weather"},
    },
    "brighton": {
        "name": "Brighton", "state": "ut", "pass": "ikon", "feed": ("brighton", "https://www.brightonresort.com/api/reportpal?resortName=br&useReportPal=true"),
        "bbox": (40.5765, -111.607, 40.608, -111.5535),
        "wx": (40.588, -111.578), "bearing": 150,
        "stake": {"img": "https://www.skiutah.com/files/blob/webcam/LBSKmCQHw9GVGF5AcHnE2o", "page": "https://www.skiutah.com/webcams"},
    },
    "solitude": {
        "name": "Solitude", "state": "ut", "pass": "ikon", "feed": ("mtnpowder", 65),
        "bbox": (40.5895, -111.625, 40.6365, -111.583),
        "wx": (40.609, -111.602), "bearing": 205,
        "stake": {"img": "https://i.ytimg.com/vi/lkEM6EC8NVA/maxresdefault_live.jpg", "cleared": "4 PM", 
                  "page": "https://www.solitudemountain.com/mountain-and-village/webcams"},
    },
    "deervalley": {
        "name": "Deer Valley", "state": "ut", "pass": "ikon", "feed": ("mtnpowder", 49),
        "bbox": (40.5725, -111.5365, 40.65, -111.428),
        "wx": (40.61, -111.49), "bearing": 225,
        "stake": {"img": "https://webcam.io/webcams/zO8xZM/latest_hd.jpg", 
                  "page": "https://www.deervalley.com/explore-the-mountain/webcams"},
    },
    "snowbasin": {
        "name": "Snowbasin", "state": "ut", "pass": "ikon", "feed": ("snowbasin", "https://www.snowbasin.com/the-mountain/mountain-report/"),
        "bbox": (41.1755, -111.8925, 41.225, -111.833),
        "wx": (41.194, -111.874), "bearing": 225,
        "stake": {"img": "https://img.hdrelay.com/frames/09f922af-169d-4949-9bb7-295c6a859daa/default/last.jpg", "cleared": "4 PM",
                  "page": "https://www.snowbasin.com/the-mountain/web-cams/"},
    },
    "parkcity": {
        "name": "Park City", "state": "ut", "pass": "epic", "feed": ("epic", "parkcity"),
        "bbox": (40.602, -111.608, 40.706, -111.489),
        "wx": (40.625, -111.532), "bearing": 220,
        "stake": {"img": "https://player.brownrice.com/snapshot/parkcitymvsnowstake",
                  "page": "https://www.parkcitymountain.com/the-mountain/mountain-conditions/mountain-cams.aspx"},
    },
    "powdermountain": {
        "name": "Powder Mountain", "state": "ut", "pass": "other", "feed": ("powdermountain", "https://powdermountain.com/api/conditions"),
        "bbox": (41.345, -111.813, 41.42, -111.722),
        "wx": (41.378, -111.765), "bearing": 170,
        "stake": {"img": "https://storage.googleapis.com/prism-cam-00107/1080.jpg", "cleared": "4 PM", 
                  "page": "https://powdermountain.com/conditions"},
    },
    "sundance": {
        "name": "Sundance", "state": "ut", "pass": "other", "feed": ("sundance", "https://www.sundanceresort.com/mountain-report/"),
        "bbox": (40.359, -111.612, 40.401, -111.566),
        "wx": (40.371, -111.592), "bearing": 225,
    },
}
