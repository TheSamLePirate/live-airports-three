// The real traffic airliners from black-hole-gpu (read-only): assets/traffic/*.bin + *.jpg —
// the A320 and the Boeing 737-800 / 747-400 / 777 / 777W / CRJ-900, in the ship's frame
// (x left, y up, z nose), at real size. Loaded once, shared by the plane instances.
import * as THREE from "three";
import { loadTrfc, trfcGeometry, type TrfcMesh } from "./trfc";

export type AircraftId = "a320" | "crj900" | "b738" | "b744" | "b772" | "b77w";

export interface AircraftAsset {
  id: AircraftId;
  label: string;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  /** mesh bounds in metres (x left, y up, z nose) */
  lo: [number, number, number];
  hi: [number, number, number];
}

const SOURCES: Record<AircraftId, { bin: string; jpg: string; label: string }> = {
  a320: { bin: "/traffic/a320.bin", jpg: "/traffic/a320.jpg", label: "Airbus A320" },
  crj900: { bin: "/traffic/crj-fg/crj900.bin", jpg: "/traffic/crj-fg/crj900.jpg", label: "Bombardier CRJ-900" },
  b738: { bin: "/traffic/boeing/b738.bin", jpg: "/traffic/boeing/737-800.jpg", label: "Boeing 737-800" },
  b744: { bin: "/traffic/boeing/b744.bin", jpg: "/traffic/boeing/747-400.jpg", label: "Boeing 747-400" },
  b772: { bin: "/traffic/boeing/b772.bin", jpg: "/traffic/boeing/777.jpg", label: "Boeing 777" },
  b77w: { bin: "/traffic/boeing/b77w.bin", jpg: "/traffic/boeing/777.jpg", label: "Boeing 777-300ER" },
};

const textureLoader = new THREE.TextureLoader();

async function loadMap(url: string): Promise<THREE.Texture | null> {
  try {
    const tex = await new Promise<THREE.Texture>((resolve, reject) => {
      textureLoader.load(
        url,
        (t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          t.anisotropy = 4;
          resolve(t);
        },
        undefined,
        reject,
      );
    });
    return tex;
  } catch {
    return null; // no map: the material falls back to a plain colour
  }
}

async function loadOne(id: AircraftId): Promise<AircraftAsset | null> {
  const src = SOURCES[id];
  try {
    const [mesh, map] = await Promise.all([loadTrfc(src.bin), loadMap(src.jpg)]);
    const geometry = trfcGeometry(mesh);
    const material = new THREE.MeshStandardMaterial({
      color: map ? 0xffffff : 0xdfe6ee,
      map: map ?? undefined,
      roughness: 0.42,
      metalness: 0.35,
      side: THREE.FrontSide,
    });
    if (!map) material.color.set(0xcfd6dd);
    return { id, label: src.label, geometry, material, lo: mesh.lo, hi: mesh.hi };
  } catch {
    return null; // a failed mesh is skipped — the plane falls back to procedural
  }
}

/** Load every aircraft asset (failures are skipped, not fatal). */
export async function loadAircraftAssets(): Promise<AircraftAsset[]> {
  const ids = Object.keys(SOURCES) as AircraftId[];
  const results = await Promise.all(ids.map(loadOne));
  return results.filter((a): a is AircraftAsset => a !== null);
}

/** A plane-shaped procedural fallback (used when no asset loads). */
export function makeFallbackAsset(): AircraftAsset {
  const a = new THREE.Group();
  const BODY = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: 0.35, metalness: 0.55 });
  const DARK = new THREE.MeshStandardMaterial({ color: 0x2b323c, roughness: 0.6, metalness: 0.4 });
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 34, 10), BODY);
  fus.rotation.x = Math.PI / 2;
  a.add(fus);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(2.4, 8, 10), BODY);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 21;
  a.add(nose);
  const cockpit = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), DARK);
  cockpit.position.set(0, 1.2, 16.5);
  cockpit.scale.set(1, 0.7, 1.6);
  a.add(cockpit);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(34, 0.9, 5.4), BODY);
  wing.position.set(0, 0.4, -2);
  a.add(wing);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(1.2, 7, 5), BODY);
  fin.position.set(0, 4.2, -14);
  a.add(fin);
  const stab = new THREE.Mesh(new THREE.BoxGeometry(10, 0.7, 3.4), BODY);
  stab.position.set(0, 1.2, -14.5);
  a.add(stab);
  for (const s of [-1, 1]) {
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 6, 8), DARK);
    eng.rotation.x = Math.PI / 2;
    eng.position.set(s * 9.5, -0.7, -2);
    a.add(eng);
  }
  // merge into one geometry (world-space = group-local here)
  const geo = new THREE.BufferGeometry();
  let idxCount = 0;
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  a.updateMatrixWorld(true);
  a.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    const u = g.getAttribute("uv");
    const base = pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) idx.push(base + i);
    idxCount += g.index ? g.index.count : p.count;
  });
  const pg = new THREE.BufferGeometry();
  pg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
  pg.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nrm), 3));
  pg.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uv), 2));
  pg.setIndex(idx);
  const box = new THREE.Box3().setFromBufferAttribute(pg.getAttribute("position") as THREE.BufferAttribute);
  return {
    id: "a320",
    label: "Aircraft (procedural)",
    geometry: pg,
    material: BODY,
    lo: [box.min.x, box.min.y, box.min.z],
    hi: [box.max.x, box.max.y, box.max.z],
  };
}
