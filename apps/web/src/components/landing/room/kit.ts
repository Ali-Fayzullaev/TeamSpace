import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const P = {
  wall: "#f2a189",
  wallLow: "#e88e77",
  wallSide: "#ffcfb4",
  trim: "#fdf4e6",
  cobalt: "#2a4bc4",
  tomato: "#e8452a",
  mustard: "#f4b62e",
  birch: "#f3dcb8",
  oak: "#c98a52",
  leaf: "#2f7d4f",
  leaf2: "#57a868",
  glaze: "#f7f4ec",
  celadon: "#a7cfc0",
  ink: "#131a45",
  done: "#1f9d63",
} as const;

/** Комната: ширина, глубина, высота и координаты двух стен. */
export const ROOM = { W: 10, D: 7.6, H: 4.95, X0: -5, Z0: -3.8 };

export const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (value: number, from = 0, to = 1) => Math.min(to, Math.max(from, value));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (from: number, to: number, value: number) => {
  const x = clamp((value - from) / (to - from));
  return x * x * (3 - 2 * x);
};
/** Лёгкий перелёт за единицу: предметы встают на место с отскоком. */
export const spring = (x: number) =>
  x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2;

/** Случайность одна и та же при каждом открытии: картинка до загрузки совпадает со сценой. */
export function dice(seed: number) {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

export type Finish = "matte" | "glaze" | "wood" | "cloth" | "leaf" | "metal" | "bulb" | "shade";
type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
type Build = { kind: number; delay: number };

/* ——— Формы ——— */

export const box = (w: number, h: number, d: number, r = 0.05) =>
  new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const cyl = (top: number, bottom: number, h: number, s = 36) =>
  new THREE.CylinderGeometry(top, bottom, h, s);
export const ball = (r: number, s = 28) => new THREE.SphereGeometry(r, s, Math.ceil(s * 0.6));
export const ring = (r: number, tube: number, arc = Math.PI * 2, s = 32) =>
  new THREE.TorusGeometry(r, tube, 8, s, arc);
export const lathe = (points: number[][], from = 0, length = Math.PI * 2, s = 36) =>
  new THREE.LatheGeometry(
    new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(26),
    s,
    from,
    length,
  );

export function card(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y + h);
  s.lineTo(x + w - r, y + h);
  s.quadraticCurveTo(x + w, y + h, x + w, y + h - r);
  s.lineTo(x + w, y + r);
  s.quadraticCurveTo(x + w, y, x + w - r, y);
  s.lineTo(x + r, y);
  s.quadraticCurveTo(x, y, x, y + r);
  s.lineTo(x, y + h - r);
  s.quadraticCurveTo(x, y + h, x + r, y + h);
  return s;
}
export function slab(shape: THREE.Shape, depth: number) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.018,
    bevelThickness: 0.018,
    bevelSegments: 2,
    curveSegments: 8,
  });
  return g.translate(0, 0, -depth / 2);
}

export function group(x = 0, y = 0, z = 0, ry = 0, parent?: THREE.Object3D) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  parent?.add(g);
  return g;
}

/** Рисунок на холсте: подписи, тени, волокно дерева. */
export function paint(w: number, h: number, scale: number, draw: Draw) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const g = canvas.getContext("2d")!;
  g.scale(scale, scale);
  draw(g, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function wrap(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  width: number,
  step: number,
) {
  let line = "";
  let at = y;
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) {
      g.fillText(line, x, at);
      at += step;
      line = word;
    } else line = next;
  }
  g.fillText(line, x, at);
}

/* ——— Материалы и сборка ——— */

const VERTEX_HEAD = /* glsl */ `
uniform float uBuild;
uniform float uTime;
attribute vec4 aPart;
attribute float aKind;
attribute float aSway;
#include <common>`;

