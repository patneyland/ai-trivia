// Older TV browsers (LG webOS, Samsung Tizen) run old Chromium builds that lack
// min(), dvh units and flex gap. The host screen depends on all three, so set
// what CSS cannot compute there from JS instead.

function setScale() {
  const u = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  // Read by .tv-viewport as var(--u-js, ...). Pixels, so calc(N * var(--u)) works.
  document.documentElement.style.setProperty("--u-js", `${u}px`);
}

function supportsFlexGap(): boolean {
  const el = document.createElement("div");
  el.style.display = "flex";
  el.style.flexDirection = "column";
  el.style.rowGap = "1px";
  el.style.position = "absolute";
  el.style.visibility = "hidden";
  el.appendChild(document.createElement("div"));
  el.appendChild(document.createElement("div"));
  document.body.appendChild(el);
  const ok = el.scrollHeight === 1;
  el.remove();
  return ok;
}

export function installTvCompat() {
  setScale();
  window.addEventListener("resize", setScale);
  window.addEventListener("orientationchange", setScale);
  if (!supportsFlexGap()) document.documentElement.classList.add("no-flexgap");
}
