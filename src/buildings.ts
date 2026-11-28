// Overture Maps buildings (PLAN-BATIMENTS-AAA B1-B3 adapted to our stack):
// the z 14 tile the airport's centre falls in, decoded from the real archive
// (pmtiles.ts) into three.js meshes — walls (oriented box), roofs (flat / gabled /
// hipped / mansard / shed), coloured by the measured materials. Pure data logic
// stays out of the renderer: everything here is geometry + colours.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { VectorTile, classifyRings } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { OVERTURE_LIST, OVERTURE_Z, PmTiles, fetchRange, overtureReleases, overtureUrl } from "./pmtiles";
import { offsetM } from "./runways";

const D = Math.PI / 180;

// ---- pure geometry --------------------------------------------------------

type Pt = [number, number];
const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

export function convexHull(points: Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const lo: Pt[] = [], hi: Pt[] = [];
  for (const v of p) {
    while (lo.length >= 2 && cross(lo.at(-2)!, lo.at(-1)!, v) <= 0) lo.pop();
    lo.push(v);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const v = p[i]!;
    while (hi.length >= 2 && cross(hi.at(-2)!, hi.at(-1)!, v) <= 0) hi.pop();
    hi.push(v);
  }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}

export interface Obb { cx: number; cy: number; ux: number; uy: number; hu: number; hv: number }

export function orientedBox(points: Pt[]): Obb {
  const h = convexHull(points);
  let best: Obb = { cx: 0, cy: 0, ux: 1, uy: 0, hu: 0, hv: 0 }, area = Infinity;
  for (let i = 0; i < h.length; i++) {
    const a = h[i]!, b = h[(i + 1) % h.length]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) continue;
    const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const c of h) {
      const u = c[0] * ux + c[1] * uy, v = -c[0] * uy + c[1] * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u);
      v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    if ((u1 - u0) * (v1 - v0) < area - 1e-9) {
      area = (u1 - u0) * (v1 - v0);
      const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
      const long = u1 - u0 >= v1 - v0;
      best = { cx: cu * ux - cv * uy, cy: cu * uy + cv * ux, ux: long ? ux : -uy, uy: long ? uy : ux, hu: (long ? u1 - u0 : v1 - v0) / 2, hv: (long ? v1 - v0 : u1 - u0) / 2 };
    }
  }
  return best;
}

export function overtureShape(v: unknown): "flat" | "gabled" | "hipped" | "mansard" | "shed" | undefined {
  switch (v) {
    case "flat": return "flat";
    case "gabled": case "saltbox": return "gabled";
    case "hipped": case "half_hipped": case "pyramidal": case "dome": case "onion": case "round": return "hipped";
    case "mansard": case "gambrel": return "mansard";
    case "skillion": return "shed";
    default: return undefined;
  }
}

const ROOF_COLOURS: Record<string, number> = {
  roof_tiles: 0x6e3f2f, slate: 0x3e444c, stone: 0x4a4a44, metal: 0x8a9098, copper: 0x5e6e5e,
  concrete: 0x7a7a76, gravel: 0x6b665c, tar_paper: 0x2f3236, asbestos: 0x54504a, eternit: 0x54504a,
};
const WALL_COLOURS: Record<string, number> = {
  brick: 0x8a4b35, stone: 0x9a8f80, concrete: 0x8c8c88, cement_block: 0x7e7e7a,
  plaster: 0xc4a97a, clay: 0xb08a62, wood: 0x6e5238, timber_framing: 0x6e5238,
  glass: 0x4a6072,
};

function colourCode(v: unknown): number {
  if (typeof v !== "string") return 0;
  let h = v.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(h)) h = [...h].map((c) => c + c).join("");
  return /^[0-9a-f]{6}$/i.test(h) ? Number.parseInt(h, 16) : 0;
}

// ---- the fetch -------------------------------------------------------------

let cachedRelease: string | null = null;
let cachedTiles = new Map<string, Promise<Uint8Array | null>>();

