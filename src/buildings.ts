// Overture Maps buildings (PLAN-BATIMENTS-AAA B1-B3 adapted to our stack):
// B1 (silhouettes) + B2 (coverage/roof material split) + B3 (windows, parapet, AO).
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
  roofKind: "tile" | "metal" | "flat"; // from roof_material (B2: coverage)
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
    const roofMat = String(pr.roof_material ?? "");
    const roofKind: BuildingFeature["roofKind"] =
      /zinc|metal|copper|aluminium|aluminum/i.test(roofMat) ? "metal"
      : /concrete|gravel|tar|asbestos|eternit|flat/i.test(roofMat) ? "flat"
      : "tile";
    const roofColour = colourCode(pr.roof_color) || ROOF_COLOURS[roofMat] || 0x5a534c;
    out.push({
      cx: b.cx, cy: -b.cy, // scene z = -north
      heading: Math.atan2(b.uy, b.ux),
      hu: b.hu, hv: b.hv,
      height: top - roof,
      roofH: roof,
      shape: shape === "flat" && roof > 1 ? "hipped" : shape,
      roofKind: shape === "flat" ? "flat" : roofKind,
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
  return mergeGeometries([g, top.toNonIndexed()])!;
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

/** deterministic hash for per-window / per-building variation */
function hash3(a: number, b: number, c: number): number {
  let h = (a * 374761393 + b * 668265263 + c * 2246822519) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

/** non-indexed, compatible attribute set for merging */
function nr(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  return out;
}

function colourize(g: THREE.BufferGeometry, r: number, gg: number, b: number, ao = 1): THREE.BufferGeometry {
  const n = g.getAttribute("position").count;
  const cols = new Float32Array(n * 3);
  const pos = g.getAttribute("position");
  for (let i = 0; i < n; i++) {
    const y = pos.getY(i);
    const ao2 = ao * (y < 0.9 ? 0.68 + 0.32 * Math.max(0, y) / 0.9 : 1); // cheap occlusion at the base
    cols[i * 3] = r * ao2; cols[i * 3 + 1] = gg * ao2; cols[i * 3 + 2] = b * ao2;
  }
  g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  return g;
}

/** two triangles (a,b,c) and (a,c,d) written into pts; normals/colors per vertex */
function pushQuad(pts: number[], nor: number[], col: number[], a: number[], b: number[], c: number[], d: number[], n: number[], brightness: number): void {
  pts.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < 6; i++) {
    nor.push(n[0], n[1], n[2]);
    col.push(brightness, brightness, brightness);
  }
}

/**
 * facade windows for one building, in the building's LOCAL frame
 * (u along the heading axis, v perpendicular, y up). Long faces: horizontal
 * axis = u; short faces: horizontal axis = v. Caller rotates/translates.
 */
function facadeWindows(f: BuildingFeature, seed: number): { positions: number[]; normals: number[]; colors: number[] } {
  const pts: number[] = [], nor: number[] = [], col: number[] = [];
  const wallH = Math.max(1.5, f.height);
  const nFloors = Math.max(1, Math.round(wallH / 3.1));
  const floorH = wallH / nFloors;
  const maxY = wallH - 0.25;
  const longTrav = Math.max(1, Math.round((2 * f.hu) / 3.2));
  const shortTrav = Math.max(1, Math.round((2 * f.hv) / 3.2));
  for (let side = -1; side <= 1; side += 2) {
    // long faces (v = side * hv, normal = side * v)
    const lstep = (2 * f.hu) / longTrav;
    for (let i = 0; i < longTrav; i++) {
      const u0 = -f.hu + lstep * i + lstep * 0.24, u1 = -f.hu + lstep * (i + 1) - lstep * 0.24;
      if (u1 - u0 < 0.4) continue;
      for (let fl = 0; fl < nFloors; fl++) {
        const cy = floorH * (fl + 0.55);
        if (cy + 0.8 > maxY) continue;
        const brightness = 0.72 + 0.28 * hash3(seed, i, fl);
        const vOut = side * (f.hv + 0.06);
        pushQuad(pts, nor, col,
          [u0, cy - 0.7, vOut], [u1, cy - 0.7, vOut], [u1, cy + 0.7, vOut], [u0, cy + 0.7, vOut],
          [0, 0, side], brightness);
      }
    }
    // short faces (u = side * hu, normal = side * u)
    const sstep = (2 * f.hv) / shortTrav;
    for (let i = 0; i < shortTrav; i++) {
      const v0 = -f.hv + sstep * i + sstep * 0.24, v1 = -f.hv + sstep * (i + 1) - sstep * 0.24;
      if (v1 - v0 < 0.4) continue;
      for (let fl = 0; fl < nFloors; fl++) {
        const cy = floorH * (fl + 0.55);
        if (cy + 0.8 > maxY) continue;
        const brightness = 0.72 + 0.28 * hash3(seed + 17, i + 31, fl);
        const uOut = side * (f.hu + 0.06);
        pushQuad(pts, nor, col,
          [uOut, cy - 0.7, v0], [uOut, cy - 0.7, v1], [uOut, cy + 0.7, v1], [uOut, cy + 0.7, v0],
          [side, 0, 0], brightness);
      }
    }
  }
  return { positions: pts, normals: nor, colors: col };
}

/** a merged mesh of all buildings: walls+parapet (one), roofs (per coverage kind), windows (one) */
export function buildBuildings(features: BuildingFeature[]): THREE.Group {
  const walls: THREE.BufferGeometry[] = [];
  const roofs: Record<"tile" | "metal" | "flat", THREE.BufferGeometry[]> = { tile: [], metal: [], flat: [] };
  const winPts: number[] = [], winNor: number[] = [], winCol: number[] = [];

  for (let i = 0; i < features.length; i++) {
    const f = features[i]!;
    const wallH = Math.max(1.5, f.height);
    const rotY = new THREE.Matrix4().makeRotationY(f.heading);
    const rot3 = new THREE.Matrix3().getNormalMatrix(rotY);
    const trans = new THREE.Matrix4().makeTranslation(f.cx, 0, f.cy);
    const worldM = trans.clone().multiply(rotY);

    // walls
    const wall = new THREE.BoxGeometry(f.hu * 2, wallH, f.hv * 2);
    wall.translate(0, wallH / 2, 0);
    const wc = new THREE.Color(f.wallColour);
    colourize(wall, wc.r, wc.g, wc.b);
    wall.applyMatrix4(worldM);
    walls.push(nr(wall));

    // eaves ledge (thin proud band at the top of the walls)
    const ledge = new THREE.BoxGeometry(f.hu * 2 + 0.34, 0.24, f.hv * 2 + 0.34);
    ledge.translate(0, wallH - 0.12, 0);
    colourize(ledge, wc.r * 1.05, wc.g * 1.05, wc.b * 1.05, 1);
    ledge.applyMatrix4(worldM);
    walls.push(nr(ledge));

    // acrotère (parapet) for flat roofs
    if (f.shape === "flat") {
      const t = 0.16, h = 0.55;
      const parts: [number, number, number, number][] = [
        [0, f.hv - t / 2, f.hu * 2 + t, t],
        [0, -(f.hv - t / 2), f.hu * 2 + t, t],
        [f.hu - t / 2, 0, t, f.hv * 2 - t],
        [-(f.hu - t / 2), 0, t, f.hv * 2 - t],
      ];
      for (const [ox, oz, w, d] of parts) {
        const p = new THREE.BoxGeometry(w, h, d);
        p.translate(ox, wallH + h / 2, oz);
        colourize(p, wc.r * 1.07, wc.g * 1.07, wc.b * 1.07, 1);
        p.applyMatrix4(worldM);
        walls.push(nr(p));
      }
    }

    // roof
    const roof = roofGeometry(f.shape, f.hu, f.hv, Math.max(0.8, f.roofH), wallH);
    const rc = new THREE.Color(f.roofColour);
    colourize(roof, rc.r, rc.g, rc.b, 1);
    roof.applyMatrix4(worldM);
    roofs[f.roofKind].push(nr(roof));

    // windows (only within 700 m of the origin — beyond that they are subpixel)
    if (Math.hypot(f.cx, f.cy) < 2500) {
      const { positions, normals, colors } = facadeWindows(f, i * 97 + 7);
      const n = positions.length / 3;
      const v = new THREE.Vector3(), vn = new THREE.Vector3();
      for (let k = 0; k < n; k++) {
        v.set(positions[k * 3]!, positions[k * 3 + 1]!, positions[k * 3 + 2]!).applyMatrix4(rotY).add(new THREE.Vector3(f.cx, 0, f.cy));
        winPts.push(v.x, v.y, v.z);
        vn.set(normals[k * 3]!, normals[k * 3 + 1]!, normals[k * 3 + 2]!).applyMatrix3(rot3).normalize();
        winNor.push(vn.x, vn.y, vn.z);
        winCol.push(colors[k * 3]!, colors[k * 3 + 1]!, colors[k * 3 + 2]!);
      }
    }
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
  const roofMats = {
    tile: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.08 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.55 }),
    flat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.05 }),
  } as const;
  for (const kind of ["tile", "metal", "flat"] as const) {
    const list = roofs[kind];
    if (!list.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(list, false)!, roofMats[kind]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (winPts.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(winPts, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(winNor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(winCol, 3));
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      vertexColors: true, color: 0x8fa6b4, roughness: 0.16, metalness: 0.78,
    }));
    mesh.receiveShadow = true;
    group.add(mesh);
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
