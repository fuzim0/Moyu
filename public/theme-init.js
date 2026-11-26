(function () {
  try {
    var raw = localStorage.getItem("moyu:settings");
    var settings = raw ? JSON.parse(raw) : null;
    var theme = (settings && settings.theme) || "system";
    var dark =
      theme === "dark" ||
      (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    if (settings && settings.fontFamily) document.documentElement.dataset.font = settings.fontFamily;
  } catch (error) {
    document.documentElement.dataset.theme = "light";
  }
})();
