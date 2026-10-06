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

test("restarts room sync after an interrupted sync and failed live resume", async ({
	page,
	peer,
	users,
}, testInfo) => {
	const room = createChannel();
	const nick = users[0].jid.split("@")[0];
	const syncQueries: string[] = [];
	const events: string[] = [];
	let initialSyncId: string | undefined;
	let syncReplyHeld = false;
	let roomJoins = 0;
	let resumeFailed = false;
	let rejoinedAfterFailure = false;
	let interrupted = false;
	let disconnect: () => Promise<void> = async () => {
		throw new Error("Socket not connected");
	};
	let rejectResume: (() => void) | undefined;

	await page.routeWebSocket("ws://127.0.0.1:5280/xmpp-websocket", (socket) => {
		const server = socket.connectToServer();
		disconnect = () =>
			socket.close({ code: 1012, reason: "Interrupt room sync" });
		socket.onMessage((frame) => {
			const stanza = frame.toString();
			if (
				stanza.startsWith("<iq") &&
				attribute(stanza, "to") === room &&
				stanza.includes("urn:xmpp:mam:2") &&
				(/\bvar=(["'])start\1/.test(stanza) || /<after[\s>]/.test(stanza))
			) {
				const id = attribute(stanza, "id")!;
				syncQueries.push(id);
				initialSyncId ??= id;
				events.push("Room sync requested");
			}
			if (interrupted && /<resume\b/.test(stanza)) {
				events.push("Live resume attempted");

				rejectResume = () =>
					server.send(
						stanza.replace(
							/\bprevid=(["']).*?\1/,
							'previd="missing-e2e-session"',
						),
					);
				return;
			}
			server.send(frame);
		});
		server.onMessage((frame) => {
			const stanza = frame.toString();
			if (
				!interrupted &&
				stanza.startsWith("<iq") &&
				attribute(stanza, "id") === initialSyncId &&
				stanza.includes("<fin")
			) {
				syncReplyHeld = true;
				events.push("Initial room sync completion withheld");
				return;
			}
			if (stanza.includes("<failed") && stanza.includes("urn:xmpp:sm:3")) {
				resumeFailed = true;
				events.push("Server rejected resume");
			}
			if (
				stanza.startsWith("<presence") &&
				attribute(stanza, "type") !== "unavailable" &&
				attribute(stanza, "from") === `${room}/${nick}` &&
				/<status\b[^>]*\bcode=(["'])110\1/.test(stanza)
			) {
				roomJoins++;
				if (resumeFailed) rejoinedAfterFailure = true;
				events.push("Room self-presence received");
			}
			socket.send(frame);
		});
	});

	try {
		await login(peer, users[1]);
		await joinChannel(peer, room);
		await send(peer, "Before disconnect");
		await expect(
			messages(peer).getByRole("img", { name: "Received", exact: true }),
		).toBeVisible();
		await login(page, users[0]);
		await joinChannel(page, room);
		await expect.poll(() => syncReplyHeld).toBe(true);
		await expect.poll(() => roomJoins).toBeGreaterThan(0);
		expect(syncQueries).toHaveLength(1);

		interrupted = true;
		await disconnect();
		await expect.poll(() => rejectResume !== undefined).toBe(true);
		await send(peer, "Archived during disconnect");
		await expect(
			messages(peer).getByRole("img", { name: "Received", exact: true }),
		).toHaveCount(2);
		rejectResume!();
		await expect.poll(() => resumeFailed).toBe(true);
		await expect.poll(() => rejoinedAfterFailure).toBe(true);
		await expect
			.poll(() => syncQueries.length, {
				message:
					"Rejoining after failed live resume must start a fresh room sync",
			})
			.toBeGreaterThan(1);
		const chatList = page.getByRole("navigation", {
			name: "Chat List",
			exact: true,
		});
		const roomName = await page
			.getByRole("heading", { level: 1 })
			.last()
			.innerText();
		await page
			.getByRole("navigation", { name: "Account navigation", exact: true })
			.getByRole("link", { name: `Account: ${users[0].jid}`, exact: true })
			.click();
		await expect
			.poll(() => decodeURIComponent(new URL(page.url()).pathname))
			.toBe(`/accounts/${users[0].jid}`);
		await expect(
			page.getByRole("heading", { name: "Account Details", exact: true }),
		).toBeVisible();
		await chatList.getByLabel(roomName, { exact: true }).click();
		await expect
			.poll(() => decodeURIComponent(new URL(page.url()).pathname))
			.toContain(`/chats/${room}`);
		events.push("Switched to the account page and back");
		await expect(messages(page)).toContainText("Archived during disconnect");
	} finally {
		await testInfo.attach("room-sync-events", {
			body: JSON.stringify(
				{
					events,
					syncQueries,
					syncReplyHeld,
					resumeFailed,
					rejoinedAfterFailure,
					roomJoins,
				},
				null,
				2,
			),
			contentType: "application/json",
		});
	}
});
