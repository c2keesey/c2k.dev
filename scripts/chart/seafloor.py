# /// script
# dependencies = ["numpy", "tifffile", "scipy", "scikit-image", "pyshp"]
# ///
"""Build the home chart from public surveys: where the land stops, how deep the water is, how
high the hills are.

    uv run scripts/chart/seafloor.py

  Shoreline   NOAA CUSP, mean high water, surveyed at 1:24,000 or finer
  Depths      NOAA NCEI's DEM mosaic. Inside 122.75 W that is the 3 m coastal model (2022)
  Hills       the same mosaic, which carries on over the land
  Lakes       US Census TIGER/Line area water

Downloads are kept in the temp dir, so a second run is quick. Writes, into src/data/chart/:
  depth.bin        the grid the swell solver reads, gzipped: one byte a cell, 0 = land,
                   else 1 + 254 * sqrt(depth / 200 m)
  seafloor.json    the drawing: coast and lake rings, fathom lines, contours in feet, a sounding
                   grid, and the depth grid's size and corners

Positions are tens of meters east and north of Ocean Beach (37.76 N, 122.51 W).
"""
import gzip, io, json, math, pathlib, tempfile, urllib.parse, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np, shapefile, tifffile
from scipy import ndimage
from skimage import draw, measure

W, E, S, N = -123.30, -121.90, 37.35, 38.25
LON0, LAT0 = -122.51, 37.76
M_LAT = 111_000.0
M_LON = 111_320.0 * math.cos(math.radians(LAT0))
FATHOM = 1.8288
#: Heights are NAVD 88, which is within 2 cm of the chart's zero (mean lower low water) here.
#: Mean high water, where the shoreline is drawn, stands this far above it at the Golden Gate.
HIGH_WATER = 1.61

#: A contour every this many feet, as far as the map reaches: `BOUNDS` in chart/frame.ts, and a
#: little over. The hills are worn smooth first, or their gullies would fill the map with ink.
FEET = 200
HILLS = {"west": -49, "east": 24, "south": -32, "north": 26}  # km from Ocean Beach
WORN = 5

DEM = "https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_all/ImageServer/exportImage"
CUSP = "https://nsde.ngs.noaa.gov/downloads/N35W125.zip"
LAKES = "https://www2.census.gov/geo/tiger/TIGER2025/AREAWATER/tl_2025_06{}_areawater.zip"
COUNTIES = ["001", "013", "041", "075", "081", "085", "095", "097"]

CACHE = pathlib.Path(tempfile.gettempdir()) / "c2k-chart"
OUT = pathlib.Path(__file__).resolve().parents[2] / "src/data/chart"

#: Tiles across and down, and cells in each: 0.0002 degrees, about 20 m. They have to be square
#: in degrees. Asked for anything else, the service quietly widens the box to fit, and the map
#: comes out squashed.
TILES, SIZE = (7, 5), (1000, 900)
COLS, ROWS = TILES[0] * SIZE[0], TILES[1] * SIZE[1]
FINE = 2  # the shoreline is worked out at 10 m


def fetch(url, name):
    path = CACHE / name
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(urllib.request.urlopen(url, timeout=300).read())
    return path


def heights():
    """Meters above the chart's zero, 20 m a cell"""
    dx, dy = (E - W) / TILES[0], (N - S) / TILES[1]

    def tile(at):
        i, j = at
        q = urllib.parse.urlencode({
            "bbox": f"{W + i * dx},{N - (j + 1) * dy},{W + (i + 1) * dx},{N - j * dy}",
            "bboxSR": 4326, "imageSR": 4326, "size": f"{SIZE[0]},{SIZE[1]}", "format": "tiff",
            "pixelType": "F32", "interpolation": "RSP_BilinearInterpolation", "f": "image",
        })
        return tifffile.imread(fetch(f"{DEM}?{q}", f"dem/{i}_{j}.tif"))

    with ThreadPoolExecutor(6) as pool:
        tiles = list(pool.map(tile, [(i, j) for j in range(TILES[1]) for i in range(TILES[0])]))
    rows = [np.hstack(tiles[j * TILES[0] : (j + 1) * TILES[0]]) for j in range(TILES[1])]
    return np.vstack(rows).astype(np.float32)


def shapes(path):
    with zipfile.ZipFile(path) as z:
        parts = {n[-3:]: io.BytesIO(z.read(n)) for n in z.namelist() if n[-3:] in ("shp", "dbf", "shx")}
    return shapefile.Reader(**parts)


def cells(points, k):
    """lon, lat to row, col on a grid `k` times as fine as the heights"""
    p = np.asarray(points, float)
    return np.stack([(N - p[:, 1]) / (N - S) * ROWS * k - 0.5, (p[:, 0] - W) / (E - W) * COLS * k - 0.5], 1)


