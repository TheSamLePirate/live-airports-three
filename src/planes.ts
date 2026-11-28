// 3D aircraft animating along the real runways — takeoff / landing loop.
import * as THREE from "three";
import type { RunwayGeom } from "./airport";

const BODY = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: 0.35, metalness: 0.55 });
const STRIPE = new THREE.MeshStandardMaterial({ color: 0x1f4f9e, roughness: 0.5, metalness: 0.3 });
const DARK = new THREE.MeshStandardMaterial({ color: 0x2b323c, roughness: 0.6, metalness: 0.4 });

function buildAircraft(): THREE.Group {
  const a = new THREE.Group();
  // fuselage
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 34, 10), BODY);
  fus.rotation.x = Math.PI / 2; // axis along Z
  a.add(fus);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(2.4, 8, 10), BODY);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 21;
  a.add(nose);
  // cockpit glass
  const cockpit = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), DARK);
  cockpit.position.set(0, 1.2, 16.5);
  cockpit.scale.set(1, 0.7, 1.6);
  a.add(cockpit);
  // wings
  const wing = new THREE.Mesh(new THREE.BoxGeometry(34, 0.9, 5.4), STRIPE);
  wing.position.set(0, 0.4, -2);
  a.add(wing);
  // tail fin + horizontal stabilizer
  const fin = new THREE.Mesh(new THREE.BoxGeometry(1.2, 7, 5), STRIPE);
  fin.position.set(0, 4.2, -14);
  a.add(fin);
  const stab = new THREE.Mesh(new THREE.BoxGeometry(10, 0.7, 3.4), BODY);
  stab.position.set(0, 1.2, -14.5);
  a.add(stab);
  // engines
  for (const s of [-1, 1]) {
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 6, 8), DARK);
    eng.rotation.x = Math.PI / 2;
    eng.position.set(s * 9.5, -0.7, -2);
    a.add(eng);
  }
  // nav lights
  const navL = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff2244 }));
  navL.position.set(-17, 0.6, -2);
  const navR = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 6), new THREE.MeshBasicMaterial({ color: 0x22ff55 }));
  navR.position.set(17, 0.6, -2);
  a.add(navL, navR);
  a.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; } });
  return a;
}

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
export function createPlanes(runways: RunwayGeom[]): { group: THREE.Group; update(dt: number): void } {
  const group = new THREE.Group();
  group.name = "planes";
  const planes: Plane[] = [];
  const limit = Math.min(runways.length, 3);
  for (let i = 0; i < limit; i++) {
    const geom = runways[i]!;
    const p = buildAircraft();
    p.scale.setScalar(1.6); // visual scale — not to-scale (airport is ~km, planes ~60m)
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
      const { ang, len, le, he } = pl.geom;
      const dirX = Math.sin(ang), dirZ = Math.cos(ang); // unit vector le → he
      const progress = (pl.t % pl.duration) / pl.duration;
      const isTakeoff = pl.phase === "takeoff";

      // dist = distance along le → he (negative = behind le); y = height above runway
      let dist: number, y: number, pitch: number;
      if (isTakeoff) {
        if (progress < 0.4) {
          const e = progress / 0.4;
          dist = len * (0.06 + 0.9 * e * e);
          y = 7; pitch = 0;
        } else {
          const e = (progress - 0.4) / 0.6;
          dist = len * (0.96 + 1.15 * e);
          y = 7 + (e * e) * 1100;
          pitch = 0.18 + e * 0.32; // nose up
        }
      } else {
        if (progress < 0.45) {
          const e = progress / 0.45;
          dist = len * (-0.45 + 0.5 * e);
          y = 1000 - (e * e) * 930;
          pitch = -0.12; // nose slightly down
        } else {
          const e = (progress - 0.45) / 0.55;
          dist = len * (0.05 + 0.55 * e);
          y = 7; pitch = 0;
        }
      }

      pl.group.position.set(le.x + dirX * dist, y, le.z + dirZ * dist);
      pl.group.rotation.set(0, ang, 0);
      pl.group.rotateX(-pitch);
      pl.group.rotateZ(isTakeoff ? 0.05 * Math.sin(pl.t * 0.6) : -0.06 * Math.sin(pl.t * 0.5));
    }
  };
  return { group, update, planes };
}
