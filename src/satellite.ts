// The same satellite pipeline as black-hole-gpu (src/system/earth-surface.ts): Sentinel-2 colour tiles
// (KTX2, 1024²) + WorldCover classes, served from its assets. Only for its two regions (Bourget, Cévennes) —
// exactly like black-hole-gpu, which has the same bound.
import * as THREE from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

const DEG = 180 / Math.PI;

interface RegionPage { name: string; color: string; cover: string }
interface Region {
  id: string; label: string; west: number; north: number; step: number; columns: number; rows: number;
  pages: RegionPage[];
}

export function surfaceRegion(regions: Region[], lon: number, lat: number): Region | null {
  return regions.find((r) =>
    r.rows * r.columns <= 16 &&
    lon >= r.west && lon < r.west + r.columns * r.step &&
    lat <= r.north && lat > r.north - r.rows * r.step
  ) ?? null;
}

/** Pages of the region as textured ground quads (flat), placed relative to (lat, lon). */
export async function buildSatelliteGround(
  renderer: THREE.WebGLRenderer,
  regions: Region[],
  lat: number,
  lon: number,
): Promise<{ group: THREE.Group; region: Region } | null> {
  const region = surfaceRegion(regions, lon, lat);
  if (!region) return null;
  const loader = new KTX2Loader();
  loader.setTranscoderPath("/basis/");
  loader.detectSupport(renderer);

  const group = new THREE.Group();
  group.name = "satellite-ground";
  const span = 111_195;
  const cosLat = Math.cos(lat / DEG);
  const world = (lon2: number, lat2: number) => ({
    x: (lon2 - lon) * span * cosLat,
    z: -(lat2 - lat) * span, // local +z = south
  });
  let failed = 0;
  const promises: Promise<void>[] = [];
  for (let j = 0; j < region.rows; j++) {
    for (let i = 0; i < region.columns; i++) {
      const page = region.pages[j * region.columns + i];
      if (!page) continue;
      const pageLon0 = region.west + i * region.step;
      const pageLat0 = region.north - (j + 1) * region.step;
      const pageLon1 = region.west + (i + 1) * region.step;
      const pageLat1 = region.north - j * region.step;
      const w = (pageLon1 - pageLon0) * span * cosLat;
      const h = (pageLat1 - pageLat0) * span;
      const c = world((pageLon0 + pageLon1) / 2, (pageLat0 + pageLat1) / 2);
      const geo = new THREE.PlaneGeometry(w, h);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshStandardMaterial({ color: 0x1c2b1c, roughness: 0.95 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(c.x, 0.2, c.z);
      mesh.receiveShadow = true;
      group.add(mesh);
      promises.push(
        loader.loadAsync(`/earth-surface/v1/${region.id}/${page.color}`).then((tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = 8;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.generateMipmaps = true;
          mat.map = tex;
          mat.color.set(0xffffff);
          mat.needsUpdate = true;
        }).catch(() => {
          failed++;
          mesh.visible = false; // drop this quad; the relief underneath shows through
        })
      );
    }
  }
  await Promise.all(promises);
  if (failed > 0) return null; // a page failed — the caller falls back to the relief entirely
  return { group, region };
}
