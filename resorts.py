"""Resort settings: pass, status feed, map area, and weather point.

pass = the season pass that the resort belongs to ("ikon", "epic" or "other"); the page sorts the resorts by it.

bbox = (south, west, north, east), from the OSM ski-area outline plus a small margin.
       It reaches into the ski village: the main parking lots lie 300 m or more inside, because the map fades out over the last 300 m.
wx = a point near the upper mountain, used for the weather.gov forecast.
bearing = compass direction shown as "up" on the map at the start, so it faces like the resort's trail map.
          Set from the average uphill direction of the lifts in OpenStreetMap (lifts are drawn bottom -> top),
          rounded to 5 degrees.
"""
RESORTS = {
    "eldora": {
        "name": "Eldora", "pass": "ikon", "feed": ("powdr", "https://api.eldora.com/api/v1/dor/drupal"),
        "bbox": (39.926, -105.616, 39.956, -105.570),
        "wx": (39.937, -105.597), "bearing": 230,
    },
    "winterpark": {
        "name": "Winter Park", "pass": "ikon", "feed": ("mtnpowder", 5),
        "bbox": (39.828, -105.820, 39.914, -105.745),
        "wx": (39.865, -105.785), "bearing": 195,
    },
    "copper": {
        "name": "Copper Mountain", "pass": "ikon", "feed": ("powdr", "https://api.coppercolorado.com/api/v1/dor/drupal"),
        "bbox": (39.449, -106.196, 39.506, -106.130),
        "wx": (39.470, -106.168), "bearing": 205,
    },
    "abasin": {
        "name": "Arapahoe Basin", "pass": "ikon", "feed": ("mtnpowder", 93),
        "bbox": (39.6085, -105.897, 39.651, -105.852),
        "wx": (39.628, -105.879), "bearing": 155,
    },
    "steamboat": {
        "name": "Steamboat", "pass": "ikon", "feed": ("mtnpowder", 6),
        "bbox": (40.425, -106.820, 40.487, -106.730),
        "wx": (40.453, -106.770), "bearing": 100,
    },
    "snowmass": {
        "name": "Snowmass", "pass": "ikon", "feed": ("aspen", {"Snowmass": None}),
        "bbox": (39.153, -106.992, 39.227, -106.909),
        "wx": (39.172, -106.966), "bearing": 190,
    },
    "aspen": {                          # three mountains close together; Snowmass is 5 km further west
        "name": "Aspen", "pass": "ikon", "feed": ("aspen", {"AspenMountain": "Aspen Mountain", "AspenHighlands": "Highlands", "Buttermilk": "Buttermilk"}),
        "bbox": (39.125, -106.892, 39.2115, -106.801),
        "wx": (39.153, -106.821), "bearing": 195,
    },
    "vail": {
        "name": "Vail", "pass": "epic", "feed": ("epic", "vail"),
        "bbox": (39.555, -106.4125, 39.6495, -106.290),
        "wx": (39.605, -106.357), "bearing": 180,
    },
    "beavercreek": {
        "name": "Beaver Creek", "pass": "epic", "feed": ("epic", "beavercreek"),
        "bbox": (39.557, -106.583, 39.641, -106.490),
        "wx": (39.583, -106.517), "bearing": 190,
    },
    "breckenridge": {
        "name": "Breckenridge", "pass": "epic", "feed": ("epic", "breckenridge"),
        "bbox": (39.447, -106.117, 39.503, -106.038),
        "wx": (39.470, -106.084), "bearing": 245,
    },
    "keystone": {
        "name": "Keystone", "pass": "epic", "feed": ("epic", "keystone"),
        "bbox": (39.535, -105.9755, 39.613, -105.901),
        "wx": (39.5797, -105.9415), "bearing": 180,
    },
    "crestedbutte": {
        "name": "Crested Butte", "pass": "epic", "feed": ("epic", "crestedbutte"),
        "bbox": (38.873, -106.974, 38.9195, -106.913),
        "wx": (38.888, -106.942), "bearing": 150,
    },
    "loveland": {
        "name": "Loveland", "pass": "other", "feed": ("loveland", "https://skiloveland.com/trail-lift-report/"),
        "bbox": (39.660, -105.929, 39.697, -105.871),
        "wx": (39.6797, -105.9057), "bearing": 230,
    },
}
