import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { test } from "node:test";
import { createServer } from "vite";

async function sourceFiles(root) {
	const entries = await readdir(root, {
		recursive: true,
		withFileTypes: true,
	});
	return entries
		.filter(
			(entry) =>
				entry.isFile() &&
				/\.tsx?$/.test(entry.name) &&
				!entry.name.endsWith(".d.ts") &&
				!/\.test\./.test(entry.name),
		)
		.map((entry) =>
			relative(root, join(entry.parentPath ?? entry.path, entry.name)),
		)
		.sort();
}

test("React Compiler", async (t) => {
	const server = await createServer({
		mode: "compiler-test",
		server: {
			middlewareMode: true,
			hmr: false,
			ws: false,
			watch: null,
			preTransformRequests: false,
		},
		optimizeDeps: { noDiscovery: true, include: [] },
	});

	try {
		await t.test(
			"runs React Compiler through the Vite configuration",
			async () => {
				const result = await server.transformRequest(
					"/scripts/compiler-fixture.tsx",
				);
				assert.ok(result);
				assert.match(result.code, /react-compiler-runtime/);
			},
		);

		for (const file of await sourceFiles("src")) {
			await t.test(`compiles src/${file}`, async () => {
				assert.ok(await server.transformRequest(`/src/${file}`));
			});
		}
	} finally {
		await server.close();
	}
});
