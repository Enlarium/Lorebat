// The app's icons, drawn from the SVG files in assets/icons. Each is inlined into the page, so it
// takes the surrounding text colour (fill or stroke "currentColor").
import add from "../../../assets/icons/add.svg?raw";
import close from "../../../assets/icons/close.svg?raw";
import externalLink from "../../../assets/icons/external-link.svg?raw";
import logo from "../../../assets/icons/logo.svg?raw";
import moveDown from "../../../assets/icons/move-down.svg?raw";
import moveUp from "../../../assets/icons/move-up.svg?raw";
import next from "../../../assets/icons/next.svg?raw";
import out from "../../../assets/icons/out.svg?raw";
import pause from "../../../assets/icons/pause.svg?raw";
import pin from "../../../assets/icons/pin.svg?raw";
import play from "../../../assets/icons/play.svg?raw";
import previous from "../../../assets/icons/previous.svg?raw";
import stepBack from "../../../assets/icons/step-back.svg?raw";
import stepForward from "../../../assets/icons/step-forward.svg?raw";
import unsaved from "../../../assets/icons/unsaved.svg?raw";
import warning from "../../../assets/icons/warning.svg?raw";
import zoomIn from "../../../assets/icons/zoom-in.svg?raw";
import zoomOut from "../../../assets/icons/zoom-out.svg?raw";

/** A new element for an icon file, `size` square. It is decorative: name its button or link. */
function icon(markup: string, size: string): SVGSVGElement {
	const holder = document.createElement("template");
	holder.innerHTML = markup.trim();
	const el = holder.content.firstElementChild as SVGSVGElement;
	el.setAttribute("width", size);
	el.setAttribute("height", size);
	el.setAttribute("class", "icon-svg");
	el.setAttribute("aria-hidden", "true");
	return el;
}

/** The app icon: a small bat over an open book. */
export const logoIcon = () => icon(logo, "22");
/** Marks a pinned value, and the button that pins one. Sized to the text. */
export const pinIcon = () => icon(pin, "1em");
/** Plays the clock. */
export const playIcon = () => icon(play, "1em");
/** Pauses the clock. */
export const pauseIcon = () => icon(pause, "1em");
/** Steps the clock back. */
export const stepBackIcon = () => icon(stepBack, "1em");
/** Steps the clock forward. */
export const stepForwardIcon = () => icon(stepForward, "1em");
/** Back in history, or to the previous year. */
export const previousIcon = () => icon(previous, "1em");
/** Forward in history, or to the next year. */
export const nextIcon = () => icon(next, "1em");
/** Closes a panel, or removes a row. */
export const closeIcon = () => icon(close, "1em");
/** Moves a row up. */
export const moveUpIcon = () => icon(moveUp, "1em");
/** Moves a row down. */
export const moveDownIcon = () => icon(moveDown, "1em");
/** Goes out to the body this one orbits. */
export const outIcon = () => icon(out, "1em");
/** Zooms in. */
export const zoomInIcon = () => icon(zoomIn, "1em");
/** Zooms out. */
export const zoomOutIcon = () => icon(zoomOut, "1em");
/** Adds something. */
export const addIcon = () => icon(add, "1em");
/** Marks a link that leaves the app. */
export const externalLinkIcon = () => icon(externalLink, "1em");
/** Marks unsaved changes. */
export const unsavedIcon = () => icon(unsaved, "1em");
/** Marks a warning. style.css also uses the file. */
export const warningIcon = () => icon(warning, "1em");
