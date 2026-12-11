// An in-memory stand-in for the parts of the File System Access API the adapter uses.

let clock = 0;

export class FakeFile {
	readonly kind = "file";
	bytes = new Uint8Array();
	lastModified = ++clock;

	constructor(private readonly root: FakeDir) {}

	async getFile() {
		const bytes = this.bytes.slice();
		return {
			lastModified: this.lastModified,
			size: bytes.byteLength,
			arrayBuffer: async () => bytes.buffer,
			text: async () => new TextDecoder().decode(bytes),
		};
	}

	async createWritable() {
		let next = new Uint8Array();
		return {
			write: async (b: Uint8Array) => {
				if (this.root.failWrites) throw new DOMException("disk full", "QuotaExceededError");
				next = b.slice();
			},
			close: async () => {
				this.write(next);
				await this.root.afterWrite?.();
			},
		};
	}

	write(bytes: Uint8Array | string): void {
		this.bytes = typeof bytes === "string" ? new TextEncoder().encode(bytes) : new Uint8Array(bytes);
		this.lastModified = ++clock;
	}
}

export class FakeDir {
	readonly kind = "directory";
	readonly children = new Map<string, FakeDir | FakeFile>();
	/** Set on the root. */
	failWrites = false;
	afterWrite: (() => Promise<void>) | undefined;

	constructor(private readonly top?: FakeDir) {}

	async *entries() {
		yield* [...this.children];
	}

	async getFileHandle(name: string, options?: { create?: boolean }): Promise<FakeFile> {
		return this.child(name, FakeFile, options?.create, () => new FakeFile(this.top ?? this));
	}

	async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FakeDir> {
		return this.child(name, FakeDir, options?.create, () => new FakeDir(this.top ?? this));
	}

	async removeEntry(name: string): Promise<void> {
		if (!this.children.delete(name)) throw new DOMException(name, "NotFoundError");
	}

	private child<T extends FakeDir | FakeFile>(name: string, type: new (...a: never[]) => T, create: boolean | undefined, make: () => T): T {
		let found = this.children.get(name);
		if (!found) {
			if (!create) throw new DOMException(name, "NotFoundError");
			this.children.set(name, (found = make()));
		}
		if (!(found instanceof type)) throw new DOMException(name, "TypeMismatchError");
		return found;
	}

	get handle(): FileSystemDirectoryHandle {
		return this as unknown as FileSystemDirectoryHandle;
	}
}
