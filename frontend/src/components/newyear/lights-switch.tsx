import { useSkinStore } from "../../stores/skin";
import { useThemeStore } from "../../stores/theme";

/** "Lights" switch of the dark New Year chat. Renders nothing in every other look. */
export function LightsSwitch() {
  const isNewYear = useSkinStore((s) => s.skin === "newyear");
  const lights = useSkinStore((s) => s.lights);
  const setLights = useSkinStore((s) => s.setLights);
  const isDark = useThemeStore((s) => s.effectiveTheme === "dark");
  if (!isNewYear || !isDark) return null;

  return (
    <div className="flex shrink-0 justify-end pt-2">
      <button
        type="button"
        role="switch"
        aria-checked={lights}
        onClick={() => setLights(!lights)}
        className="flex h-10 cursor-pointer items-center gap-3 rounded-l-2xl border border-r-0 border-[var(--glass-edge)] bg-[var(--glass-card)] px-4 text-[13px] font-semibold text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring"
      >
        Lights
        <span
          aria-hidden="true"
          className={`flex h-5 w-9 items-center rounded-full px-0.5 transition-colors ${
            lights ? "justify-end bg-[#ff6a10]" : "justify-start bg-[#655866]"
          }`}
        >
          <span className="size-4 rounded-full bg-white" />
        </span>
      </button>
    </div>
  );
}
