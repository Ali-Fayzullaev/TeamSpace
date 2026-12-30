import * as THREE from "three";
import { ball, clamp, group, type Kit, lerp, P, ROOM, smooth } from "./kit";

const PUFFS = [
  [0, 0, 1],
  [1.05, -0.16, 0.78],
  [-1.05, -0.2, 0.74],
  [0.5, 0.52, 0.72],
  [-0.45, 0.4, 0.66],
  [1.85, -0.36, 0.5],
  [-1.8, -0.38, 0.48],
] as const;
/** Место, размер и скорость облаков. */
const CLOUDS = [
  [-15.5, 5.6, 1.15, 0.16],
  [-6.2, 7.2, 0.7, 0.1],
  [9.5, 7, 0.95, 0.13],
  [-9.5, -9.4, 0.8, 0.12],
  [12.5, -6.6, 1.25, 0.15],
  [1.5, -8.6, 0.8, 0.1],
] as const;

/** Небо за комнатой: облака днём, луна и звёзды вечером. Цвет неба задаёт сама страница. */
export function makeSky(kit: Kit, random: () => number) {
  const root = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ roughness: 1, emissiveIntensity: 0.35 });
  const puffs = new THREE.Group();
  for (const [x, y, r] of PUFFS) {
    const puff = kit.piece(ball(r, 24), "#ffffff", "matte", [x, y, 0], puffs);
    puff.scale.z = 0.7;
    puff.userData.flat = true;
  }
  const cloud = (kit.fuse(puffs).children[0] as THREE.Mesh).geometry;
  const clouds = CLOUDS.map(([x, y, size, speed]) => {
    const mesh = new THREE.Mesh(cloud, white);
    mesh.position.y = y;
    root.add(mesh);
    return { mesh, x, size, speed };
  });

  const places: number[][] = [];
  for (let i = 0; i < 300; i++) places.push([-26 + random() * 52, -12 + random() * 24, -2]);
  // На телефоне под текстом звёзд нет, поэтому нижние идут первыми.
  places.sort((a, b) => a[1]! - b[1]!);
  const low = places.filter((place) => place[1]! < 1).length;
  const stars = new THREE.Points(
    new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.Float32BufferAttribute(places.flat(), 3),
    ),
    new THREE.PointsMaterial({
      color: "#fff4d8",
      size: 2.4,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  root.add(stars);

  const moon = group(-17.2, 0, 1.5, 0, root);
  const glow = new THREE.MeshStandardMaterial({
    color: "#ffe9b8",
    roughness: 1,
    emissive: "#ffdc96",
    emissiveIntensity: 0.75,
  });
  const pits = new THREE.MeshStandardMaterial({ color: "#e9c987", roughness: 1 });
  moon.add(new THREE.Mesh(ball(1.45, 40), glow));
  for (const [x, y, r] of [[-0.45, 0.4, 0.3], [0.45, -0.1, 0.22], [-0.2, -0.6, 0.18]] as const) {
    const pit = new THREE.Mesh(ball(r, 18), pits);
    pit.position.set(x, y, 1.22);
    pit.scale.z = 0.3;
    moon.add(pit);
  } // prettier-ignore

  const tint = new THREE.Color();
  return {
    root,
    update(time: number, t: number, dusk: number, night: number, narrow: boolean, grown: number) {
      clouds.forEach(({ mesh, x, size, speed }, i) => {
        mesh.visible = grown > 0.001 && (!narrow || mesh.position.y < 0);
        mesh.scale.setScalar(size * grown);
        mesh.position.x = ((x + time * speed + t * (1 + i * 0.25) + 26) % 52) - 26;
      });
      white.color.set("#ffffff").lerp(tint.set("#ffc3a8"), dusk).lerp(tint.set("#5a66b8"), night);
      white.emissive
        .set("#cfe6f7")
        .lerp(tint.set("#f08a78"), dusk)
        .lerp(tint.set("#2f3a88"), night);
      stars.material.opacity = night * (0.75 + Math.sin(time * 1.7) * 0.12);
      stars.geometry.setDrawRange(0, narrow ? low : Infinity);
      moon.visible = night > 0.01 && !narrow;
      moon.position.y = lerp(-6, 4.4, smooth(3.2, 3.95, t));
    },
  };
}

/** Конфетти в финале: разлетается справа от сообщения и ложится на стол и пол. */
export function makeConfetti(random: () => number) {
  const count = 130;
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.13, 0.012, 0.08),
    new THREE.MeshStandardMaterial({ roughness: 0.6 }),
    count,
  );
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  const colors = [P.tomato, P.mustard, "#ffffff", P.celadon, "#5d78dd"];
  const bits = Array.from({ length: count }, (_, i) => {
    mesh.setColorAt(i, new THREE.Color(colors[i % colors.length]));
    const angle = random() * Math.PI * 2;
    const speed = 0.6 + random() * 2.1;
    return {
      x: 1.9 + random() * 1,
      z: 0.3 + random() * 0.8,
      vx: Math.cos(angle) * speed,
      vz: Math.sin(angle) * speed * 0.8,
      vy: 3.6 + random() * 2.4,
      spin: 2 + random() * 7,
      turn: random() * 6,
      late: random() * 0.25,
    };
  });
  const place = new THREE.Object3D();
  return {
    mesh,
    /** Секунды с начала праздника, меньше нуля — конфетти нет. */
    update(seconds: number) {
      mesh.visible = seconds >= 0;
      if (!mesh.visible) return;
      bits.forEach((bit, i) => {
        const e = Math.max(0, seconds - bit.late);
        const up = Math.min(e, bit.vy / 9);
        const fall = Math.max(0, e - up);
        const drag = 1 - Math.exp(-e * 1.1);
        const y = 1.9 + bit.vy * up - 4.5 * up * up - fall * 1.25 - Math.min(fall, 0.4) * 0.3;
        const x = clamp(bit.x + bit.vx * drag, ROOM.X0 + 0.3, ROOM.W / 2 - 0.2);
        const z = clamp(bit.z + bit.vz * drag, ROOM.Z0 + 0.3, ROOM.D / 2 - 0.2);
        const table = Math.abs(x + 0.1) < 2.7 && Math.abs(z - 0.35) < 0.88;
        const floor = table ? 1.22 : 0.09;
        const lies = y <= floor;
        place.position.set(
          x + (lies ? 0 : Math.sin(e * 2 + bit.turn) * 0.08),
          Math.max(y, floor),
          z,
        );
        place.rotation.set(lies ? 0 : e * bit.spin, bit.turn, lies ? 0 : e * bit.spin * 0.7);
        place.scale.setScalar(e > 0 ? 1 : 0.0001);
        place.updateMatrix();
        mesh.setMatrixAt(i, place.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