async function latestRelease(): Promise<string> {
  if (cachedRelease) return cachedRelease;
  const r = await fetch(OVERTURE_LIST);
  if (!r.ok) throw new Error(`overture list: HTTP ${r.status}`);
  const releases = overtureReleases(await r.text());
  if (!releases.length) throw new Error("no Overture releases");
  cachedRelease = releases[0]!;
  return cachedRelease;
}

async function tileBytes(x14: number, y14: number): Promise<Uint8Array | null> {
  const key = `${x14}/${y14}`;
  let p = cachedTiles.get(key);
  if (!p) {
    p = (async () => {
      const release = await latestRelease();
      const pm = new PmTiles(overtureUrl(release), fetchRange());
      return pm.tile(OVERTURE_Z, x14, y14);
    })();
    p.catch(() => cachedTiles.delete(key));
    cachedTiles.set(key, p);
  }
  return p;
}

export interface BuildingFeature {
  cx: number; cy: number; // local metres (east, -north)
  heading: number; // rotation about Y (radians)
  hu: number; hv: number; // half-extents along u / v (metres)
  height: number; // walls
  roofH: number;
  shape: "flat" | "gabled" | "hipped" | "mansard" | "shed";
  roofColour: number;
  wallColour: number;
  storeys: number;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** the z 14 tile a lon/lat falls in */
export function tileOf(lat: number, lon: number): { x: number; y: number } {
  const n = 2 ** OVERTURE_Z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan(lat * D) + 1 / Math.cos(lat * D)) / Math.PI) / 2) * n);
  return { x, y };
}

/** decode the tile holding (lat, lon) into building features in local scene coords */
export async function decodeBuildings(lat: number, lon: number, lat0: number, lon0: number): Promise<BuildingFeature[]> {
  const { x: x14, y: y14 } = tileOf(lat, lon);
  const bytes = await tileBytes(x14, y14);
  if (!bytes || bytes.byteLength === 0) return [];
  const layers = new VectorTile(new PbfReader(bytes)).layers;
  const layer = layers?.building;
  if (!layer) return [];
  const out: BuildingFeature[] = [];
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i);
    if (f.type !== 3 || f.properties.is_underground === true) continue;
    const polys = classifyRings(f.loadGeometry());
    const outer = polys.map((rings) => rings[0] ?? []).filter((r) => r.length >= 4);
    if (!outer.length) continue;
    const pr = f.properties;
    const e = f.extent;
    const all = outer.flat();
    const geo = (px: number, py: number) => ({
      lon: ((x14 + px / e) / 2 ** OVERTURE_Z) * 360 - 180,
      lat: Math.atan(Math.sinh(Math.PI * (1 - (2 * (y14 + py / e)) / 2 ** OVERTURE_Z))) / D,
    });
    const pts = all.map((v) => {
      const g = geo(v.x, v.y);
      const m = offsetM(lat0, lon0, g.lat, g.lon);
      return [m.x, -m.z] as Pt; // (east, north) for the OBB math
    });
    if (pts.length < 3) continue;
    const b = orientedBox(pts);
    if (b.hu < 1 || b.hv < 1) continue;
    const floors = num(pr.num_floors);
    const top = Math.min(300, Math.max(2, num(pr.height) ?? (floors !== null ? floors * 3.2 + 1 : 6)));
    const rh = num(pr.roof_height);
    const measured = rh !== null && rh > 0 && rh < top - 1;
    const roof = measured ? Math.min(25, rh!) : 2.4; // a plausible ridge when the data gives none
    const given = overtureShape(pr.roof_shape);
    const shape: BuildingFeature["shape"] = given ?? (roof > 1 ? (b.hu > 1.4 * b.hv ? "gabled" : "hipped") : "flat");
    const wallColour = WALL_COLOURS[String(pr.facade_material ?? "")] ?? 0x7a7268;
    const roofColour = colourCode(pr.roof_color) || ROOF_COLOURS[String(pr.roof_material ?? "")] || 0x5a534c;
    out.push({
      cx: b.cx, cy: -b.cy, // scene z = -north
      heading: Math.atan2(b.uy, b.ux),
      hu: b.hu, hv: b.hv,
      height: top - roof,
      roofH: roof,
      shape: shape === "flat" && roof > 1 ? "hipped" : shape,
      roofColour, wallColour,
      storeys: floors !== null && floors > 0 ? Math.min(99, Math.round(floors)) : 0,
    });
  }
  return out;
}

