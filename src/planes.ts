// 3D aircraft animating along the real runways — takeoff / landing loop.
// The aircraft are the real meshes from black-hole-gpu's assets/traffic/*.bin (+ *.jpg),
// in the ship's frame (x left, y up, z nose) at real size. Falls back to a procedural
// airframe when no real asset loaded.
import * as THREE from "three";
import type { RunwayGeom } from "./airport";
import { makeFallbackAsset, type AircraftAsset } from "./aircraft";

const FALLBACK = makeFallbackAsset();

interface Plane {
  id: string;
  group: THREE.Group;
  geom: RunwayGeom;
  phase: "takeoff" | "landing";
  t: number;        // loop time
  duration: number; // seconds per loop
  prev: THREE.Vector3;
}

/** One aircraft per runway (up to 3), each alternating takeoff/landing on a loop. */
export function createPlanes(runways: RunwayGeom[], assets: AircraftAsset[] = []): { group: THREE.Group; update(dt: number): void; planes: Plane[] } {
  const group = new THREE.Group();
  group.name = "planes";
  const planes: Plane[] = [];
  const limit = Math.min(runways.length, 3);
  const pool = assets.length > 0 ? assets : [FALLBACK];
  for (let i = 0; i < limit; i++) {
    const geom = runways[i]!;
    const asset = pool[i % pool.length]!;
    const p = new THREE.Group();
    const mesh = new THREE.Mesh(asset.geometry, asset.material);
    mesh.castShadow = true;
    mesh.name = "airframe";
    p.add(mesh);
    // nav lights (kept for the procedural fallback too)
    const navL = new THREE.Mesh(new THREE.SphereGeometry(0.6, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff2244 }));
    const navR = new THREE.Mesh(new THREE.SphereGeometry(0.6, 6, 6), new THREE.MeshBasicMaterial({ color: 0x22ff55 }));
    const wingX = (asset.hi[0] - asset.lo[0]) / 2;
    navL.position.set(-wingX, 0, 0);
    navR.position.set(wingX, 0, 0);
    p.add(navL, navR);
    // visual scale — not to-scale (airport is ~km, planes ~60m)
    const scale = 1.6;
    p.scale.setScalar(scale);
    // mesh frame: x left, y up, z nose; y = gear-bottom height above the runway at ground level
    const groundLift = -asset.lo[1] * scale;
    p.userData.groundLift = groundLift;
    group.add(p);
    planes.push({
      id: `plane-${i}`,
      group: p, geom,
      phase: i % 2 === 0 ? "takeoff" : "landing",
      t: -(i * 11) % 22,
      duration: 34,
      prev: new THREE.Vector3(),
    });
  }

  const update = (dt: number) => {
    for (const pl of planes) {
      pl.t += dt;
      if (pl.t < 0) { pl.group.visible = false; continue; }
      pl.prev.copy(pl.group.position);
      pl.group.visible = true;
      const { ang, len, le } = pl.geom;
      const dirX = Math.sin(ang), dirZ = Math.cos(ang); // unit vector le → he
      const progress = (pl.t % pl.duration) / pl.duration;
      const isTakeoff = pl.phase === "takeoff";
      const groundLift = pl.group.userData.groundLift as number;

      // dist = distance along le → he (negative = behind le); y = height above runway
      let dist: number, y: number, pitch: number;
      if (isTakeoff) {
        if (progress < 0.4) {
          const e = progress / 0.4;
          dist = len * (0.06 + 0.9 * e * e);
          y = 2; pitch = 0;
        } else {
          const e = (progress - 0.4) / 0.6;
          dist = len * (0.96 + 1.15 * e);
          y = 2 + (e * e) * 1100;
          pitch = 0.18 + e * 0.32; // nose up
        }
      } else {
        if (progress < 0.45) {
          const e = progress / 0.45;
          dist = len * (-0.45 + 0.5 * e);
          y = 1000 - (e * e) * 980;
          pitch = -0.12; // nose slightly down
        } else {
          const e = (progress - 0.45) / 0.55;
          dist = len * (0.05 + 0.55 * e);
          y = 2; pitch = 0;
        }
      }

      pl.group.position.set(le.x + dirX * dist, y + groundLift, le.z + dirZ * dist);
      pl.group.rotation.set(0, ang, 0);
      pl.group.rotateX(-pitch);
      pl.group.rotateZ(isTakeoff ? 0.05 * Math.sin(pl.t * 0.6) : -0.06 * Math.sin(pl.t * 0.5));
    }
  };
  return { group, update, planes };
}
