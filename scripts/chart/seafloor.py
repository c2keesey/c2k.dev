# /// script
# dependencies = ["numpy", "tifffile", "scipy", "scikit-image"]
# ///
"""Build the home chart's seafloor from NOAA's DEM mosaic (public domain).

    uv run scripts/chart/seafloor.py

Writes, into src/data/chart/:
  depth.bin        grid the swell solver reads, gzipped: one byte a cell, 0 = land,
                   else 1 + 254 * sqrt(depth / 200 m)
  seafloor.json    the drawing: coast rings, fathom lines, a sounding grid, and the
                   grid's size and corners

Positions are tens of meters east and north of Ocean Beach (37.76 N, 122.51 W).
"""
import gzip, json, math, pathlib, tempfile, urllib.parse, urllib.request
import numpy as np, tifffile
from scipy import ndimage
from skimage import measure

LON, LAT = (-123.5, -122.0), (37.35, 38.15)
LON0, LAT0 = -122.51, 37.76
M_LAT = 111_000.0
M_LON = 111_320.0 * math.cos(math.radians(LAT0))
FATHOM = 1.8288
SERVICE = "https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_all/ImageServer/exportImage"
OUT = pathlib.Path(__file__).resolve().parents[2] / "src/data/chart"


def dem(w, h):
    q = urllib.parse.urlencode({
        "bbox": f"{LON[0]},{LAT[0]},{LON[1]},{LAT[1]}", "bboxSR": 4326, "imageSR": 4326,
        "size": f"{w},{h}", "format": "tiff", "pixelType": "F32",
        "interpolation": "RSP_BilinearInterpolation", "f": "image",
    })
    with tempfile.NamedTemporaryFile(suffix=".tif") as f:
        f.write(urllib.request.urlopen(f"{SERVICE}?{q}", timeout=300).read())
        f.flush()
        return tifffile.imread(f.name).astype(np.float64)


def simplify(ring, tol):
    return measure.approximate_polygon(ring, tol)


def encode(rc, shape):
    """row/col points -> flat [x0, y0, dx, dy, ...] in 10 m units"""
    h, w = shape
    lon = LON[0] + (rc[:, 1] + 0.5) / w * (LON[1] - LON[0])
    lat = LAT[1] - (rc[:, 0] + 0.5) / h * (LAT[1] - LAT[0])
    xy = np.stack([(lon - LON0) * M_LON / 10, (lat - LAT0) * M_LAT / 10], 1).round().astype(int)
    d = np.diff(xy, axis=0, prepend=np.zeros((1, 2), int))
    return d.reshape(-1).tolist()


def main():
    z = dem(3000, 2000)
    cell = (LAT[1] - LAT[0]) * M_LAT / z.shape[0]  # ~44 m
    s = ndimage.gaussian_filter(z, 0.8)

    # Water that the sea cannot reach (ponds, salt marsh, reclaimed land) is drawn as land
    sea, _ = ndimage.label(s < -0.2)
    ocean = sea[1000, 5]
    wet = sea == ocean
    s = np.where(~wet & (s < 0), 0.5, s)

    padded = np.pad(s, 1, constant_values=-5.0)  # closes the land along the edges
    coast = []
    for ring in measure.find_contours(padded, -0.2):
        x, y = ring[:, 1], ring[:, 0]
        area = abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))) / 2 * cell * cell
        if area > 30_000:
            coast.append(encode(simplify(ring - 1, 0.55), s.shape))

    deep = ndimage.gaussian_filter(np.where(s > 0, 0, s), 5)
    lines = {}
    for fm in (5, 10, 20, 30, 50, 100, 500):
        out = []
        for ln in measure.find_contours(deep, -fm * FATHOM):
            if len(ln) * cell > 5_000:
                out.append(encode(simplify(ln, 0.7), s.shape))
        lines[fm] = out

    # Soundings, in fathoms, on a coarse grid; the page thins them to fit
    sound = []
    step = 32
    for r in range(step // 2, s.shape[0], step):
        for c in range(step // 2, s.shape[1], step):
            fm = -z[r, c] / FATHOM
            if wet[r, c] and fm >= 1.5:
                sound += encode(np.array([[r, c]], float), s.shape) + [round(fm)]

    # Solver grid: a quarter of the resolution
    grid = -ndimage.zoom(ndimage.gaussian_filter(s, 2.5), 0.25, order=1)
    land = ndimage.zoom(s, 0.25, order=1) > -0.2
    code = 1 + np.round(254 * np.sqrt(np.clip(grid, 0, 200) / 200))
    code[land] = 0

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "depth.bin").write_bytes(gzip.compress(code.astype(np.uint8).tobytes(), 9, mtime=0))
    meta = {
        "cols": code.shape[1], "rows": code.shape[0],
        "west": round((LON[0] - LON0) * M_LON / 10), "east": round((LON[1] - LON0) * M_LON / 10),
        "south": round((LAT[0] - LAT0) * M_LAT / 10), "north": round((LAT[1] - LAT0) * M_LAT / 10),
        "coast": coast, "fathoms": lines, "soundings": sound,
    }
    (OUT / "seafloor.json").write_text(json.dumps(meta, separators=(",", ":")))
    print(len(coast), "rings,", sum(len(c) // 2 for c in coast), "coast points;",
          {k: sum(len(x) // 2 for x in v) for k, v in lines.items()}, len(sound) // 3, "soundings")


main()