// ---- mesh building ---------------------------------------------------------

function flatSlab(hu: number, hv: number, th: number, y: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(hu * 2, th, hv * 2);
  g.translate(0, y + th / 2, 0);
  return g;
}

/** triangles: (a,b,c) and (a,c,d) */
function tris(pts: number[], ...quads: number[][][]): void {
  for (const q of quads) {
    const [a, b, c, d] = q;
    pts.push(...a, ...b, ...c);
    if (d) pts.push(...a, ...c, ...d);
  }
}
function withUV(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.getAttribute("position").count;
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}

/** a gabled roof: ridge along local X (the long axis), length 2*max(0, hu-hv) */
function gabled(hu: number, hv: number, rise: number, y: number): THREE.BufferGeometry {
  const ridgeHalf = Math.max(0, hu - hv);
  const hy = y + rise;
  const pts: number[] = [];
  tris(pts,
    [[-hu, y, hv], [hu, y, hv], [ridgeHalf, hy, 0], [-ridgeHalf, hy, 0]], // south slope
    [[hu, y, -hv], [-hu, y, -hv], [-ridgeHalf, hy, 0], [ridgeHalf, hy, 0]], // north slope
    [[-hu, y, hv], [-hu, y, -hv], [-ridgeHalf, hy, 0]], // west gable
    [[hu, y, -hv], [hu, y, hv], [ridgeHalf, hy, 0]], // east gable
  );
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  g.computeVertexNormals();
  return withUV(g);
}

/** a hipped roof: short ridge along X, 4 sloped faces */
function hipped(hu: number, hv: number, rise: number, y: number): THREE.BufferGeometry {
  const ridgeHalf = Math.max(0, hu - hv);
  const hy = y + rise;
  const pts: number[] = [];
  tris(pts,
    [[-hu, y, hv], [hu, y, hv], [ridgeHalf, hy, 0], [-ridgeHalf, hy, 0]], // south slope
    [[hu, y, -hv], [-hu, y, -hv], [-ridgeHalf, hy, 0], [ridgeHalf, hy, 0]], // north slope
    [[-hu, y, hv], [-hu, y, -hv], [-ridgeHalf, hy, 0]], // west face
    [[hu, y, -hv], [hu, y, hv], [ridgeHalf, hy, 0]], // east face
  );
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  g.computeVertexNormals();
  return withUV(g);
}

/** a shed (single-slope) roof: low at the south edge, high at the north */
function shed(hu: number, hv: number, rise: number, y: number): THREE.BufferGeometry {
  const hy = y + rise;
  const pts: number[] = [];
  tris(pts,
    [[-hu, y, hv], [hu, y, hv], [hu, hy, -hv], [-hu, hy, -hv]], // slope
    [[-hu, y, hv], [-hu, y, -hv], [-hu, hy, -hv]], // west gable
    [[hu, y, -hv], [hu, y, hv], [hu, hy, -hv]], // east gable
  );
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  g.computeVertexNormals();
  return withUV(g);
}

/** a mansard: steep lower slope to a small rectangle, then a flat top slab */
function mansard(hu: number, hv: number, rise: number, y: number): THREE.BufferGeometry {
  const ridgeHalf = Math.max(0.5, hu - hv * 0.45);
  const lo = rise * 0.72;
  const hw = hv * 0.45;
  const pts: number[] = [];
  tris(pts,
    [[-hu, y, hv], [hu, y, hv], [ridgeHalf, y + lo, hw], [-ridgeHalf, y + lo, hw]], // south
    [[hu, y, -hv], [-hu, y, -hv], [-ridgeHalf, y + lo, -hw], [ridgeHalf, y + lo, -hw]], // north
    [[-hu, y, hv], [-hu, y, -hv], [-ridgeHalf, y + lo, -hw], [-ridgeHalf, y + lo, hw]], // west
    [[hu, y, -hv], [hu, y, hv], [ridgeHalf, y + lo, hw], [ridgeHalf, y + lo, -hw]], // east
  );
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  g.computeVertexNormals();
  withUV(g);
  const top = new THREE.BoxGeometry(ridgeHalf * 2, rise - lo, hw * 2);
  top.translate(0, y + lo + (rise - lo) / 2, 0);
  return mergeGeometries([g, top])!;
}