/** Сборка комнаты и качание листьев считаются на видеокарте: объединённая комната остаётся одним предметом. */
const VERTEX_BUILD = /* glsl */ `
#include <begin_vertex>
if (aKind > 0.5) {
  float bx = clamp((uBuild - aPart.w) / (aKind > 1.5 && aKind < 2.5 ? 0.8 : 0.55), 0.0, 1.0);
  float by = bx - 1.0;
  float bk = max(0.0001, 1.0 + 2.4 * by * by * by + 1.4 * by * by);
  if (aKind > 1.5 && aKind < 2.5) transformed.y *= bk;
  else transformed = aPart.xyz + (transformed - aPart.xyz) * bk;
  if (aKind > 2.5) transformed.y -= (1.0 - bk) * 3.0;
}
transformed.xz += vec2(sin(uTime * 0.9 + aPart.w * 40.0), cos(uTime * 0.7 + aPart.w * 30.0)) * aSway;`;

function grain(random: () => number) {
  const texture = paint(4, 1, 256, (g, w, h) => {
    g.fillStyle = "#fff";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      const y = random() * h;
      const a = 0.008 + random() * 0.028;
      const q = random() * 6;
      const turns = 1 + Math.floor(random() * 2);
      g.lineWidth = 0.004 + random() * 0.006;
      g.strokeStyle = `rgba(92,48,16,${0.05 + random() * 0.14})`;
      g.beginPath();
      for (let x = 0; x <= w + 0.05; x += 0.05) {
        g.lineTo(x, y + Math.sin((x / w) * Math.PI * 2 * turns + q) * a);
      }
      g.stroke();
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** Вязка: ряды коротких петель. Нужна только как рельеф ткани. */
function knit() {
  const texture = paint(1, 1, 128, (g) => {
    g.fillStyle = "#555";
    g.fillRect(0, 0, 1, 1);
    g.strokeStyle = "#fff";
    g.lineWidth = 0.075;
    g.lineCap = "round";
    for (let x = 0; x < 4; x++) {
      for (let y = -1; y < 5; y++) {
        const cx = (x + 0.5) / 4;
        const cy = y / 4;
        g.beginPath();
        g.moveTo(cx - 0.085, cy);
        g.lineTo(cx - 0.02, cy + 0.17);
        g.moveTo(cx + 0.085, cy);
        g.lineTo(cx + 0.02, cy + 0.17);
        g.stroke();
      }
    }
  });
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export class Kit {
  readonly time = { value: 0 };
  readonly build = { value: 99 };
  readonly materials: Record<Finish, THREE.MeshStandardMaterial>;
  private readonly shadow = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  private readonly baked: THREE.Mesh[] = [];

  constructor(private readonly random: () => number) {
    const make = (options: THREE.MeshStandardMaterialParameters) => {
      const material = new THREE.MeshStandardMaterial({ vertexColors: true, ...options });
      this.hook(material);
      return material;
    };
    this.materials = {
      matte: make({ roughness: 0.66 }),
      glaze: make({ roughness: 0.24, side: THREE.DoubleSide }),
      wood: make({ roughness: 0.56, map: grain(random) }),
      cloth: make({ roughness: 0.95, bumpMap: knit(), bumpScale: 1.6, side: THREE.DoubleSide }),
      leaf: make({ roughness: 0.46, side: THREE.DoubleSide }),
      metal: make({ roughness: 0.34, metalness: 0.35 }),
      bulb: make({ roughness: 0.3, emissive: "#ffc873", emissiveIntensity: 0 }),
      shade: make({
        roughness: 0.7,
        emissive: "#ffb13d",
        emissiveIntensity: 0,
        side: THREE.DoubleSide,
      }),
    };
    this.hook(this.shadow);
  }

  private hook(material: THREE.Material) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uBuild = this.build;
      shader.uniforms.uTime = this.time;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", VERTEX_HEAD)
        .replace("#include <begin_vertex>", VERTEX_BUILD);
    };
  }

  /** Заготовка: цвет хранится отдельно и попадает в вершины при объединении. */
  piece(
    geometry: THREE.BufferGeometry,
    color: string,
    finish: Finish = "matte",
    [x, y, z]: readonly [number, number, number] = [0, 0, 0],
    parent?: THREE.Object3D,
  ) {
    const mesh = new THREE.Mesh(geometry, this.materials[finish]);
    mesh.position.set(x, y, z);
    mesh.userData.color = color;
    mesh.userData.finish = finish;
    parent?.add(mesh);
    return mesh;
  }

  rod(
    a: THREE.Vector3,
    b: THREE.Vector3,
    r: number,
    color: string,
    finish: Finish = "matte",
    parent?: THREE.Object3D,
  ) {
    const along = b.clone().sub(a);
    const mesh = this.piece(
      new THREE.CapsuleGeometry(r, along.length(), 4, 12),
      color,
      finish,
      [0, 0, 0],
      parent,
    );
    mesh.position.copy(a).addScaledVector(along, 0.5);
    mesh.quaternion.setFromUnitVectors(vec(0, 1, 0), along.normalize());
    return mesh;
  }

  /** Одна геометрия в общем виде: индексы, цвет в вершинах, тень у нижнего края, данные для сборки. */
  private prepare(mesh: THREE.Mesh, to: THREE.Matrix4, part: THREE.Vector4, kind: number) {
    const g = mesh.geometry.clone();
    const position = g.getAttribute("position");
    const count = position.count;
    if (!g.index) g.setIndex(Array.from({ length: count }, (_, i) => i));
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    const finish = mesh.userData.finish as Finish;

    const uv = new Float32Array(count * 2);
    const source = g.getAttribute("uv");
    if (finish === "wood") {
      const size = max.clone().sub(min).toArray();
      const long = size.indexOf(Math.max(...size));
      const normal = g.getAttribute("normal");
      const shift = this.random();
      for (let i = 0; i < count; i++) {
        const n = [normal.getX(i), normal.getY(i), normal.getZ(i)].map(Math.abs);
        const p = [position.getX(i), position.getY(i), position.getZ(i)];
        n[long] = -1;
        const face = n.indexOf(Math.max(...n));
        const across = 3 - long - face;
        uv[i * 2] = p[long]! * 0.25 + shift * 3;
        uv[i * 2 + 1] = p[across]! * 0.7 + shift;
      }
    } else if (source) {
      const k = (mesh.userData.weave as number | undefined) ?? 1;
      for (let i = 0; i < count; i++) {
        uv[i * 2] = source.getX(i) * k;
        uv[i * 2 + 1] = source.getY(i) * k * 0.6;
      }
    }

    g.applyMatrix4(to);
    g.computeBoundingBox();
    const low = g.boundingBox!.min.y;
    const tall = g.boundingBox!.max.y - low;
    const foot = finish === "bulb" || tall < 0.12 || mesh.userData.flat ? 0 : 0.2;
    const color = new THREE.Color(mesh.userData.color as string);
    color.multiplyScalar((mesh.userData.glow as number | undefined) ?? 1);
    const colors = new Float32Array(count * 3);
    const parts = new Float32Array(count * 4);
    const kinds = new Float32Array(count).fill(kind);
    const sway = new Float32Array(count);
    const bend = (mesh.userData.sway as number | undefined) ?? 0;
    for (let i = 0; i < count; i++) {
      const up = (position.getY(i) - low) / (tall || 1);
      const shade = 1 - foot * (1 - smooth(0, 0.45, up));
      colors[i * 3] = color.r * shade;
      colors[i * 3 + 1] = color.g * shade;
      colors[i * 3 + 2] = color.b * shade;
      parts.set([part.x, part.y, part.z, part.w], i * 4);
      sway[i] = bend * up * up;
    }

    const out = new THREE.BufferGeometry();
    out.setIndex(g.index);
    out.setAttribute("position", g.getAttribute("position"));
    out.setAttribute("normal", g.getAttribute("normal"));
    out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    out.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    out.setAttribute("aPart", new THREE.BufferAttribute(parts, 4));
    out.setAttribute("aKind", new THREE.BufferAttribute(kinds, 1));
    out.setAttribute("aSway", new THREE.BufferAttribute(sway, 1));
    return out;
  }

  private merge(
    root: THREE.Object3D,
    plan: (part: THREE.Object3D) => Build & { at: THREE.Vector3 },
  ) {
    root.updateMatrixWorld(true);
    const home = root.matrixWorld.clone().invert();
    const buckets = new Map<Finish, THREE.BufferGeometry[]>();
    for (const part of root.children) {
      const { kind, delay, at } = plan(part);
      const data = new THREE.Vector4(at.x, at.y, at.z, delay);
      part.traverse((object) => {
        if (!(object instanceof THREE.Mesh) || !object.userData.finish) return;
        const finish = object.userData.finish as Finish;
        const to = home.clone().multiply(object.matrixWorld);
        const list = buckets.get(finish) ?? [];
        list.push(this.prepare(object, to, data, kind));
        buckets.set(finish, list);
      });
    }
    root.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
    return [...buckets].map(([finish, list]) => {
      const geometry = mergeGeometries(list);
      const mesh = new THREE.Mesh(geometry, this.materials[finish]);
      mesh.receiveShadow = true;
      mesh.castShadow = finish !== "bulb";
      return mesh;
    });
  }

  /** Неподвижная комната: сотни предметов становятся одним на каждый вид материала. */
  still(root: THREE.Object3D) {
    const bounds = new THREE.Box3();
    const meshes = this.merge(root, (part) => {
      bounds.setFromObject(part);
      const at = bounds.getCenter(vec());
      const wall = bounds.max.y - bounds.min.y > 4.2;
      const flat = bounds.max.y < 0.12;
      const delay = flat
        ? 0.05 + (at.z - ROOM.Z0) * 0.035 + (at.x - ROOM.X0) * 0.02
        : wall
          ? 0.35
          : 0.75 + at.y * 0.13 + (at.x - ROOM.X0) * 0.03 + (at.z - ROOM.Z0) * 0.02;
      if (!flat) at.y = bounds.min.y;
      return { kind: wall ? 2 : flat ? 3 : 1, delay, at };
    });
    for (const mesh of meshes) mesh.frustumCulled = false;
    this.baked.push(...meshes);
    return meshes;
  }

  /** Подвижная часть (голова, рука, кот) остаётся отдельной, но её мелочи тоже объединяются. */
  fuse<T extends THREE.Object3D>(root: T) {
    const meshes = this.merge(root, () => ({ kind: 0, delay: 0, at: vec() }));
    root.clear();
    root.add(...meshes);
    return root;
  }

  /** Пока комната собирается, её тени собираются вместе с ней. */
  building(on: boolean) {
    for (const mesh of this.baked) mesh.customDepthMaterial = on ? this.shadow : undefined;
  }

  /** Плоская подпись поверх предмета. */
  label(w: number, h: number, scale: number, draw: Draw, shift = -2) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({
        map: paint(w, h, scale, draw),
        transparent: true,
        depthWrite: false,
        roughness: 0.85,
        polygonOffset: true,
        polygonOffsetFactor: shift,
      }),
    );
    mesh.receiveShadow = true;
    return mesh;
  }

  dispose() {
    this.shadow.dispose();
    for (const material of Object.values(this.materials)) release(material);
  }
}

function release(material: THREE.Material) {
  for (const value of Object.values(material)) {
    if (value instanceof THREE.Texture) value.dispose();
  }
  material.dispose();
}

/** Освобождает память видеокарты: формы, материалы и рисунки всей сцены. */
export function empty(scene: THREE.Object3D) {
  scene.traverse((object) => {
    const { geometry, material } = object as Partial<THREE.Mesh>;
    geometry?.dispose();
    if (material) [material].flat().forEach(release);
    if (object instanceof THREE.InstancedMesh || object instanceof THREE.Light) object.dispose();
  });
}
