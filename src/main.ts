import * as THREE from "three";

const app = document.getElementById("app")!;
const status = document.getElementById("status")!;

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
scene.fog = new THREE.FogExp2(0x0d1826, 0.00075);

const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 1, 60000);
camera.position.set(1400, 620, 1500);

// light rig: warm sun + cool sky fill
const hemi = new THREE.HemisphereLight(0xbcd6ff, 0x20301c, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
sun.position.set(1800, 2600, 900);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 100;
sun.shadow.camera.far = 9000;
sun.shadow.camera.left = -2600;
sun.shadow.camera.right = 2600;
sun.shadow.camera.top = 2600;
sun.shadow.camera.bottom = -2600;
scene.add(sun);

// ground
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(9000, 96),
  new THREE.MeshStandardMaterial({ color: 0x243420, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// runway: asphalt strip with markings
const runway = new THREE.Group();
const asphalt = new THREE.Mesh(
  new THREE.BoxGeometry(4200, 2, 90),
  new THREE.MeshStandardMaterial({ color: 0x1d1f24, roughness: 0.95 })
);
asphalt.receiveShadow = true;
runway.add(asphalt);
// centreline dashes
const dashMat = new THREE.MeshBasicMaterial({ color: 0xf5f0d8 });
for (let x = -1950; x <= 1950; x += 240) {
  const dash = new THREE.Mesh(new THREE.PlaneGeometry(90, 4), dashMat);
  dash.rotation.x = -Math.PI / 2;
  dash.position.set(x, 1.15, 0);
  runway.add(dash);
}
// threshold bars
const barMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
for (const sx of [-1, 1]) {
  for (let i = -2; i <= 2; i++) {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(50, 6), barMat);
    bar.rotation.x = -Math.PI / 2;
    bar.position.set(sx * 1950, 1.15, i * 10);
    runway.add(bar);
  }
}
scene.add(runway);

// taxiway
const taxiway = new THREE.Mesh(
  new THREE.BoxGeometry(1400, 1.6, 40),
  new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.95 })
);
taxiway.position.set(0, 0.8, 120);
taxiway.receiveShadow = true;
scene.add(taxiway);

// apron + terminal block
const apron = new THREE.Mesh(
  new THREE.BoxGeometry(900, 1.6, 420),
  new THREE.MeshStandardMaterial({ color: 0x2b2e35, roughness: 0.9 })
);
apron.position.set(-1400, 0.8, 160);
apron.receiveShadow = true;
scene.add(apron);

const terminal = new THREE.Mesh(
  new THREE.BoxGeometry(700, 90, 200),
  new THREE.MeshStandardMaterial({ color: 0x3d4550, roughness: 0.6, metalness: 0.35 })
);
terminal.position.set(-1400, 45, 320);
terminal.castShadow = true;
scene.add(terminal);

// tower
const tower = new THREE.Mesh(
  new THREE.CylinderGeometry(10, 14, 180, 12),
  new THREE.MeshStandardMaterial({ color: 0x4a5461, roughness: 0.55, metalness: 0.3 })
);
tower.position.set(-700, 90, 240);
tower.castShadow = true;
scene.add(tower);
const cab = new THREE.Mesh(
  new THREE.CylinderGeometry(16, 16, 22, 12),
  new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.15, metalness: 0.9, emissive: 0x2a4a5a, emissiveIntensity: 0.4 })
);
cab.position.set(-700, 185, 240);
cab.castShadow = true;
scene.add(cab);

// a simple aircraft parked on apron (wings + fuselage)
const plane = new THREE.Group();
const fusMat = new THREE.MeshStandardMaterial({ color: 0xe8ecf2, roughness: 0.35, metalness: 0.35 });
const fuselage = new THREE.Mesh(new THREE.CapsuleGeometry(7, 70, 8, 16), fusMat);
fuselage.rotation.z = Math.PI / 2;
fuselage.castShadow = true;
plane.add(fuselage);
const wing = new THREE.Mesh(new THREE.BoxGeometry(110, 3, 22), fusMat);
wing.position.y = 2;
wing.castShadow = true;
plane.add(wing);
const tail = new THREE.Mesh(new THREE.BoxGeometry(34, 14, 3), fusMat);
tail.position.set(-38, 10, 0);
tail.castShadow = true;
plane.add(tail);
plane.position.set(-1400, 12, 160);
plane.rotation.y = 0.4;
scene.add(plane);

// slow cinematic orbit
const clock = new THREE.Clock();
let frame = 0;
function tick() {
  const t = clock.getElapsedTime();
  const a = t * 0.12 + 0.6;
  camera.position.set(Math.sin(a) * 2100, 560 + Math.sin(t * 0.2) * 140, Math.cos(a) * 2100);
  camera.lookAt(0, 40, 0);
  renderer.render(scene, camera);
  if (++frame === 3) status.textContent = `airport live · three ${THREE.REVISION}`;
  requestAnimationFrame(tick);
}
tick();

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
