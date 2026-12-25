import type { CSSProperties } from "react";
import { ASSETS } from "../../assets/marketing";

/** Artwork units: the illustration is 855 units wide and --a is one unit at its current width. */
const a = (value: number) => `calc(${value} * var(--a))`;

const float = (units: number, seconds: number) =>
  ({ "--float": a(units), "--float-time": `${seconds}s` }) as CSSProperties;

export function LoginArtwork() {
  const labels = [
    {
      text: "@Team",
      tail: ASSETS.tailPurple,
      x: 26,
      y: 18.8,
      width: 119.426,
      height: 51.675,
      rotate: -13,
      fill: "#7b3fe4",
      tailX: 37.2,
      size: 22.737,
      time: 2.8,
      depth: 24,
    },
    {
      text: "Let's sync!",
      tail: ASSETS.tailOrange,
      x: 635.1,
      y: 13.15,
      width: 156.172,
      height: 53.971,
      rotate: -10,
      fill: "#ff7a0f",
      tailX: 56.05,
      size: 23.541,
      time: 3.4,
      depth: 32,
    },
  ];
  return (
    <div className="@container/illustration relative mx-auto w-full max-w-[560px] desk:absolute desk:top-[calc(350*var(--d))] desk:left-[calc(140*var(--d))] desk:w-[calc(780*var(--d))] desk:max-w-none">
      <div className="relative aspect-[855/514] [--a:calc(100cqw/855)]">
        <div
          data-depth={-10}
          className="absolute left-0 mask-no-repeat"
          style={{
            top: a(55.83),
            width: a(813.014),
            height: a(457.998),
            maskImage: `url("${ASSETS.maskCharactersLogin}")`,
            maskSize: `${a(840.115)} ${a(528.459)}`,
            maskPosition: `${a(-13.55)} ${a(-27.1)}`,
          }}
        >
          <img
            src={ASSETS.charactersImg}
            alt="Three teammates chatting around a laptop"
            className="absolute inset-0 size-full object-cover"
          />
          <div
            className="absolute overflow-hidden backdrop-blur-[calc(13.144*var(--a))]"
            style={{ left: a(371.28), top: a(299.46), width: a(67.751), height: a(56.911) }}
          >
            <img
              src={ASSETS.empulzMark}
              alt=""
              className="absolute -top-[0.42%] h-[118.69%] w-full"
            />
          </div>
        </div>
        {labels.map(
          ({ text, tail, x, y, width, height, rotate, fill, tailX, size, time, depth }) => (
            <div
              key={text}
              data-depth={depth}
              className="floating absolute grid place-items-center rounded-[calc(13.78*var(--a))] leading-[normal] whitespace-nowrap text-white drop-shadow-[0_calc(9.187*var(--a))_calc(9.187*var(--a))_#5a1e0033] font-poppins"
              style={{
                ...float(-10, time),
                left: a(x),
                top: a(y),
                width: a(width),
                height: a(height),
                rotate: `${rotate}deg`,
                background: fill,
                fontSize: a(size),
              }}
            >
              {text}
              <img
                src={tail}
                alt=""
                className="absolute rotate-180"
                style={{ left: a(tailX), top: a(height - 2.29), width: a(17.9006) }}
              />
            </div>
          ),
        )}
        <img
          src={ASSETS.bubbleChartLogin}
          alt=""
          data-depth={-28}
          className="floating absolute rotate-7"
          style={{
            ...float(-9, 2.4),
            left: a(770.55),
            top: a(176.6),
            width: a(99.9043),
            height: a(107.943),
          }}
        />
      </div>
    </div>
  );
}
