"""Resort settings: pass, status feed, map area, and weather point.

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
    "loveland": {
        "name": "Loveland", "pass": "other", "feed": ("loveland", "https://skiloveland.com/trail-lift-report/"),
        "bbox": (39.660, -105.929, 39.697, -105.871),
        "wx": (39.6797, -105.9057), "bearing": 230,
        "stake": {"img": "https://cams.skiloveland.com/snowcam/snowcam.jpg", "cleared": "4 PM", "shape": "4/3",
                  "page": "https://skiloveland.com/webcams/"},
    },
}