def reach_of_the_sea(z):
    """Water the ocean gets to at high tide. The surveyed shoreline is the wall that holds it
    back. Where the survey has a gap, high ground does."""
    k = FINE
    wall = np.repeat(np.repeat(z > HIGH_WATER, k, 0), k, 1)
    for line in shapes(fetch(CUSP, "cusp.zip")).iterShapes(bbox=(W, S, E, N)):
        ends = [*line.parts, len(line.points)]
        for a, b in zip(ends, ends[1:]):
            rc = np.round(cells(line.points[a:b], k)).astype(int)
            for (r0, c0), (r1, c1) in zip(rc, rc[1:]):
                r, c = draw.line(r0, c0, r1, c1)
                ok = (r >= 0) & (c >= 0) & (r < ROWS * k) & (c < COLS * k)
                wall[r[ok], c[ok]] = True
    pools, _ = ndimage.label(~wall)  # joined by sides only, so a wall one cell thick holds
    return pools == pools[ROWS * k // 2, 10]


def encode(rc, k):
    """row, col points to flat [x0, y0, dx, dy, ...] in tens of meters"""
    lon = W + (rc[:, 1] + 0.5) / (COLS * k) * (E - W)
    lat = N - (rc[:, 0] + 0.5) / (ROWS * k) * (N - S)
    return pack(lon, lat)


def pack(lon, lat):
    xy = np.stack([(lon - LON0) * M_LON / 10, (lat - LAT0) * M_LAT / 10], 1).round().astype(int)
    keep = np.ones(len(xy), bool)
    keep[1:] = np.any(np.diff(xy, axis=0) != 0, axis=1)
    return np.diff(xy[keep], axis=0, prepend=np.zeros((1, 2), int)).reshape(-1).tolist()


def area(ring):
    """Square meters, for row, col points on the fine grid"""
    x, y = ring[:, 1] * M_LON * (E - W) / (COLS * FINE), ring[:, 0] * M_LAT * (N - S) / (ROWS * FINE)
    return abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))) / 2


def contours(z):
    """Lines of equal height, by feet"""
    east, north = (lambda km: LON0 + km * 1000 / M_LON), (lambda km: LAT0 + km * 1000 / M_LAT)
    corners = [(east(HILLS["west"]), north(HILLS["north"])), (east(HILLS["east"]), north(HILLS["south"]))]
    (r0, c0), (r1, c1) = np.round(cells(corners, 1)).astype(int)
    land = ndimage.gaussian_filter(np.maximum(z[r0:r1, c0:c1], 0), WORN)
    out = {}
    for ft in range(FEET, int(land.max() / 0.3048), FEET):
        lines = [
            encode(measure.approximate_polygon(line, 0.8) + [r0, c0], 1)
            for line in measure.find_contours(land, ft * 0.3048)
            if len(line) * 20 > 1_200
        ]
        if lines:
            out[ft] = lines
    return out


def main():
    z = heights()
    sea = reach_of_the_sea(z)

    # The land's outline. Padding closes it along the edges, well off any page.
    soft = ndimage.gaussian_filter(np.pad(~sea, 1, constant_values=False).astype(np.float32), 0.8)
    coast = [
        encode(measure.approximate_polygon(ring - 1, 1.1), FINE)
        for ring in measure.find_contours(soft, 0.5)
        if area(ring) > 15_000
    ]

    lakes = []
    for county in COUNTIES:
        records = shapes(fetch(LAKES.format(county), f"lakes/{county}.zip"))
        for item in records.iterShapeRecords(bbox=(W, S, E, N)):
            if item.record["MTFCC"] not in ("H2030", "H2040") or item.record["AWATER"] < 120_000:
                continue
            ring = np.array(item.shape.points[: (item.shape.parts[1:] or [None])[0]])
            rc = cells(ring, FINE)
            r, c = np.clip(np.round(rc).astype(int), 0, [ROWS * FINE - 1, COLS * FINE - 1]).T
            if sea[r, c].mean() > 0.2:
                continue  # part of the Bay
            simple = measure.approximate_polygon(rc, 1.2)
            lakes.append(encode(simple, FINE))

    wet = sea.reshape(ROWS, FINE, COLS, FINE).mean((1, 3)) > 0.5
    depth = np.where(wet, np.maximum(-z, 0.3), 0)

    # Fathom lines. The deep water was surveyed more coarsely, and is drawn that way.
    fathoms = {}
    for fm, blur in ((5, 2.5), (10, 3), (20, 4), (30, 5), (50, 7), (100, 9), (500, 9)):
        smooth = ndimage.gaussian_filter(depth, blur)
        fathoms[fm] = [
            encode(measure.approximate_polygon(line, 0.9), 1)
            for line in measure.find_contours(smooth, fm * FATHOM)
            if len(line) * 20 > (3_000 if fm <= 30 else 6_000)
        ]

    hills = contours(z)

    # Soundings, in fathoms, on a coarse grid. The page thins them to fit.
    sound = []
    step = 60
    for r in range(step // 2, ROWS, step):
        for c in range(step // 2, COLS, step):
            fm = depth[r, c] / FATHOM
            if wet[r, c] and fm >= 1.5:
                sound += encode(np.array([[r, c]], float), 1) + [round(fm)]

    # The solver's grid: 100 m a cell
    k = 5
    share = wet.reshape(ROWS // k, k, COLS // k, k).mean((1, 3))
    mean = depth.reshape(ROWS // k, k, COLS // k, k).sum((1, 3)) / np.maximum(share * k * k, 1)
    code = 1 + np.round(254 * np.sqrt(np.clip(mean, 0, 200) / 200))
    code[share < 0.5] = 0

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "depth.bin").write_bytes(gzip.compress(code.astype(np.uint8).tobytes(), 9, mtime=0))
    west, north = pack(np.array([W]), np.array([N]))
    east, south = pack(np.array([E]), np.array([S]))
    meta = {
        "cols": code.shape[1], "rows": code.shape[0],
        "west": west, "east": east, "south": south, "north": north,
        "coast": coast, "lakes": lakes, "fathoms": fathoms, "contours": hills, "soundings": sound,
    }
    (OUT / "seafloor.json").write_text(json.dumps(meta, separators=(",", ":")))
    print(len(coast), "rings,", sum(len(c) // 2 for c in coast), "coast points;", len(lakes), "lakes;",
          {f: sum(len(x) // 2 for x in v) for f, v in fathoms.items()},
          sum(len(x) // 2 for v in hills.values() for x in v), "contour points;", len(sound) // 3, "soundings;",
          (OUT / "depth.bin").stat().st_size // 1024, "KB of depths,",
          (OUT / "seafloor.json").stat().st_size // 1024, "KB of drawing")


main()
