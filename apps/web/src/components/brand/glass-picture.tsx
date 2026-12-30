import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

export type Picture = "chat" | "board" | "document" | "done" | "lost";

const SIZES = {
  medium: "h-[176px] w-[256px]",
  /** Когда кроме рисунка на экране почти ничего нет. */
  large: "h-[264px] w-[384px] max-w-full",
} as const;

const CARD = "var(--ts-card-hover)";
const LINE = "var(--ts-border-strong)";
const INK = "var(--ts-primary)";
const ON_INK = "var(--ts-on-primary)";
const DONE = "#18804f";
const PEACH = "#ffcba6";
const LILAC = "#bccbfb";
const MINT = "#b4e4d0";

/** Стеклянное окно: основа каждого рисунка. */
function Pane({ x, y, w, h, r = 18 }: { x: number; y: number; w: number; h: number; r?: number }) {
  return (
    <rect
      x={x}
      y={y}
      width={w}
      height={h}
      rx={r}
      fill="var(--ts-glass-top)"
      stroke="var(--ts-glass-line)"
      strokeWidth="1.5"
    />
  );
}

/** Строка текста без слов. */
function Text({ x, y, w, fill = LINE }: { x: number; y: number; w: number; fill?: string }) {
  return <rect x={x} y={y} width={w} height="5" rx="2.5" fill={fill} />;
}

