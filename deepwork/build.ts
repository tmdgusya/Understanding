// Builds the Deepwork extension: writes deepwork-plugin.json from the map's definition, bundles the view into one HTML
// file (the view's frame can't load anything else), then checks and packs it with deepwork-dev into dist/understanding.zip.
// Run from the repository's root: npm run build:deepwork.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { manifest, VIEW_ENTRY } from "./src/manifest.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
/** Deepwork's limit for all of a package's ui/ files together. */
export const VIEW_BYTES_MAX = 4 * 1024 * 1024;
export const ZIP = join("deepwork", "dist", "understanding.zip");
/** The content digest of the zip, as Deepwork computes it on install. */
export const DIGEST = join("deepwork", "dist", "understanding.digest");

/** The view as one HTML file: the engine, its styles and the handwriting font inline. */
export async function viewHtml(): Promise<string> {
	const bundled = await build({
		entryPoints: [join(HERE, "src", "view.ts")],
		bundle: true,
		write: false,
		format: "iife",
		target: "es2022",
		minify: true,
		charset: "utf8",
		legalComments: "none",
		logLevel: "silent",
	});
	const script = bundled.outputFiles[0]!.text;
	if (/<\/script/i.test(script)) throw new Error("the view's script would close its <script> early");
	return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Understanding</title><style>html,body{margin:0}</style></head>
<body><script>${script}</script></body>
</html>
`;
}

async function main() {
	writeFileSync(join(HERE, "deepwork-plugin.json"), `${JSON.stringify(manifest(), null, "\t")}\n`);
	const html = await viewHtml();
	const size = Buffer.byteLength(html);
	if (size > VIEW_BYTES_MAX) throw new Error(`${VIEW_ENTRY} is ${size} bytes, over Deepwork's ${VIEW_BYTES_MAX}`);
	mkdirSync(join(HERE, "ui"), { recursive: true });
	writeFileSync(join(HERE, VIEW_ENTRY), html);
	mkdirSync(join(HERE, "docs"), { recursive: true });
	copyFileSync(join(ROOT, "LICENSE"), join(HERE, "LICENSE"));
	copyFileSync(join(ROOT, "fonts", "OFL-Gaegu.txt"), join(HERE, "docs", "OFL-Gaegu.txt"));

	const cli = (...args: string[]) =>
		execFileSync(process.execPath, [join(ROOT, "node_modules", "@deepwork", "cli", "deepwork-dev.mjs"), ...args], {
			cwd: ROOT,
			stdio: ["ignore", "pipe", "inherit"],
		})
			.toString()
			.trim();
	const packed = join("deepwork", ".pack");
	rmSync(join(ROOT, packed), { recursive: true, force: true });
	cli("validate", "deepwork");
	const result = JSON.parse(cli("pack", "deepwork", "--out", packed, "--json")) as { zip: string; digest: string };
	// A zip's bytes change with the time it was made; Deepwork compares the content's digest. A new zip only for new content.
	const digestFile = join(ROOT, DIGEST);
	const same = existsSync(digestFile) && readFileSync(digestFile, "utf8").trim() === result.digest;
	if (!same || !existsSync(join(ROOT, ZIP))) {
		mkdirSync(join(ROOT, dirname(ZIP)), { recursive: true });
		copyFileSync(result.zip, join(ROOT, ZIP));
		writeFileSync(digestFile, `${result.digest}\n`);
	}
	rmSync(join(ROOT, packed), { recursive: true, force: true });
	console.log(`${ZIP}: ${result.digest}${same ? ", unchanged" : ""} (view ${size} bytes)`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
