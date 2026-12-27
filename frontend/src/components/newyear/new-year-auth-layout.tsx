import { useRef, type CSSProperties } from "react";
import { Link } from "react-router";
import { Palette } from "lucide-react";
import { ASSETS } from "../../assets/marketing";
import { NEW_YEAR_ASSETS } from "../../assets/newyear";
import { usePointerMotion } from "../../hooks/usePointerMotion";
import { useSkinStore } from "../../stores/skin";
import type { AuthPageLayoutProps } from "../marketing/AuthPageLayout";
import { LandingSound } from "./landing-sound";
import { NewYearSky } from "./new-year-sky";

const FOOTER_LINK =
  "inline-flex min-h-11 items-center whitespace-nowrap hover:underline desk:min-h-0";
const HEADER_BUTTON =
  "grid size-11 cursor-pointer place-items-center rounded-full border border-white/30 bg-[#241c34b3] hover:bg-[#3a2d52] desk:size-[max(36px,calc(56*var(--d)))]";
const HEADER_ICON = "size-4 desk:size-[max(16px,calc(23*var(--d)))]";
const BADGES = [
  {
    label: "👥 @Team",
    depth: 12,
    place: "desk:ml-[calc(28.71*var(--d))] desk:w-[calc(163.062*var(--d))]",
  },
  {
    label: "⚡ Let's sync!",
    depth: 18,
    place:
      "desk:mt-[calc(18.37*var(--d))] desk:ml-[calc(168.81*var(--d))] desk:w-[calc(190.622*var(--d))]",
  },
  {
    label: "📊",
    depth: -14,
    place:
      "desk:mt-[calc(12.63*var(--d))] desk:ml-[calc(80.38*var(--d))] desk:w-[calc(87.273*var(--d))]",
  },
];
const delay = (seconds: number): CSSProperties => ({ "--delay": `${seconds}s` }) as CSSProperties;