function roofGeometry(shape: BuildingFeature["shape"], hu: number, hv: number, rise: number, y: number): THREE.BufferGeometry {
  switch (shape) {
    case "gabled": return gabled(hu, hv, rise, y);
    case "hipped": return hipped(hu, hv, rise, y);
    case "shed": return shed(hu, hv, rise, y);
    case "mansard": return mansard(hu, hv, rise, y);
    default: return flatSlab(hu, hv, 0.4, y);
  }
}

/** a merged mesh of all buildings (walls one mesh, roofs another), real-scale metres */
export function buildBuildings(features: BuildingFeature[]): THREE.Group {
  const walls: THREE.BufferGeometry[] = [];
  const roofs: THREE.BufferGeometry[] = [];
  const wallColours: number[] = [];
  const roofColours: number[] = [];
  for (const f of features) {
    const wallH = Math.max(1.5, f.height);
    const wall = new THREE.BoxGeometry(f.hu * 2, wallH, f.hv * 2);
    const m = new THREE.Matrix4()
      .makeTranslation(f.cx, wallH / 2, f.cy)
      .multiply(new THREE.Matrix4().makeRotationY(f.heading));
    wall.applyMatrix4(m);
    // per-vertex colour (walls share one material)
    const n = wall.getAttribute("position").count;
    const cols = new Float32Array(n * 3);
    const c = new THREE.Color(f.wallColour);
    for (let i = 0; i < n; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
    wall.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    walls.push(wall);

    const roof = roofGeometry(f.shape, f.hu, f.hv, Math.max(0.8, f.roofH), wallH);
    roof.applyMatrix4(new THREE.Matrix4().makeTranslation(f.cx, 0, f.cy).multiply(new THREE.Matrix4().makeRotationY(f.heading)));
    const rn = roof.getAttribute("position").count;
    const rc = new Float32Array(rn * 3);
    const rc2 = new THREE.Color(f.roofColour);
    for (let i = 0; i < rn; i++) { rc[i * 3] = rc2.r; rc[i * 3 + 1] = rc2.g; rc[i * 3 + 2] = rc2.b; }
    roof.setAttribute("color", new THREE.BufferAttribute(rc, 3));
    roofs.push(roof);
    wallColours.push(f.wallColour);
    roofColours.push(f.roofColour);
  }
  const group = new THREE.Group();
  group.name = "buildings";
  if (walls.length) {
    const wallMesh = new THREE.Mesh(
      mergeGeometries(walls, false)!,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.02 })
    );
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    group.add(wallMesh);
  }
  if (roofs.length) {
    const roofMesh = new THREE.Mesh(
      mergeGeometries(roofs, false)!,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.12 })
    );
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    group.add(roofMesh);
  }
  return group;
}

/** load + build; null if the archive is unreachable or the area is empty */
export async function loadBuildings(
  lat: number, lon: number, lat0: number, lon0: number,
): Promise<{ group: THREE.Group; count: number } | null> {
  try {
    const features = await decodeBuildings(lat, lon, lat0, lon0);
    // drop the airport's own footprint: anything whose centre is within 900 m of the origin
    const kept = features.filter((f) => Math.hypot(f.cx, f.cy) > 900).slice(0, 500);
    if (!kept.length) return null;
    return { group: buildBuildings(kept), count: kept.length };
  } catch (e) {
    console.warn("buildings: load failed", e);
    return null;
  }
}
