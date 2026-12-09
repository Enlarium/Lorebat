// What every command handler shares: docs/design/engine-boundary.md#commands.
//
// A command reads its arguments, checks them, and either changes the project through a
// transaction, asks for a confirmation, or refuses. It never touches the store directly.
import type { Commands, Prompt, PromptKind, Uuid } from "@lorebat/protocol";
import type { Store, Transaction } from "./model/store.js";

export type Outcome =
	| { kind: "done"; created?: Uuid[] }
	| { kind: "confirm"; prompt: Prompt }
	| { kind: "reject"; reason: string; explanation: string; subjects: Uuid[] };

export interface CommandContext {
	store: Store;
	tx: Transaction;
	/** Whether the user has confirmed a prompt of this kind for this command. */
	confirmed(kind: PromptKind): boolean;
	newUuid(): Uuid;
}

export type Handler<N extends keyof Commands> = (ctx: CommandContext, args: Commands[N]) => Outcome;

export class ArgsError extends Error {
	override name = "ArgsError";
}

export const done: Outcome = { kind: "done" };

export function reject(reason: string, explanation: string, subjects: Uuid[] = []): Outcome {
	return { kind: "reject", reason, explanation, subjects };
}

export function confirm(kind: PromptKind, subjects: Uuid[], message: string): Outcome {
	return { kind: "confirm", prompt: { kind, subjects, message } };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function uuidArg(v: unknown, name: string): Uuid {
	if (typeof v !== "string" || !UUID.test(v)) throw new ArgsError(`${name} must be a lowercase uuid`);
	return v;
}

export function stringArg(v: unknown, name: string): string {
	if (typeof v !== "string") throw new ArgsError(`${name} must be a string`);
	return v;
}
