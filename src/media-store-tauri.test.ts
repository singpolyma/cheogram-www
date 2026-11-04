import { beforeEach, expect, it, vi } from "vitest";
import { Hash } from "borogove";
import { MediaStoreTauri } from "./media-store-tauri";

const native = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({
	...native,
	Resource: class {
		constructor(readonly rid: number) {}
		close() {
			return native.invoke("plugin:resources|close", { rid: this.rid });
		}
	},
}));

const data = new TextEncoder().encode("media bytes");
const sha1 = "daa728737f5b69b8f46dd7df156ee770e738759c";
const sha256 =
	"b6acae78c76442a73a94762eb91711a59c642ac3cfdaad636a061bdb7fad6975";
const url = "/.well-known/ni/sha-256/native-result";
const stream = (chunks: Uint8Array[] = [data]) =>
	new ReadableStream<Uint8Array>({
		start(controller) {
			for (const chunk of chunks) controller.enqueue(chunk);
			controller.close();
		},
	});

beforeEach(() => {
	vi.resetAllMocks();
	native.invoke.mockImplementation(async (command) => {
		if (command === "begin_media") return 42;
		if (command === "finish_media") return url;
		if (command === "has_media") return null;
	});
});

it("sends chunk views in order and returns the native URL", async () => {
	const store = new MediaStoreTauri();
	const padded = new Uint8Array(data.length + 4);
	padded.set(data, 2);
	const chunks = [padded.subarray(2, 5), padded.subarray(5, data.length + 2)];
	const source = stream(chunks);
	expect(await store.storeMedia("image/png", source)).toBe(url);
	expect(native.invoke.mock.calls).toEqual([
		["begin_media", { mime: "image/png" }],
		["write_media", chunks[0], { headers: { "X-Media-Id": "42" } }],
		["write_media", chunks[1], { headers: { "X-Media-Id": "42" } }],
		["finish_media", { rid: 42 }],
	]);
	expect(source.locked).toBe(false);
});

it("closes the native resource after a write fails", async () => {
	const store = new MediaStoreTauri();
	const error = new Error("disk full");
	const source = stream();
	native.invoke.mockResolvedValueOnce(42).mockRejectedValueOnce(error);
	await expect(store.storeMedia("image/png", source)).rejects.toBe(error);
	expect(source.locked).toBe(false);
	expect(native.invoke).toHaveBeenLastCalledWith("plugin:resources|close", {
		rid: 42,
	});
});

it("does not close an already consumed resource when finishing fails", async () => {
	const store = new MediaStoreTauri();
	const error = new Error("publication failed");
	native.invoke.mockImplementation(async (command) => {
		if (command === "begin_media") return 42;
		if (command === "finish_media") throw error;
		if (command === "plugin:resources|close")
			throw new Error("bad resource ID");
	});
	await expect(store.storeMedia("image/png", stream())).rejects.toBe(error);
	expect(native.invoke).toHaveBeenLastCalledWith("finish_media", { rid: 42 });
});

it("closes the native resource when the source fails", async () => {
	const store = new MediaStoreTauri();
	const error = new Error("download failed");
	const source = new ReadableStream<Uint8Array>({
		start(controller) {
			controller.error(error);
		},
	});
	await expect(store.storeMedia("image/png", source)).rejects.toBe(error);
	expect(native.invoke.mock.calls).toEqual([
		["begin_media", { mime: "image/png" }],
		["plugin:resources|close", { rid: 42 }],
	]);
});

it.each(["sha-1", "sha-256"])(
	"delegates %s lookup and removal to Rust",
	async (algorithm) => {
		const store = new MediaStoreTauri();
		const hex = algorithm === "sha-1" ? sha1 : sha256;
		const hash = Hash.fromHex(algorithm, hex)!;
		native.invoke.mockResolvedValueOnce(null).mockResolvedValueOnce(url);
		expect(await store.hasMedia(hash)).toBeNull();
		expect(await store.hasMedia(hash)).toBe(url);
		expect(native.invoke).toHaveBeenLastCalledWith("has_media", {
			algorithm,
			hex,
		});
		const bytes = Uint8Array.from(hex.match(/../g)!, (byte) =>
			parseInt(byte, 16),
		).buffer;
		expect(await store.removeMedia(algorithm, bytes)).toBe(true);
		expect(native.invoke).toHaveBeenLastCalledWith("remove_media", {
			algorithm,
			hex,
		});
	},
);
