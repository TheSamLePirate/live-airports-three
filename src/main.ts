import * as THREE from "three";
import { fieldByCode } from "./runways";
import { buildAirport } from "./airport";
import { loadRelief } from "./relief";
import { createPlanes } from "./planes";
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
let orbitSpan = 2200;
let currentPlanes: { update(dt: number): void } | null = null;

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
  orbitSpan = Math.max(scale * 1.05, 2600);
  status.textContent = `${field.name} (${field.ident}) · ${field.runways.length} runway${field.runways.length > 1 ? "s" : ""} · three ${THREE.REVISION}`;
}

const clock = new THREE.Clock();
function tick() {
  const dt = Math.min(clock.getDelta(), 0.1);
  const t = clock.elapsedTime;
  currentPlanes?.update(dt);
  const a = t * 0.1 + 0.6;
  camera.position.set(Math.sin(a) * orbitSpan, orbitSpan * 0.34, Math.cos(a) * orbitSpan);
  camera.lookAt(0, 20, 0);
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
