/** `ny:` classes apply to the New Year theme only. */
/** Classes shared by the sign-in and create-account cards. --d is one design unit (see AuthPageLayout). */
export const PRIMARY_BUTTON =
  "lift h-11 rounded-full bg-linear-to-r from-[#ff8a00] to-[#ff4d00] text-sm font-semi text-white shadow-[0_6px_15px_#ff5a0066] hover:brightness-95 active:brightness-90 disabled:cursor-wait disabled:opacity-70 desk:h-[calc(59.713*var(--d))] desk:text-[max(13px,calc(18.373*var(--d)))] ny:rounded-[calc(16.077*var(--d))] ny:bg-[#ff6a10] ny:bg-none ny:shadow-none";
export const TEXT_ACTION =
  "cursor-pointer font-semi text-[#d94800] hover:underline focus-visible:rounded-sm ny:text-[#ff8f4a]";
export const FIELD =
  "h-11 w-full rounded-[calc(16.077*var(--d))] border border-white/90 bg-white/60 transition-colors focus:bg-white/85 px-[calc(18.373*var(--d))] text-sm text-[#2b1b12] placeholder:text-[#6b574b] aria-invalid:border-[#b3261e] desk:h-[calc(57.416*var(--d))] desk:text-[max(12.5px,calc(17.225*var(--d)))] ny:border-white/30 ny:bg-white/7 ny:text-white ny:placeholder:text-[#b8b0c0] ny:focus:bg-white/12 ny:aria-invalid:border-[#ff9d8f]";
export const LABEL =
  "text-sm font-semi text-[#2b1b12] desk:text-[max(11px,calc(14.928*var(--d)))] ny:text-white";
export const FIELD_GROUP = "grid gap-1.5 desk:gap-[calc(8*var(--d))]";
export const FORM = "flex flex-col gap-4 leading-[normal] desk:gap-[calc(17*var(--d))]";
export const SMALL_TEXT =
  "text-sm text-[#3a2a20] desk:text-[max(11px,calc(15.5*var(--d)))] ny:text-white";
