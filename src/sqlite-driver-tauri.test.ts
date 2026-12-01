// @vitest-environment jsdom
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, it } from "vitest";
import { SqliteDriverTauri } from "./sqlite-driver-tauri";

const sharingViolation = new Error(
	"The process cannot access the file because it is being used by another process. (os error 32)",
);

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

it("retries a query when the database file is held by another process", async () => {
	let selects = 0;
	mockIPC((command) => {
		switch (command) {
			case "plugin:path|resolve_directory":
				return "/app/data";
			case "plugin:path|join":
				return "/app/data/test.db";
			case "plugin:sql|load":
				return "sqlite:/app/data/test.db";
			case "plugin:sql|select":
				if (selects++ === 0) throw sharingViolation;
				return [{ ok: 1 }];
			default:
				throw new Error(`Unexpected IPC command: ${command}`);
		}
	});
	const driver = new SqliteDriverTauri("test.db", async () => {});

	expect(await driver.exec("SELECT 1")).toEqual([{ ok: 1 }]);
	expect(selects).toBe(2);
});

it("retries loading when the database file is held by another process", async () => {
	let loads = 0;
	mockIPC((command) => {
		switch (command) {
			case "plugin:path|resolve_directory":
				return "/app/data";
			case "plugin:path|join":
				return "/app/data/test.db";
			case "plugin:sql|load":
				if (loads++ === 0) throw sharingViolation;
				return "sqlite:/app/data/test.db";
			case "plugin:sql|select":
				return [];
			default:
				throw new Error(`Unexpected IPC command: ${command}`);
		}
	});
	const driver = new SqliteDriverTauri("test.db", async () => {});

	expect(await driver.exec("SELECT 1")).toEqual([]);
	expect(loads).toBe(2);
});

it("does not retry other os error 32 failures", async () => {
	let selects = 0;
	mockIPC((command) => {
		switch (command) {
			case "plugin:path|resolve_directory":
				return "/app/data";
			case "plugin:path|join":
				return "/app/data/test.db";
			case "plugin:sql|load":
				return "sqlite:/app/data/test.db";
			case "plugin:sql|select":
				selects++;
				throw new Error("Broken pipe (os error 32)");
			default:
				throw new Error(`Unexpected IPC command: ${command}`);
		}
	});
	const driver = new SqliteDriverTauri("test.db", async () => {});

	await expect(driver.exec("SELECT 1")).rejects.toThrow("Broken pipe");
	expect(selects).toBe(1);
});

it("gives up after a bounded number of retries", async () => {
	let selects = 0;
	mockIPC((command) => {
		switch (command) {
			case "plugin:path|resolve_directory":
				return "/app/data";
			case "plugin:path|join":
				return "/app/data/test.db";
			case "plugin:sql|load":
				return "sqlite:/app/data/test.db";
			case "plugin:sql|select":
				selects++;
				throw sharingViolation;
			default:
				throw new Error(`Unexpected IPC command: ${command}`);
		}
	});
	const driver = new SqliteDriverTauri("test.db", async () => {});

	await expect(driver.exec("SELECT 1")).rejects.toBe(sharingViolation);
	expect(selects).toBe(11);
});
