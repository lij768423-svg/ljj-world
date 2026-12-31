import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App, { loadHomePage } from "./App";
import { loadEnglish } from "./i18n/PortfolioLanguage";
import { ENGLISH_PREFIX, languageFromPath, resolveInitialLanguage, stripLanguagePrefix, withLanguagePrefix } from "./i18n/languageRouting";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/manrope";
import "./components/InteractivePortrait.css"; // styles.css adjusts it, so it has to come first
import "./styles.css";
import "./effects.css";

const savedTheme = window.localStorage.getItem("portfolio-color-mode");
const savedLanguage = resolveInitialLanguage(window.location.pathname, window.localStorage.getItem("portfolio-language"), navigator.languages ?? [navigator.language]);
// The URL names the language. A visit that should start in English but arrived at a neutral path
// moves under /en before the app mounts, so the address, <html lang> and the router agree; "/en"
// without a trailing slash becomes "/en/" so the router sees "/" as the route.
const { pathname, search, hash } = window.location;
if (savedLanguage === "en" && (!languageFromPath(pathname) || pathname === ENGLISH_PREFIX)) {
  window.history.replaceState(window.history.state, "", `${withLanguagePrefix(pathname, "en")}${search}${hash}`);
}
document.documentElement.dataset.theme = savedTheme === "dark" ? "dark" : "light";
document.documentElement.dataset.language = savedLanguage;
document.documentElement.lang = savedLanguage === "en" ? "en" : "zh-CN";
window.localStorage.removeItem("portfolio-theme");

// The built page loads the stylesheet without holding up the boot screen (paintBeforeStyles in scripts/generate-seo.mjs).
const appStyles = document.querySelector<HTMLLinkElement>("link[data-app-styles]");

function start() {
  if (appStyles) appStyles.media = "all";
  // The home boot screen is the intro's first frame. If its wordmark is already showing, the intro
  // keeps it on screen instead of fading it in a second time.
  const bootMark = document.querySelector<HTMLElement>(".boot-loader.is-home .boot-loader-mark");
  if (bootMark && Number.parseFloat(getComputedStyle(bootMark).opacity) > 0.05) document.documentElement.dataset.bootShown = "true";
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

// The boot screen stays up until these are here. Each page's HTML preloads them, so they arrive with this script. If one
// fails, the app still starts: in Chinese, or asking for the page again.
const needed: Promise<unknown>[] = [];
if (savedLanguage === "en") needed.push(loadEnglish());
if (stripLanguagePrefix(pathname) === "/") needed.push(loadHomePage());
if (appStyles && !appStyles.sheet) {
  needed.push(new Promise<void>((resolve) => {
    appStyles.addEventListener("load", () => resolve(), { once: true });
    appStyles.addEventListener("error", () => resolve(), { once: true });
  }));
}
if (needed.length) void Promise.allSettled(needed).then(start);
else start();
