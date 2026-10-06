import {
	test,
	expect,
	login,
	createChannel,
	joinChannel,
	send,
	messages,
} from "./fixtures";

function attribute(frame: string, name: string) {
	return frame
		.split(">", 1)[0]
		.match(new RegExp(`\\b${name}=(["'])(.*?)\\1`))?.[2];
}

test("uses the preferred nick while a channel join is pending", async ({
	page,
	peer,
	users,
}) => {
	const room = createChannel();
	const body = "Sent before the join response";
	const nick = users[0].jid.split("@")[0];
	const held: string[] = [];
	const outgoing: string[] = [];
	let holding = false;
	let released = false;
	let selfPresenceHeld = false;
	let releaseJoin: () => void = () => {
		throw new Error("No join response captured");
	};

	await page.routeWebSocket("ws://127.0.0.1:5280/xmpp-websocket", (socket) => {
		const server = socket.connectToServer();
		socket.onMessage((frame) => {
			const stanza = frame.toString();
			if (
				!released &&
				stanza.startsWith("<presence") &&
				attribute(stanza, "to") === `${room}/${nick}`
			) {
				holding = true;
			}
			if (
				attribute(stanza, "to") === room &&
				attribute(stanza, "type") === "groupchat" &&
				stanza.includes(body)
			) {
				outgoing.push(stanza);
			}
			server.send(frame);
		});
		server.onMessage((frame) => {
			const stanza = frame.toString();
			const from = attribute(stanza, "from");

			if (
				holding &&
				stanza.startsWith("<presence") &&
				from?.startsWith(`${room}/`)
			) {
				held.push(stanza);
				if (/<status\b[^>]*\bcode=(["'])110\1/.test(stanza)) {
					selfPresenceHeld = true;
				}
			} else {
				socket.send(frame);
			}
		});
		releaseJoin = () => {
			released = true;
			holding = false;
			for (const frame of held.splice(0)) socket.send(frame);
		};
	});

	await login(peer, users[1]);
	await joinChannel(peer, room);
	await send(peer, "Room ready");
	await expect(
		messages(peer).getByRole("img", { name: "Received", exact: true }),
	).toBeVisible();

	await login(page, users[0]);
	await joinChannel(page, room);
	await expect.poll(() => selfPresenceHeld).toBe(true);
	await send(page, body);

	const bubble = messages(page)
		.locator(".cs-message")
		.filter({ hasText: body });
	await expect(bubble).toHaveCount(1);
	await expect(bubble.locator(".sender")).toHaveText(nick);
	await expect(
		messages(page).getByLabel(`Open profile for ${nick}`, { exact: true }),
	).toBeVisible();
	await expect(
		bubble.getByRole("img", { name: "Sending...", exact: true }),
	).toBeVisible();
	expect(outgoing).toHaveLength(0);
	await expect(messages(peer).getByText(body, { exact: true })).toHaveCount(0);

	releaseJoin();
	await expect.poll(() => outgoing.length).toBe(1);
	await expect(messages(peer).getByText(body, { exact: true })).toHaveCount(1);
	await expect(
		bubble.getByRole("img", { name: "Received", exact: true }),
	).toBeVisible();
	await expect(
		bubble.getByRole("img", { name: "Sending...", exact: true }),
	).toHaveCount(0);
	await expect(bubble.locator(".sender")).toHaveText(nick);
	await expect(bubble).toHaveCount(1);
	expect(outgoing).toHaveLength(1);
});
