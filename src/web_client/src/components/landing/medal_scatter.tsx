import type { CSSProperties } from 'react';

export interface scattered_medal {
  /** Path under /public, e.g. /images/decor/stopwatch.svg */
  src: string;
  side: 'left' | 'right';
  /** Vertical position inside the section, as a percentage */
  top: number;
  /** Degrees, kept small so the pixel art still reads */
  rotate: number;
  /** Rendered width in px, a multiple of 16 so the pixel grid stays crisp */
  size: 48 | 64 | 80;
  /** Flags are 4:3 vector art: no pixelated scaling, a hairline edge */
  flag?: boolean;
}

/**
 * Objects from each section's own world, tilted in the page gutters around it. Decoration only: hidden from
 * assistive tech, never clickable, and only on screens wide enough to have gutters (xl and up).
 * The parent section must be `relative`.
 */
export function MedalScatter({ medals }: { medals: scattered_medal[] }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden overflow-hidden xl:block">
      {medals.map((medal) => {
        // centre each object in its gutter: the content column is max-w-6xl (72rem) wide
        const shift = medal.side === 'left' ? '-50%' : '50%';
        const style: CSSProperties = {
          top: `${medal.top}%`,
          width: medal.size,
          height: medal.flag ? Math.round((medal.size * 3) / 4) : medal.size,
          transform: `translate(${shift}, -50%) rotate(${medal.rotate}deg)`,
          [medal.side]: 'calc((100% - 72rem) / 4)',
        };
        return (
          <img
            key={`${medal.src}-${medal.top}`}
            src={medal.src}
            alt=""
            draggable={false}
            loading="lazy"
            style={style}
            className={
              medal.flag
                ? 'absolute select-none rounded-[3px] object-cover opacity-80 shadow-[0_6px_14px_rgb(0_0_0/0.6)] ring-1 ring-white/10'
                : 'absolute select-none opacity-80 drop-shadow-[0_6px_10px_rgb(0_0_0/0.6)] [image-rendering:pixelated]'
            }
          />
        );
      })}
    </div>
  );
}

const m = (name: string) => `/medals/${name}.svg`;
const r = (name: string) => `/images/ranks/${name}.svg`;
const d = (name: string) => `/images/decor/${name}.svg`;
const f = (path: string) => `/flags/${path}.svg`;

/** Each section gets objects from its own world: the race, the old browser, medals and flags, streaks, ranks, the finish line. */
export const landing_scatter: Record<'hero' | 'how' | 'medals' | 'social' | 'ranked' | 'cta', scattered_medal[]> = {
  // the race itself: the clock, the link you click, a citation mark, the finish
  hero: [
    { src: d('stopwatch'), side: 'left', top: 24, rotate: -12, size: 64 },
    { src: d('cursor_hand'), side: 'left', top: 76, rotate: 10, size: 48 },
    { src: d('citation'), side: 'right', top: 28, rotate: 9, size: 64 },
    { src: d('finish_flag'), side: 'right', top: 78, rotate: -8, size: 48 },
  ],
  // the classic 2005 window the race opens in
  how: [
    { src: d('browser_window'), side: 'left', top: 16, rotate: -8, size: 64 },
    { src: d('cursor_arrow'), side: 'right', top: 40, rotate: 12, size: 48 },
  ],
  // what a profile wears: medals and flags
  medals: [
    { src: m('achievement_globetrotter_gold'), side: 'left', top: 24, rotate: -10, size: 48 },
    { src: f('countries/4x3/jp'), side: 'right', top: 22, rotate: 9, size: 64, flag: true },
    { src: f('regions/es/es-cb'), side: 'left', top: 72, rotate: 8, size: 64, flag: true },
    { src: m('achievement_theme_explorer_gold'), side: 'right', top: 76, rotate: -12, size: 48 },
  ],
  // coming back every day
  social: [
    { src: m('streak_flame_30'), side: 'left', top: 28, rotate: -9, size: 64 },
    { src: d('calendar'), side: 'right', top: 30, rotate: 10, size: 48 },
    { src: m('streak_flame_7'), side: 'right', top: 76, rotate: -6, size: 48 },
  ],
  // the ladder and the AI on the other side
  ranked: [
    { src: r('rank_good'), side: 'left', top: 24, rotate: 12, size: 48 },
    { src: '/images/wikibot.svg', side: 'right', top: 40, rotate: -9, size: 64 },
    { src: r('rank_b_class'), side: 'left', top: 74, rotate: -10, size: 64 },
  ],
  // your move
  cta: [
    { src: d('cursor_hand'), side: 'left', top: 42, rotate: -14, size: 64 },
    { src: d('finish_flag'), side: 'right', top: 54, rotate: 10, size: 64 },
  ],
};
