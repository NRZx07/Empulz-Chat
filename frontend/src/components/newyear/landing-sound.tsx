import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import landingMusic from "../../assets/newyear/landing-music.mp3";

const STORAGE_KEY = "newyear-landing-sound";
const VOLUME = 0.4;

function isTurnedOff(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "off";
  } catch {
    return false;
  }
}

function remember(isOn: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, isOn ? "on" : "off");
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Music of the New Year landing page, with its on/off button. Browsers refuse sound before the
 * first click or key press, so if the first try fails it starts with that one.
 */
export function LandingSound({ className, iconClass }: { className: string; iconClass: string }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const isWantedRef = useRef(false);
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
    isWantedRef.current = !isTurnedOff();
    if (isWantedRef.current) void play();

    const stopWaiting = () => {
      document.removeEventListener("click", handleFirstAction);
      document.removeEventListener("keydown", handleFirstAction);
    };
    const handleFirstAction = (event: Event) => {
      // The button turns the sound on or off by itself
      if (buttonRef.current?.contains(event.target as Node)) return stopWaiting();
      stopWaiting();
      if (isWantedRef.current) void play();
    };
    const handleVisibility = () => {
      if (document.hidden) audio?.pause();
      else if (isWantedRef.current) void play();
    };
    document.addEventListener("click", handleFirstAction);
    document.addEventListener("keydown", handleFirstAction);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      stopWaiting();
      document.removeEventListener("visibilitychange", handleVisibility);
      // A removed audio element would keep playing on the next page
      audio?.pause();
    };
  }, []);

  const toggle = () => {
    const next = !isPlaying;
    isWantedRef.current = next;
    remember(next);
    if (next) void play();
    else audioRef.current?.pause();
  };

  const label = isPlaying ? "Turn sound off" : "Turn sound on";
  const Icon = isPlaying ? Volume2 : VolumeX;
  return (
    <>
      <audio
        ref={audioRef}
        src={landingMusic}
        loop
        preload="none"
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
