// TRFC binary meshes from black-hole-gpu (read-only): assets/traffic/*.bin — the common layout
// "TRFC", u32 version 1, u32 vertex count, u32 index count, 6 × f32 bounds (min, max), then vertices
// (10 × f32: position, normal, material, ambient occlusion, UV) and u32 indices. Mesh frame: x left,
// y up, z nose (metres). Pure: fetch + parse, no GPU.
import * as THREE from "three";

export interface TrfcMesh {
  verts: Float32Array;
  idx: Uint32Array;
  lo: [number, number, number];
  hi: [number, number, number];
  nv: number;
  ni: number;
}

export async function loadTrfc(url: string): Promise<TrfcMesh> {
  let buf = await fetch(url).then((r) => {
    if (!r.ok) throw new Error(`bad TRFC ${url}: ${r.status}`);
    return r.arrayBuffer();
  });
  // gzip'd TRFC (the Boeing and CRJ-FG meshes are gzipped — served decompressed if possible)
  const magic0 = new Uint8Array(buf, 0, 2);
  if (magic0[0] === 0x1f && magic0[1] === 0x8b) {
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  }
  const magic = new TextDecoder().decode(new Uint8Array(buf, 0, 4));
  if (magic !== "TRFC") throw new Error(`bad TRFC magic ${magic}`);
  const u = new Uint32Array(buf, 0, 4);
  const nv = u[2]!;
  const ni = u[3]!;
  const f = new Float32Array(buf, 16, 6);
  const verts = new Float32Array(buf.slice(40, 40 + nv * 40));
  const idx = new Uint32Array(buf.slice(40 + nv * 40, 40 + nv * 40 + ni * 4));
  return {
    verts, idx,
    lo: [f[0]!, f[1]!, f[2]!],
    hi: [f[3]!, f[4]!, f[5]!],
    nv, ni,
  };
}

/** Build a THREE.BufferGeometry from a TRFC mesh (positions, normals, UVs, index). */
export function trfcGeometry(mesh: TrfcMesh): THREE.BufferGeometry {
  const { verts, idx, nv } = mesh;
  const pos = new Float32Array(nv * 3);
  const nrm = new Float32Array(nv * 3);
  const uv = new Float32Array(nv * 2);
  for (let i = 0; i < nv; i++) {
    const o = i * 10;
    pos.set([verts[o]!, verts[o + 1]!, verts[o + 2]!], i * 3);
    nrm.set([verts[o + 3]!, verts[o + 4]!, verts[o + 5]!], i * 3);
    uv.set([verts[o + 8]!, verts[o + 9]!], i * 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}
