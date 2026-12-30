import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { BUBBLE, doll, laptop, makeCat, makeMessage } from "./cast";
import { boardText, contact, FONT, furnish, slot } from "./furnish";
import { box, clamp, dice, empty, group, Kit, lerp, P, smooth, spring, vec, ROOM } from "./kit";
import { makeConfetti, makeSky } from "./sky";

export type RoomOptions = {
  /** Настоящие экраны приложения для ноутбуков. */
  screens: { chat: string; board: string; document: string };
  /** Место в рассказе по прокрутке, от 0 до 4. */
  read: () => number;
  /** Каждый кадр: сглаженное место в рассказе и цвет неба. Тексты живут на странице, а не в сцене. */
  onFrame: (t: number, sky: string) => void;
  /** Видеокарта забрала сцену: странице пора показать картинки. */
  onLost?: () => void;
};
export type Room = Awaited<ReturnType<typeof createRoom>>;

type Shot = {
  at: THREE.Vector3;
  to: THREE.Vector3;
  /** Сдвиг кадра в долях экрана: на широком вправо от текста, на телефоне вниз. */
  shift: number;
};

const FOV = 24;
/** Кадр рассчитан на эти пропорции, на более узком экране он уменьшается целиком. */
const FIT = { wide: 1.6, phone: 0.62 };

const WIDE: readonly Shot[] = [
  { at: vec(16.2, 12.2, 20.9), to: vec(0.05, 1.75, 0), shift: 0.185 },
  { at: vec(2.4, 4.7, 11.2), to: vec(-0.95, 2.6, -0.5), shift: 0.17 },
  { at: vec(2.3, 5.3, 10), to: vec(0.35, 2.75, -3.4), shift: 0.19 },
  { at: vec(1.1, 5.2, 9.7), to: vec(0.4, 2.75, -3.4), shift: 0.19 },
  { at: vec(11.1, 8.8, 22), to: vec(0.15, 2.0, 0), shift: 0.185 },
];
const PHONE: readonly Shot[] = [
  { at: vec(21, 15.6, 27), to: vec(0.1, 1.5, 0), shift: 0.17 },
  { at: vec(2.5, 4.5, 10.9), to: vec(-0.95, 2.3, -0.5), shift: 0.15 },
  { at: vec(1.4, 5.6, 12.6), to: vec(-0.55, 2.45, -3.4), shift: 0.11 },
  { at: vec(2.4, 5.6, 12.4), to: vec(1.4, 2.45, -3.4), shift: 0.11 },
  { at: vec(9.6, 8.2, 19.6), to: vec(-0.35, 1.95, 0), shift: 0.17 },
];

const ramp = (stops: readonly (readonly [number, string])[]) => {
  const list = stops.map(([t, c]) => [t, new THREE.Color(c)] as const);
  return (t: number, out: THREE.Color) => {
    let i = 0;
    while (i < list.length - 2 && t > list[i + 1]![0]) i++;
    const [from, a] = list[i]!;
    const [to, b] = list[i + 1]!;
    return out.copy(a).lerp(b, clamp((t - from) / (to - from)));
  };
};
const SKY = [[0, "#96cbec"], [2, "#a6d8f2"], [2.6, "#ffdca6"], [3.05, "#ffc27a"], [3.35, "#c8687c"], [3.75, "#1b2466"], [4, "#161d58"]] as const; // prettier-ignore
const SUN = [[0, "#fff0d2"], [2, "#fff6e6"], [2.8, "#ffb070"], [3.2, "#ff8a5c"], [4, "#8ea2ff"]] as const; // prettier-ignore

