// @vitest-environment jsdom
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, it } from "vitest";
import { SqliteDriverTauri } from "./sqlite-driver-tauri";

afterEach(clearMocks);

it("converts BLOB byte arrays into ArrayBuffers", async () => {
	const data = [0, 128, 255];
	mockIPC((command) => {
		switch (command) {
			case "plugin:path|resolve_directory":
				return "/app/data";
			case "plugin:path|join":
				return "/app/data/test.db";
			case "plugin:sql|load":
				return "sqlite:/app/data/test.db";
			case "plugin:sql|select":
				return [{ data, empty: [], name: "test", count: 3, absent: null }];
			default:
				throw new Error(`Unexpected IPC command: ${command}`);
		}
	});
	const driver = new SqliteDriverTauri("test.db", async () => {});
	const [row] = await driver.exec("SELECT * FROM kv");

	expect(row).toEqual({
		data: new Uint8Array(data).buffer,
		empty: new ArrayBuffer(0),
		name: "test",
		count: 3,
		absent: null,
	});
});
