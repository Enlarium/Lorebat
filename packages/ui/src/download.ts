// Saves a browser-kept project to the user's downloads as a zip.
import { exportZip } from "@lorebat/storage-fsa";

export async function downloadProject(dir: FileSystemDirectoryHandle, name: string): Promise<void> {
	// Characters some systems refuse in file names; leading dots would hide the folder.
	const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/^[. ]+|[. ]+$/g, "") || "project";
	const zip = await exportZip(dir, safe);
	const url = URL.createObjectURL(new Blob([zip as Uint8Array<ArrayBuffer>], { type: "application/zip" }));
	const link = document.createElement("a");
	link.href = url;
	link.download = `${safe}.zip`;
	link.click();
	// The browser reads the blob after the click returns.
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
