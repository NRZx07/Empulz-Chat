import type { CSSProperties } from "react";

// Fixed "random" values, so every render draws the same sky.
const spread = (index: number, step: number, max: number) => (index * step) % max;

const SNOW = Array.from({ length: 56 }, (_, i) => ({
  left: spread(i, 61.8, 100),
  size: 4 + spread(i, 2.7, 7),
  time: 9 + spread(i, 3.7, 10),
  delay: -spread(i, 5.3, 19),
  drift: -60 + spread(i, 37, 120),
  opacity: 0.45 + spread(i, 0.17, 0.5),
  isFlake: i % 6 === 0,
}));

const STARS = Array.from({ length: 22 }, (_, i) => ({
  left: spread(i, 38.2, 100),
  top: spread(i, 7.9, 38),
  size: 2 + (i % 3),
  time: 2 + spread(i, 0.7, 3),
  delay: -spread(i, 1.3, 5),
}));

const FIREWORKS = [
  { left: 60, top: 13, size: 190, color: "#ffc46b", delay: 0.4 },
  { left: 47, top: 34, size: 130, color: "#ff7fa8", delay: 2.1 },
  { left: 33, top: 12, size: 150, color: "#7fb2ff", delay: 3.6 },
  { left: 94, top: 30, size: 150, color: "#ff9a5a", delay: 1.3 },
  { left: 10, top: 26, size: 110, color: "#d9a4ff", delay: 4.7 },
];
const RAYS = Array.from({ length: 16 }, (_, i) => i * 22.5);

/** Falling snow, twinkling stars and fireworks behind the New Year sign-in pages. */
export function NewYearSky() {
  return (
    <div
      aria-hidden="true"
      data-testid="new-year-sky"
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
    >
      {STARS.map((star, i) => (
        <span
          key={`star-${i}`}
          className="ny-star absolute rounded-full bg-[#fff3d6]"
          style={
            {
              left: `${star.left}%`,
              top: `${star.top}%`,
              width: star.size,
              height: star.size,
              "--time": `${star.time}s`,
              "--delay": `${star.delay}s`,
            } as CSSProperties
          }
        />
      ))}
      {FIREWORKS.map((burst, i) => (
        <svg
          key={`burst-${i}`}
          viewBox="-50 -50 100 100"
          className="ny-firework absolute"
          style={
            {
              left: `${burst.left}%`,
              top: `${burst.top}%`,
              width: burst.size,
              height: burst.size,
              "--delay": `${burst.delay}s`,
            } as CSSProperties
          }
        >
          {RAYS.map((angle, ray) => (
            <g key={angle} transform={`rotate(${angle})`} stroke={burst.color} fill={burst.color}>
              <line
                x1="0"
                y1={ray % 2 ? -14 : -18}
                x2="0"
                y2={ray % 2 ? -32 : -43}
                strokeWidth="1.3"
                strokeLinecap="round"
              />
              <circle cx="0" cy={ray % 2 ? -36 : -47} r="1.5" stroke="none" />
            </g>
          ))}
        </svg>
      ))}
      {SNOW.map((flake, i) => (
        <span
          key={`snow-${i}`}
          className={`ny-snow absolute top-0 leading-none text-white ${
            flake.isFlake ? "" : "rounded-full bg-white"
          }`}
          style={
            {
              left: `${flake.left}%`,
              fontSize: flake.isFlake ? flake.size * 2.6 : undefined,
              width: flake.isFlake ? undefined : flake.size,
              height: flake.isFlake ? undefined : flake.size,
              "--time": `${flake.time}s`,
              "--delay": `${flake.delay}s`,
              "--drift": `${flake.drift}px`,
              "--snow-opacity": flake.opacity,
            } as CSSProperties
          }
        >
          {flake.isFlake ? "❄" : null}
        </span>
      ))}
    </div>
  );
}
