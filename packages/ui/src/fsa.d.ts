// The parts of the File System Access API that TypeScript's DOM types don't include yet.
interface Window {
	showDirectoryPicker(options?: { mode?: "read" | "readwrite"; id?: string }): Promise<FileSystemDirectoryHandle>;
}
interface FileSystemHandle {
	queryPermission(options?: { mode?: "read" | "readwrite" }): Promise<PermissionState>;
	requestPermission(options?: { mode?: "read" | "readwrite" }): Promise<PermissionState>;
}