/** Даёт странице отрисоваться и ответить на нажатие между тяжёлыми шагами. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve));

export async function createRoom(stage: HTMLElement, options: RoomOptions) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  // Без видеокарты сцена шла бы рывками: в таком браузере страница покажет картинки.
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) throw new Error("WebGL недоступен");

  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: true });
  const scene = new THREE.Scene();
  const undo: (() => void)[] = [];
  const clean = () => {
    undo.forEach((off) => off());
    empty(scene);
    scene.environment?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };

  try {
    return await compose();
  } catch (error) {
    clean();
    throw error;
  }

  async function compose() {
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.NeutralToneMapping;
    const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 90);

    const load = async (url: string) => {
      const texture = await new THREE.TextureLoader().loadAsync(url);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      return texture;
    };
    const { screens } = options;
    // Без шрифта надписи останутся читаемыми, а вот без экранов сцену не показываем.
    // Пробела в строке нет нарочно: он есть в каждом наборе Rubik, и загрузились бы все шесть.
    const fonts = Promise.allSettled(
      [500, 600, 700].map((w) => document.fonts.load(`${w} 40px "${FONT}"`, "ГотовоTS")),
    );
    const [chat, board, paper] = await Promise.all(
      [screens.chat, screens.board, screens.document].map(load),
    );
    await fonts;
    await breathe();

    const pmrem = new THREE.PMREMGenerator(renderer);
    const studio = new RoomEnvironment();
    scene.environment = pmrem.fromScene(studio, 0.04).texture;
    studio.dispose();
    pmrem.dispose();
    await breathe();

    /* ——— Комната и все, кто в ней ——— */
    const random = dice(7);
    const kit = new Kit(random);
    undo.push(() => kit.dispose());
    const furniture = furnish(kit, random);
    const timur = doll(kit, furniture, {
      at: [-1.8, -0.95], turn: 0.1, shirt: P.mustard, knit: "#d99a17",
      skin: "#edbd8c", hair: "#2b2236", style: "tuft",
    }, random); // prettier-ignore
    const eva = doll(kit, furniture, {
      at: [1.42, -0.95], turn: -0.12, shirt: P.tomato, knit: "#c23319",
      skin: "#f6d2ac", hair: "#8a4526", style: "bun",
    }, random); // prettier-ignore
    const third = doll(kit, furniture, {
      at: [0.78, 1.78], turn: Math.PI + 0.66, shirt: "#8fcdb8", knit: "#69ae97",
      skin: "#d9a06e", hair: "#dd9f3f", style: "bob",
    }, random); // prettier-ignore
    third.gaze = [0.12, 0.42];
    const dolls = [timur, eva, third];
    const laptops = [
      laptop(kit, furniture, [-1.75, 1.2, -0.02], Math.PI + 0.1, chat!),
      laptop(kit, furniture, [1.35, 1.2, -0.02], Math.PI - 0.12, paper!),
      laptop(kit, furniture, [-0.5, 1.2, 0.72], 0.2, board!),
    ];
    const front = laptops[2]!.material;
    await breathe();

    const cat = makeCat(kit);
    const message = makeMessage(kit);
    const words = boardText(kit);
    const shadows = contact(kit);
    const sky = makeSky(kit, random);
    const confetti = makeConfetti(random);
    const hands = [
      [0.2, 0.035],
      [0.29, 0.022],
    ].map(([length, width]) => {
      const hand = group(-3.35, 3.68, ROOM.Z0 + 0.135);
      kit.piece(
        box(width!, length!, 0.015, 0.006),
        P.ink,
        "matte",
        [0, length! / 2 - 0.03, 0],
        hand,
      );
      return kit.fuse(hand);
    });
    await breathe();
    scene.add(
      ...kit.still(furniture),
      ...dolls.map((d) => d.body),
      ...laptops.map((l) => l.plane),
      ...hands,
      ...shadows,
      words,
      cat.root,
      message.flying,
      message.answer,
      message.typing,
      sky.root,
      confetti.mesh,
    );
    await breathe();

    /** Предметы, которые двигаются сами: при сборке комнаты они появляются по очереди. */
    const parts = [
      ...dolls.map((d, i) => [d.body, 1.15 + i * 0.16] as const),
      ...laptops.map((l) => [l.plane, 1.35] as const),
      ...hands.map((hand) => [hand, 1.3] as const),
      [cat.root, 1.55] as const,
    ];

    /* ——— Свет ——— */
    const sun = new THREE.DirectionalLight("#fff1d6", 3.4);
    sun.castShadow = true;
    sun.shadow.radius = 4;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    const view = { left: -8.5, right: 8.5, top: 8, bottom: -7, near: 1, far: 34 };
    Object.assign(sun.shadow.camera, view);
    sun.target.position.set(0, 1, 0);
    const day = new THREE.HemisphereLight("#e4f1ff", "#eaa684", 1);
    const lamp = new THREE.PointLight("#ffb45c", 0, 9, 1.6);
    lamp.position.set(-3.55, 2.4, 2.5);
    const garland = new THREE.PointLight("#ffc27a", 0, 9, 1.5);
    garland.position.set(0.4, 4.4, -2.2);
    const over = new THREE.PointLight("#ffcf94", 0, 8, 1.5);
    over.position.set(0, 3.6, 1.6);
    const glow = new THREE.PointLight("#a9c4ff", 0, 2.4, 1.8);
    glow.position.set(-1.7, 1.7, -0.35);
    scene.add(sun, sun.target, day, lamp, garland, over, glow);

    /* ——— Размер и качество ——— */
    let width = 0;
    let height = 0;
    let phone = false;
    let quality = 0;
    const resize = () => {
      width = stage.clientWidth;
      height = stage.clientHeight;
      phone = width / height < 0.9;
      const sharp = [phone ? 2 : 1.75, 1.25, 1, 0.8][quality]!;
      renderer.setPixelRatio(Math.min(devicePixelRatio, sharp));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
    };
    const shadowSize = () => {
      const size = phone || quality > 1 ? 1024 : 2048;
      if (sun.shadow.mapSize.x === size) return;
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    };

    /* ——— Рассказ ——— */
    const above = vec(-1.32, 3.47, -0.55);
    const slots = [slot(0, 1), slot(1, 1), slot(2, 1), slot(3, 2)];
    const skyAt = ramp(SKY);
    const sunAt = ramp(SUN);
    const skyColor = new THREE.Color();
    const tint = new THREE.Color();
    const turn = new THREE.Quaternion();
    const up = vec(0, 1, 0);
    const at = vec();
    const to = vec();
    const a = vec();
    const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
    let t = options.read();
    let party = -1;
    let lampOn: boolean | null = null;
    let lampNow = 0;
    const tiny = (value: number) => Math.max(0.0001, value);
    const pop = (value: number, extra: number) => value * (1 + Math.sin(value * Math.PI) * extra);

    /** Ставит всё на места. time — секунды с начала, live — насколько комната ожила (0 — картинка). */
    function pose(time: number, live: number, dt: number) {
      // Камера: между остановками плавный переезд, на самой остановке кадр почти стоит.
      const shots = phone ? PHONE : WIDE;
      const step = Math.min(3, Math.floor(t));
      const k = smooth(0.14, 0.92, t - step);
      const from = shots[step]!;
      const next = shots[step + 1]!;
      at.lerpVectors(from.at, next.at, k);
      to.lerpVectors(from.to, next.to, k);
      const shift = lerp(from.shift, next.shift, k);
      const follow = 1 - Math.exp(-dt * 4);
      pointer.sx = lerp(pointer.sx, pointer.x, follow);
      pointer.sy = lerp(pointer.sy, pointer.y, follow);
      a.copy(at).sub(to);
      const breath = Math.sin(time * 0.25) * 0.05 * live * (1 - Math.min(1, t));
      a.applyAxisAngle(up, breath - pointer.sx * 0.24);
      a.y += pointer.sy * 1.2;
      camera.position.copy(to).add(a);
      camera.lookAt(to);
      camera.zoom = Math.min(1, width / height / (phone ? FIT.phone : FIT.wide));
      if (phone) camera.setViewOffset(width, height, 0, -height * shift, width, height);
      else camera.setViewOffset(width, height, -width * shift, 0, width, height);

      // Время суток.
      const dusk = smooth(2.2, 3.1, t);
      const night = smooth(3.12, 3.75, t);
      const lit = smooth(2.95, 3.45, t);
      skyAt(t, skyColor);
      sunAt(t, sun.color);
      sun.intensity = lerp(lerp(4.6, 3.6, dusk), 0.45, night);
      sun.position.set(lerp(-10, -11, dusk), lerp(8.6, 6, dusk) + night * 5, lerp(4.6, 6.2, dusk));
      day.intensity = lerp(lerp(1.3, 1, dusk), 0.42, night);
      scene.environmentIntensity = lerp(0.5, 0.16, night);
      lampNow = lerp(lampNow, lampOn === null ? lit : +lampOn, live ? 1 - Math.exp(-dt * 12) : 1);
      lamp.intensity = lampNow * lerp(10, 26, lit);
      garland.intensity = lit * 15;
      over.intensity = lit * 13;
      glow.intensity = lit * 1.1;
      kit.materials.shade.emissiveIntensity = lampNow * 1.05;
      kit.materials.bulb.emissiveIntensity = lit * 3.2;
      for (const { material } of laptops) material.emissiveIntensity = lerp(0.95, 0.85, lit);
      // На ближнем ноутбуке тот же рассказ: сначала чат, потом доска, вечером снова чат.
      const screen = t > 1.5 && t < 3.5 ? board! : chat!;
      front.emissiveMap = screen;
      const hour = lerp(9.17, 19, clamp(t / 4));
      hands[0]!.rotation.z = (-hour / 12) * Math.PI * 2;
      hands[1]!.rotation.z = -hour * Math.PI * 2;

      // Небо держится за камерой и всегда заполняет кадр.
      a.copy(camera.position).sub(to);
      const far = a.length();
      sky.root.quaternion.copy(camera.quaternion);
      sky.root.position.copy(to).addScaledVector(a, -15 / far);
      sky.root.scale.setScalar(((far + 15) / 44) * (phone ? 0.8 : 1));
      sky.update(time, t, dusk, night, phone, smooth(0, 0.5, live));

      // Сообщение: появляется, переворачивается в полёте и идёт по колонкам.
      const born = smooth(0.5, 0.82, t);
      const fly = smooth(1.3, 1.88, t);
      const moves = [smooth(2.28, 2.5, t), smooth(2.62, 2.84, t), smooth(2.96, 3.18, t)];
      const arc = Math.sin(fly * Math.PI);
      let lift = 0;
      a.copy(slots[0]!);
      moves.forEach((move, i) => {
        a.lerp(slots[i + 1]!, move);
        lift += Math.sin(move * Math.PI) * 0.4;
      });
      const { flying, answer, badge, typing } = message;
      const hover = Math.sin(time * 1.4) * 0.03 * live;
      flying.visible = born > 0.001;
      flying.position.lerpVectors(above, a, fly);
      flying.position.y += arc * 0.55 + (1 - fly) * hover;
      flying.position.z += arc * 1.3 + lift;
      flying.rotation.set(arc * -0.25, lerp(0.3, Math.PI, fly), arc * 0.22 - lift * 0.18);
      flying.scale.setScalar(tiny(pop(born, 0.14) * lerp(BUBBLE, 1, fly)));
      message.tail.scale.setScalar(tiny(1 - smooth(0, 0.45, fly)));
      message.pin.scale.setScalar(tiny(smooth(0.85, 1, fly)));
      message.flyingPaper.color
        .set("#ffffff")
        .lerp(tint.set("#ffd34f"), smooth(0.25, 0.6, fly))
        .lerp(tint.set("#7fdcab"), moves[2]!);
      message.flyingPaper.emissiveIntensity = 0.12 * (1 - fly);

      // Ответ приходит туда, где разговор начался.
      const back = smooth(3.45, 3.75, t);
      const done = smooth(3.68, 3.92, t);
      answer.visible = back > 0.001;
      answer.position.copy(above);
      answer.position.y += hover;
      answer.rotation.y = 0.42;
      answer.scale.setScalar(tiny(BUBBLE * 1.14 * pop(back, 0.12)));
      message.answerPaper.emissiveIntensity = 0.42;
      badge.scale.setScalar(tiny(pop(done, 0.35)));
      const wait = 1 - smooth(0.3, 0.5, t);
      typing.visible = wait > 0.001;
      typing.scale.setScalar(tiny(wait));
      message.dots.forEach((dot, i) => {
        dot.position.y = Math.max(0, Math.sin(time * 4 - i * 0.7)) * 0.07 * live;
      });

      // Маленькая жизнь: печатают, покачиваются, в финале поднимают руки.
      const since = party < 0 ? 0 : time - party;
      const cheer = smooth(3.74, 3.92, t) * (1 - smooth(3.2, 4.4, since));
      const glad = smooth(3.6, 3.95, t);
      dolls.forEach((d, i) => {
        const typingNow = Math.sin(time * 0.7 + d.phase) > -0.2 ? live : 0;
        const hello = time - d.waved;
        const wave = hello < 1.8 ? Math.sin(clamp(hello / 1.8) * Math.PI) : 0;
        d.head.rotation.set(
          d.gaze[0] + Math.sin(time * 1.1 + d.phase) * 0.03 * live,
          d.gaze[1] + Math.sin(time * 0.45 + d.phase) * 0.14 * live,
          Math.sin(time * 0.8 + d.phase) * 0.05 * live,
        );
        d.body.scale.y = 1 + Math.sin(time * 1.6 + d.phase) * 0.006 * live;
        d.arms.forEach((arm, side) => {
          const tap = Math.max(0, Math.sin(time * 9 + side * 2.4 + d.phase)) * -0.05 * typingNow;
          const raised = -1.75 + Math.sin(time * 11 + i + side) * 0.16 * live;
          arm.rotation.set(lerp(tap, raised, cheer), (side ? 1 : -1) * 0.75 * cheer, 0);
          if (!side || !wave) return;
          const k = Math.min(1, wave * 1.6);
          arm.rotation.x = lerp(arm.rotation.x, -2, k);
          arm.rotation.y = lerp(arm.rotation.y, 0.6, k);
          arm.rotation.z = Math.sin(hello * 13) * 0.3 * wave;
        });
        d.body.position.y = 0.73 + Math.abs(Math.sin(time * 6 + i)) * 0.07 * cheer * live;
      });
      // Все смотрят на ответ над Тимуром.
      timur.head.rotation.x = lerp(timur.head.rotation.x, -0.24, glad);
      eva.head.rotation.y = lerp(eva.head.rotation.y, -0.7, glad);
      third.head.rotation.y = lerp(third.head.rotation.y, 0.1, glad);

      const hop = time - cat.hopped;
      const jump = hop < 0.6 ? Math.sin((hop / 0.6) * Math.PI) : 0;
      cat.root.position.y = 0.04 + jump * 0.5;
      cat.root.rotation.x = -jump * 0.2;
      const said = hop < 2 ? smooth(0.05, 0.25, hop) * (1 - smooth(1.7, 2, hop)) : 0;
      cat.say.visible = said > 0;
      cat.say.scale.setScalar(tiny(2.1 * said));
      cat.say.quaternion
        .copy(cat.root.getWorldQuaternion(turn).invert())
        .multiply(camera.quaternion);
      cat.body.scale.y = 1 + Math.sin(time * 1.5) * 0.026 * live;
      cat.head.rotation.z = Math.sin(time * 0.5) * 0.04 * live;
      kit.time.value = time * live;

      if (live) {
        if (t > 3.78 && party < 0) party = time;
        if (t < 3.4) party = -1;
      }
      confetti.update(party < 0 ? -1 : time - party);
    }

    /** Комната собирается: сначала пол и стены, потом мебель и фигурки. */
    function assemble(seconds: number) {
      kit.build.value = seconds;
      for (const [object, delay] of parts) {
        object.scale.setScalar(tiny(spring((seconds - delay) / 0.55)));
      }
      // Тени на стенах ждут, пока на них что-нибудь повесят.
      shadows.forEach((sheet, i) => {
        sheet.material.opacity = i ? smooth(1.5, 2.1, seconds) : smooth(0.9, 1.7, seconds);
      });
      words.material.opacity = smooth(1.35, 1.8, seconds);
      message.typing.scale.multiplyScalar(tiny(smooth(2.1, 2.4, seconds)));
    }

    function draw() {
      renderer.render(scene, camera);
      options.onFrame(t, skyColor.getStyle());
    }

    resize();
    shadowSize();
    stage.append(canvas);
    undo.push(() => canvas.remove());

    // Готовим всё заранее, даже то, что появится позже: иначе первая прокрутка споткнётся.
    pose(0, 0, 0);
    const hidden: THREE.Object3D[] = [];
    scene.traverse((object) => {
      if (object.visible) return;
      hidden.push(object);
      object.visible = true;
    });
    kit.building(true);
    await renderer.compileAsync(scene, camera);
    for (const texture of [chat, board, paper]) renderer.initTexture(texture!);
    await breathe();
    renderer.render(scene, camera);
    kit.building(false);
    for (const object of hidden) object.visible = false;
    await breathe();
    pose(0, 0, 0);
    draw();

    /* ——— Ход времени ——— */
    let request = 0;
    let previous = 0;
    let clock = 0;
    let building = -1;
    let slow = 0;
    let counted = -30;

    /** Если кадры идут туго, снижаем чёткость: рассказ важнее. */
    function measure(gap: number) {
      if (quality === 3 || building >= 0 || gap > 400) return;
      if (++counted <= 0) return;
      slow += gap;
      if (counted < 45) return;
      const average = slow / counted;
      counted = slow = 0;
      if (average < 24) return;
      quality++;
      counted = -10;
      resize();
      shadowSize();
    }

    function frame(now: number) {
      request = requestAnimationFrame(frame);
      const gap = previous ? now - previous : 16;
      previous = now;
      const dt = Math.min(0.06, gap / 1000);
      clock += dt;
      const goal = options.read();
      t = lerp(t, goal, 1 - Math.exp(-dt * 5.5));
      if (Math.abs(goal - t) < 0.0004) t = goal;
      pose(clock, smooth(0, 1.4, clock), dt);
      if (building >= 0) {
        building += dt * (t > 0.3 ? 4 : 1);
        assemble(building);
        if (building > 2.7) {
          building = -1;
          kit.build.value = 99;
          kit.building(false);
        }
      }
      draw();
      measure(gap);
    }

    /* ——— Ответ на мышь и касание ——— */
    const ray = new THREE.Raycaster();
    const point = new THREE.Vector2();
    const hit = vec();
    const spots: [THREE.Box3, () => void][] = [
      [new THREE.Box3(vec(-2.4, 0, 2.2), vec(-1, 0.75, 3.4)), () => (cat.hopped = clock)],
      [
        new THREE.Box3(vec(-4.1, 0, 1.95), vec(-3, 2.85, 3.05)),
        () => (lampOn = !(lampOn ?? t > 3.2)),
      ],
      ...dolls.map((d): [THREE.Box3, () => void] => {
        const { x, z } = d.body.position;
        return [
          new THREE.Box3(vec(x - 0.45, 0.6, z - 0.45), vec(x + 0.45, 2.5, z + 0.45)),
          () => (d.waved = clock),
        ];
      }),
    ];
    const pick = (event: PointerEvent | MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      point.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((event.clientY - rect.top) / rect.height) * 2,
      );
      ray.setFromCamera(point, camera);
      let near = Infinity;
      let found: (() => void) | undefined;
      for (const [zone, action] of spots) {
        const distance = ray.ray.intersectBox(zone, hit)?.distanceTo(camera.position) ?? Infinity;
        if (distance < near) [near, found] = [distance, action];
      }
      return found;
    };
    let looked = 0;
    const onClick = (event: MouseEvent) => pick(event)?.();
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      pointer.x = event.clientX / innerWidth - 0.5;
      pointer.y = event.clientY / innerHeight - 0.5;
      if (event.target !== canvas || event.timeStamp - looked < 90) return;
      looked = event.timeStamp;
      canvas.style.cursor = pick(event) ? "pointer" : "";
    };
    const onLost = (event: Event) => {
      event.preventDefault();
      cancelAnimationFrame(request);
      options.onLost?.();
    };
    canvas.addEventListener("click", onClick);
    canvas.addEventListener("webglcontextlost", onLost);
    addEventListener("pointermove", onMove, { passive: true });
    const sized = new ResizeObserver(() => {
      if (stage.clientWidth === width && stage.clientHeight === height) return;
      resize();
      shadowSize();
      pose(clock, smooth(0, 1.4, clock), 0);
      draw();
    });
    sized.observe(stage);
    undo.push(() => {
      cancelAnimationFrame(request);
      sized.disconnect();
      removeEventListener("pointermove", onMove);
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("webglcontextlost", onLost);
    });

    return {
      canvas,
      renderer,
      scene,
      /** Начать с собирающейся комнаты, а не с готового первого кадра. */
      build() {
        building = 0;
        kit.building(true);
        assemble(0);
        draw();
      },
      /** Сцена рисуется, только пока её видно. */
      run(on: boolean) {
        cancelAnimationFrame(request);
        previous = 0;
        if (on) request = requestAnimationFrame(frame);
      },
      /** Один неподвижный кадр: из таких кадров сделаны картинки для страницы без 3D. */
      still(place: number, live = 0) {
        t = place;
        pose(0, live, 0);
        draw();
      },
      dispose: clean,
    };
  }
}
