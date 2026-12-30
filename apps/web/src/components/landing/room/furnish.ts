import * as THREE from "three";
import {
  ball,
  box,
  card,
  cyl,
  group,
  type Kit,
  lathe,
  P,
  ring,
  ROOM,
  slab,
  vec,
  wrap,
} from "./kit";

const { W, D, H, X0, Z0 } = ROOM;
const TABLE = { x: -0.1, z: 0.35, w: 5.4, d: 1.75, top: 1.2 };

/** Доска на стене: место колонок и строк знает и рассказ, и сама доска. */
export const BOARD = { x: 0.35, y: 2.88, z: Z0 + 0.1, w: 5.7, h: 2.75 };
export const CARD = { w: 1.25, h: 0.7 };
export const slot = (column: number, row: number) =>
  vec(
    BOARD.x - BOARD.w / 2 + 0.76 + column * 1.393,
    BOARD.y + BOARD.h / 2 - 0.87 - row * 0.79,
    BOARD.z + 0.115,
  );
const COLUMNS = ["К работе", "В работе", "На проверке", "Готово"];
/** Задачи из гостевого примера, те же, что в приложении. */
const TASKS: readonly [number, number, string, string, string, number][] = [
  [0, 0, "Кнопка заказа на телефоне", "Ева", "#ffffff", 0.02],
  [1, 0, "Сверить цены с мастерской", "Ева", "#ffe39a", -0.022],
  [2, 0, "Разворот «Керамика»", "Тимур", "#ffffff", 0.012],
  [3, 0, "Макет главной страницы", "Ева", "#bfe3d3", -0.016],
  [3, 1, "Подключить домен", "Тимур", "#bfe3d3", 0.02],
];

export const FONT = "Rubik Variable";
export const type = (weight: number, size: number) => `${weight} ${size}px "${FONT}", sans-serif`;

export function writeCard(g: CanvasRenderingContext2D, text: string, who: string) {
  g.fillStyle = P.ink;
  g.font = type(600, 0.118);
  wrap(g, text, 0.09, 0.2, CARD.w - 0.15, 0.138);
  g.font = type(500, 0.088);
  g.globalAlpha = 0.78;
  g.fillText(who, 0.09, CARD.h - 0.085);
  g.globalAlpha = 1;
}

const JUG = [[0, 0], [0.16, 0], [0.24, 0.16], [0.22, 0.34], [0.1, 0.48], [0.09, 0.58], [0.13, 0.64]]; // prettier-ignore
const BOWL = [
  [0, 0],
  [0.1, 0],
  [0.12, 0.04],
  [0.24, 0.14],
  [0.29, 0.26],
];
const TALL = [
  [0, 0],
  [0.12, 0],
  [0.15, 0.3],
  [0.09, 0.62],
  [0.07, 0.72],
  [0.11, 0.78],
];
const POT = [
  [0, 0],
  [0.2, 0],
  [0.25, 0.2],
  [0.29, 0.42],
  [0.27, 0.42],
  [0.24, 0.36],
  [0, 0.36],
];

