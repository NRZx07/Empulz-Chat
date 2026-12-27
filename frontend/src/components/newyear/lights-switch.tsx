import { Lightbulb, LightbulbOff } from "lucide-react";
import { useSkinStore } from "../../stores/skin";
import { useThemeStore } from "../../stores/theme";

/** Lights of the dark New Year chat, on or off. Renders nothing in every other look. */
export function LightsSwitch() {
  const isNewYear = useSkinStore((s) => s.skin === "newyear");
  const lights = useSkinStore((s) => s.lights);
  const setLights = useSkinStore((s) => s.setLights);
  const isDark = useThemeStore((s) => s.effectiveTheme === "dark");
  if (!isNewYear || !isDark) return null;

  const Icon = lights ? Lightbulb : LightbulbOff;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={lights}
      aria-label="Lights"
      title={lights ? "Turn lights off" : "Turn lights on"}
      onClick={() => setLights(!lights)}
      className={`glass-chip h-9 w-9 shrink-0 rounded-full hover:text-primary flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring cursor-pointer ${
        lights ? "text-primary" : ""
      }`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
