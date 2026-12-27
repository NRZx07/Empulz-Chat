import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router";
import { Palette } from "lucide-react";
import { ASSETS } from "../assets/marketing";
import { ImageAsset, LandingArt } from "../components/marketing/LandingArtwork";
import { NewYearLanding, type LandingTarget } from "../components/newyear/new-year-landing";
import { useOfferTheme } from "../hooks/useOfferTheme";
import { usePointerMotion } from "../hooks/usePointerMotion";
import { useSkinStore } from "../stores/skin";

const features = [
  {
    name: "Channels &",
    detail: "Direct Messages",
    icon: ASSETS.featureChannels,
    sizes: { first: 18.258, second: 18.144 },
    info: "Keep team topics in dedicated channels and start a direct conversation whenever you need one.",
  },
  {
    name: "Audio & Video",
    detail: "Meetings",
    icon: ASSETS.featureMeetings,
    sizes: { first: 17.799, second: 17.799 },
    info: "Preview the meeting controls inside your workspace. This demo does not start a live call.",
  },
  {
    name: "File Sharing",
    detail: "& Storage",
    icon: ASSETS.featureFiles,
    sizes: { first: 17.914, second: 17.799 },
    info: "Find shared files without leaving the conversation. The marketing channel includes a sample launch deck.",
  },
  {
    name: "AI Assist",
    detail: "(Summaries, Tasks & More)",
    icon: ASSETS.featureAi,
    sizes: { first: 17.11, second: 16.306 },
    info: "Try a sample summary, find action items, or see files mentioned in the channel.",
  },
  {
    name: "Empulz Integrations",
    detail: "(HRMS, Projects, Calendar)",
    icon: ASSETS.featureIntegrations,
    sizes: { first: 17.684, second: 16.536 },
    info: "Preview how people, project, and calendar tools could fit into your workspace. No integrations are connected in this demo.",
  },
];
const channels = ["product", "design", "marketing", "sales", "people-ops"];
const starter = [
  {
    author: "Akash Patro",
    time: "10:24 AM",
    text: "Team, here’s the final deck for the Q4 launch. Please review and share your inputs.",
    file: "Empulz_Q4_LaunchDeck.pdf",
  },
  {
    author: "Priya Nair",
    time: "10:36 AM",
    text: "Looks great! I’ve added a few comments in the deck.",
  },
];
const seeds = [
  "The roadmap is ready for review. Share your priorities for the next release here.",
  "The latest design review is open. Add your feedback when you have a chance.",
  "",
  "Share updates on upcoming customer conversations and follow-ups here.",
  "Welcome to People Ops. Use this channel for team announcements and questions.",
];
const aiOptions = [
  "Summarise long conversations",
  "Get action items",
  "Find files & information instantly",
];
const menus: { name: string; size: number; items: { label: string; target: LandingTarget }[] }[] = [
  {
    name: "Product",
    size: 17.455,
    items: [
      { label: "Workspace", target: "workspace" },
      { label: "AI Assist", target: "ai" },
      { label: "File Sharing", target: "feature-2" },
    ],
  },
  {
    name: "Solutions",
    size: 17.455,
    items: [
      { label: "Team communication", target: "feature-0" },
      { label: "Team meetings", target: "feature-1" },
      { label: "Empulz Integrations", target: "feature-4" },
    ],
  },
  {
    name: "Resources",
    size: 17.225,
    items: [
      { label: "Explore the demo", target: "workspace" },
      { label: "AI Assist guide", target: "ai" },
    ],
  },
];
type Message = { author: string; time: string; text: string; file?: string };

type CtaProps = { children: ReactNode; small?: boolean; preview?: boolean } & (
  { to: string; onClick?: never } | { onClick: () => void; to?: never }
);

const NO_MESSAGES: Message[] = [];
const delay = (seconds: number) => ({ "--delay": `${seconds}s` }) as CSSProperties;