/** Лист со сгибом по середине и острым кончиком, плавно отогнутый наружу. */
function leaf() {
  const along = 12;
  const across = 4;
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= along; i++) {
    const k = i / along;
    const half = 0.235 * Math.sin(Math.PI * k ** 0.72) ** 0.85 + 0.004;
    for (let j = 0; j <= across; j++) {
      const side = (j / across) * 2 - 1;
      const x = side * half;
      const y = k * 1.14 - k ** 3 * 0.12;
      position.push(x, y, k ** 2 * 0.5 + (Math.abs(side) ** 1.4 - 1) * half * 0.45);
      if (i === along || j === across) continue;
      const at = i * (across + 1) + j;
      index.push(at, at + 1, at + across + 1, at + 1, at + across + 2, at + across + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Всё неподвижное: стены, мебель, посуда, бумага. Дальше оно объединяется в несколько предметов. */
export function furnish(kit: Kit, random: () => number) {
  const root = new THREE.Group();
  const add = (
    g: THREE.BufferGeometry,
    color: string,
    finish: Parameters<Kit["piece"]>[2],
    at: readonly [number, number, number],
    parent: THREE.Object3D = root,
  ) => kit.piece(g, color, finish, at, parent);

  /* ——— Пол и стены ——— */
  add(box(W + 0.75, 0.55, D + 0.75, 0.2), "#fbead2", "matte", [0, -0.36, 0]);
  const planks = 13;
  const plank = D / planks;
  const tones = ["#d99c60", "#cd9052", "#e2aa72", "#d3955a", "#dca56c"];
  for (let i = 0; i < planks; i++) {
    let x = X0;
    const cut = 2.2 + random() * 5;
    for (const length of [cut, W - cut]) {
      const color = tones[Math.floor(random() * tones.length)]!;
      const at = [x + length / 2, -0.06, Z0 + plank * (i + 0.5)] as const;
      add(box(length - 0.02, 0.12, plank - 0.02, 0.018), color, "wood", at);
      x += length;
    }
  }

  const back = group(0, 0, 0, 0, root);
  add(
    box(W + 0.35, H + 0.1, 0.3, 0.06),
    P.wall,
    "matte",
    [-0.17, H / 2 - 0.05, Z0 - 0.15],
    back,
  ).userData.flat = true;
  const panels = 18;
  for (let i = 0; i < panels; i++) {
    const w = W / panels;
    const at = [X0 + w * (i + 0.5), 0.6, Z0 + 0.02] as const;
    add(box(w - 0.025, 1.0, 0.06, 0.02), P.wallLow, "matte", at, back).userData.flat = true;
  }
  add(box(W, 0.09, 0.12, 0.03), P.trim, "matte", [0, 1.13, Z0 + 0.05], back);
  add(box(W, 0.24, 0.1, 0.03), P.trim, "matte", [0, 0.12, Z0 + 0.06], back);

  const wall = new THREE.Shape();
  wall.moveTo(-D / 2, 0);
  wall.lineTo(D / 2, 0);
  wall.lineTo(D / 2, H);
  wall.lineTo(-D / 2, H);
  wall.closePath();
  const windows = [-1.75, 1.35];
  const glass = 1.9;
  for (const c of windows) {
    const hole = new THREE.Path();
    hole.moveTo(c - glass / 2, 1.05);
    hole.lineTo(c - glass / 2, 2.95);
    hole.absarc(c, 2.95, glass / 2, Math.PI, 0, true);
    hole.lineTo(c + glass / 2, 1.05);
    hole.closePath();
    wall.holes.push(hole);
  }
  const side = group(0, 0, 0, 0, root);
  const sheet = new THREE.ExtrudeGeometry(wall, {
    depth: 0.3,
    bevelEnabled: false,
    curveSegments: 28,
  });
  const left = add(sheet, P.wallSide, "matte", [X0, 0, 0], side);
  left.rotation.y = -Math.PI / 2;
  left.userData.flat = true;
  // Стена против света: без запаса яркости она выглядит грязной.
  left.userData.glow = 1.28;
  add(box(0.1, 0.24, D, 0.03), P.trim, "matte", [X0 + 0.06, 0.12, 0], side);
  for (const c of windows) {
    const g = group(X0 - 0.15, 0, c, 0, side);
    add(box(0.1, 2.85, 0.08, 0.02), P.trim, "matte", [0, 2.45, 0], g);
    add(box(0.1, 0.08, glass, 0.02), P.trim, "matte", [0, 2.02, 0], g);
    add(box(0.1, 0.08, glass, 0.02), P.trim, "matte", [0, 2.95, 0], g);
    add(box(0.66, 0.1, glass + 0.34, 0.04), P.trim, "matte", [0.22, 1.03, 0], g);
    const arch = add(ring(glass / 2, 0.065, Math.PI, 36), P.trim, "matte", [0.17, 2.95, 0], g);
    arch.rotation.y = Math.PI / 2;
    for (const s of [-1, 1]) {
      add(box(0.13, 1.92, 0.13, 0.03), P.trim, "matte", [0.17, 2, (s * glass) / 2], g);
    }
  }

  /* ——— Растения и керамика ——— */
  const vase = (
    shape: number[][],
    color: string,
    at: readonly [number, number, number],
    size = 1,
    parent: THREE.Object3D = root,
  ) => {
    const mesh = add(lathe(shape), color, "glaze", at, parent);
    mesh.scale.setScalar(size);
    return mesh;
  };
  const blade = leaf();
  const plant = (
    at: readonly [number, number, number],
    size: number,
    leaves: number,
    color: string,
    spread = 0.55,
  ) => {
    const g = group(...at, 0, root);
    g.scale.setScalar(size);
    vase(POT, color, [0, 0, 0], 1, g);
    add(cyl(0.24, 0.24, 0.02), "#5b3a26", "matte", [0, 0.37, 0], g);
    for (let i = 0; i < leaves; i++) {
      const k = i / leaves;
      const stem = group(0, 0.36, 0, i * 2.4, g);
      const mesh = add(blade, i % 2 ? P.leaf : P.leaf2, "leaf", [0, 0, 0.03], stem);
      mesh.rotation.x = 0.12 + spread * (1 - k);
      mesh.scale.setScalar(0.75 + k * 0.65);
      mesh.userData.sway = 0.035 * size;
    }
  };
  plant([-4.2, 0, -3.0], 1.7, 13, P.cobalt);
  plant([-4.72, 1.08, 0.72], 0.62, 9, P.mustard);
  plant([4.42, 0, 2.9], 1.05, 11, P.tomato, 0.8);
  vase(JUG, P.glaze, [-4.72, 1.08, 1.45], 0.75);
  vase(BOWL, P.celadon, [-4.72, 1.08, 1.95], 0.7);
  vase(TALL, P.celadon, [-4.72, 1.08, -1.4], 0.8);
  vase(JUG, P.cobalt, [-4.72, 1.08, -2.05], 0.62);

  /* ——— Полки ——— */
  const sx = 4.12;
  const sz = Z0 + 0.29;
  for (const y of [1.45, 2.45, 3.45]) {
    add(box(1.45, 0.08, 0.5, 0.03), P.birch, "wood", [sx, y, sz]);
    for (const s of [-0.5, 0.5]) {
      add(box(0.06, 0.2, 0.34, 0.02), P.oak, "wood", [sx + s, y - 0.13, sz - 0.06]);
    }
  }
  vase(JUG, P.glaze, [3.72, 3.49, sz], 0.9);
  vase(TALL, P.tomato, [4.15, 3.49, sz], 0.9);
  vase(BOWL, P.celadon, [4.55, 3.49, sz], 0.75);
  vase(BOWL, P.glaze, [3.75, 2.49, sz], 0.8);
  vase(BOWL, P.mustard, [3.75, 2.6, sz], 0.7);
  vase(JUG, P.celadon, [4.45, 2.49, sz], 1);
  [P.cobalt, P.tomato, P.glaze, P.mustard, P.cobalt, P.celadon, P.tomato].forEach((color, i) => {
    const h = 0.56 + (i % 3) * 0.05;
    const g = group(3.56 + i * 0.15 + (i === 6 ? 0.09 : 0), 1.49 + h / 2, sz, 0, root);
    if (i === 6) g.rotation.z = 0.2;
    add(box(0.13, h, 0.36, 0.02), color, "matte", [0, 0, 0], g);
    add(box(0.09, 0.14, 0.01, 0.004), P.trim, "matte", [0, 0.1, 0.182], g);
  });

  /* ——— Посылки ——— */
  const parcel = (
    [w, h, d]: readonly [number, number, number],
    at: readonly [number, number, number],
    turn: number,
  ) => {
    const g = group(...at, turn, root);
    add(box(w, h, d, 0.03), "#d8a36d", "matte", [0, h / 2, 0], g);
    add(box(0.13, h + 0.012, d + 0.012, 0.01), "#f6e3c2", "matte", [0, h / 2, 0], g);
    add(box(0.26, 0.17, 0.01, 0.004), "#ffffff", "matte", [w * 0.27, h * 0.62, d / 2 + 0.004], g);
  };
  parcel([0.95, 0.62, 0.8], [4.05, 0, -3.05], 0.08);
  parcel([0.7, 0.42, 0.6], [3.98, 0.62, -3.07], -0.2);
  parcel([0.6, 0.5, 0.6], [3.05, 0, -3.15], 0.3);

  /* ——— Ковёр ——— */
  [[2.35, P.cobalt], [2.06, "#f9dcc8"], [1.8, P.cobalt]].forEach(([r, color], i) => {
    const mesh = add(cyl(r as number, r as number, 0.04, 72), color as string, "cloth", [0.2, 0.022 + i * 0.008, 1.15]);
    mesh.userData.weave = 22;
  }); // prettier-ignore

  /* ——— Стол и то, что на нём ——— */
  const { top } = TABLE;
  add(box(TABLE.w, 0.13, TABLE.d, 0.06), P.birch, "wood", [TABLE.x, top - 0.065, TABLE.z]);
  add(box(TABLE.w - 0.7, 0.14, 0.06, 0.02), P.oak, "wood", [TABLE.x, top - 0.19, TABLE.z + 0.6]);
  add(box(TABLE.w - 0.7, 0.14, 0.06, 0.02), P.oak, "wood", [TABLE.x, top - 0.19, TABLE.z - 0.6]);
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      const from = vec(TABLE.x + a * 2.35, 0.06, TABLE.z + b * 0.7);
      kit.rod(
        from,
        vec(TABLE.x + a * 2.1, top - 0.15, TABLE.z + b * 0.55),
        0.065,
        P.oak,
        "wood",
        root,
      );
    }
  }
  const mug = (x: number, z: number, color: string, turn = 0.2) => {
    const g = group(x, top, z, turn, root);
    const body = [
      [0, 0],
      [0.07, 0],
      [0.085, 0.03],
      [0.088, 0.17],
      [0.078, 0.17],
      [0.074, 0.13],
    ];
    add(lathe(body), color, "glaze", [0, 0, 0], g);
    add(cyl(0.077, 0.077, 0.01, 24), "#5a3420", "glaze", [0, 0.135, 0], g);
    add(ring(0.05, 0.015, Math.PI * 2, 18), color, "glaze", [0.095, 0.09, 0], g);
  };
  mug(-0.95, 0.02, P.tomato);
  mug(0.55, -0.1, P.cobalt, 2.6);
  mug(0.38, 1.02, P.glaze);
  const tall = vase(TALL, P.cobalt, [2.24, top, 0.42], 0.72);
  for (let i = 0; i < 5; i++) {
    const stem = group(tall.position.x, top + 0.5, tall.position.z, i * 1.35, root);
    kit.rod(
      vec(0, 0, 0),
      vec(0, 0.5 + (i % 3) * 0.1, 0.1 + i * 0.03),
      0.011,
      P.leaf,
      "matte",
      stem,
    );
    const color = i % 2 ? P.mustard : "#fff6e2";
    const flower = add(
      ball(0.065, 14),
      color,
      "matte",
      [0, 0.52 + (i % 3) * 0.1, 0.11 + i * 0.03],
      stem,
    );
    flower.scale.y = 0.75;
  }
  vase(BOWL, P.glaze, [1.86, top, 0.86], 0.8);
  [[-0.05, 0.03], [0.08, -0.04], [0.02, 0.09]].forEach(([x, z], i) => {
    const color = i === 1 ? P.mustard : "#ef7d3c";
    add(ball(0.09, 18), color, "matte", [1.86 + x!, top + 0.18, 0.86 + z!]);
  }); // prettier-ignore
  for (let i = 0; i < 3; i++) {
    const color = i === 1 ? "#fff0c4" : "#ffffff";
    const paper = add(box(0.62, 0.02, 0.44, 0.008), color, "matte", [-2.15 + i * 0.03, top + 0.012 + i * 0.021, 0.84]);
    paper.rotation.y = i * 0.16 - 0.1;
  } // prettier-ignore
  kit.rod(
    vec(-2.3, top + 0.085, 0.95),
    vec(-1.95, top + 0.085, 0.78),
    0.018,
    P.tomato,
    "matte",
    root,
  );
  const book = group(1.16, top, 0.93, -0.25, root);
  add(box(0.34, 0.045, 0.46, 0.012), P.tomato, "matte", [0, 0.023, 0], book);
  add(box(0.3, 0.04, 0.42, 0.012), P.celadon, "matte", [0.02, 0.066, 0.01], book).rotation.y = 0.2;

  /* ——— Лампа: стойка неподвижна, абажур светится ——— */
  const lamp = group(-3.55, 0, 2.5, 0, root);
  add(
    lathe([
      [0, 0],
      [0.38, 0],
      [0.37, 0.05],
      [0.12, 0.1],
      [0, 0.11],
    ]),
    P.ink,
    "glaze",
    [0, 0, 0],
    lamp,
  );
  kit.rod(vec(0, 0.05, 0), vec(0, 2.35, 0), 0.032, P.ink, "metal", lamp);
  const shade = lathe([
    [0.52, 0],
    [0.42, 0.28],
    [0.29, 0.56],
  ]);
  add(shade, P.mustard, "shade", [0, 2.24, 0], lamp).userData.flat = true;
  for (const [r, y] of [
    [0.52, 2.24],
    [0.29, 2.8],
  ] as const) {
    add(ring(r, 0.016), "#d8981a", "matte", [0, y, 0], lamp).rotation.x = Math.PI / 2;
  }

  /* ——— Гирлянда ——— */
  const top2 = H - 0.17;
  const hooks = [[X0 + 0.12, 3.4], [X0 + 0.12, 0], [X0 + 0.14, Z0 + 0.14], [-1.6, Z0 + 0.1], [1.7, Z0 + 0.1], [4.9, Z0 + 0.1]].map(([x, z]) => vec(x, top2, z)); // prettier-ignore
  const wire: THREE.Vector3[] = [];
  const garland = group(0, 0, 0, 0, root);
  hooks.slice(1).forEach((to, i) => {
    for (let k = 0; k < 8; k++) {
      const p = hooks[i]!.clone().lerp(to, k / 8);
      p.y -= Math.sin((k / 8) * Math.PI) * 0.17;
      wire.push(p);
      if (k % 2 === 0) continue;
      add(cyl(0.026, 0.03, 0.06, 10), P.ink, "matte", [p.x, p.y - 0.03, p.z], garland);
      add(ball(0.066, 14), "#fff1d0", "bulb", [p.x, p.y - 0.11, p.z], garland);
    }
  });
  wire.push(hooks.at(-1)!);
  const curve = new THREE.CatmullRomCurve3(wire, false, "catmullrom", 0.2);
  add(new THREE.TubeGeometry(curve, 150, 0.013, 5), P.ink, "matte", [0, 0, 0], garland);

  /* ——— Доска ——— */
  const board = group(0, 0, 0, 0, root);
  add(
    box(BOARD.w + 0.2, BOARD.h + 0.2, 0.12, 0.05),
    P.birch,
    "wood",
    [BOARD.x, BOARD.y, BOARD.z - 0.02],
    board,
  );
  add(
    box(BOARD.w, BOARD.h, 0.12, 0.02),
    P.cobalt,
    "matte",
    [BOARD.x, BOARD.y, BOARD.z + 0.02],
    board,
  ).userData.flat = true;
  for (const [column, row, , , color, turn] of TASKS) {
    const at = slot(column, row);
    const g = group(at.x, at.y, at.z, 0, root);
    g.rotation.z = turn;
    add(
      slab(card(CARD.w - 0.036, CARD.h - 0.036, 0.07), 0.02),
      color,
      "matte",
      [0, 0, 0],
      g,
    ).userData.flat = true;
    add(ball(0.045, 14), P.tomato, "glaze", [0, CARD.h / 2 - 0.03, 0.05], g);
  }

  /* ——— Часы и картины ——— */
  const clock = group(-3.35, 3.68, Z0 + 0.06, 0, root);
  add(cyl(0.44, 0.44, 0.1, 48), P.tomato, "glaze", [0, 0, 0], clock).rotation.x = Math.PI / 2;
  add(cyl(0.37, 0.37, 0.1, 48), "#fffaf0", "matte", [0, 0, 0.012], clock).rotation.x = Math.PI / 2;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const at = [Math.sin(a) * 0.3, Math.cos(a) * 0.3, 0.065] as const;
    add(ball(i % 3 ? 0.012 : 0.022, 8), P.ink, "matte", at, clock);
  }
  const poster = group(X0 + 0.04, 2.6, -0.2, Math.PI / 2, root);
  add(box(0.76, 0.98, 0.06, 0.02), P.birch, "wood", [0, 0, 0], poster);
  add(new THREE.PlaneGeometry(0.62, 0.84), P.trim, "matte", [0, 0, 0.034], poster);
  add(new THREE.CircleGeometry(0.15, 32), P.tomato, "matte", [0, 0.13, 0.037], poster);
  const wave = new THREE.Shape();
  wave.moveTo(-0.31, -0.42);
  wave.lineTo(-0.31, -0.2);
  wave.quadraticCurveTo(-0.11, 0.04, 0.05, -0.14);
  wave.quadraticCurveTo(0.19, -0.26, 0.31, -0.1);
  wave.lineTo(0.31, -0.42);
  wave.closePath();
  add(new THREE.ShapeGeometry(wave, 14), P.cobalt, "matte", [0, 0, 0.04], poster);
  const print = group(-3.35, 2.45, Z0 + 0.04, 0, root);
  add(box(1.02, 0.78, 0.06, 0.02), P.birch, "wood", [0, 0, 0], print);
  add(new THREE.PlaneGeometry(0.9, 0.66), P.celadon, "matte", [0, 0, 0.034], print);
  const outline = JUG.map(([x, y]) => new THREE.Vector2(x! * 0.86, y! * 0.72 - 0.23));
  const right = new THREE.SplineCurve(outline.slice(1)).getPoints(24);
  const mirror = right.map((p) => new THREE.Vector2(-p.x, p.y)).reverse();
  add(
    new THREE.ShapeGeometry(new THREE.Shape([...right, ...mirror])),
    P.trim,
    "matte",
    [0, 0, 0.037],
    print,
  );

  return root;
}

