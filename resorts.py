"""Resort settings: status feed, map area, and weather point.

bbox = (south, west, north, east), from the OSM ski-area outline plus a small margin.
wx = a point near the upper mountain, used for the weather.gov forecast.
bearing = compass direction shown as "up" on the map at the start, so it faces like the resort's trail map.
          Set from the average uphill direction of the lifts in OpenStreetMap (lifts are drawn bottom -> top),
          rounded to 5 degrees.
"""
RESORTS = {
    "eldora": {
        "name": "Eldora", "feed": ("powdr", "https://api.eldora.com/api/v1/dor/drupal"),
        "bbox": (39.926, -105.616, 39.956, -105.570),
        "wx": (39.937, -105.597), "bearing": 230,
    },
    "winterpark": {
        "name": "Winter Park", "feed": ("mtnpowder", 5),
        "bbox": (39.828, -105.820, 39.914, -105.745),
        "wx": (39.865, -105.785), "bearing": 195,
    },
    "copper": {
        "name": "Copper Mountain", "feed": ("powdr", "https://api.coppercolorado.com/api/v1/dor/drupal"),
        "bbox": (39.449, -106.196, 39.506, -106.130),
        "wx": (39.470, -106.168), "bearing": 205,
    },
    "abasin": {
        "name": "Arapahoe Basin", "feed": ("mtnpowder", 93),
        "bbox": (39.6085, -105.897, 39.651, -105.852),
        "wx": (39.628, -105.879), "bearing": 155,
    },
    "steamboat": {
        "name": "Steamboat", "feed": ("mtnpowder", 6),
        "bbox": (40.425, -106.810, 40.487, -106.730),
        "wx": (40.453, -106.770), "bearing": 100,
    },
}
