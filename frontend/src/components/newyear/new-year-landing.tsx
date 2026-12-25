/*
 * Landing page of the New Year theme. --u is one design unit on a 1920 x 1080 artboard.
 * On computers it follows the smaller of width and height, so the whole page fits the window.
 */
import { useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { Palette } from "lucide-react";
import { NEW_YEAR_ASSETS } from "../../assets/newyear";
import { usePointerMotion } from "../../hooks/usePointerMotion";
import { useSkinStore } from "../../stores/skin";
import { LandingSound } from "./landing-sound";

const navWidths: Record<string, string> = {
  Product: "min-[900px]:w-[calc(144.466*var(--u))]",
  Solutions: "min-[900px]:w-[calc(158.447*var(--u))]",
  Resources: "min-[900px]:w-[calc(170.097*var(--u))]",
};

/* Small pills keep a 44 px tall touch area through the ::after box. */
const pill =
  "relative inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full whitespace-pre after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 min-[900px]:min-h-0";
const glassPill =
  "border border-[#ffedde6b] bg-[#11132ba8] text-white backdrop-blur-sm hover:bg-[#24223e]";
const navPill = `${pill} ${glassPill} px-3 min-[900px]:h-[calc(51.262*var(--u))] min-[900px]:px-[calc(19.81*var(--u))] min-[900px]:text-[calc(20.971*var(--u))]`;

const delay = (seconds: number) => ({ "--delay": `${seconds}s` }) as CSSProperties;

export type LandingTarget = "workspace" | "ai" | "pricing" | `feature-${number}`;

interface NewYearLandingProps {
  menus: ReadonlyArray<{
    name: string;
    items: ReadonlyArray<{ label: string; target: LandingTarget }>;
  }>;
  features: ReadonlyArray<{ name: string; detail: string }>;
  open: (target: LandingTarget) => void;
}

function FeatureStrip({ features, open }: Pick<NewYearLandingProps, "features" | "open">) {
  return (
    <section
      id="features"
      aria-label="Chat features"
      className="enter-up relative mx-auto w-[89%] overflow-hidden rounded-[24px] border border-[#fffaf0cc] bg-linear-to-b from-[#fff6e9c2] to-[#ffe2cbab] text-[#211417] shadow-[0_4px_14px_#1f0e173b] backdrop-blur-lg min-[900px]:h-[calc(151.456*var(--u))] min-[900px]:w-[88.11%] min-[900px]:rounded-[calc(48.932*var(--u))]"
      style={delay(0.2)}
    >
      <ul className="grid grid-cols-2 gap-y-4 px-1 py-4 min-[640px]:grid-cols-5 min-[900px]:h-full min-[900px]:grid-cols-[310.68fr_297.73fr_277.43fr_360.32fr_445.49fr] min-[900px]:gap-0 min-[900px]:p-0">
        {features.map(({ name, detail }, index) => (
          <li
            key={name}
            className={`relative ${index === 4 ? "col-span-2 min-[640px]:col-span-1" : "min-[640px]:after:absolute min-[640px]:after:top-[20%] min-[640px]:after:right-0 min-[640px]:after:h-[60%] min-[640px]:after:w-px min-[640px]:after:bg-[#9e4f2159]"}`}
          >
            <button
              type="button"
              onClick={() => open(index === 3 ? "ai" : `feature-${index}`)}
              className="flex size-full cursor-pointer flex-col items-center px-1 text-center text-sm leading-snug hover:bg-white/30 focus-visible:outline-offset-[-4px] min-[900px]:gap-[calc(13.98*var(--u))] min-[900px]:pt-[calc(15.15*var(--u))] min-[900px]:text-[calc(18.641*var(--u))] min-[900px]:leading-[calc(26.796*var(--u))]"
            >
              <img
                src={NEW_YEAR_ASSETS.features[index]}
                alt=""
                className="mb-1 block size-8 min-[900px]:mb-0 min-[900px]:size-[calc(46.602*var(--u))]"
              />
              <span>
                <strong className="font-bold-face font-bold">{name}</strong>
                <span className={`block ${index < 3 ? "font-bold-face font-bold" : ""}`}>
                  {detail}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function NewYearLanding({ menus, features, open }: NewYearLandingProps) {
  const [menu, setMenu] = useState<string | null>(null);
  const openPicker = useSkinStore((s) => s.openPicker);
  const pageRef = useRef<HTMLDivElement>(null);
  usePointerMotion(pageRef, "newyear");

  return (
    <div
      ref={pageRef}
      data-theme="dark"
      className="marketing-page @container min-h-dvh overflow-x-clip bg-[#0f1433] font-regular text-white"
    >
      <div className="relative isolate min-h-dvh [--u:calc(100cqw/1920)] desk:flex desk:h-dvh desk:flex-col desk:justify-center desk:overflow-hidden desk:[--u:min(calc(100cqw/1920),calc(100dvh/1080))]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[720px] overflow-hidden bg-[#0f1433] min-[900px]:h-full"
        >
          <img
            src={NEW_YEAR_ASSETS.landingBackground}
            alt=""
            data-depth="-6"
            className="absolute inset-0 size-full scale-[1.02] object-cover object-[49%_center] min-[900px]:object-bottom"
          />
          <div className="absolute inset-0 bg-linear-to-b from-[#08112f99] via-[#08112f99] to-[#0f1433] min-[900px]:hidden" />
        </div>

        {/* Wider windows spread the content out, up to a limit. */}
        <div className="mx-auto w-full min-[900px]:pb-[calc(61.751*var(--u))] desk:max-w-[calc(2500*var(--u))]">
          <header className="enter-fade relative z-20 mx-auto grid w-[89%] grid-cols-[1fr_auto] items-center gap-y-3 pt-4 text-sm min-[900px]:mx-0 min-[900px]:ml-[5.643%] min-[900px]:w-[87.257%] min-[900px]:grid-cols-[1fr_auto_1fr] min-[900px]:gap-0 min-[900px]:pt-[calc(35*var(--u))]">
            <Link
              to="/"
              aria-label="Empulz Chat home"
              className="flex w-fit items-start gap-1 min-[900px]:gap-[calc(10.62*var(--u))]"
            >
              <img
                src={NEW_YEAR_ASSETS.landingEmpulz}
                alt=""
                className="h-[min(1.75rem,7.4vw)] w-auto max-w-none object-contain min-[640px]:h-8 min-[900px]:mt-[calc(2.28*var(--u))] min-[900px]:h-[calc(61.802*var(--u))] min-[900px]:w-[calc(219.029*var(--u))]"
              />
              <img
                src={NEW_YEAR_ASSETS.landingChatLockup}
                alt=""
                className="h-[min(1.75rem,7.4vw)] w-auto max-w-none object-cover min-[640px]:h-8 min-[900px]:h-[calc(58*var(--u))] min-[900px]:w-[calc(194*var(--u))]"
              />
            </Link>

            <nav
              aria-label="Main navigation"
              className="col-span-full row-start-2 flex flex-wrap items-center justify-center gap-1.5 min-[900px]:col-span-1 min-[900px]:col-start-2 min-[900px]:row-start-1 min-[900px]:translate-x-[calc(26.23*var(--u))] min-[900px]:gap-[calc(11.65*var(--u))]"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setMenu(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape" && menu) {
                  document.getElementById(`nav-${menu}`)?.focus();
                  setMenu(null);
                }
              }}
            >
              {menus.map(({ name, items }) => (
                <div key={name} className="relative">
                  <button
                    id={`nav-${name}`}
                    type="button"
                    aria-expanded={menu === name}
                    aria-controls={`links-${name}`}
                    className={`${navPill} ${navWidths[name] ?? ""}`}
                    onClick={() => setMenu(menu === name ? null : name)}
                  >
                    {name} <span aria-hidden="true">⌄</span>
                  </button>
                  <ul
                    id={`links-${name}`}
                    hidden={menu !== name}
                    className={`absolute top-[calc(100%+10px)] z-30 w-48 rounded-2xl border border-white/25 bg-[#16172d] p-1.5 text-sm shadow-xl ${name === "Resources" ? "right-0 min-[900px]:right-auto min-[900px]:left-0" : "left-0"}`}
                  >
                    {items.map((item) => (
                      <li key={item.label}>
                        <button
                          type="button"
                          className="flex min-h-11 w-full cursor-pointer items-center rounded-lg px-3 text-left hover:bg-white/10"
                          onClick={() => {
                            setMenu(null);
                            open(item.target);
                          }}
                        >
                          {item.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <button
                type="button"
                className={`${navPill} min-[900px]:w-[calc(108.35*var(--u))]`}
                onClick={() => open("pricing")}
              >
                Pricing
              </button>
            </nav>

            <div className="col-start-2 row-start-1 flex items-center gap-1.5 justify-self-end min-[900px]:col-start-3 min-[900px]:gap-[calc(11.65*var(--u))]">
              <button
                type="button"
                onClick={openPicker}
                aria-label="Change theme"
                title="Change theme"
                className={`${pill} ${glassPill} w-11 min-[900px]:h-[calc(55.922*var(--u))] min-[900px]:w-[calc(135.146*var(--u))] min-[900px]:gap-[calc(9*var(--u))] min-[900px]:text-[calc(20.971*var(--u))]`}
              >
                <Palette
                  className="size-4 shrink-0 min-[900px]:size-[calc(21*var(--u))]"
                  aria-hidden="true"
                />
                <span className="hidden min-[900px]:inline">Theme</span>
              </button>
              <LandingSound
                className={`${pill} ${glassPill} w-11 min-[900px]:size-[calc(55.922*var(--u))]`}
                iconClass="size-4 shrink-0 min-[900px]:size-[calc(23*var(--u))]"
              />
              <Link
                to="/login"
                className={`${pill} bg-[#ffe3d9] px-3 font-bold-face font-bold text-[#211417] hover:bg-white min-[400px]:px-4 min-[900px]:h-[calc(55.922*var(--u))] min-[900px]:w-[calc(135.146*var(--u))] min-[900px]:px-0 min-[900px]:text-[calc(20.971*var(--u))]`}
              >
                Sign In
              </Link>
            </div>
          </header>

          <main>
            <section
              aria-labelledby="welcome"
              className="relative mx-auto flex w-[89%] flex-col pt-8 pb-4 min-[900px]:mx-0 min-[900px]:ml-[5.643%] min-[900px]:h-[calc(526.498*var(--u))] min-[900px]:w-[91.284%] min-[900px]:pt-[calc(73.298*var(--u))] min-[900px]:pb-0"
            >
              <div className="relative z-10">
                <div className="enter-up flex items-center gap-2 font-bold-face text-sm font-bold min-[900px]:gap-[calc(7.002*var(--u))] min-[900px]:text-[calc(20.971*var(--u))] min-[900px]:leading-[calc(25.3*var(--u))]">
                  <img
                    src={NEW_YEAR_ASSETS.landingChatMark}
                    alt=""
                    className="size-5 object-contain min-[900px]:ml-[calc(1.16*var(--u))] min-[900px]:h-[calc(24.029*var(--u))] min-[900px]:w-[calc(25.631*var(--u))]"
                  />
                  Empulz Chat
                </div>
                <h1
                  id="welcome"
                  className="enter-up mt-4 font-bold-face text-[clamp(1.85rem,6vw,3.5rem)] leading-[1.06] font-bold min-[900px]:mt-[calc(29.45*var(--u))] min-[900px]:text-[calc(62.913*var(--u))] min-[900px]:leading-[calc(67.58*var(--u))]"
                  style={delay(0.06)}
                >
                  Welcome back.
                  <span className="block text-[#ff6305] min-[900px]:text-[calc(55.922*var(--u))] min-[900px]:leading-[1.2]">
                    Your team is waiting.
                  </span>
                </h1>
                <div
                  className="enter-up mt-4 max-w-[35rem] text-sm leading-relaxed text-white min-[900px]:mt-[calc(33.45*var(--u))] min-[900px]:max-w-none min-[900px]:text-[calc(22.136*var(--u))] min-[900px]:leading-[calc(26.56*var(--u))]"
                  style={delay(0.12)}
                >
                  <p>A secure, real-time team chat for modern workplaces.</p>
                  <p className="min-[900px]:mt-[calc(7.22*var(--u))] min-[900px]:text-[calc(19.806*var(--u))] min-[900px]:leading-[1.2]">
                    Communicate, collaborate and get work done — all in one place.
                  </p>
                </div>
                <Link
                  to="/login"
                  className={`${pill} enter-up mt-4 border border-[#ffba7dd4] bg-[#ab391194] px-5 font-bold-face text-sm font-bold text-white backdrop-blur-md hover:bg-[#9c3417] min-[900px]:mt-[calc(28.66*var(--u))] min-[900px]:h-[calc(66.408*var(--u))] min-[900px]:w-[calc(260.971*var(--u))] min-[900px]:px-0 min-[900px]:text-[calc(20.971*var(--u))]`}
                  style={delay(0.18)}
                >
                  {"Open Workspace  →"}
                </Link>
              </div>

              <img
                src={NEW_YEAR_ASSETS.landingDevices}
                alt="Empulz Chat on desktop and mobile"
                data-depth="8"
                className="enter-up mt-2 aspect-[577/462] w-[86%] max-w-[420px] self-end object-cover min-[900px]:absolute min-[900px]:top-[calc(43.198*var(--u))] min-[900px]:right-0 min-[900px]:mt-0 min-[900px]:w-[calc(577*var(--u))] min-[900px]:max-w-none"
                style={delay(0.12)}
              />
            </section>

            <FeatureStrip features={features} open={open} />

            <section
              id="ai-assist"
              aria-labelledby="ai-heading"
              className="enter-up mx-auto mt-3 mb-6 grid w-[89%] gap-4 rounded-[24px] bg-[#211417] p-4 min-[640px]:grid-cols-[1fr_1.1fr] min-[640px]:items-center min-[900px]:mx-0 min-[900px]:mt-[calc(17.474*var(--u))] min-[900px]:mb-0 min-[900px]:ml-[10.194%] min-[900px]:h-[calc(226.019*var(--u))] min-[900px]:w-[79.854375%] min-[900px]:grid-cols-[calc(638.447*var(--u))_1fr] min-[900px]:gap-[calc(83.883*var(--u))] min-[900px]:rounded-[calc(44.272*var(--u))] min-[900px]:py-0 min-[900px]:pr-[calc(30*var(--u))] min-[900px]:pl-[calc(57.09*var(--u))]"
              style={delay(0.26)}
            >
              <img
                src={NEW_YEAR_ASSETS.landingAiPreview}
                alt="AI Assist suggests summaries, action items, and ways to find information in a chat channel"
                className="w-full object-contain min-[900px]:h-[calc(186.836*var(--u))] min-[900px]:translate-y-[calc(3.7*var(--u))]"
              />
              <div className="min-[900px]:self-start min-[900px]:pt-[calc(30.29*var(--u))]">
                <h2
                  id="ai-heading"
                  className="font-bold-face text-xl leading-[1.2] font-bold text-[#ff6305] min-[900px]:text-[calc(34.951*var(--u))]"
                >
                  Meet Empulz AI Assist
                </h2>
                <div className="mt-2 text-sm leading-[1.2] min-[900px]:mt-[calc(13.99*var(--u))] min-[900px]:text-[calc(20.971*var(--u))]">
                  <p>Turn conversations into action with built-in AI.</p>
                  <p>Summaries, action items, and instant answers — right inside your chat.</p>
                </div>
                <button
                  type="button"
                  onClick={() => open("ai")}
                  className={`${pill} mt-2 bg-[#ff6305] px-4 font-bold-face text-sm font-bold text-[#211417] hover:bg-[#ff7e31] min-[900px]:mt-[calc(12.58*var(--u))] min-[900px]:h-[calc(53.592*var(--u))] min-[900px]:w-[calc(223.689*var(--u))] min-[900px]:px-0 min-[900px]:text-[calc(18.641*var(--u))] min-[900px]:text-white`}
                >
                  Explore AI in Chat →
                </button>
              </div>
            </section>
          </main>
        </div>
      </div>
    </div>
  );
}
