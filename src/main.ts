import * as THREE from "three";
import { fieldByCode } from "./runways";
import { buildAirport } from "./airport";
import { loadRelief } from "./relief";
import { loadBuildings } from "./buildings";
import { createPlanes } from "./planes";
import { AirportDirector, type Lander, type RunwayWay } from "./director";
import type { RunwayGeom } from "./airport";
import { buildSatelliteGround } from "./satellite";

interface Region { id: string; label: string; west: number; north: number; step: number; columns: number; rows: number; pages: { name: string; color: string; cover: string }[] }

const app = document.getElementById("app")!;
const status = document.getElementById("status")!;
const ident = (new URLSearchParams(location.search).get("ident") || "LFPG").toUpperCase();

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d1826);
scene.fog = new THREE.FogExp2(0x0d1826, 0.00045);

const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 1, 60000);

const hemi = new THREE.HemisphereLight(0xbcd6ff, 0x20301c, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
sun.position.set(1800, 2600, 900);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 100;
sun.shadow.camera.far = 9000;
sun.shadow.camera.left = -3200;
sun.shadow.camera.right = 3200;
sun.shadow.camera.top = 3200;
sun.shadow.camera.bottom = -3200;
scene.add(sun);

let airportGroup: THREE.Group | null = null;
let currentPlanes: { update(dt: number): void; planes: any[] } | null = null;
let currentWay: RunwayWay | null = null;

function wayFor(geom: RunwayGeom): RunwayWay {
  const d = [Math.sin(geom.ang), 0, Math.cos(geom.ang)] as [number, number, number];
  const r = [Math.cos(geom.ang), 0, -Math.sin(geom.ang)] as [number, number, number];
  return { o: [0, 0, 0], d, r, up: [0, 1, 0], len: geom.len, name: "" };
}

const director = new AirportDirector();
director.mode = (new URLSearchParams(location.search).get("cam") as any) || "cinema";

async function loadAirport() {
  status.textContent = `loading ${ident}…`;
  const field = await fieldByCode(ident);
  if (!field) {
    status.textContent = `${ident} not found — try ?ident=EHAM, LFPG, KATL, KORD…`;
    return;
  }
  const { group, scale, runways: runwayGeoms } = buildAirport(field);
  if (airportGroup) scene.remove(airportGroup);
  airportGroup = group;
  const planes = createPlanes(runwayGeoms);
  group.add(planes.group);
  currentPlanes = planes;
  currentWay = wayFor(runwayGeoms[0]!);
  scene.add(group);
  // satellite ground (Sentinel-2 ktx2, black-hole-gpu's data pipeline) when the region has one;
  // otherwise the Mapterhorn relief mesh — either replaces the flat disc once in
  const trySatellite = async (): Promise<boolean> => {
    try {
      const manifest = await fetch("/earth-surface/manifest.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!manifest?.regions) return false;
      const sat = await buildSatelliteGround(renderer, manifest.regions as Region[], field.lat, field.lon);
      if (!sat) return false;
      const old = airportGroup!.children.find((c) => c.name === "ground");
      if (old) airportGroup!.remove(old);
      airportGroup!.add(sat.group);
      status.textContent = `${field.name} (${field.ident}) · ${sat.region.label} satellite · ${field.runways.length} runway${field.runways.length > 1 ? "s" : ""} · three ${THREE.REVISION}`;
      return true;
    } catch { return false; }
  };
  trySatellite().then((ok) => {
    if (ok) return;
    loadRelief(field.lat, field.lon, scale, field.elev).then((mesh) => {
      if (!airportGroup) return;
      const old = airportGroup.children.find((c) => c.name === "ground");
      if (old) airportGroup.remove(old);
      airportGroup.add(mesh);
    }).catch(() => {});
  });
  status.textContent = `${field.name} (${field.ident}) · ${field.runways.length} runway${field.runways.length > 1 ? "s" : ""} · three ${THREE.REVISION}`;

  // Overture Maps buildings around the airport (real data, decoded client-side)
  loadBuildings(field.lat, field.lon, field.lat, field.lon).then((b) => {
    if (!b || !airportGroup) return;
    airportGroup.add(b.group);
    status.textContent += ` · ${b.count} buildings`;
  }).catch(() => {});
}

// debug/inspection hook (harmless in production)
(window as any).__setCam = (x: number, y: number, z: number, tx = 0, ty = 0, tz = 0) => {
  camera.position.set(x, y, z);
  camera.fov = 50;
  camera.updateProjectionMatrix();
  camera.lookAt(tx, ty, tz);
  (window as any).__holdCam = true;
};
(window as any).__cameraPos = () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z, fov: camera.fov });
(window as any).__satellite = () => {
  const g = scene.getObjectByName("satellite-ground");
  if (!g) return null;
  return g.children.map((c: any) => ({
    name: c.name,
    hasMap: !!(c.material && c.material.map),
    mapFormat: c.material && c.material.map ? c.material.map.format : null,
    mapType: c.material && c.material.map ? String(c.material.map.type) : null,
    color: c.material ? c.material.color.getHex() : null,
  })).slice(0, 6);
};
(window as any).__sceneInfo = () => {
  const b = scene.getObjectByName("buildings");
  let tris = 0;
  if (b) b.traverse((o: any) => { if (o.geometry) tris += o.geometry.getAttribute("position").count / 3; });
  return { buildings: b ? "present" : "missing", triangles: tris, children: scene.children.length };
};

