import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import landingMusic from "../../assets/newyear/landing-music.mp3";

const STORAGE_KEY = "newyear-landing-sound";
const VOLUME = 0.4;
const FIRST_ACTIONS = ["pointerdown", "pointerup", "click", "keydown"] as const;

/** Turning it on counts for this visit only: the next time the site is opened it is muted again. */
function isTurnedOn(): boolean {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

function remember(isOn: boolean): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, isOn ? "on" : "off");
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Music of the New Year landing, sign-in and sign-up pages, with its on/off button.
 * It is muted when the site opens.
 * Once turned on, browsers may still refuse sound after a reload until the first tap, click or key
 * press; then it starts with that one.
 */
export function LandingSound({ className, iconClass }: { className: string; iconClass: string }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [isOn, setIsOn] = useState(isTurnedOn);
  const isWantedRef = useRef(isOn);
  const [isPlaying, setIsPlaying] = useState(false);

  const play = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = VOLUME;
    try {
      await audio.play();
    } catch {
      // Not allowed yet, or the page was left while it was starting
    }
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (isWantedRef.current) void play();

    const stopWaiting = () => {
      for (const name of FIRST_ACTIONS) document.removeEventListener(name, handleFirstAction, true);
    };
    const handleFirstAction = (event: Event) => {
      // The button turns the sound on or off by itself
      if (buttonRef.current?.contains(event.target as Node)) return stopWaiting();
      if (!isWantedRef.current) return stopWaiting();
      void play().then(() => {
        if (audio && !audio.paused) stopWaiting();
      });
    };
    const handleVisibility = () => {
      if (document.hidden) audio?.pause();
      else if (isWantedRef.current) void play();
    };
    for (const name of FIRST_ACTIONS) document.addEventListener(name, handleFirstAction, true);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      stopWaiting();
      document.removeEventListener("visibilitychange", handleVisibility);
      // A removed audio element would keep playing on the next page
      audio?.pause();
    };
  }, []);

  const toggle = () => {
    // On but still blocked by the browser: this click starts it
    const next = !isOn || !isPlaying;
    isWantedRef.current = next;
    setIsOn(next);
    remember(next);
    if (next) void play();
    else audioRef.current?.pause();
  };

  const label = isOn && isPlaying ? "Turn sound off" : isOn ? "Play sound" : "Turn sound on";
  const Icon = isOn ? Volume2 : VolumeX;
  return (
    <>
      <audio
        ref={audioRef}
        src={landingMusic}
        loop
        preload={isOn ? "auto" : "none"}
        data-testid="landing-music"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      />
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-label={label}
        title={label}
        className={className}
      >
        <Icon className={iconClass} aria-hidden="true" />
      </button>
    </>
  );
}
