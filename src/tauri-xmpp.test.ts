import { describe, expect, it } from "vitest";

import { createTauriXmppClient } from "./tauri-xmpp";

describe("createTauriXmppClient", () => {
	it("uses the Tauri transport without the xmpp.js resolver", () => {
		const xmpp = createTauriXmppClient({ service: "example.org" });

		expect(xmpp.transports).toHaveLength(1);
		expect(xmpp.connect.toString()).not.toContain("fetchURIs");
	});
});
