import { getImageProps, type StaticImageData } from "next/image";
import { preload } from "react-dom";

const PHONE = "(max-aspect-ratio: 9/10)";

type Shot = { src: StaticImageData; sizes: string };

/** Одна картинка в двух кадрах: широком и телефонном. Какой нужен, решает сам браузер. */
export function Picture({
  wide,
  phone,
  phoneMedia = PHONE,
  alt,
  className,
  early = false,
}: {
  wide: Shot;
  phone: Shot;
  phoneMedia?: string;
  alt: string;
  className?: string;
  early?: boolean;
}) {
  const { props } = getImageProps({ alt, ...wide, loading: early ? "eager" : "lazy" });
  const { props: small } = getImageProps({ alt, ...phone });
  if (early) {
    const hint = { as: "image", fetchPriority: "low" } as const;
    const load = (image: typeof props, media: string) =>
      preload(image.src, { ...hint, imageSrcSet: image.srcSet, imageSizes: image.sizes, media });
    load(props, `not all and ${phoneMedia}`);
    load(small, phoneMedia);
  }
  return (
    <picture className={className}>
      <source
        media={phoneMedia}
        srcSet={small.srcSet}
        sizes={small.sizes}
        width={small.width}
        height={small.height}
      />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- alt приходит из getImageProps */}
      <img {...props} />
    </picture>
  );
}
