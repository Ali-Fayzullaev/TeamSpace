import * as THREE from "three";
import { CARD, type, writeCard } from "./furnish";
import { ball, box, card, cyl, group, type Kit, lathe, P, ring, slab, vec, wrap } from "./kit";

type Look = {
  at: [number, number];
  turn: number;
  shirt: string;
  knit: string;
  skin: string;
  hair: string;
  style: "tuft" | "bun" | "bob";
};
export type Doll = {
  body: THREE.Group;
  head: THREE.Group;
  arms: THREE.Group[];
  phase: number;
  waved: number;
  /** Куда смотрит в покое: наклон и поворот головы. */
  gaze: [number, number];
};

const HAND = "#e2ab7b";

function face(kit: Kit, head: THREE.Group, look: Look) {
  const { skin } = look;
  const add = (g: THREE.BufferGeometry, color: string, at: [number, number, number]) => {
    const mesh = kit.piece(g, color, "matte", at, head);
    mesh.userData.flat = true;
    return mesh;
  };
  add(ball(0.34, 40), skin, [0, 0, 0]);
  add(ball(0.04, 14), skin, [0, -0.045, 0.335]);
  for (const s of [-1, 1]) {
    add(ball(0.034, 14), P.ink, [s * 0.118, 0.005, 0.318]).scale.set(1, 1.35, 0.5);
    add(ball(0.01, 8), "#ffffff", [s * 0.118 + 0.012, 0.022, 0.334]);
    const cheek = add(ball(0.052, 14), "#ee8a72", [s * 0.195, -0.09, 0.266]);
    cheek.scale.set(1, 0.7, 0.25);
    cheek.rotation.y = s * 0.62;
    const brow = add(new THREE.CapsuleGeometry(0.012, 0.06, 3, 8), look.hair, [
      s * 0.122,
      0.09,
      0.318,
    ]);
    brow.rotation.z = Math.PI / 2 - s * 0.16;
  }
  add(ring(0.062, 0.011, Math.PI, 18), P.ink, [0, -0.095, 0.314]).rotation.z = Math.PI;
}

function hair(kit: Kit, head: THREE.Group, { hair: color, style }: Look) {
  const add = (
    g: THREE.BufferGeometry,
    at: [number, number, number],
    scale: [number, number, number] = [1, 1, 1],
    tint: string = color,
  ) => {
    const mesh = kit.piece(g, tint, "matte", at, head);
    mesh.scale.set(...scale);
    mesh.userData.flat = true;
    return mesh;
  };
  const cap = add(
    new THREE.SphereGeometry(0.368, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.53),
    [0, 0.015, -0.03],
  );
  cap.rotation.x = -0.44;

  if (style === "tuft") {
    // Зачёсанный чуб из нескольких прядей и наушники.
    [[-0.17, 0.27, 0.17, 0.5], [-0.06, 0.32, 0.2, 0.3], [0.06, 0.34, 0.19, 0.05], [0.17, 0.3, 0.16, -0.25]].forEach(
      ([x, y, z, turn]) => {
        add(ball(0.12, 18), [x!, y!, z!], [1.25, 0.72, 0.95]).rotation.z = turn!;
      },
    ); // prettier-ignore
    add(ring(0.392, 0.032, Math.PI, 36), [0, 0.02, -0.02], [1, 1, 1], P.cobalt);
    for (const s of [-1, 1]) {
      const cup = add(cyl(0.115, 0.115, 0.09, 26), [s * 0.375, -0.01, -0.02], [1, 1, 1], P.cobalt);
      cup.rotation.z = Math.PI / 2;
      const pad = add(cyl(0.075, 0.075, 0.02, 22), [s * 0.425, -0.01, -0.02], [1, 1, 1], P.mustard);
      pad.rotation.z = Math.PI / 2;
    }
  }
  if (style === "bun") {
    add(ball(0.155, 24), [0, 0.4, -0.15]);
    add(ring(0.1, 0.03, Math.PI * 2, 20), [0, 0.31, -0.13], [1, 1, 1], P.mustard).rotation.x = 1.25;
    // Чёлка набок и пряди у висков.
    add(ball(0.17, 20), [-0.11, 0.235, 0.2], [1.25, 0.55, 0.62]).rotation.z = 0.42;
    add(ball(0.15, 20), [0.14, 0.24, 0.18], [1.1, 0.52, 0.6]).rotation.z = -0.5;
    for (const s of [-1, 1]) {
      add(ball(0.09, 16), [s * 0.315, 0.03, 0.05], [0.55, 1.5, 0.9]);
      add(ring(0.085, 0.013, Math.PI * 2, 26), [s * 0.118, 0, 0.336], [1, 1, 1], P.ink);
    }
    add(cyl(0.01, 0.01, 0.06, 8), [0, 0.015, 0.348], [1, 1, 1], P.ink).rotation.z = Math.PI / 2;
  }
  if (style === "bob") {
    const open = 1.75;
    const bell = lathe(
      [[0.2, 0.32], [0.37, 0.14], [0.415, -0.1], [0.405, -0.27], [0.34, -0.33]],
      open / 2,
      Math.PI * 2 - open,
      40,
    ); // prettier-ignore
    add(bell, [0, 0, -0.03]);
    for (const s of [-1, 1]) add(ball(0.1, 16), [s * 0.31, -0.1, 0.16], [0.62, 2, 0.75]);
    [
      [-0.17, 0.4],
      [0, 0.1],
      [0.17, -0.35],
    ].forEach(([x, turn]) => {
      add(ball(0.13, 18), [x!, 0.24, 0.215], [1.05, 0.62, 0.55]).rotation.z = turn!;
    });
    add(ball(0.045, 14), [0.33, 0.16, 0.14], [1, 1, 0.6], P.tomato);
  }
}

