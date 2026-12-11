// Sends the editor's text to the engine, one commit at a time. A commit that fails leaves the
// text uncommitted, to be sent again by the next one; it never stops later commits.
export interface Committer {
	/** Sends the text if it changed. True if the engine has the text as it was when called. */
	commit(): Promise<boolean>;
	/** Whether the engine lacks some of the text. */
	pending(): boolean;
}

export function createCommitter(initial: string, read: () => string, send: (body: string) => Promise<void>, onResult: (error?: unknown) => void): Committer {
	let committed = initial;
	let chain: Promise<unknown> = Promise.resolve();

	return {
		pending: () => read() !== committed,
		commit() {
			const body = read();
			const next = chain.then(async () => {
				if (body === committed) return true;
				try {
					await send(body);
				} catch (e) {
					onResult(e);
					return false;
				}
				committed = body;
				onResult();
				return true;
			});
			chain = next.catch(() => {});
			return next;
		},
	};
}
