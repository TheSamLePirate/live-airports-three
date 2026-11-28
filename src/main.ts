import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { fieldByCode } from "./runways";
import { buildAirport } from "./airport";
import { loadRelief } from "./relief";
import { loadBuildings } from "./buildings";
import { createPlanes } from "./planes";
import { loadAircraftAssets } from "./aircraft";
import { AirportDirector, type Lander, type RunwayWay } from "./director";
import type { RunwayGeom } from "./airport";
import { buildSatelliteGround } from "./satellite";

interface Region { id: string; label: string; west: number; north: number; step: number; columns: number; rows: number; pages: { name: string; color: string; cover: string }[] }

const app = document.getElementById("app")!;
const status = document.getElementById("status")!;
const shotEl = document.getElementById("shot");
const planesEl = document.getElementById("planes");
const ident = (new URLSearchParams(location.search).get("ident") || "LFPG").toUpperCase();

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1524);
scene.fog = new THREE.FogExp2(0x0d1826, 0.00045);

const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 1, 60000);

const hemi = new THREE.HemisphereLight(0xbcd6ff, 0x20301c, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 1.9);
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

// soft sun glow — the bloom pass catches this (cheap radial sprite)
const sunGlow = makeGlowTexture();
const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
  map: sunGlow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55,
  color: new THREE.Color(6.0, 4.6, 2.8), // HDR boost so the bloom pass catches only the sun
}));
sunSprite.scale.set(3000, 3000, 1);
sunSprite.position.copy(sun.position).normalize().multiplyScalar(22000);
scene.add(sunSprite);

function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, "rgba(255, 240, 210, 1)");
  g.addColorStop(0.25, "rgba(255, 220, 160, 0.55)");
  g.addColorStop(0.6, "rgba(255, 190, 120, 0.12)");
  g.addColorStop(1, "rgba(255, 190, 120, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// gradient sky dome with a soft glow toward the sun — the bloom pass catches the halo
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(45000, 32, 24),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0x0b1524) },
      uHorizon: { value: new THREE.Color(0x2e4260) },
      uSunDir: { value: sun.position.clone().normalize() },
      uSun: { value: new THREE.Color(0xffdfae) },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vDir;
      uniform vec3 uZenith, uHorizon, uSunDir, uSun;
      void main() {
        vec3 d = normalize(vDir);
        float h = smoothstep(-0.08, 0.55, d.y);
        vec3 col = mix(uHorizon, uZenith, h);
        float s = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSun * (pow(s, 14.0) * 0.55 + pow(s, 3.0) * 0.10);
        gl_FragColor = vec4(col, 1.0);
      }`,
  }),
);
skyDome.renderOrder = -1;
scene.add(skyDome);

// post-processing: HDR render → subtle bloom → ACES/tone-map via OutputPass
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.26, 0.4, 2.9);
composer.addPass(bloom);

// cinematic finish: subtle vignette + film grain + slight contrast lift
const finishPass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.32 },
    uGrain: { value: 0.012 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uVignette, uGrain;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      // slight contrast lift (filmic toe/shoulder)
      col = pow(max(col, 0.0), vec3(1.04)) * 1.03;
      // vignette
      vec2 d = vUv - 0.5;
      float v = 1.0 - uVignette * dot(d, d) * 2.2;
      col *= smoothstep(0.0, 1.0, v);
      // grain (time-varying)
      col += (hash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 7.0) - 0.5) * uGrain;
      gl_FragColor = vec4(col, 1.0);
    }`,
});
composer.addPass(finishPass);
composer.addPass(new OutputPass());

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
  const assets = await loadAircraftAssets();
  const planes = createPlanes(runwayGeoms, assets);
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
    status.textContent += " · relief (satellite unavailable)";
    loadRelief(field.lat, field.lon, scale, field.elev).then((mesh) => {
      if (!airportGroup) return;
      const old = airportGroup.children.find((c) => c.name === "ground");
      if (old) airportGroup.remove(old);
      airportGroup.add(mesh);
    }).catch(() => {
      status.textContent += " · relief unavailable";
    });
  });
  status.textContent = `${field.name} (${field.ident}) · ${field.runways.length} runway${field.runways.length > 1 ? "s" : ""} · three ${THREE.REVISION}`;

  // Overture Maps buildings around the airport (real data, decoded client-side)
  loadBuildings(field.lat, field.lon, field.lat, field.lon).then((b) => {
    if (!b || !airportGroup) {
      status.textContent += " · buildings unavailable";
      return;
    }
    airportGroup.add(b.group);
    status.textContent += ` · ${b.count} buildings`;
  }).catch(() => {
    status.textContent += " · buildings unavailable";
  });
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

  if (shotEl) shotEl.textContent = view ? `shot: ${view.shot}` : "";
  if (planesEl) planesEl.textContent = `${planes.length} plane${planes.length === 1 ? "" : "s"} in play`;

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

  finishPass.uniforms.uTime.value = clock.elapsedTime;
  composer.render();
  requestAnimationFrame(tick);
}

loadAirport();
tick();

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});
