/** Bent tube: handrails, hoses, exhausts and grain spouts. */
import * as THREE from "three";

type V3 = [number, number, number];

/** A round tube through `points`, its corners bent to a radius of about `bend`. `r` can narrow from the start to the end. */
export function pipe(points: V3[], r: number | [number, number], bend = 0.1, sides = 8, capped = true): THREE.BufferGeometry {
  const at = points.map((p) => new THREE.Vector3(...p)), line = [at[0]!];
  for (let i = 1; i < at.length - 1; i++) {
    const a = at[i - 1]!, b = at[i]!, c = at[i + 1]!, reach = Math.min(bend, a.distanceTo(b) * 0.48, b.distanceTo(c) * 0.48);
    const from = b.clone().lerp(a, reach / a.distanceTo(b)), to = b.clone().lerp(c, reach / b.distanceTo(c));
    for (let j = 0; j <= 4; j++) { const t = j / 4; line.push(from.clone().multiplyScalar((1 - t) ** 2).addScaledVector(b, 2 * t * (1 - t)).addScaledVector(to, t * t)); }
  }
  line.push(at[at.length - 1]!);
  const [r0, r1] = typeof r === "number" ? [r, r] : r, v: number[] = [], n: number[] = [], index: number[] = [], size = sides + 1;
  let side = new THREE.Vector3(), before = new THREE.Vector3();
  const ways = line.map((_, i) => line[Math.min(line.length - 1, i + 1)]!.clone().sub(line[Math.max(0, i - 1)]!).normalize());
  line.forEach((p, i) => {
    const way = ways[i]!;
    // Carry the ring along without letting it twist.
    if (i === 0) side = new THREE.Vector3(Math.abs(way.x) < 0.9 ? 1 : 0, Math.abs(way.x) < 0.9 ? 0 : 1, 0).cross(way).normalize();
    else side.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(before, way)).normalize();
    before = way;
    const up = way.clone().cross(side), q = r0 + ((r1 - r0) * i) / (line.length - 1);
    for (let j = 0; j <= sides; j++) { const a = (j / sides) * Math.PI * 2, o = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)); v.push(p.x + o.x * q, p.y + o.y * q, p.z + o.z * q); n.push(o.x, o.y, o.z); }
    if (i) for (let j = 0; j < sides; j++) { const a = (i - 1) * size + j, b = a + size; index.push(a, a + 1, b + 1, a, b + 1, b); }
  });
  if (capped) for (const end of [0, line.length - 1]) {
    const first = v.length / 3, way = ways[end]!.clone().multiplyScalar(end ? 1 : -1), p = line[end]!;
    v.push(p.x, p.y, p.z); n.push(way.x, way.y, way.z);
    for (let j = 0; j <= sides; j++) { const s = (end * size + j) * 3; v.push(v[s]!, v[s + 1]!, v[s + 2]!); n.push(way.x, way.y, way.z); }
    for (let j = 0; j < sides; j++) index.push(first, first + 1 + (end ? j : j + 1), first + 1 + (end ? j + 1 : j));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3)); g.setIndex(index);
  return g;
}
