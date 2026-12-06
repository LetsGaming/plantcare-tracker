(function () {
  try {
    var mirror = localStorage.getItem("plantcare.theme");
    var dark =
      mirror === "dark" ||
      (mirror !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("ion-palette-dark", dark);
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
    var chrome = document.querySelector('meta[name="theme-color"]');
    if (chrome) chrome.setAttribute("content", dark ? "#14221a" : "#ffffff");
  } catch (e) {}
})();
