import { useState, type ReactNode, type CSSProperties } from "react";
import { ASSETS } from "../../assets/marketing";

export function ImageAsset({
  file,
  alt = "",
  className = "",
}: {
  file: string;
  alt?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <span
      aria-label={alt || "Image unavailable"}
      role="img"
      className={`inline-flex items-center justify-center rounded bg-[#ffe0c6] px-1 text-sm text-[#3d2319] ${className}`}
    >
      {alt || "◇"}
    </span>
  ) : (
    <img
      draggable={false}
      alt={alt}
      className={`block max-w-none ${className}`}
      src={file}
      onError={() => setFailed(true)}
    />
  );
}

function Slot({
  x,
  y,
  w,
  h,
  className = "",
  style,
  depth,
  children,
}: {
  x: number;
  y: number;
  w?: number;
  h?: number;
  className?: string;
  style?: CSSProperties;
  /** How far it moves with the mouse, in px */
  depth?: number;
  children?: ReactNode;
}) {
  return (
    <div
      data-depth={depth}
      className={`absolute ${className}`}
      style={{ left: x, top: y, width: w, height: h, ...style }}
    >
      {children}
    </div>
  );
}
function Text({
  x,
  y,
  size,
  face = "font-regular",
  tone = "",
  children,
}: {
  x: number;
  y: number;
  size: number;
  face?: string;
  tone?: string;
  children: ReactNode;
}) {
  return (
    <p
      className={`absolute leading-[normal] whitespace-pre ${face} ${tone}`}
      style={{ left: x, top: y, fontSize: size }}
    >
      {children}
    </p>
  );
}
function Icon({ x, y, file }: { x: number; y: number; file: string }) {
  return (
    <Slot x={x} y={y}>
      <ImageAsset file={file} />
    </Slot>
  );
}