function Cta({ children, to, onClick, small = false, preview = false }: CtaProps) {
  const className = `lift relative inline-flex min-h-11 items-center justify-center gap-[13px] rounded-full border border-white/35 px-5 font-semi text-white hover:brightness-95 ${preview ? "bg-[#a63a05] text-sm" : `bg-linear-to-r from-[#ff7a00] to-[#ff4d00] shadow-[0_6.89px_9.187px_#e850004d] desk:after:absolute desk:after:-inset-y-4 desk:after:inset-x-0 ${small ? "desk:h-[52.823px] desk:w-[233.11px] desk:text-[17.914px]" : "desk:h-[60.861px] desk:w-[261.818px] desk:text-[19.636px]"}`}`;
  const content = (
    <>
      {children}
      <ImageAsset file={ASSETS.iconArrowRight} className="arrow" />
    </>
  );
  return to !== undefined ? (
    <Link to={to} className={className}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {content}
    </button>
  );
}

function Modal({
  title,
  children,
  close,
  wide,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current;
    const previous = document.activeElement as HTMLElement | null;
    node?.showModal();
    return () => {
      node?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      data-theme="light"
      className={`marketing-page font-regular m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-auto rounded-3xl border border-[#f2c29e] bg-[#fff6ec] p-0 text-[#241410] shadow-2xl backdrop:bg-[#230e08]/65 ${wide ? "max-w-4xl" : "max-w-lg"}`}
    >
      <div className="p-4 sm:p-6">
        <div className="mb-3 flex items-center justify-between gap-4">
          <h2 id="dialog-title" className="font-poppins text-xl font-bold sm:text-2xl">
            {title}
          </h2>
          <button
            onClick={close}
            aria-label="Close dialog"
            className="grid size-11 shrink-0 place-items-center rounded-full bg-[#f9e4d3] text-2xl hover:bg-[#fbd6b9]"
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function LandingView() {
  const [menu, setMenu] = useState("");
  const [view, setView] = useState<LandingTarget | null>(null);
  const [channel, setChannel] = useState("marketing");
  const [draft, setDraft] = useState("");
  const [ai, setAi] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [reacted, setReacted] = useState(false);
  const [messages, setMessages] = useState<Record<string, Message[]>>(() =>
    Object.fromEntries(
      channels.map((key, i) => [
        key,
        key === "marketing"
          ? starter
          : [{ author: "Empulz Team", time: "9:00 AM", text: seeds[i] ?? "" }],
      ]),
    ),
  );
  const logRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const skin = useSkinStore((s) => s.skin);
  const openPicker = useSkinStore((s) => s.openPicker);
  usePointerMotion(pageRef, skin);
  useOfferTheme();
  const active = messages[channel] ?? NO_MESSAGES;
  const feature = view?.startsWith("feature-") ? features[Number(view.slice(8))] : null;
  const lastMessage = active[active.length - 1];
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [channel, active, view]);

  function open(target: LandingTarget) {
    setMenu("");
    setNote("");
    setAi(null);
    setView(target);
  }
  function send(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) return;
    const message = {
      author: "You",
      time: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
      text: draft.trim(),
    };
    setMessages((previous) => ({
      ...previous,
      [channel]: [...(previous[channel] ?? []), message],
    }));
    setDraft("");
  }

  return (
    <>
      {skin === "newyear" ? (
        <NewYearLanding menus={menus} features={features} open={open} />
      ) : (
        <div
          ref={pageRef}
          data-theme="light"
          className="marketing-page landing-frame relative font-regular isolate flex min-h-dvh flex-col overflow-hidden desk:h-dvh desk:justify-center bg-[linear-gradient(150.642deg,#fff6ec_14.286%,#ffe3c8_53.571%,#f9a45c_85.714%)] text-[#141010]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
          >
            <img
              src={ASSETS.landingPageBackground}
              alt=""
              className="absolute left-0 top-[-4.26%] hidden h-[104.3%] w-full max-w-none desk:block"
            />
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,#fff6ec_15%,#ffe6ce_57%,#eb6713_100%)] desk:hidden" />
          </div>
          <div className="landing-layout mx-auto w-full pb-7 desk:shrink-0 desk:pb-[22px]">
            <header className="relative z-20 mx-auto flex w-[92%] flex-wrap items-center justify-between gap-x-4 pt-3 enter-fade desk:h-[114px] desk:w-[1617.996px] desk:translate-x-[12px] desk:flex-nowrap desk:justify-start desk:gap-0 desk:pt-[9px]">
              <Link
                to="/"
                aria-label="Empulz Chat home"
                onClick={() => setMenu("")}
                className="flex min-h-11 items-center gap-2 desk:gap-0"
              >
                <ImageAsset
                  file={ASSETS.empulzLogo}
                  alt="Empulz"
                  className="h-auto w-[114px] object-cover desk:h-[75.789px] desk:w-[249.187px]"
                />
                <span className="h-6 w-px bg-[#d9a87c] desk:h-[43.636px]" />
                <span className="hidden desk:ml-[40px] desk:block">
                  <ImageAsset file={ASSETS.iconNavChat} />
                </span>
                <span className="font-semi text-base desk:ml-[18px] desk:text-[22.278px]">
                  Chat
                </span>
              </Link>
              <nav
                aria-label="Main navigation"
                className="order-3 flex w-full flex-wrap items-center gap-x-3 text-sm desk:order-0 desk:ml-[142px] desk:w-auto desk:flex-nowrap desk:gap-[48px]"
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setMenu("");
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && menu) {
                    document.getElementById(`nav-${menu}`)?.focus();
                    setMenu("");
                  }
                }}
              >
                {menus.map((item) => (
                  <div key={item.name} className="relative">
                    <button
                      id={`nav-${item.name}`}
                      onClick={() => setMenu(menu === item.name ? "" : item.name)}
                      aria-expanded={menu === item.name}
                      aria-controls={`links-${item.name}`}
                      style={{ "--nav-size": `${item.size}px` } as CSSProperties}
                      className="flex min-h-11 items-center gap-2 rounded font-medium-face hover:text-[#a33200] desk:min-h-[84px] desk:text-(length:--nav-size)"
                    >
                      {item.name}
                      <ImageAsset file={ASSETS.iconChevronDark} />
                    </button>
                    <div
                      id={`links-${item.name}`}
                      hidden={menu !== item.name}
                      className="absolute left-0 top-full z-30 min-w-42 rounded-2xl border border-[#f2c29e] bg-[#fff8f1] p-1.5 shadow-xl desk:min-w-[235px]"
                    >
                      {item.items.map((link) => (
                        <button
                          key={link.label}
                          onClick={() => open(link.target)}
                          className="block min-h-11 w-full rounded-xl px-3 text-left text-sm hover:bg-[#ffe8d5] desk:min-h-[62px] desk:text-[21px]"
                        >
                          {link.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <button
                  onClick={() => open("pricing")}
                  className="min-h-11 rounded font-medium-face hover:text-[#a33200] desk:min-h-[84px] desk:text-[17.11px]"
                >
                  Pricing
                </button>
              </nav>
              <div className="flex items-center gap-2 desk:ml-auto desk:gap-3">
                <button
                  type="button"
                  onClick={openPicker}
                  aria-label="Change theme"
                  title="Change theme"
                  className="lift relative inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/80 bg-[#fff4ea80] px-3.5 text-sm font-semi text-[#1b1411] hover:bg-[#fff4ea] desk:h-[52.823px] desk:px-5 desk:text-[17px]"
                >
                  <Palette className="size-4 shrink-0" aria-hidden="true" />
                  <span>Theme</span>
                </button>
                <Link
                  to="/login"
                  className="lift relative inline-flex min-h-11 items-center justify-center rounded-full border border-white/90 bg-[#fff4eab5] px-4 font-semi text-[#1b1411] hover:bg-[#fff4ea] desk:h-[52.823px] desk:w-[126.316px] desk:p-0 desk:text-[18.833px] desk:after:absolute desk:after:-inset-y-4 desk:after:inset-x-0"
                >
                  Sign In
                </Link>
              </div>
            </header>
            <main>
              <section
                aria-labelledby="hero-title"
                className="relative pt-5 desk:h-[491.48px] desk:pt-[25.26px]"
              >
                <div className="relative z-10 mx-auto w-[92%] desk:ml-[82.68px] desk:w-fit">
                  <div className="enter-pop inline-flex h-8 items-center gap-2 rounded-full bg-[#ffd9b0] px-3 font-semi text-sm text-[#1b1411] desk:h-[44.785px] desk:w-[187.177px] desk:gap-[18px] desk:pl-[15.5px] desk:text-[19.292px]">
                    <ImageAsset file={ASSETS.iconBolt} />
                    Empulz Chat
                  </div>
                  <h1
                    id="hero-title"
                    style={delay(0.08)}
                    className="enter-left mt-4 font-poppins text-[clamp(1.85rem,6.6vw,3.2rem)] leading-[1.12] font-bold tracking-normal text-[#120d0c] desk:mt-[14.35px] desk:-ml-[2.3px] desk:text-[62.124px] desk:leading-[normal]"
                  >
                    Chat. Collaborate.
                    <span className="block whitespace-nowrap font-poppins-italic text-[clamp(1.8rem,7vw,3.5rem)] text-[#f94a00] italic desk:-mt-[24.3px] desk:ml-[2.3px] desk:text-[69.933px]">
                      <span className="inline-block bg-linear-to-r from-[#ff7a00] to-[#fb5700] bg-clip-text text-transparent">
                        Get Things
                      </span>{" "}
                      Done.
                    </span>
                  </h1>
                  <div
                    style={delay(0.18)}
                    className="enter-left mt-4 space-y-1 text-sm text-[#1f1714] desk:mt-[17px] desk:ml-[1.15px] desk:space-y-[8px] desk:leading-[normal]"
                  >
                    <p className="desk:text-[19.866px]">
                      A secure, real-time team chat for modern workplaces.
                    </p>
                    <p className="desk:text-[17.914px]">
                      Communicate, collaborate and get work done — all in one place.
                    </p>
                  </div>
                  <div style={delay(0.28)} className="enter-left mt-5 desk:mt-[26px]">
                    <Cta to="/login">Open Workspace</Cta>
                  </div>
                </div>
                <LandingArt />
              </section>

              <section
                aria-label="Chat features"
                style={delay(0.35)}
                className="feature-layout enter-up relative mx-auto grid w-[92%] grid-cols-2 gap-1 rounded-[28px] border border-white/90 bg-[#fff3e8d1] p-2 shadow-[0_11px_16px_#b24a0033] sm:grid-cols-5 desk:h-[151.579px] desk:w-[1677.703px] desk:gap-0 desk:rounded-[52.823px] desk:p-0"
              >
                {features.map((item, i) => (
                  <button
                    key={item.name}
                    onClick={() => open(i === 3 ? "ai" : `feature-${i}`)}
                    className={`lift relative flex min-h-24 flex-col items-center justify-center rounded-2xl px-1 text-center leading-tight text-[#1b1411] hover:bg-white/45 desk:rounded-[36px] ${i === 4 ? "col-span-2 sm:col-span-1" : "desk:before:absolute desk:before:top-[29.86px] desk:before:right-0 desk:before:h-[89.569px] desk:before:w-[1.148px] desk:before:bg-[#e9b98f]"}`}
                    style={
                      {
                        "--first": `${item.sizes.first}px`,
                        "--second": `${item.sizes.second}px`,
                      } as CSSProperties
                    }
                  >
                    <span className="flex h-[50px] items-center justify-center desk:mb-[8px] desk:h-[53px]">
                      <ImageAsset file={item.icon} />
                    </span>
                    <span className="font-semi text-sm desk:text-(length:--first)">
                      {item.name}
                    </span>
                    <span
                      className={`mt-0.5 text-sm desk:mt-[4px] desk:text-(length:--second) ${i < 3 ? "font-semi" : ""}`}
                    >
                      {item.detail}
                    </span>
                  </button>
                ))}
              </section>

              <section
                aria-labelledby="ai-title"
                style={delay(0.45)}
                className="relative mx-auto mt-4 flex w-[92%] flex-col gap-4 rounded-[28px] border border-[#ff8a2bcc] bg-linear-to-r from-[#3a1408] via-[#2a0e06] via-55% to-[#b94300] p-5 text-[#fff1e8] shadow-[0_13.78px_17.225px_#3a0f0066] sm:flex-row sm:items-center enter-up desk:mt-[18px] desk:h-[226.22px] desk:w-[1683.445px] desk:gap-0 desk:rounded-[39.043px] desk:p-0"
              >
                <div className="ai-visual relative h-[145px] sm:h-[113px] w-full max-w-[365px] sm:w-[43%] desk:ml-[68.33px] desk:h-[187.177px] desk:max-w-none">
                  <div className="absolute inset-y-0 left-0 w-[54%] rounded-[9px] bg-[#1c0f0ceb] desk:w-[378.947px] desk:rounded-[13.78px]">
                    <div className="flex h-full w-[49%] flex-col justify-center border-r border-[#3d2a24] px-1.5 desk:px-[16.08px]">
                      {channels.slice(0, 4).map((label) => (
                        <div
                          key={label}
                          className={`flex items-center gap-1.5 rounded-[5px] px-1 py-0.5 font-medium-face text-xs text-[#f2e8e3] desk:h-[38.5px] desk:gap-[15px] desk:px-[11.48px] desk:text-[17.225px] ${label === "marketing" ? "bg-[#b85410]" : ""}`}
                        >
                          <span className="desk:text-[18.373px]">#</span>
                          {label}
                        </div>
                      ))}
                    </div>
                    <div className="absolute top-[10%] right-[7.8%] flex h-[66%] w-[39.4%] flex-col justify-between">
                      {[1, 2, 3].map((line) => (
                        <span key={line} className="h-[19%] rounded-md bg-[#33221d]" />
                      ))}
                    </div>
                  </div>
                  <div className="absolute top-[6%] right-0 w-[66%] rounded-xl bg-[linear-gradient(156.76deg,#f6d5fa_14.286%,#f2a9dc_85.714%)] px-2.5 py-2.5 text-[#1b0f1e] shadow-lg desk:top-[10.34px] desk:right-auto desk:left-[283.63px] desk:h-[164.211px] desk:w-[382.392px] desk:rounded-[18.373px] desk:px-[27.56px] desk:pt-[19px]">
                    <div className="absolute -top-2 right-2 rounded-lg bg-[#7b3fe4] px-2 py-1 font-bold-face text-xs text-white shadow-lg desk:-top-[18.38px] desk:right-[30px] desk:grid desk:h-[44.785px] desk:w-[45.933px] desk:place-items-center desk:p-0 desk:text-[21.818px]">
                      AI
                    </div>
                    <p className="font-bold-face text-sm desk:text-[20.44px]">
                      Empulz AI Assist{" "}
                      <span className="font-regular text-[#ff9a00] desk:text-[19.522px]">✨</span>
                    </p>
                    <ul className="mt-1 space-y-0.5 desk:mt-[6px] desk:space-y-[4px]">
                      {aiOptions.map((option, i) => (
                        <li
                          key={option}
                          className={`flex items-center gap-1.5 text-xs desk:gap-[16px] ${i === 1 ? "desk:text-[17.684px]" : "desk:text-[17.569px]"}`}
                        >
                          <ImageAsset file={ASSETS.iconCheck} />
                          {option}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div>
                  <h2
                    id="ai-title"
                    className="font-poppins text-[clamp(1.35rem,3.2vw,2rem)] leading-tight font-bold text-white desk:text-[36.976px] desk:leading-[normal]"
                  >
                    Meet <span className="text-[#ff7a14]">Empulz AI Assist</span>
                  </h2>
                  <p className="mt-1 text-sm desk:mt-[4px] desk:text-[19.062px]">
                    Turn conversations into action with built-in AI.
                  </p>
                  <p className="text-sm desk:text-[17.569px]">
                    Summaries, action items, and instant answers — right inside your chat.
                  </p>
                  <div className="mt-3 desk:mt-[11px]">
                    <Cta small onClick={() => open("ai")}>
                      Explore AI in Chat
                    </Cta>
                  </div>
                </div>
              </section>
            </main>
          </div>
        </div>
      )}

      {view && (
        <Modal
          close={() => setView(null)}
          wide={view === "workspace" || view === "ai"}
          title={
            feature
              ? `${feature.name} ${feature.detail}`
              : ({ workspace: "Empulz Chat", ai: "Empulz AI Assist", pricing: "Pricing" } as const)[
                  view as "workspace" | "ai" | "pricing"
                ]
          }
        >
          {view === "pricing" && (
            <div className="space-y-4">
              <p className="text-sm">
                The interactive demo is free to explore. Published plans and billing are not
                connected to this prototype.
              </p>
              <Cta preview onClick={() => open("workspace")}>
                Try the workspace
              </Cta>
            </div>
          )}
          {feature && (
            <div className="space-y-4">
              <p className="text-sm">{feature.info}</p>
              <Cta preview to="/login">
                Open Workspace
              </Cta>
            </div>
          )}
          {(view === "workspace" || view === "ai") && (
            <>
              <p className="mb-3 text-sm text-[#694635]">
                Demo workspace · Changes stay in this tab until you refresh.
              </p>
              <div className="grid overflow-hidden rounded-2xl bg-[#241b1a] text-[#fff1e8] sm:grid-cols-[148px_minmax(0,1fr)]">
                <aside aria-label="Channels" className="bg-[#17100f] p-2">
                  <p className="hidden px-2 py-2 text-sm font-semibold text-[#eac9b7] sm:block">
                    Channels
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {channels.map((item) => (
                      <button
                        key={item}
                        onClick={() => {
                          setChannel(item);
                          setDraft("");
                          setNote("");
                          setAi(null);
                        }}
                        aria-pressed={channel === item}
                        className={`min-h-11 rounded-lg px-2 text-left text-sm sm:w-full ${channel === item ? "bg-[#a24a12] text-white" : "hover:bg-[#392824]"}`}
                      >
                        # {item}
                      </button>
                    ))}
                  </div>
                </aside>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 border-b border-[#4a3a37] px-3 py-1">
                    <h3 className="font-semibold"># {channel}</h3>
                    <div className="flex gap-1">
                      <button
                        onClick={() =>
                          setNote(
                            note ? "" : "Meeting preview: live audio and video are not connected.",
                          )
                        }
                        className="min-h-11 rounded-lg px-2 text-sm hover:bg-[#4a3a37]"
                      >
                        Meeting
                      </button>
                      <button
                        onClick={() => open(view === "ai" ? "workspace" : "ai")}
                        aria-pressed={view === "ai"}
                        className="min-h-11 rounded-lg px-2 text-sm font-semibold text-[#f3c4ff] hover:bg-[#4a3a37]"
                      >
                        AI Assist
                      </button>
                    </div>
                  </div>
                  {note && (
                    <p role="status" className="px-3 pt-2 text-sm text-[#ffcfad]">
                      {note}
                    </p>
                  )}
                  <div
                    ref={logRef}
                    role="log"
                    aria-label={`Messages in ${channel}`}
                    className="max-h-56 min-h-26 space-y-4 overflow-y-auto px-3 py-4"
                  >
                    {active.map((message, index) => (
                      <article key={index} className="text-sm">
                        <p className="font-semibold">
                          {message.author}{" "}
                          <span className="ml-1 font-normal text-[#e4c4b5]">{message.time}</span>
                        </p>
                        <p className="mt-1 break-words">{message.text}</p>
                        {message.file && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button
                              onClick={() =>
                                setNote(
                                  `Sample attachment · ${message.file} · 12.4 MB. No download is included in this demo.`,
                                )
                              }
                              className="min-h-11 max-w-full break-all rounded-lg bg-[#473332] px-2 text-left hover:bg-[#65473e]"
                            >
                              {message.file}
                            </button>
                            <button
                              aria-pressed={reacted}
                              aria-label="Add a plus-one reaction"
                              onClick={() => setReacted(!reacted)}
                              className={`min-h-11 rounded-lg px-2 ${reacted ? "bg-[#a24a12]" : "bg-[#473332]"}`}
                            >
                              +1 · {reacted ? 8 : 7}
                            </button>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                  {view === "ai" && (
                    <div className="mx-3 mb-3 rounded-xl bg-[#f5d3f3] p-3 text-[#27152c]">
                      <p className="mb-1 text-sm font-semibold">Try a sample response</p>
                      <div className="flex flex-wrap gap-1.5">
                        {["Summarise", "Action items", "Find files"].map((label, i) => (
                          <button
                            key={label}
                            aria-pressed={ai === i}
                            onClick={() => setAi(i)}
                            className={`min-h-11 rounded-lg px-2 text-sm ${ai === i ? "bg-[#642dbb] text-white" : "bg-[#fff4ff] hover:bg-white"}`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      {ai !== null && (
                        <p aria-live="polite" className="mt-2 break-words text-sm">
                          {ai === 0
                            ? `#${channel} has ${active.length} ${active.length === 1 ? "message" : "messages"}. Latest update from ${lastMessage?.author}: ${lastMessage?.text}`
                            : ai === 1
                              ? channel === "marketing"
                                ? "Review the Q4 launch deck and share feedback in #marketing."
                                : `Review the latest update from ${lastMessage?.author} and reply in #${channel}.`
                              : active.some((message) => message.file)
                                ? `Shared files: ${active.flatMap((message) => (message.file ? [message.file] : [])).join(", ")}.`
                                : `No files have been shared in #${channel}.`}
                        </p>
                      )}
                    </div>
                  )}
                  <form onSubmit={send} className="flex gap-2 border-t border-[#4a3a37] p-3">
                    <input
                      aria-label={`Message ${channel}`}
                      value={draft}
                      maxLength={1000}
                      onChange={(event) => setDraft(event.target.value)}
                      placeholder={`Message #${channel}…`}
                      className="min-h-11 min-w-0 flex-1 rounded-lg border border-[#806052] bg-[#332625] px-2 text-sm placeholder:text-[#e4c4b5]"
                    />
                    <button
                      disabled={!draft.trim()}
                      className="min-h-11 rounded-lg bg-[#ffae68] px-3 text-sm font-semibold text-[#2d1206] hover:bg-[#ffc18b] disabled:bg-[#dad0ca]"
                    >
                      Send
                    </button>
                  </form>
                </div>
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
