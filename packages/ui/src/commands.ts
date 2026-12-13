// Running a command with the engine's confirmation pattern
// (docs/app/commands.md#confirmation): ask, then resend with the token.
//
// A change to the bodies or the home world that moves mean calendars is refused with needsMode
// (docs/format/calendars/editing.md): the user chooses keep labels or keep moments,
// and the command is sent again with that mode.
import type { EngineClient } from "@lorebat/client";
import type { CalendarEditMode, CommandResult, Commands } from "@lorebat/protocol";
import { reportError } from "./errors.js";
import { choose } from "./ui/form.js";

/** Never throws: a failed command is reported and comes back as rejected. */
export async function run<N extends keyof Commands>(client: EngineClient, name: N, args: Commands[N]): Promise<CommandResult> {
	try {
		return await confirmAndRun(client, name, args);
	} catch (e) {
		reportError("The change wasn't made", e);
		return { status: "rejected", reason: "internal", explanation: e instanceof Error ? e.message : String(e), subjects: [] };
	}
}

async function confirmAndRun<N extends keyof Commands>(client: EngineClient, name: N, args: Commands[N]): Promise<CommandResult> {
	let sent = args;
	let result = await client.command(name, sent);
	for (;;) {
		if (result.status === "needsConfirmation") {
			if (!window.confirm(result.prompt.message)) return result;
			sent = { ...sent, token: result.token };
		} else if (result.status === "rejected" && result.reason === "needsMode" && !("mode" in sent)) {
			const mode = await chooseMode(result.explanation);
			if (!mode) return result;
			sent = { ...sent, mode };
		} else break;
		result = await client.command(name, sent);
	}
	if (result.status === "rejected" && result.reason !== "nothingToDo") window.alert(result.explanation);
	return result;
}

function chooseMode(message: string): Promise<CalendarEditMode | null> {
	return choose("Calendars move", message, [
		["keepLabels", "Keep labels", "Every date keeps its year, month and day; events may move on the timeline."],
		["keepMoments", "Keep moments", "Events stay where they are on the timeline; some show new dates."],
	] as const);
}
