import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
	test as base,
	expect,
	type BrowserContext,
	type Page,
} from "@playwright/test";

const password = "local-e2e-password";
type User = { jid: string; password: string };

function prosodyctl(...args: string[]) {
	const project = process.env.E2E_COMPOSE_PROJECT;
	if (!project)
		throw new Error("Run through npm run test:e2e so Prosody is provisioned");
	return execFileSync(
		"docker-compose",
		[
			"-f",
			"compose.e2e.yaml",
			"-p",
			project,
			"exec",
			"-T",
			"prosody",
			"prosodyctl",
			...args,
		],
		{ encoding: "utf8", timeout: 15_000 },
	);
}

export function createChannel() {
	const jid = `join-${randomUUID()}@channels.e2e.test`;
	const result = prosodyctl("shell", "muc", "create", jid);
	if (/Error:/.test(result)) throw new Error(result);
	return jid;
}

async function prepareContext(context: BrowserContext) {
	await context.addInitScript(() => {
		if (location.origin !== "null")
			localStorage.setItem("BOROGOVE_XMPP_DEBUG", "1");
	});
	await context.route("https://e2e.test/.well-known/host-meta", (route) =>
		route.fulfill({
			contentType: "application/xrd+xml",
			headers: { "Access-Control-Allow-Origin": "*" },
			body: '<XRD xmlns="http://docs.oasis-open.org/ns/xri/xrd-1.0"><Link rel="urn:xmpp:alt-connections:websocket" href="ws://127.0.0.1:5280/xmpp-websocket"/></XRD>',
		}),
	);
	await context.route("https://app.glitchtip.com/**", (route) =>
		route.fulfill({ status: 200, body: "{}" }),
	);
}

export const test = base.extend<{ users: [User, User]; peer: Page }>({
	// Playwright requires destructured fixture dependencies, even when empty.
	// eslint-disable-next-line no-empty-pattern
	users: async ({}, provide) => {
		const users = ["alice", "bob"].map((name) => {
			const username = `${name}-${randomUUID()}`;
			prosodyctl("register", username, "e2e.test", password);
			return { jid: `${username}@e2e.test`, password };
		}) as [User, User];
		await provide(users);
	},
	context: async ({ context }, provide) => {
		await prepareContext(context);
		await provide(context);
	},
	peer: async ({ browser, baseURL }, provide) => {
		const context = await browser.newContext({ baseURL });
		await prepareContext(context);
		try {
			await provide(await context.newPage());
		} finally {
			await context.close();
		}
	},
});

export { expect };

export async function login(page: Page, user: User) {
	await page.goto("/login");
	await page.getByPlaceholder("Jabber ID").fill(user.jid);
	await page.getByRole("button", { name: "Next", exact: true }).click();
	await page.getByPlaceholder("Enter your password").fill(user.password);
	await page.getByRole("button", { name: "Login", exact: true }).click();
	await expect(
		page.getByRole("navigation", { name: "Chat List", exact: true }),
	).toBeVisible();
}

export async function startChat(page: Page, jid: string) {
	const search = page.getByPlaceholder("Find or start a chat");
	await search.fill(jid);
	await page.getByTitle("Add contact", { exact: true }).click();
	await search.fill("");
	await expect(
		page.getByLabel("Compose message").locator("[contenteditable=true]"),
	).toBeVisible();
}

export async function joinChannel(page: Page, jid: string) {
	const search = page.getByPlaceholder("Find or start a chat");
	await search.fill(jid);
	await page.getByTitle("Join Channel", { exact: true }).click();
	await expect
		.poll(() => decodeURIComponent(new URL(page.url()).pathname))
		.toContain(`/chats/${jid}`);
	await search.fill("");
	await expect(
		page.getByLabel("Compose message").locator("[contenteditable=true]"),
	).toBeVisible();
}

export async function send(page: Page, message: string) {
	await page
		.getByLabel("Compose message")
		.locator("[contenteditable=true]")
		.fill(message);
	await page.getByTitle("Send message", { exact: true }).click();
}

export async function acceptChat(page: Page, jid: string) {
	await page.getByRole("link", { name: "Requests", exact: true }).click();
	await page
		.getByLabel("Message Request List", { exact: true })
		.getByLabel(new RegExp(jid.split("@")[0]))
		.click();
	await page.getByRole("button", { name: "Accept", exact: true }).click();
	await page
		.getByRole("navigation", { name: "Chat List", exact: true })
		.getByLabel(new RegExp(jid.split("@")[0]))
		.click();
	await expect(
		page.getByLabel("Compose message").locator("[contenteditable=true]"),
	).toBeVisible();
}

export function messages(page: Page) {
	return page.getByLabel("Chat Messages", { exact: true });
}