/** New Year look of the sign-in and create-account pages. --d is one unit of a 1920 x 1080 artboard. */
export function NewYearAuthLayout(props: AuthPageLayoutProps) {
  // The first half of the accent line is orange, the rest is white.
  const words = props.accent.split(" ");
  const half = Math.ceil(words.length / 2);
  const pageRef = useRef<HTMLDivElement>(null);
  usePointerMotion(pageRef);
  const openPicker = useSkinStore((s) => s.openPicker);

  return (
    <div
      ref={pageRef}
      data-theme="dark"
      className="marketing-page @container min-h-dvh w-full overflow-x-clip bg-[#171433] font-regular text-white"
    >
      <div className="relative isolate min-h-dvh overflow-hidden [--d:.85px] desk:flex desk:h-dvh desk:items-center desk:justify-center desk:[--d:min(calc(100cqw/1920),calc(100dvh/1080))]">
        <img
          src={NEW_YEAR_ASSETS.signin}
          alt=""
          className="pointer-events-none absolute inset-0 -z-20 size-full object-cover object-[42%_center] desk:object-center"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 -z-10 w-full bg-linear-to-r from-[#120f35cc] to-[#120f354d] desk:w-[47.85%] desk:to-[#120f3500]"
        />
        <NewYearSky />

        <div className="relative flex min-h-dvh flex-col gap-6 px-5 pt-5 pb-8 sm:px-9 desk:h-[calc(1080*var(--d))] desk:min-h-0 desk:w-[calc(1920*var(--d))] desk:shrink-0 desk:gap-0 desk:px-0 desk:pt-[calc(28*var(--d))] desk:pb-[calc(45*var(--d))]">
          <header className="enter-fade flex items-center justify-between gap-3 desk:mr-[calc(256.8*var(--d))] desk:ml-[calc(117*var(--d))]">
            <Link
              to="/"
              aria-label="Back to the Empulz Chat home page"
              className="flex items-center gap-[calc(28*var(--d))]"
            >
              <img
                src={NEW_YEAR_ASSETS.wordmarkSignin}
                alt=""
                className="h-[53px] w-[160px] object-contain desk:h-[calc(100*var(--d))] desk:w-[calc(300*var(--d))]"
              />
              <span
                aria-hidden="true"
                className="-ml-[calc(28*var(--d))] h-[calc(48.23*var(--d))] w-px bg-white/35 max-[479px]:hidden"
              />
              <span className="flex items-center gap-[calc(16*var(--d))] max-[479px]:hidden text-[max(15px,calc(24.115*var(--d)))] font-bold-face">
                <img
                  src={NEW_YEAR_ASSETS.iconChatSignin}
                  alt=""
                  className="w-[calc(43.636*var(--d))]"
                />
                Chat
              </span>
            </Link>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={openPicker}
                aria-label="Change theme"
                title="Change theme"
                className={HEADER_BUTTON}
              >
                <Palette className={HEADER_ICON} aria-hidden="true" />
              </button>
              <LandingSound className={HEADER_BUTTON} iconClass={HEADER_ICON} />
            </div>
          </header>

          <main className="relative grid w-full items-start gap-7 desk:mt-[calc(50*var(--d))] desk:grid-cols-[calc(1112*var(--d))_calc(551.196*var(--d))] desk:gap-0">
            <div className="w-full max-w-[560px] justify-self-center desk:max-w-none desk:pl-[calc(126.32*var(--d))]">
              <h1 className="font-poppins text-[clamp(30px,6.5vw,48px)] leading-[1.35] desk:text-[calc(59.713*var(--d))] desk:leading-[1.5]">
                <span className="enter-left block">{props.title}</span>
                <span
                  style={delay(0.1)}
                  className="enter-left relative block w-fit font-poppins-italic text-[0.923em] desk:-mt-[0.25em]"
                >
                  <span className="text-[#ff7a1a]">{words.slice(0, half).join(" ")}</span>{" "}
                  {words.slice(half).join(" ")}
                  <span
                    aria-hidden="true"
                    className="absolute -right-[0.3em] bottom-[0.04em] left-1/3 h-[0.083em] rounded-full bg-[#ff7a1a]"
                  />
                </span>
              </h1>
              <p
                style={delay(0.2)}
                className="enter-left mt-4 text-sm leading-[normal] desk:mt-[calc(24*var(--d))] desk:text-[calc(21.818*var(--d))]"
              >
                {props.tagline}
              </p>
              <ul
                aria-label="Workspace highlights"
                className="mt-5 flex flex-wrap items-start gap-2 desk:mt-[calc(36*var(--d))] desk:flex-nowrap desk:gap-0"
              >
                {BADGES.map(({ label, place, depth }, index) => (
                  <li
                    key={label}
                    data-depth={depth}
                    style={
                      {
                        ...delay(index * 0.5),
                        "--float-time": `${2.6 + index * 0.5}s`,
                      } as CSSProperties
                    }
                    className={`floating flex h-[calc(55.12*var(--d))] items-center justify-center rounded-[calc(9.187*var(--d))] border border-[#ff9a5a] bg-[#5a3550bf] px-3 text-[max(14px,calc(20.67*var(--d)))] font-semi whitespace-nowrap desk:px-0 ${place}`}
                  >
                    {label}
                  </li>
                ))}
              </ul>
              <div
                style={delay(0.25)}
                className="enter-fade mt-4 w-fit -rotate-8 font-caveat text-[42px] leading-[0.94] whitespace-nowrap text-[#ffe2a8] text-shadow-[0_0_0.226em_#ff8a20cc] desk:absolute desk:top-[calc(64*var(--d))] desk:left-[calc(783*var(--d))] desk:mt-0 desk:text-[calc(71.196*var(--d))]"
              >
                <div data-depth={-16}>
                  <div className="ny-greeting">
                    <p className="ml-[0.583em]">Happy</p>
                    <p>New Year!</p>
                  </div>
                </div>
              </div>
            </div>

            <section
              aria-labelledby="auth-card-title"
              style={delay(0.12)}
              className="enter-up flex w-full max-w-[480px] flex-col gap-4 justify-self-center rounded-[22px] border border-[#ffd7c099] bg-[#241c34d1] p-6 leading-[normal] backdrop-blur-[calc(17.225*var(--d))] desk:mt-[calc(37*var(--d))] desk:max-h-[calc(764*var(--d))] desk:max-w-none desk:gap-[calc(17*var(--d))] desk:overflow-y-auto desk:rounded-[calc(29.856*var(--d))] desk:px-[calc(44.78*var(--d))] desk:py-[calc(32*var(--d))]"
            >
              <div className="flex items-center gap-[calc(6*var(--d))]">
                <img
                  src={ASSETS.empulzMark}
                  alt=""
                  className="h-[calc(70*var(--d))] w-[calc(74*var(--d))] object-contain"
                />
                <h2
                  id="auth-card-title"
                  className="font-bold-face text-2xl desk:text-[calc(32.153*var(--d))]"
                >
                  {props.cardTitle}
                </h2>
              </div>
              <p className="text-sm text-[#e8e2ec] desk:-mt-[calc(12*var(--d))] desk:text-[max(12px,calc(19.522*var(--d)))]">
                {props.cardSubtitle}
              </p>
              {props.children}
            </section>
          </main>

          <footer
            style={delay(0.35)}
            className="enter-up z-10 mx-auto mt-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-x-4 rounded-3xl bg-[#15122be6] px-4 py-1 text-sm leading-[normal] font-medium-face desk:mr-[calc(116*var(--d))] desk:h-[calc(55*var(--d))] desk:gap-[calc(36*var(--d))] desk:rounded-full desk:px-[calc(31*var(--d))] desk:py-0 desk:text-[max(11px,calc(16.077*var(--d)))]"
          >
            <span className="whitespace-nowrap">© {new Date().getFullYear()} Empulz Chat</span>
            <Link to="/" className={FOOTER_LINK}>
              ☼&nbsp; Preview
            </Link>
            <Link to="/status" className={FOOTER_LINK}>
              System Status
            </Link>
            <Link to="/termsofconditions" className={FOOTER_LINK}>
              Terms and Conditions
            </Link>
            <Link to="/privacypolicy" className={FOOTER_LINK}>
              Privacy Policy
            </Link>
          </footer>
        </div>
      </div>
    </div>
  );
}
