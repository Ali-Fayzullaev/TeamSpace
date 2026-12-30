"use client";

import dynamic from "next/dynamic";

/** GSAP нужен только сцене: он грузится отдельно и не задерживает кнопку входа. */
export const OpeningMotion = dynamic(
  () => import("./opening-motion").then((module) => module.OpeningMotion),
  { ssr: false },
);