function Tick({ x, y, r, fill = DONE }: { x: number; y: number; r: number; fill?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${r / 8})`}>
      <circle r="8" fill={fill} />
      <path
        d="m-3.2.3 2.2 2.2 4.3-4.6"
        fill="none"
        stroke={fill === INK ? ON_INK : "#fff"}
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
}

function Card({ x, y, w = 58, face }: { x: number; y: number; w?: number; face: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={w} height="42" rx="9" fill={CARD} />
      <Text x={9} y={10} w={w - 22} />
      <Text x={9} y={20} w={w - 34} />
      <circle cx={w - 13} cy="31" r="6" fill={face} />
    </g>
  );
}

const DRAWINGS: Record<Picture, ReactNode> = {
  // Переписка: два человека, ответ и отметка «Готово» под сообщением.
  chat: (
    <g transform="rotate(-3 128 88)">
      <Pane x={28} y={14} w={200} h={148} />
      <circle cx="50" cy="44" r="9" fill={LILAC} />
      <path
        d="M66 32h74a11 11 0 0 1 11 11v10a11 11 0 0 1-11 11H77a11 11 0 0 1-11-11Z"
        fill={CARD}
      />
      <Text x={78} y={41} w={58} />
      <Text x={78} y={51} w={38} />
      <path
        d="M130 74h71a11 11 0 0 1 11 11v5a11 11 0 0 1-11 11h-60a11 11 0 0 1-11-11Z"
        fill={INK}
      />
      <Text x={143} y={85} w={52} fill={ON_INK} />
      <circle cx="50" cy="121" r="9" fill={PEACH} />
      <path
        d="M66 109h92a11 11 0 0 1 11 11v14a11 11 0 0 1-11 11H77a11 11 0 0 1-11-11Z"
        fill={CARD}
      />
      <Text x={78} y={119} w={74} />
      <Text x={78} y={129} w={46} />
      <rect x="138" y="134" width="44" height="20" rx="10" fill={DONE} />
      <Tick x={150} y={144} r={5} fill="#18804f" />
      <Text x={158} y={141.5} w={16} fill="#fff" />
    </g>
  ),
  // Доска: одну карточку уже несут в соседнюю колонку.
  board: (
    <>
      <Pane x={14} y={18} w={228} h={140} />
      {[24, 97, 170].map((x, i) => (
        <g key={x}>
          <rect x={x} y="28" width="62" height="120" rx="12" fill="var(--ts-surface-muted)" />
          <circle cx={x + 11} cy="40" r="4" fill={[LINE, "#f4b62e", DONE][i]} />
          <Text x={x + 20} y={37.5} w={26} />
        </g>
      ))}
      <Card x={26} y={52} face={MINT} />
      <Card x={99} y={98} face={LILAC} />
      <Card x={172} y={52} face={PEACH} />
      <Card x={172} y={98} face={MINT} />
      <rect
        x="99.75"
        y="52.75"
        width="56.5"
        height="40.5"
        rx="9"
        fill="none"
        stroke={LINE}
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />
      <g transform="translate(66 60) rotate(-7)">
        <rect y="6" width="62" height="44" rx="10" fill="rgb(50 45 80 / 0.16)" />
        <rect width="62" height="44" rx="10" fill={INK} />
        <Text x={10} y={11} w={36} fill={ON_INK} />
        <Text x={10} y={21} w={24} fill={ON_INK} />
        <circle cx="49" cy="33" r="6" fill={LILAC} />
      </g>
    </>
  ),
  // Документ со списком дел.
  document: (
    <>
      <g transform="rotate(6 128 88)" opacity="0.5">
        <Pane x={76} y={14} w={118} h={146} />
      </g>
      <g transform="rotate(-3 128 88)">
        <Pane x={56} y={10} w={134} h={156} />
        <rect x="66" y="20" width="114" height="136" rx="11" fill={CARD} />
        <rect x="78" y="33" width="58" height="9" rx="4.5" fill={INK} />
        <Text x={78} y={52} w={88} />
        <Text x={78} y={62} w={70} />
        <Tick x={84} y={88} r={6} fill={INK} />
        <Text x={97} y={85.5} w={60} />
        <Tick x={84} y={109} r={6} fill={INK} />
        <Text x={97} y={106.5} w={44} />
        <circle cx="84" cy="130" r="5.25" fill="none" stroke={LINE} strokeWidth="1.5" />
        <Text x={97} y={127.5} w={54} />
      </g>
    </>
  ),
  // Всё сделано: стопка карточек с отметкой.
  done: (
    <>
      <g transform="rotate(5 128 88)" opacity="0.5">
        <Pane x={58} y={34} w={140} h={92} />
      </g>
      <g transform="rotate(-4 128 88)">
        <Pane x={50} y={36} w={156} h={104} />
        <rect x="60" y="46" width="136" height="84" rx="12" fill={CARD} />
        <Text x={76} y={63} w={34} />
        <rect x="76" y="77" width="88" height="8" rx="4" fill={INK} />
        <rect x="76" y="91" width="58" height="8" rx="4" fill={INK} />
        <circle cx="180" cy="113" r="8" fill={PEACH} />
        <Text x={76} y={111} w={30} />
      </g>
      <Tick x={190} y={44} r={21} />
    </>
  ),
  // Ничего не нашлось: пустое место в окне и лупа.
  lost: (
    <>
      <g transform="rotate(-3 128 88)">
        <Pane x={40} y={18} w={168} h={132} />
        <circle cx="58" cy="35" r="4" fill={LINE} />
        <Text x={68} y={32.5} w={44} />
        <rect
          x="54"
          y="52"
          width="140"
          height="34"
          rx="10"
          fill="none"
          stroke={LINE}
          strokeWidth="1.5"
          strokeDasharray="5 5"
        />
        <rect
          x="54"
          y="98"
          width="140"
          height="34"
          rx="10"
          fill="none"
          stroke={LINE}
          strokeWidth="1.5"
          strokeDasharray="5 5"
        />
      </g>
      <circle cx="170" cy="104" r="27" fill={CARD} stroke={INK} strokeWidth="7" />
      <path d="m190 125 21 22" stroke={INK} strokeWidth="9" strokeLinecap="round" />
    </>
  ),
};

/**
 * Рисунок для пустых экранов: те же стеклянные окна, что на главной, только без слов.
 * Цвета берёт у темы, поэтому второго рисунка для вечера не нужно.
 */
export function GlassPicture({
  name,
  size = "medium",
  className,
}: {
  name: Picture;
  /** fluid — рисунок на небе занимает всё место: у родителя должны быть размер и relative. */
  size?: keyof typeof SIZES | "fluid";
  className?: string;
}) {
  const drawing = (
    <svg
      viewBox="0 0 256 176"
      className={cn(size === "fluid" ? "h-auto w-[78%] max-w-[460px]" : SIZES[size], className)}
      aria-hidden="true"
      focusable="false"
    >
      {DRAWINGS[name]}
    </svg>
  );
  if (size !== "fluid") return drawing;
  return (
    <div className="border-glass-line absolute inset-0 grid place-items-center overflow-hidden rounded-[18px] border bg-[radial-gradient(60%_60%_at_30%_20%,var(--ts-blob-peach),transparent),radial-gradient(60%_60%_at_85%_80%,var(--ts-blob-pink),transparent),radial-gradient(70%_70%_at_0%_100%,var(--ts-blob-sky),transparent),radial-gradient(60%_60%_at_100%_0%,var(--ts-blob-lilac),transparent)]">
      {drawing}
    </div>
  );
}
