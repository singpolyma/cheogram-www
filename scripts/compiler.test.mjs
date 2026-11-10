import assert from "node:assert/strict";
import { glob } from "node:fs/promises";
import { test } from "node:test";
import { createServer } from "vite";

const compilerSkips = new Set([
	"components/Account.tsx",
	"components/Accounts.tsx",
	"components/Chat.tsx",
	"components/Chats.tsx",
	"components/Login.tsx",
	"components/MessageDebugger.tsx",
	"components/MessageMenuInChat.tsx",
	"components/Quill.tsx",
	"components/Register.tsx",
]);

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

		for await (const file of glob("**/*.{ts,tsx}", {
			cwd: "src",
			exclude: ["**/*.test.*", "**/*.d.ts"],
		})) {
			await t.test(
				`compiles src/${file}`,
				{ skip: compilerSkips.has(file) && "Known React Compiler diagnostics" },
				async () => {
					assert.ok(await server.transformRequest(`/src/${file}`));
				},
			);
		}
	} finally {
		await server.close();
	}
});