function Tablet() {
  const navigation = [
    ["Home", ASSETS.iconHome, 94.16, 93],
    ["Threads", ASSETS.iconThreads, 119.43, 120],
    ["Mentions", ASSETS.iconMentions, 144.69, 144.7],
    ["Saved", ASSETS.iconSaved, 169.95, 169.9],
    ["Drafts", ASSETS.iconDrafts, 195.22, 195.2],
    ["Channels", ASSETS.iconChannels, 231.96, 232.5],
  ] as const;
  return (
    <Slot
      x={690.84}
      y={19.1}
      w={562.679}
      h={401.914}
      className="-rotate-4 overflow-hidden rounded-[20.67px] border-[3.445px] border-[#f08a3c] bg-[#17100f] text-white shadow-[0_20.67px_45.933px_#4a150073]"
    >
      <Slot x={12.45} y={18.12} w={25.263} h={28.708}>
        <ImageAsset file={ASSETS.empulzMark} className="size-full object-cover" />
      </Slot>
      <Text x={41.34} y={17.8} size={16.077} face="font-semi">
        empulz Chat
      </Text>
      <Icon x={20.67} y={57.42} file={ASSETS.circleWorkspace} />
      <Text x={45.93} y={60.29} size={10.794} face="font-semi">
        Empulz
      </Text>
      <Icon x={89.1} y={63.3} file={ASSETS.iconChevronLightSm} />
      <Slot x={13.78} y={87.27} w={124.019} h={26.411} className="rounded-[5.742px] bg-[#a24a12]" />
      <Slot
        x={16.08}
        y={298.56}
        w={120.574}
        h={25.263}
        className="rounded-[5.742px] bg-[#a24a12]"
      />
      <Icon x={120.2} y={236.7} file={ASSETS.iconChevronMuted} />
      {navigation.map(([label, file, y, iconY]) => (
        <Slot key={label} x={0} y={0}>
          <Icon x={label === "Channels" ? 20.7 : 21.6} y={iconY} file={file} />
          <Text
            x={42.49}
            y={y}
            size={11.483}
            face="font-medium-face"
            tone={label === "Channels" ? "text-[#bbafa9]" : "text-[#ede3de]"}
          >
            {label}
          </Text>
        </Slot>
      ))}
      {["product", "design", "marketing", "sales", "people-ops"].map((label, i) => (
        <Slot key={label} x={0} y={256.08 + i * 24.46} className="text-[#ede3de]">
          <Text x={22.97} y={0} size={11.483} face="font-medium-face">
            #
          </Text>
          <Text x={42.49} y={0} size={11.483} face="font-medium-face">
            {label}
          </Text>
        </Slot>
      ))}
      <Slot
        x={155.02}
        y={12.63}
        w={390.431}
        h={372.057}
        className="rounded-[11.483px] bg-[#241b1a]"
      >
        <Text x={16.08} y={16.65} size={14.124} face="font-semi">
          # marketing
        </Text>
        <Text x={16.08} y={41.34} size={9.187} tone="text-[#a99c96]">
          12 members · Campaigns, launches &amp; growth
        </Text>
        <Icon x={257.7} y={24.8} file={ASSETS.iconVideo} />
        <Icon x={289.2} y={24} file={ASSETS.iconSearch} />
        <Icon x={318.5} y={23.8} file={ASSETS.iconMembers} />
        <Text x={338.76} y={24.11} size={11.483} face="font-semi">
          12
        </Text>
        <Icon x={369.2} y={23.5} file={ASSETS.iconMore} />
        <Slot x={0} y={60.86} w={390.431} h={1.148} className="bg-[#3d302d]" />
        <Icon x={13.78} y={76.94} file={ASSETS.avatarAkash} />
        <Text x={53.97} y={77.51} size={10.909} face="font-semi">
          Akash Patro
        </Text>
        <Text x={126.32} y={78.09} size={9.187} tone="text-[#a99c96]">
          10:24 AM
        </Text>
        <Text x={53.97} y={97.03} size={10.335} tone="text-[#ede3de]">
          Team, here’s the final deck for the Q4 launch. Please review
        </Text>
        <Text x={53.97} y={113.11} size={10.45} tone="text-[#ede3de]">
          and share your inputs.
        </Text>
        <Slot x={50.53} y={135.5} w={273.301} h={48.23} className="rounded-[8.038px] bg-[#35292a]">
          <Slot
            x={9.19}
            y={10.33}
            w={22.967}
            h={28.708}
            className="rounded-[3.445px] bg-[#e5402a]"
          />
          <Text x={13.78} y={22.39} size={6.89} face="font-bold-face">
            PDF
          </Text>
          <Text x={41.34} y={10.91} size={10.45} face="font-medium-face">
            Empulz_Q4_LaunchDeck.pdf
          </Text>
          <Text x={41.34} y={27.56} size={9.187} tone="text-[#a99c96]">
            12.4 MB
          </Text>
        </Slot>
        {[
          [50.53, 39.043, "+1  7"],
          [96.46, 36.746, "O  3"],
          [140.1, 27.56, ":)"],
        ].map(([x, w, label]) => (
          <Slot
            key={label}
            x={Number(x)}
            y={192.92}
            w={Number(w)}
            h={22.967}
            className="grid place-items-center rounded-[11.483px] bg-[#3b2e2e] font-medium-face text-[10.335px] whitespace-pre"
          >
            {label}
          </Slot>
        ))}
        <Icon x={13.78} y={234.26} file={ASSETS.avatarPriya} />
        <Text x={53.97} y={234.26} size={11.254} face="font-semi">
          Priya Nair
        </Text>
        <Text x={114.83} y={235.41} size={9.187} tone="text-[#a99c96]">
          10:36 AM
        </Text>
        <Text x={53.97} y={255.5} size={10.565} tone="text-[#ede3de]">
          Looks great! I’ve added a few comments in the deck.
        </Text>
        <Slot
          x={11.48}
          y={287.08}
          w={367.464}
          h={75.789}
          className="rounded-[9.187px] border-[1.148px] border-[#4a3a37] bg-[#2f2423]"
        >
          <Text x={12.63} y={11.48} size={11.483} tone="text-[#b5a8a2]">
            Message #marketing...
          </Text>
          <Icon x={15} y={47.2} file={ASSETS.iconPlus} />
          <Text x={41.34} y={47.08} size={11.483} face="font-medium-face" tone="text-[#ede3de]">
            Aa
          </Text>
          <Icon x={68.5} y={46.6} file={ASSETS.iconEmoji} />
          <Icon x={96.6} y={46.6} file={ASSETS.iconPaperclip} />
          <Icon x={122.6} y={45.7} file={ASSETS.iconSmile} />
          <Slot
            x={322.68}
            y={40.19}
            w={32.153}
            h={29.856}
            className="grid place-items-center rounded-[6.89px] bg-[#ff6a00]"
          >
            <ImageAsset file={ASSETS.iconSend} />
          </Slot>
        </Slot>
      </Slot>
    </Slot>
  );
}