/** Деревянная фигурка: тело с головой и руками на табурете. Табурет неподвижен и уходит в комнату. */
export function doll(kit: Kit, room: THREE.Object3D, look: Look, random: () => number): Doll {
  const [x, z] = look.at;
  const stool = group(x, 0, z, 0, room);
  kit.piece(cyl(0.36, 0.34, 0.09), P.oak, "wood", [0, 0.68, 0], stool);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.78;
    const leg = (r: number, y: number) => vec(Math.cos(a) * r, y, Math.sin(a) * r);
    kit.rod(leg(0.32, 0.05), leg(0.2, 0.64), 0.035, P.oak, "wood", stool);
  }
  const brace = kit.piece(ring(0.27, 0.018, Math.PI * 2, 24), P.oak, "wood", [0, 0.27, 0], stool);
  brace.rotation.x = Math.PI / 2;

  const body = group(x, 0.73, z, look.turn);
  const torso = new THREE.Group();
  const shape = [
    [0, 0],
    [0.33, 0],
    [0.41, 0.12],
    [0.4, 0.4],
    [0.3, 0.78],
    [0.17, 0.95],
    [0, 0.98],
  ];
  kit.piece(
    lathe(shape, 0, Math.PI * 2, 40),
    look.shirt,
    "cloth",
    [0, 0, 0],
    torso,
  ).userData.weave = 9;
  for (const [r, tube, y] of [
    [0.155, 0.05, 0.955],
    [0.385, 0.035, 0.07],
  ] as const) {
    const band = kit.piece(ring(r, tube, Math.PI * 2, 36), look.knit, "cloth", [0, y, 0], torso);
    band.rotation.x = Math.PI / 2;
    band.userData.weave = 8;
  }
  if (look.style === "bun") {
    for (const y of [0.3, 0.48, 0.66]) {
      kit.piece(
        ball(0.026, 12),
        P.trim,
        "glaze",
        [0, y, 0.415 - Math.max(0, y - 0.4) * 0.36],
        torso,
      );
    }
  }
  body.add(kit.fuse(torso));

  const head = group(0, 1.26, 0.02, 0, body);
  face(kit, head, look);
  hair(kit, head, look);
  kit.fuse(head);

  const arms = [-1, 1].map((s) => {
    const arm = group(s * 0.33, 0.68, 0.06, 0);
    const elbow = vec(s * 0.07, -0.19, 0.28);
    const wrist = vec(-s * 0.1, -0.13, 0.53);
    kit.rod(vec(0, 0, 0), elbow, 0.085, look.shirt, "cloth", arm).userData.weave = 4;
    kit.rod(elbow, wrist, 0.074, look.shirt, "cloth", arm).userData.weave = 4;
    const cuff = kit.piece(ring(0.066, 0.026, Math.PI * 2, 20), look.knit, "cloth", [-s * 0.108, -0.127, 0.545], arm);
    cuff.lookAt(wrist.clone().multiplyScalar(2).sub(elbow));
    kit.piece(ball(0.084, 18), HAND, "matte", [-s * 0.13, -0.125, 0.615], arm).scale.set(0.95, 0.8, 1.15);
    kit.piece(ball(0.036, 12), HAND, "matte", [-s * 0.2, -0.105, 0.6], arm).scale.set(1.3, 0.9, 0.9);
    kit.fuse(arm);
    body.add(arm);
    return arm;
  }); // prettier-ignore
  return { body, head, arms, phase: random() * 9, waved: -9, gaze: [0.1, 0] };
}

