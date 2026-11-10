import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "vite";

test("runs React Compiler through the Vite configuration", async () => {
	const server = await createServer({
		server: { middlewareMode: true, hmr: false, ws: false, watch: null },
		optimizeDeps: { noDiscovery: true, include: [] },
	});
	try {
		const result = await server.transformRequest(
			"/scripts/compiler-fixture.tsx",
		);
		assert.ok(result);
		assert.match(result.code, /react-compiler-runtime/);
	} finally {
		await server.close();
	}
});
