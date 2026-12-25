import { useRef, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router";
import { ASSETS } from "../../assets/marketing";
import { NEW_YEAR_ASSETS } from "../../assets/newyear";
import { usePointerMotion } from "../../hooks/usePointerMotion";
import { useSkinStore } from "../../stores/skin";
import { NewYearAuthLayout } from "../newyear/new-year-auth-layout";
import { LoginArtwork } from "./LoginArtwork";
import { FIELD, SMALL_TEXT } from "./auth-page-styles";

/** Design units: the desktop artboard is 1920 x 960 and --d is one unit, sized to fit the window. */
const d = (value: number) => `calc(${value} * var(--d))`;
const delay = (seconds: number) => ({ "--delay": `${seconds}s` }) as CSSProperties;

const GLASS =
  "border border-white/90 backdrop-blur-[calc(25.263*var(--d))] shadow-[0_calc(32.153*var(--d))_calc(80.383*var(--d))_#5a1d0038]";
const FOOTER_LINK =
  "inline-flex min-h-11 items-center whitespace-nowrap hover:underline desk:min-h-0";

const ORBS = [
  { src: ASSETS.orbCoral, left: 1035.79, top: 100, size: 248.038, float: 14, time: 5.1, depth: 45 },
  { src: ASSETS.orbAmber, left: 1573.21, top: 5, size: 378.947, float: -18, time: 6.5, depth: -38 },
  { src: ASSETS.orbViolet, left: 993.3, top: 520, size: 333.014, float: 16, time: 5.8, depth: -55 },
  { src: ASSETS.orbPink, left: 1705.26, top: 590, size: 229.665, float: -14, time: 4.6, depth: 60 },
];

export interface AuthPageLayoutProps {
  title: string;
  accent: string;
  tagline: string;
  cardTitle: string;
  cardSubtitle: string;
  children: ReactNode;
}

/** Page around the sign-in and create-account cards. On desktop it always fits the window. */
export function AuthPageLayout(props: AuthPageLayoutProps) {
  const isNewYear = useSkinStore((s) => s.skin === "newyear");
  return isNewYear ? <NewYearAuthLayout {...props} /> : <DefaultAuthLayout {...props} />;
}

function DefaultAuthLayout(props: AuthPageLayoutProps) {
  const pageRef = useRef<HTMLDivElement>(null);
  usePointerMotion(pageRef);
  return (
    <div
      ref={pageRef}
      data-theme="light"
      className="marketing-page @container min-h-dvh w-full overflow-x-clip font-regular text-[#140c08]"
    >
      <div className="relative isolate min-h-dvh overflow-hidden bg-[linear-gradient(150.642deg,#fff8f0_14.286%,#ffe9d6_50%,#ffc89a_85.714%)] [--d:.85px] desk:flex desk:h-dvh desk:items-center desk:justify-center desk:[--d:min(calc(100cqw/1920),calc(100dvh/960))]">
        <img
          src={ASSETS.loginBackgroundWaves}
          alt=""
          className="pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover object-[28%_center] desk:object-fill"
        />

        <div className="relative flex min-h-dvh flex-col gap-6 px-5 pt-5 pb-8 sm:px-9 desk:h-[calc(960*var(--d))] desk:min-h-0 desk:w-[calc(1920*var(--d))] desk:shrink-0 desk:gap-0 desk:px-0 desk:pt-[calc(18*var(--d))] desk:pb-[calc(26*var(--d))]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 hidden desk:block"
          >
            {ORBS.map(({ src, left, top, size, float, time, depth }) => (
              <img
                key={src}
                src={src}
                alt=""
                data-depth={depth}
                className="floating absolute max-w-none"
                style={
                  {
                    "--float": d(float),
                    "--float-time": `${time}s`,
                    left: d(left),
                    top: d(top),
                    width: d(size),
                    height: d(size),
                  } as CSSProperties
                }
              />
            ))}
          </div>

          <header className="enter-fade self-start desk:ml-[calc(126.32*var(--d))]">
            <Link
              to="/"
              aria-label="Back to the Empulz Chat home page"
              className="flex items-center gap-[calc(20.67*var(--d))]"
            >
              <img
                src={ASSETS.empulzLogo}
                alt=""
                className="h-[40px] w-[132px] object-cover desk:h-[calc(75.789*var(--d))] desk:w-[calc(249.187*var(--d))]"
              />
              <span aria-hidden="true" className="h-[calc(43.636*var(--d))] w-px bg-[#1a0f0a33]" />
              <span className="flex items-center gap-[calc(16.77*var(--d))] text-[max(14px,calc(22.278*var(--d)))] font-semi text-[#141010]">
                <img src={ASSETS.iconLoginChat} alt="" className="w-[calc(36.9761*var(--d))]" />
                Chat
              </span>
            </Link>
          </header>

          <main className="grid w-full items-start gap-6 desk:grid-cols-[calc(1033.49*var(--d))_calc(574.163*var(--d))] desk:gap-0 desk:pl-[calc(126.32*var(--d))]">
            <div className="w-full max-w-[560px] justify-self-center desk:mt-[calc(34*var(--d))] desk:max-w-none">
              <h1 className="leading-tight font-poppins">
                <span className="enter-left block text-[clamp(29px,6.5vw,48px)] desk:text-[calc(66.603*var(--d))] desk:leading-[calc(84.97*var(--d))]">
                  {props.title}
                </span>
                <span
                  style={delay(0.1)}
                  className="enter-left block text-[clamp(26px,5.6vw,43px)] text-[#ff5a00] font-poppins-italic desk:text-[calc(59.713*var(--d))] desk:leading-[calc(84*var(--d))]"
                >
                  {props.accent}
                </span>
              </h1>
              <p
                style={delay(0.2)}
                className="enter-left mt-2.5 text-sm leading-[normal] text-[#3a2a20] desk:mt-[calc(4*var(--d))] desk:ml-[calc(3.44*var(--d))] desk:text-[calc(22.967*var(--d))]"
              >
                {props.tagline}
              </p>
            </div>

            <section
              aria-labelledby="auth-card-title"
              style={delay(0.12)}
              className={`${GLASS} enter-up flex w-full max-w-[480px] flex-col gap-4 justify-self-center rounded-[22px] bg-[linear-gradient(133.698deg,#ffffffb3_14.286%,#ffffff75_85.714%)] p-6 leading-[normal] desk:max-h-[calc(768*var(--d))] desk:max-w-none desk:gap-[calc(17*var(--d))] desk:overflow-y-auto desk:rounded-[calc(36.746*var(--d))] desk:px-[calc(50.526*var(--d))] desk:py-[calc(36*var(--d))]`}
            >
              <div className="flex items-center gap-[calc(16.077*var(--d))]">
                <img
                  src={ASSETS.empulzMark}
                  alt=""
                  className="h-[calc(47.828*var(--d))] w-[calc(40.019*var(--d))] rotate-[0.7deg] object-cover"
                />
                <h2
                  id="auth-card-title"
                  className="text-2xl font-poppins desk:text-[calc(32.153*var(--d))]"
                >
                  {props.cardTitle}
                </h2>
              </div>
              <p className="text-sm text-[#3a2a20] desk:text-[max(12px,calc(17.225*var(--d)))]">
                {props.cardSubtitle}
              </p>
              {props.children}
            </section>

            <LoginArtwork />
          </main>

          <footer
            style={delay(0.35)}
            className={`${GLASS} enter-up z-10 mx-auto mt-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-x-4 rounded-3xl bg-[linear-gradient(175.177deg,#ffffffdb_14.286%,#ffffff9e_85.714%)] px-4 py-2 text-sm leading-[normal] text-[#2b1b12] desk:mr-[calc(186*var(--d))] desk:gap-[calc(22*var(--d))] desk:rounded-[calc(34.45*var(--d))] desk:px-[calc(27.56*var(--d))] desk:py-[calc(10*var(--d))] desk:text-[calc(14.928*var(--d))]`}
          >
            <span className="whitespace-nowrap">© {new Date().getFullYear()} Empulz Chat</span>
            <Link
              to="/"
              className="flex min-h-11 items-center gap-[calc(6.89*var(--d))] rounded-[calc(11.483*var(--d))] border border-white/90 bg-white/55 px-[calc(13.78*var(--d))] font-semi hover:bg-white/80 desk:min-h-0 desk:py-[calc(6.89*var(--d))]"
            >
              <img src={ASSETS.iconPreview} alt="" className="w-[calc(18.373*var(--d))]" />
              Preview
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

export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p
      id={id}
      role="alert"
      className="shake text-sm font-medium-face text-[#8c1d18] desk:text-[max(11px,calc(14.928*var(--d)))] ny:text-[#ffb4a8]"
    >
      {children}
    </p>
  );
}

/** Line under the form that links to the other auth page. */
export function AuthSwitch({
  question,
  to,
  label,
}: {
  question: string;
  to: string;
  label: string;
}) {
  return (
    <div
      className={`flex flex-wrap items-center justify-center gap-x-[calc(6.89*var(--d))] text-center ${SMALL_TEXT}`}
    >
      <span>{question}</span>
      <Link
        to={to}
        className="font-semi text-[#d94800] hover:underline focus-visible:rounded-sm ny:text-[#ff8f4a]"
      >
        {label}
      </Link>
    </div>
  );
}

type PasswordInputProps = Omit<React.ComponentProps<"input">, "type" | "className"> & {
  visible: boolean;
  onToggle: () => void;
};

export function PasswordInput({ visible, onToggle, ...input }: PasswordInputProps) {
  const isNewYear = useSkinStore((s) => s.skin === "newyear");
  return (
    <div className="relative">
      <input
        {...input}
        type={visible ? "text" : "password"}
        placeholder="••••••••••"
        className={`${FIELD} pr-12 desk:pr-[calc(66*var(--d))]`}
      />
      <button
        type="button"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-controls={input.id}
        onClick={onToggle}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-[calc(16.077*var(--d))] hover:bg-white/35 ny:hover:bg-white/15 desk:w-[calc(57*var(--d))]"
      >
        <span className="relative block">
          <img
            src={isNewYear ? NEW_YEAR_ASSETS.iconEye : ASSETS.iconEye}
            alt=""
            className="block w-[calc(22.967*var(--d))]"
          />
          {visible && (
            <span
              aria-hidden="true"
              className="absolute inset-x-0 top-1/2 h-px -rotate-45 bg-[#2b1b12] ny:bg-white"
            />
          )}
        </span>
      </button>
    </div>
  );
}
