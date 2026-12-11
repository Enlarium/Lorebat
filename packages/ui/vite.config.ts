import { execSync } from "node:child_process";
import { defineConfig } from "vite";

/** The commit being built, shown in bug reports. Cloudflare Workers Builds sets the variable. */
function buildId(): string {
	const sha = process.env["WORKERS_CI_COMMIT_SHA"];
	if (sha) return sha.slice(0, 7);
	try {
		return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
	} catch {
		return "dev";
	}
}

export default defineConfig({
	define: { __BUILD__: JSON.stringify(buildId()) },
	worker: { format: "es" },
	build: { target: "es2023" },
});
