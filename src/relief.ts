// Mapterhorn terrarium relief (CORS *, CC BY / CC0 / OGL): a real lidar/DSM height mesh.
// Tiles served by us from our own assets? No — fetched from Mapterhorn directly (see docs/DATA-SOURCES-MONDE.md).

const D = Math.PI / 180;
const tileX = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z;
const tileY = (lat: number, z: number) => ((1 - Math.asinh(Math.tan(lat * D)) / Math.PI) / 2) * 2 ** z;

export interface ReliefMesh { mesh: THREE.Mesh; }

async function terrarium512(bytes: ArrayBuffer): Promise<{ side: number; h: Float32Array }> {
  const img = await createImageBitmap(new Blob([bytes]), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const side = img.width;
  const cv = new OffscreenCanvas(side, side);
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  img.close();
  const px = ctx.getImageData(0, 0, side, side).data;
  const h = new Float32Array(side * side);
  for (let i = 0; i < h.length; i++) h[i] = px[4 * i]! * 256 + px[4 * i + 1]! + px[4 * i + 2]! / 256 - 32768;
  return { side, h };
}

interface Tile { side: number; h: Float32Array; }

export async function loadRelief(lat: number, lon: number, span: number, fieldElev: number): Promise<THREE.Mesh> {
  const z = 15;
  const dLat = span / 111_195;
  const dLon = span / (111_195 * Math.max(Math.cos(lat * D), 0.02));
  const x0 = Math.floor(tileX(lon - dLon, z)), x1 = Math.floor(tileX(lon + dLon, z));
  const y0 = Math.floor(tileY(lat + dLat, z)), y1 = Math.floor(tileY(lat - dLat, z));
  const tiles = new Map<string, Tile | null>();
  const reqs: Promise<void>[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const key = `${x}_${y}`;
    reqs.push((async () => {
      try {
        const r = await fetch(`https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`);
        if (!r.ok) { tiles.set(key, null); return; }
        tiles.set(key, await terrarium512(await r.arrayBuffer()));
      } catch { tiles.set(key, null); }
    })());
  }
  await Promise.all(reqs);

  const span_ = span * 1.35;
  const seg = 110; // grid resolution
  const geo = new THREE.PlaneGeometry(span_ * 2, span_ * 2, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const colLow = new THREE.Color(0x2a3d22), colMid = new THREE.Color(0x51613a), colHigh = new THREE.Color(0x6f6a4d);
  const flatR = span * 0.62;         // fully flat (runway level) within this radius
  const blendR = span * 1.05;        // full relief beyond this radius

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const d = Math.hypot(x, z);
    // convert local (x east, z south) back to lat/lon
    const lat2 = lat + (-z) / 111_195;
    const lon2 = lon + x / (111_195 * Math.cos(lat * D));
    const gX = tileX(lon2, z) * 512, gY = tileY(lat2, z) * 512;
    const tx = Math.floor(gX / 512), ty = Math.floor(gY / 512);
    const tile = tiles.get(`${tx}_${ty}`);
    let h = 0;
    if (tile) {
      const lx = gX - tx * 512, ly = gY - ty * 512;
      const fx = Math.min(lx, tile.side - 1.001), fy = Math.min(ly, tile.side - 1.001);
      const ix = Math.floor(fx), iy = Math.floor(fy);
      const ax = fx - ix, ay = fy - iy;
      const H = tile.h, S = tile.side;
      const h00 = H[iy * S + ix]!, h10 = H[iy * S + ix + 1]!, h01 = H[(iy + 1) * S + ix]!, h11 = H[(iy + 1) * S + ix + 1]!;
      h = (h00 * (1 - ax) + h10 * ax) * (1 - ay) + (h01 * (1 - ax) + h11 * ax) * ay;
      h -= fieldElev; // relative to the airport elevation
    }
    const mask = THREE.MathUtils.smoothstep(d, flatR, blendR); // 0 flat → 1 full relief
    const y = h * mask;
    pos.setY(i, y);
    const t = THREE.MathUtils.clamp((y + 12) / 60, 0, 1);
    const c = new THREE.Color();
    if (t < 0.5) c.lerpColors(colLow, colMid, t * 2);
    else c.lerpColors(colMid, colHigh, (t - 0.5) * 2);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}
