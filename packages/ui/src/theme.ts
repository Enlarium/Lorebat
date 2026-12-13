// Light and dark mode. With no choice saved, the page follows the system setting (style.css);
// the toggle saves a choice and sets data-theme on <html>, which style.css reads.
import { h } from "./dom.js";
import { moonIcon, sunIcon } from "./icons.js";

type Theme = "light" | "dark";
const THEME_KEY = "lorebat.theme";
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

function saved(): Theme | null {
	const value = localStorage.getItem(THEME_KEY);
	return value === "light" || value === "dark" ? value : null;
}

/** The theme in use now: the saved choice, or the system's. */
export function currentTheme(): Theme {
	return saved() ?? (systemDark.matches ? "dark" : "light");
}

const toggles = new Set<HTMLButtonElement>();

function show(button: HTMLButtonElement): void {
	const theme = currentTheme();
	const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
	button.replaceChildren(theme === "dark" ? moonIcon() : sunIcon());
	button.title = label;
	button.setAttribute("aria-label", label);
}

function refresh(): void {
	for (const button of [...toggles]) {
		if (button.isConnected) show(button);
		else toggles.delete(button);
	}
}

function apply(theme: Theme | null): void {
	if (theme) document.documentElement.dataset.theme = theme;
	else delete document.documentElement.dataset.theme;
	refresh();
}

export function setTheme(theme: Theme): void {
	localStorage.setItem(THEME_KEY, theme);
	apply(theme);
}

/** Applies the saved theme, and keeps toggles in step with the system while none is saved. */
export function initTheme(): void {
	apply(saved());
	systemDark.addEventListener("change", refresh);
}

/** A button that switches between light and dark: a sun in light mode, a moon in dark mode. */
export function themeToggle(extraClass?: string): HTMLButtonElement {
	const button = h("button", {
		type: "button",
		class: extraClass ? `theme-toggle ${extraClass}` : "theme-toggle",
		onclick: () => setTheme(currentTheme() === "dark" ? "light" : "dark"),
	});
	toggles.add(button);
	show(button);
	return button;
}
