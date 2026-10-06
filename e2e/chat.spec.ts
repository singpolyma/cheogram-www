import {
	test,
	expect,
	login,
	startChat,
	acceptChat,
	send,
	messages,
} from "./fixtures";

test("logs in and shows the chat list", async ({ page, users, baseURL }) => {
	let sasl2 = false;
	let fastToken = false;
	let bind2 = false;
	let inlineSm = false;
	page.on("websocket", (socket) => {
		socket.on("framesent", ({ payload }) => {
			const xml = payload.toString();
			if (xml.startsWith("<authenticate") && xml.includes("urn:xmpp:sasl:2"))
				sasl2 = true;
		});
		socket.on("framereceived", ({ payload }) => {
			const xml = payload.toString();
			if (xml.startsWith("<success") && xml.includes("<token"))
				fastToken = true;
			if (xml.startsWith("<success") && xml.includes("<bound")) bind2 = true;
			if (
				xml.startsWith("<success") &&
				xml.includes("<enabled") &&
				xml.includes("urn:xmpp:sm:3")
			)
				inlineSm = true;
		});
	});
	await login(page, users[0]);
	expect(sasl2).toBe(true);
	expect(fastToken).toBe(true);
	expect(bind2).toBe(true);
	expect(inlineSm).toBe(true);
	await expect(page).toHaveURL(
		new URL(`/accounts/${users[0].jid}`, baseURL).href,
	);
});

test("rejects an invalid password and accepts a retry", async ({
	page,
	users,
}) => {
	await page.goto("/login");
	await page.getByPlaceholder("Jabber ID").fill(users[0].jid);
	await page.getByRole("button", { name: "Next", exact: true }).click();
	await page.getByPlaceholder("Enter your password").fill("wrong-password");
	await page.getByRole("button", { name: "Login", exact: true }).click();
	await expect(page.getByRole("alert")).toHaveText(
		"Login failed. Please try again.",
	);
	await page.getByPlaceholder("Enter your password").fill(users[0].password);
	await page.getByRole("button", { name: "Login", exact: true }).click();
	await expect(
		page.getByRole("navigation", { name: "Chat List", exact: true }),
	).toBeVisible();
});

test("exchanges direct messages and updates chat previews", async ({
	page,
	peer,
	users,
}) => {
	await login(page, users[0]);
	await login(peer, users[1]);
	await startChat(page, users[1].jid);
	await send(page, "Hello from Alice");
	await acceptChat(peer, users[0].jid);
	await expect(messages(peer)).toContainText("Hello from Alice");
	await send(peer, "Hello from Bob");
	await expect(messages(page)).toContainText("Hello from Bob");
	for (const participant of [page, peer]) {
		await expect(
			participant.getByRole("navigation", { name: "Chat List", exact: true }),
		).toContainText("Hello from Bob");
	}
});

test("keeps history and reconnects after reload", async ({
	page,
	peer,
	users,
}) => {
	let fastAuthentication = false;
	page.on("websocket", (socket) => {
		socket.on("framesent", ({ payload }) => {
			const xml = payload.toString();
			if (
				xml.startsWith("<authenticate") &&
				xml.includes('mechanism="HT-SHA-256-NONE"')
			)
				fastAuthentication = true;
		});
	});
	await login(page, users[0]);
	await login(peer, users[1]);
	await startChat(page, users[1].jid);
	await acceptChat(peer, users[0].jid);
	await send(peer, "Before reload");
	await expect(messages(page)).toContainText("Before reload");
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
	});
	await expect
		.poll(() =>
			page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
		)
		.toBe(true);
	await page.reload();
	await expect.poll(() => fastAuthentication).toBe(true);
	await expect(page.getByLabel("Please enter your password again")).toHaveCount(
		0,
	);
	await expect(messages(page)).toContainText("Before reload");
	await expect(
		page.getByRole("navigation", { name: "Chat List", exact: true }),
	).toContainText(users[1].jid.split("@")[0]);
	await send(peer, "After reload");
	await expect(messages(page)).toContainText("After reload");
});