export function makeCat(kit: Kit) {
  const fur = "#3a3550";
  const root = group(-1.75, 0.04, 2.75, 0.35);
  const body = new THREE.Group();
  const lump = kit.piece(ball(0.36, 32), fur, "matte", [0, 0.23, 0], body);
  lump.scale.set(1.35, 0.68, 0.95);
  const curl = new THREE.CatmullRomCurve3([
    vec(-0.42, 0.12, 0.05),
    vec(-0.5, 0.09, 0.35),
    vec(-0.15, 0.08, 0.5),
    vec(0.2, 0.09, 0.47),
  ]);
  kit.piece(new THREE.TubeGeometry(curl, 26, 0.062, 10), fur, "matte", [0, 0, 0], body);
  kit.piece(ball(0.064, 14), P.trim, "matte", [0.2, 0.09, 0.47], body);
  root.add(kit.fuse(body));

  const head = group(0.42, 0.27, 0.2, 0.4, root);
  kit.piece(ball(0.2, 28), fur, "matte", [0, 0, 0], head).scale.set(1.05, 0.9, 0.95);
  for (const s of [-1, 1]) {
    const ear = kit.piece(new THREE.ConeGeometry(0.078, 0.15, 4), fur, "matte", [s * 0.11, 0.18, 0], head);
    ear.rotation.set(0, Math.PI / 4, 0);
    const inner = kit.piece(new THREE.ConeGeometry(0.04, 0.09, 3), "#c98a92", "matte", [s * 0.11, 0.165, 0.03], head);
    inner.rotation.y = Math.PI;
    const eye = kit.piece(ring(0.034, 0.009, Math.PI, 12), P.mustard, "matte", [s * 0.078, 0.005, 0.185], head);
    eye.rotation.z = Math.PI;
    for (const y of [-0.04, -0.065]) {
      const from = vec(s * 0.06, y, 0.18);
      kit.rod(from, vec(s * 0.21, y * 1.5 + 0.02, 0.17), 0.004, "#8d88a8", "matte", head);
    }
  } // prettier-ignore
  kit.piece(ball(0.024, 10), "#f3a0a0", "matte", [0, -0.045, 0.19], head);
  kit.fuse(head);

  const say = kit.label(0.62, 0.3, 500, (g) => {
    g.fillStyle = "#fff";
    g.beginPath();
    g.roundRect(0.01, 0.01, 0.6, 0.28, [0.12, 0.12, 0.12, 0.03]);
    g.fill();
    g.fillStyle = P.ink;
    g.font = type(600, 0.15);
    g.textAlign = "center";
    g.fillText("Мяу", 0.31, 0.2);
  });
  say.position.set(0.55, 1.05, 0.3);
  say.renderOrder = 3;
  root.add(say);
  return { root, body, head, say, hopped: -9 };
}

/** Ноутбук: корпус уходит в неподвижную комнату, экран остаётся отдельным и светится. */
export function laptop(
  kit: Kit,
  room: THREE.Object3D,
  at: [number, number, number],
  turn: number,
  screen: THREE.Texture,
) {
  const w = 1.12;
  const h = 0.72;
  const g = group(...at, turn, room);
  kit.piece(box(w, 0.04, 0.72, 0.02), "#dfe3ea", "metal", [0, 0.02, 0], g);
  for (let row = 0; row < 4; row++) {
    kit.piece(
      box(w - 0.18, 0.014, 0.064, 0.005),
      "#3b4262",
      "matte",
      [0, 0.042, -0.2 + row * 0.082],
      g,
    );
  }
  kit.piece(box(0.34, 0.006, 0.17, 0.003), "#c5cad6", "metal", [0, 0.041, 0.23], g);
  const lid = group(0, 0.04, -0.36, 0, g);
  lid.rotation.x = -0.24;
  kit.piece(box(w, h, 0.035, 0.017), "#dfe3ea", "metal", [0, h / 2, 0], lid);
  kit.piece(box(w - 0.03, h - 0.03, 0.004, 0.002), "#1c2140", "matte", [0, h / 2, 0.017], lid);
  kit.piece(slab(card(0.13, 0.13, 0.045), 0.004), P.tomato, "matte", [0, h / 2, -0.02], lid);

  const material = new THREE.MeshStandardMaterial({
    emissiveMap: screen,
    emissive: "#ffffff",
    roughness: 0.4,
    color: "#1c2140",
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.09, (w - 0.09) / 1.6), material);
  // Экран не входит в неподвижную часть, поэтому место берём прямо в комнате.
  const spot = new THREE.Object3D();
  spot.position.set(0, h / 2, 0.022);
  lid.add(spot);
  room.updateMatrixWorld(true);
  spot.matrixWorld.decompose(plane.position, plane.quaternion, plane.scale);
  lid.remove(spot);
  return { plane, material };
}