/** Надписи доски одним листом: заголовки колонок, линии и текст карточек. */
export function boardText(kit: Kit) {
  const label = kit.label(BOARD.w, BOARD.h, 380, (g) => {
    COLUMNS.forEach((title, i) => {
      const x = 0.76 + i * 1.393;
      g.fillStyle = "#fff";
      g.font = type(600, 0.186);
      g.fillText(title, x - CARD.w / 2 + 0.01, 0.35);
      if (i) {
        g.fillStyle = "rgba(255,255,255,0.3)";
        g.fillRect(x - 0.7, 0.18, 0.012, BOARD.h - 0.36);
      }
    });
    for (const [column, row, text, who, , turn] of TASKS) {
      g.save();
      g.translate(0.76 + column * 1.393, 0.87 + row * 0.79);
      g.rotate(-turn);
      g.translate(-CARD.w / 2, -CARD.h / 2);
      writeCard(g, text, who);
      g.restore();
    }
  });
  label.position.set(BOARD.x, BOARD.y, slot(0, 0).z + 0.032);
  return label;
}

type Spot = (x: number, z: number, w: number, d: number, blur: number, alpha: number) => void;

/** Мягкие тени там, где предметы касаются пола и стен. Нарисованы заранее и ничего не стоят в кадре. */
export function contact(kit: Kit) {
  const sheet = (w: number, h: number, draw: (spot: Spot) => void) =>
    kit.label(
      w,
      h,
      90,
      (g) => {
        draw((x, y, sw, sh, blur, alpha) => {
          // Рисуем за краем листа: на лист попадает только размытая тень.
          const far = 4000;
          g.shadowColor = `rgba(74,26,40,${alpha})`;
          g.shadowBlur = blur * 90;
          g.shadowOffsetX = far;
          g.beginPath();
          g.ellipse(x - far / 90, y, sw / 2, sh / 2, 0, 0, Math.PI * 2);
          g.fill();
        });
      },
      -1,
    );

  const floor = sheet(W, D, (spot) => {
    const at: Spot = (x, z, ...rest) => spot(x - X0, z - Z0, ...rest);
    at(X0, 0, 0.5, D * 1.3, 0.9, 0.42);
    at(0, Z0, W * 1.3, 0.5, 0.9, 0.42);
    at(TABLE.x, TABLE.z + 0.1, 4.6, 1.3, 1, 0.34);
    at(-4.2, -3, 0.95, 0.95, 0.4, 0.6);
    at(4.42, 2.9, 0.62, 0.62, 0.3, 0.6);
    at(-3.55, 2.5, 0.85, 0.85, 0.3, 0.5);
    at(4.05, -3.05, 1.2, 1, 0.35, 0.6);
    at(3.05, -3.15, 0.8, 0.8, 0.3, 0.5);
    for (const [x, z] of [[-1.75, -0.95], [1.4, -0.95], [0.62, 1.78]] as const) at(x, z, 0.8, 0.8, 0.45, 0.42);
    at(-1.75, 2.75, 1.15, 0.85, 0.3, 0.55);
  }); // prettier-ignore
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.062;

  const back = sheet(W, H, (spot) => {
    spot(0, H / 2, 0.6, H * 1.4, 0.9, 0.36);
    spot(W / 2, H, W * 1.3, 0.35, 0.8, 0.4);
    spot(BOARD.x - X0, H - BOARD.y + BOARD.h / 2 + 0.12, BOARD.w + 0.1, 0.2, 0.3, 0.5);
    for (const y of [1.45, 2.45, 3.45]) spot(9.12, H - y + 0.14, 1.5, 0.22, 0.25, 0.42);
    spot(1.65, H - 3.62, 0.95, 0.95, 0.2, 0.42);
    spot(1.65, H - 2.4, 1.1, 0.85, 0.2, 0.36);
    spot(0.8, H - 1.6, 1.4, 2.2, 0.8, 0.22);
  });
  back.position.set(0, H / 2, Z0 + 0.052);

  const side = sheet(D, H, (spot) => {
    spot(D, H / 2, 0.6, H * 1.4, 0.9, 0.36);
    spot(D / 2, H, D * 1.3, 0.35, 0.8, 0.36);
    spot(D / 2 + 0.2, H - 2.55, 0.85, 1.05, 0.2, 0.36);
  });
  side.position.set(X0 + 0.004, H / 2, 0);
  side.rotation.y = Math.PI / 2;
  return [floor, back, side];
}
