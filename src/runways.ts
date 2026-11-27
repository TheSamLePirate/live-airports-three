// Port of black-hole-gpu/src/world/runways.ts (pure functions — read-only source, not modified).
// The world's airfields and runways: OurAirports (public domain), tiles 5° × 5°.

export type Surface = "paved" | "grass" | "dirt" | "water" | "snow" | "unknown";
const SURFACES: Surface[] = ["paved", "grass", "dirt", "water", "snow", "unknown"];

export interface Runway {
  le: string;
  he: string;
  lat1: number;
  lon1: number;
  lat2: number;
  lon2: number;
  hdg: number;
  len: number;
  wid: number;
  surface: Surface;
  lit: boolean;
  elev1: number;
  elev2: number;
  approx: boolean;
}

export interface Airfield {
  ident: string;
  icao: string;
  iata: string;
  name: string;
  kind: string;
  lat: number;
  lon: number;
  elev: number;
  city: string;
  scheduled: boolean;
  runways: Runway[];
}

const WGS84_A = 6378137, WGS84_F = 1 / 298.257223563;

function geodeticToCart(a: number, f: number, lat: number, lon: number, h: number): number[] {
  const s = Math.sin(lat), c = Math.cos(lat), e2 = f * (2 - f);
  const N = a / Math.sqrt(1 - e2 * s * s);
  return [
    (N + h) * c * Math.cos(lon),
    (N + h) * c * Math.sin(lon),
    (N * (1 - e2) + h) * s,
  ];
}

/** True heading [°] and chord length [m] between two thresholds (WGS84 ellipsoid). */
export function runwayAxis(lat1: number, lon1: number, lat2: number, lon2: number): { hdg: number; len: number } | null {
  const D = Math.PI / 180;
  const a = geodeticToCart(WGS84_A, WGS84_F, lat1 * D, lon1 * D, 0),
    b = geodeticToCart(WGS84_A, WGS84_F, lat2 * D, lon2 * D, 0);
  const d = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
  const len = Math.hypot(d[0]!, d[1]!, d[2]!);
  if (!(len > 200)) return null;
  const la = lat1 * D, lo = lon1 * D;
  const north = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
  const east = [-Math.sin(lo), Math.cos(lo), 0];
  const dot = (u: number[], v: number[]) => u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!;
  const hdg = Math.atan2(dot(d, east), dot(d, north)) / D;
  return { hdg: ((hdg % 360) + 360) % 360, len };
}

type Raw = [string, string, string, string, number, number, number, number, string, number, number[][], string[]];

export function decodeTile(json: { v: number; a: Raw[] }): Airfield[] {
  return json.a.map((r) => ({
    ident: r[0],
    icao: r[1] || r[0],
    iata: r[2],
    name: r[3],
    kind: ["large", "medium", "small", "seaplane", "heliport"][r[4]] ?? "small",
    lat: r[5] / 1e5,
    lon: r[6] / 1e5,
    elev: r[7],
    city: r[8],
    scheduled: r[9] === 1,
    runways: r[10].map((w, k) => {
      const [le = "", he = ""] = (r[11][k] ?? "/").split("/");
      const ax = w[11] === 1 ? null : runwayAxis(w[0]! / 1e5, w[1]! / 1e5, w[2]! / 1e5, w[3]! / 1e5);
      return {
        le, he,
        lat1: w[0]! / 1e5, lon1: w[1]! / 1e5,
        lat2: w[2]! / 1e5, lon2: w[3]! / 1e5,
        hdg: ax ? Math.round(ax.hdg * 100) / 100 : w[4]! / 10,
        len: ax ? Math.round(ax.len) : w[5]!,
        wid: w[6]!,
        surface: SURFACES[w[7]!] ?? "unknown",
        lit: w[8] === 1,
        elev1: w[9]!,
        elev2: w[10]!,
        approx: w[11] === 1,
      };
    }),
  }));
}

export const tileKey = (lat: number, lon: number) =>
  `${Math.floor(lat / 5)}_${Math.floor((((((lon + 180) % 360) + 360) % 360) - 180) / 5)}`;

let idents: Record<string, [number, number]> | null = null;

/** An airfield by any of its codes (ICAO, the local ident, IATA) — fetched from idents.json. */
export async function fieldByCode(code: string, base = "runways/v1/"): Promise<Airfield | null> {
  const c = code.trim().toUpperCase();
  if (!c) return null;
  if (!idents) {
    const j = await fetch(`${base}idents.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!j) return null;
    idents = j as Record<string, [number, number]>;
  }
  const p = idents?.[c];
  if (!p) return null;
  const tile = tileKey(p[0] / 1e4, p[1] / 1e4);
  const j = await fetch(`${base}t${tile}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!j) return null;
  const fields = decodeTile(j);
  return fields.find((f) => f.ident === c || f.icao === c || f.iata === c) ?? null;
}

/** Equirectangular offset [m] of a point relative to a reference place. */
export function offsetM(lat0: number, lon0: number, lat: number, lon: number): { x: number; z: number } {
  const dLon = ((((lon - lon0) + 540) % 360) - 180);
  const x = dLon * 111_195 * Math.cos(((lat0 + lat) * Math.PI) / 360);
  const y = (lat - lat0) * 111_195;
  return { x, z: -y };
}