const clock = new THREE.Clock();
const _aim = new THREE.Vector3();
const _up = new THREE.Vector3();
const _eye = new THREE.Vector3();
function tick() {
  const dt = Math.min(clock.getDelta(), 0.1);
  currentPlanes?.update(dt);

  // the director: film the first visible plane (or the tower view down the approach)
  const planes = currentPlanes?.planes ?? [];
  const filmed = planes.find((p) => p.group.visible && p.t >= 0) ?? null;
  director.follow(filmed ? filmed.id : "");
  let L: Lander | null = null;
  if (filmed && currentWay) {
    const geom = filmed.geom as RunwayGeom;
    currentWay = wayFor(geom);
    const dirX = Math.sin(geom.ang), dirZ = Math.cos(geom.ang);
    const rX = Math.cos(geom.ang), rZ = -Math.sin(geom.ang);
    const progress = (filmed.t % filmed.duration) / filmed.duration;
    const eta = (filmed.phase === "takeoff" ? 0.4 - progress : 0.45 - progress) * filmed.duration;
    const p = filmed.group.position;
    const v: [number, number, number] = dt > 0
      ? [(p.x - filmed.prev.x) / dt, (p.y - filmed.prev.y) / dt, (p.z - filmed.prev.z) / dt]
      : [0, 0, 0];
    L = {
      p: [p.x, p.y, p.z],
      v,
      fwd: [dirX, 0, dirZ],
      up: [0, 1, 0],
      right: [rX, 0, rZ],
      len: 68, // the plane's visual length (1.6x, not to-scale)
      gnd: p.y <= 8,
      over: p.y,
      eta,
      dep: filmed.phase === "takeoff",
    };
  }
  const place = (a: number, c: number, h: number): [number, number, number] => [
    currentWay!.d[0] * a + currentWay!.r[0] * c,
    h,
    currentWay!.d[2] * a + currentWay!.r[2] * c,
  ];
  const view = currentWay && !(window as any).__holdCam ? director.step(dt, currentWay, place, L) : null;

  // cockpit shot: hide the filmed plane's mesh so the lens is inside the cockpit
  for (const p of planes) p.group.visible = p.t >= 0 && (p !== filmed || view?.shot !== "cockpit");

  if (view && currentWay) {
    _eye.set(view.eye[0], view.eye[1], view.eye[2]);
    _aim.set(view.aim[0], view.aim[1], view.aim[2]);
    _up.set(view.up[0], view.up[1], view.up[2]);
    if (view.cut) {
      camera.position.copy(_eye);
      camera.up.copy(_up);
      camera.fov = view.fov;
      camera.updateProjectionMatrix();
    } else {
      const k = 1 - Math.exp(-dt / 0.06);
      camera.position.lerp(_eye, k);
      camera.up.lerp(_up, 1 - Math.exp(-dt / 0.12)).normalize();
      camera.fov += (view.fov - camera.fov) * (1 - Math.exp(-dt / 0.12));
      camera.updateProjectionMatrix();
    }
    camera.lookAt(_aim);
  }

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

loadAirport();
tick();

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
