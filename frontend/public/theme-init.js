(function () {
  try {
    var stored = localStorage.getItem("theme");
    var prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    var isDark = stored === "dark" || (stored === "system" && prefersDark);
    if (isDark) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    // Refreshing a chat: index.html shows the empty panels until the app starts
    if (location.pathname.indexOf("/w/") === 0) {
      document.documentElement.dataset.boot = "workspace";
    }
    // Site look picked in the theme popup (see src/stores/skin.ts)
    if (localStorage.getItem("skin") === "newyear") {
      document.documentElement.dataset.skin = "newyear";
      document.documentElement.dataset.lights =
        localStorage.getItem("skin-lights") === "off" ? "off" : "on";
    }
  } catch (_err) {
    // Ignore storage access errors
  }
})();
