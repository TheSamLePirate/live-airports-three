import * as THREE from "three";
import { offsetM, type Airfield } from "./runways";

/** Build the 3D airport (ground, runways, apron, terminal, tower) for an airfield. */
export interface RunwayGeom {
  ang: number;        // rotation about Y for the runway's local +Z (le → he)
  len: number;        // [m]
  le: { x: number; z: number };
  he: { x: number; z: number };
}

export function buildAirport(field: Airfield): { group: THREE.Group; center: THREE.Vector3; scale: number; runways: RunwayGeom[] } {
  const group = new THREE.Group();
  const { lat, lon } = field;

  // extents: the longest runway, plus margin
  let maxLen = 500;
  for (const r of field.runways) maxLen = Math.max(maxLen, r.len);
  const span = Math.max(maxLen * 1.7, 2600);

  // ground disc
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(span * 1.35, 96),
    new THREE.MeshStandardMaterial({ color: 0x243420, roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = "ground";
  group.add(ground);

  // runways
  const runwayGeoms: RunwayGeom[] = [];
  for (const rw of field.runways) {
    const { x: leX, z: leZ } = offsetM(lat, lon, rw.lat1, rw.lon1);
    const { x: heX, z: heZ } = offsetM(lat, lon, rw.lat2, rw.lon2);
    const cx = (leX + heX) / 2, cz = (leZ + heZ) / 2;
    const dx = heX - leX, dz = heZ - leZ;
    const len = Math.hypot(dx, dz);
    const ang = Math.atan2(dx, dz); // rotation about Y so the runway's local +Z points to he
    runwayGeoms.push({ ang, len, le: { x: leX, z: leZ }, he: { x: heX, z: heZ } });
    const asphalt = new THREE.Mesh(
      new THREE.BoxGeometry(rw.wid, 2, len),
      new THREE.MeshStandardMaterial({ color: 0x1d1f24, roughness: 0.95 })
    );
    asphalt.position.set(cx, 1, cz);
    asphalt.rotation.y = ang;
    asphalt.receiveShadow = true;
    group.add(asphalt);

    // centreline dashes (local +Z along the runway)
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xf5f0d8 });
    const step = Math.max(len / 12, 120);
    for (let d = -len / 2 + 120; d < len / 2 - 120; d += step) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(4, 90), dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.rotation.z = Math.atan2(dx, dz);
      dash.position.set(cx + Math.sin(ang) * d, 2.15, cz + Math.cos(ang) * d);
      group.add(dash);
    }
    // threshold bars at both ends
    const barMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const s of [-1, 1]) {
      const off = s * (len / 2 - 40);
      for (let i = -2; i <= 2; i++) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(18, 4), barMat);
        bar.rotation.x = -Math.PI / 2;
        bar.rotation.z = Math.atan2(dx, dz);
        bar.position.set(
          cx + Math.sin(ang) * off + Math.cos(ang) * i * (rw.wid / 5),
          2.15,
          cz + Math.cos(ang) * off - Math.sin(ang) * i * (rw.wid / 5)
        );
        group.add(bar);
      }
    }
    // edge lights if lit
    if (rw.lit) {
      const lightMat = new THREE.MeshBasicMaterial({ color: 0xfff6c8 });
      for (let d = -len / 2; d <= len / 2; d += Math.max(len / 16, 80)) {
        for (const s of [-1, 1]) {
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(3.5, 6, 6), lightMat);
          bulb.position.set(
            cx + Math.sin(ang) * d + Math.cos(ang) * s * (rw.wid / 2 + 6),
            4,
            cz + Math.cos(ang) * d - Math.sin(ang) * s * (rw.wid / 2 + 6)
          );
          group.add(bulb);
        }
      }
    }
  }

  // apron + terminal (south-east of the first runway)
  const first = field.runways[0];
  const apronOffset = first
    ? Math.max(first.len * 0.7, 900)
    : 1200;
  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(1100, 2, 420),
    new THREE.MeshStandardMaterial({ color: 0x2b2e35, roughness: 0.9 })
  );
  apron.position.set(apronOffset, 0.6, 0);
  apron.receiveShadow = true;
  group.add(apron);
  const terminal = new THREE.Mesh(
    new THREE.BoxGeometry(760, 95, 190),
    new THREE.MeshStandardMaterial({ color: 0x3d4550, roughness: 0.55, metalness: 0.35 })
  );
  terminal.position.set(apronOffset, 48, 250);
  terminal.castShadow = true;
  group.add(terminal);
  const tower = new THREE.Mesh(
    new THREE.CylinderGeometry(10, 15, 190, 14),
    new THREE.MeshStandardMaterial({ color: 0x4a5461, roughness: 0.5, metalness: 0.3 })
  );
  tower.position.set(apronOffset + 480, 95, 60);
  tower.castShadow = true;
  group.add(tower);
  const cab = new THREE.Mesh(
    new THREE.CylinderGeometry(18, 18, 24, 14),
    new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.15, metalness: 0.9, emissive: 0x2a4a5a, emissiveIntensity: 0.4 })
  );
  cab.position.set(apronOffset + 480, 200, 60);
  cab.castShadow = true;
  group.add(cab);

  const center = new THREE.Vector3(0, 0, 0);
  return { group, center, scale: span, runways: runwayGeoms };
}
