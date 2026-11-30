import { describe, expect, it, vi } from "vitest";

import { createTauriXmppClient } from "./tauri-xmpp";

describe("createTauriXmppClient", () => {
	it("uses the Tauri transport without the xmpp.js resolver", () => {
		const xmpp = createTauriXmppClient({ service: "example.org" });

		expect(xmpp.transports).toHaveLength(1);
		expect(xmpp.connect.toString()).not.toContain("fetchURIs");
	});

	it("supports the batched sendMany used by stream resumption", async () => {
		const xmpp = createTauriXmppClient({ service: "example.org" });
		const proto = (xmpp.transports[0] as { prototype: object }).prototype;
		const write = vi.fn(async () => {});
		const emits: unknown[] = [];
		const connection = Object.assign(Object.create(proto), {
			root: "<root>",
			write,
			emit: (event: string, element: unknown) => {
				if (event === "send") emits.push(element);
			},
		});
		const first: { id: number; toString: () => string; parent?: unknown } = {
			id: 1,
			toString: () => "<first/>",
		};
		const second: { id: number; toString: () => string; parent?: unknown } = {
			id: 2,
			toString: () => "<second/>",
		};

		await connection.sendMany([first, second]);

		expect(write).toHaveBeenCalledWith("<first/><second/>");
		expect(first.parent).toBe("<root>");
		expect(second.parent).toBe("<root>");
		expect(emits).toEqual([first, second]);
	});
});