function Phone() {
  return (
    <Slot
      x={1133}
      y={201.13}
      w={148.134}
      h={307.751}
      className="rotate-6 overflow-hidden rounded-[27.56px] border-[4.593px] border-[#f28c28] bg-[#110a09] text-white shadow-[0_18.373px_34.45px_#3a10008c]"
    >
      <Slot x={43.64} y={5.74} w={52.823} h={13.78} className="rounded-full bg-black" />
      <Slot x={48.1} y={49.9} w={47.081} h={56.268} className="rotate-[0.7deg]">
        <ImageAsset file={ASSETS.empulzMark} className="size-full object-cover" />
      </Slot>
      <Text x={31.58} y={106.79} size={19.866} face="font-poppins">
        empulz
      </Text>
      <Text x={52.25} y={134.35} size={14.928} face="font-semi">
        Chat
      </Text>
      <Text x={21.82} y={175.69} size={11.139}>
        Your team, always
      </Text>
      <Text x={51.1} y={191.2} size={10.335}>
        in sync.
      </Text>
      {[
        { file: ASSETS.phoneGlowWave1, y: 213.59 },
        { file: ASSETS.phoneGlowWave2, y: 225.07 },
        { file: ASSETS.phoneGlowWave3, y: 235.41 },
      ].map(({ file, y }) => (
        <Icon key={file} x={-11.48} y={y} file={file} />
      ))}
    </Slot>
  );
}

const float = (distance: number, seconds: number) =>
  ({ "--float": `${distance}px`, "--float-time": `${seconds}s` }) as CSSProperties;

export function LandingArt() {
  return (
    <div
      className="hero-art enter-fade pointer-events-none relative mt-3 h-[516px] w-[1300px] select-none desk:absolute desk:top-[-12.8px] desk:left-[606.32px] desk:mt-0"
      aria-hidden="true"
    >
      <Slot
        x={0}
        y={113.89}
        w={688.995}
        h={388.134}
        depth={-9}
        style={{
          maskImage: `url("${ASSETS.maskCharactersLanding}")`,
          maskPosition: "-11.483px -22.966px",
          maskRepeat: "no-repeat",
        }}
      >
        <ImageAsset
          file={ASSETS.charactersImg}
          alt="Three teammates collaborating around a laptop"
          className="size-full object-cover"
        />
        <Slot
          x={314.64}
          y={253.78}
          w={57.416}
          h={48.23}
          className="overflow-hidden backdrop-blur-[11.139px]"
        >
          <ImageAsset
            file={ASSETS.empulzMark}
            className="absolute top-[-.42%] h-[118.69%] w-full"
          />
        </Slot>
      </Slot>
      <Slot
        x={224.75}
        y={51.57}
        w={119.426}
        h={51.675}
        className="floating -rotate-13 rounded-[13.78px] bg-[#7b3fe4] text-white drop-shadow-[0_9.187px_9.187px_#5a1e0033]"
        style={float(-9, 2.8)}
        depth={26}
      >
        <Text x={13.78} y={8.61} size={22.737} face="font-poppins">
          @Team
        </Text>
        <Slot x={37.2} y={53.4} className="rotate-180">
          <ImageAsset file={ASSETS.tailPurple} />
        </Slot>
      </Slot>
      <Slot
        x={374.4}
        y={14.95}
        w={156.172}
        h={53.971}
        className="floating -rotate-10 rounded-[13.78px] bg-[#ff7a0f] text-white drop-shadow-[0_9.187px_9.187px_#5a1e0033]"
        style={float(-11, 3.4)}
        depth={34}
      >
        <Text x={14.93} y={9.19} size={23.541} face="font-poppins">
          Let's sync!
        </Text>
        <Slot x={56.05} y={55.69} className="rotate-180">
          <ImageAsset file={ASSETS.tailOrange} />
        </Slot>
      </Slot>
      <Slot
        x={576.16}
        y={67}
        w={63.158}
        h={57.416}
        className="floating rotate-7"
        style={float(-8, 2.4)}
        depth={-30}
      >
        <Icon x={-18.373} y={-9.187} file={ASSETS.bubbleChartLanding} />
      </Slot>
      {[
        { x: 200.67, y: 41.63, w: 9.187, h: 20.67, rotate: -28 },
        { x: 176.88, y: 72.8, w: 25.263, h: 8.038, rotate: 12 },
        { x: 185.42, y: 95.4, w: 22.967, h: 8.038, rotate: -28 },
      ].map(({ x, y, w, h, rotate }) => (
        <Slot
          key={x}
          x={x}
          y={y}
          w={w}
          h={h}
          className="rounded-[4.593px] bg-[#ff8a00]"
          style={{ rotate: `${rotate}deg` }}
          depth={18}
        />
      ))}
      <div className="floating" style={float(-7, 4.6)} data-depth={14}>
        <Tablet />
      </div>
      <div className="floating" style={float(9, 3.8)} data-depth={-12}>
        <Phone />
      </div>
    </div>
  );
}
