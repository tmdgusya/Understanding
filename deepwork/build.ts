// Builds the Deepwork extension: writes deepwork-plugin.json from the map's definition, bundles the view into one HTML
// file (the view's frame can't load anything else), then checks and packs it with deepwork-dev into dist/understanding.zip.
// Run from the repository's root: npm run build:deepwork. With --check (npm run check) it writes nothing that is
// committed and fails when deepwork-plugin.json, the zip's files or the digest are not what the sources make now.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";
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

/** A zip's files by name, from its central directory: stored or deflated, as deepwork-dev packs them. */
function unzip(path: string): Map<string, Buffer> {
	const zip = readFileSync(path);
	const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
	const files = new Map<string, Buffer>();
	for (let i = 0, at = zip.readUInt32LE(end + 16); i < zip.readUInt16LE(end + 10); i++) {
		const nameLength = zip.readUInt16LE(at + 28);
		const name = zip.toString("utf8", at + 46, at + 46 + nameLength);
		const local = zip.readUInt32LE(at + 42);
		const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
		const raw = zip.subarray(start, start + zip.readUInt32LE(at + 20));
		if (!name.endsWith("/")) files.set(name, zip.readUInt16LE(at + 10) === 8 ? inflateRawSync(raw) : raw);
		at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
	}
	return files;
}

async function main(check: boolean) {
	const manifestFile = join(HERE, "deepwork-plugin.json");
	const made = `${JSON.stringify(manifest(), null, "\t")}\n`;
	const stale: string[] = [];
	if (!check) writeFileSync(manifestFile, made);
	else if (readFileSync(manifestFile, "utf8") !== made) stale.push("deepwork/deepwork-plugin.json");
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
	if (check) {
		if (!same) stale.push(DIGEST);
		const fresh = unzip(resolve(ROOT, result.zip));
		const kept = existsSync(join(ROOT, ZIP)) ? unzip(join(ROOT, ZIP)) : new Map<string, Buffer>();
		for (const name of new Set([...fresh.keys(), ...kept.keys()])) {
			const [a, b] = [fresh.get(name), kept.get(name)];
			if (!a || !b || !a.equals(b)) stale.push(`${ZIP}: ${name}`);
		}
		rmSync(join(ROOT, packed), { recursive: true, force: true });
		if (stale.length === 0) return console.log(`${ZIP}: ${result.digest}, what the sources make`);
		console.error(`Not what the sources make; run npm run build:deepwork:\n  ${stale.join("\n  ")}`);
		process.exitCode = 1;
		return;
	}
	if (!same || !existsSync(join(ROOT, ZIP))) {
		mkdirSync(join(ROOT, dirname(ZIP)), { recursive: true });
		copyFileSync(result.zip, join(ROOT, ZIP));
		writeFileSync(digestFile, `${result.digest}\n`);
	}
	rmSync(join(ROOT, packed), { recursive: true, force: true });
	console.log(`${ZIP}: ${result.digest}${same ? ", unchanged" : ""} (view ${size} bytes)`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.includes("--check"));
