// Running a command with the engine's confirmation pattern
// (docs/design/engine-boundary.md#confirmation): ask, then resend with the token.
import type { EngineClient } from "@lorebat/client";
import type { CommandResult, Commands } from "@lorebat/protocol";

export async function run<N extends keyof Commands>(client: EngineClient, name: N, args: Commands[N]): Promise<CommandResult> {
	let result = await client.command(name, args);
	while (result.status === "needsConfirmation") {
		if (!window.confirm(result.prompt.message)) return result;
		result = await client.command(name, { ...args, token: result.token });
	}
	if (result.status === "rejected" && result.reason !== "nothingToDo") window.alert(result.explanation);
	return result;
}