/** Во сколько раз облачко сообщения больше карточки на доске. */
export const BUBBLE = 1.95;
const TAIL = new THREE.Shape([
  new THREE.Vector2(-0.42, 0.02),
  new THREE.Vector2(-0.2, 0.02),
  new THREE.Vector2(-0.42, -0.17),
]);

/** Сообщение: спереди облачко, на обороте карточка. И то же сообщение с отметкой «Готово». */
export function makeMessage(kit: Kit) {
  const sheet = () => slab(card(CARD.w - 0.036, CARD.h - 0.036, 0.07), 0.02);
  const paper = () => new THREE.MeshStandardMaterial({ roughness: 0.7, emissive: "#fff4e6" });
  const solid = (g: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Group) => {
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const words = () => {
    const label = kit.label(CARD.w, CARD.h, 620, (g) => {
      g.fillStyle = P.ink;
      g.font = type(700, 0.08);
      g.fillText("Тимур", 0.095, 0.155);
      g.font = type(500, 0.106);
      wrap(g, "В письме о заказе не хватает адреса доставки", 0.095, 0.29, CARD.w - 0.15, 0.13);
    });
    label.position.z = 0.032;
    return label;
  };

  const flying = new THREE.Group();
  const flyingPaper = paper();
  solid(sheet(), flyingPaper, flying);
  const task = kit.label(CARD.w, CARD.h, 500, (g) =>
    writeCard(g, "Добавить адрес доставки в письмо", "Тимур"),
  );
  task.position.z = -0.032;
  task.rotation.y = Math.PI;
  flying.add(words(), task);
  const tail = solid(slab(TAIL, 0.02), flyingPaper, flying);
  tail.position.y = -CARD.h / 2;
  const red = new THREE.MeshStandardMaterial({ color: P.tomato, roughness: 0.3 });
  const pin = solid(ball(0.045, 16), red, flying);
  pin.position.set(0, CARD.h / 2 - 0.03, -0.05);

  const answer = new THREE.Group();
  const answerPaper = paper();
  solid(sheet(), answerPaper, answer);
  solid(slab(TAIL, 0.02), answerPaper, answer).position.y = -CARD.h / 2;
  answer.add(words());
  const badge = group(0.34, -CARD.h / 2 - 0.02, 0.05, 0, answer);
  const green = new THREE.MeshStandardMaterial({
    color: P.done,
    roughness: 0.6,
    emissive: P.done,
    emissiveIntensity: 0.3,
  });
  solid(slab(card(0.64, 0.215, 0.1), 0.03), green, badge);
  const mark = kit.label(0.64, 0.215, 700, (g) => {
    g.strokeStyle = "#fff";
    g.lineWidth = 0.026;
    g.lineCap = g.lineJoin = "round";
    g.beginPath();
    g.moveTo(0.08, 0.11);
    g.lineTo(0.112, 0.142);
    g.lineTo(0.17, 0.076);
    g.stroke();
    g.fillStyle = "#fff";
    g.font = type(600, 0.112);
    g.fillText("Готово", 0.212, 0.147);
  });
  mark.position.z = 0.036;
  mark.material.emissive.set("#fff");
  mark.material.emissiveMap = mark.material.map;
  mark.material.emissiveIntensity = 0.7;
  badge.add(mark);

  // Точки «печатает» над Тимуром в начале.
  const typing = group(-1.42, 3.02, -0.75, 0.35);
  const white = paper();
  solid(slab(card(0.8, 0.42, 0.2), 0.05), white, typing);
  solid(slab(TAIL, 0.02), white, typing).position.set(0.14, -0.2, 0);
  const blue = new THREE.MeshStandardMaterial({ color: P.cobalt, roughness: 0.6 });
  const dots = [-1, 0, 1].map((i) => {
    const dot = solid(ball(0.055, 16), blue, typing);
    dot.position.set(i * 0.19, 0, 0.06);
    return dot;
  });
  return { flying, flyingPaper, tail, pin, answer, answerPaper, badge, typing, dots };
}
