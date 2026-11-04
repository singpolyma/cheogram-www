// @vitest-environment jsdom

import * as borogove from "borogove";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mock } from "vitest-mock-extended";
import { MessageAttachments } from "./MessageAttachments";

vi.mock("borogove", () => ({ Channel: class {} }));
vi.mock("react-router", () => {
	const persistence = {
		get: async () => null,
		set: async () => true,
	};
	return { useOutletContext: () => ({ persistence }) };
});

const attachment = (name: string, cachedAt: string | null) =>
	mock<borogove.ChatAttachment>({
		name,
		cachedAt,
		uris: [`https://example.com/${name}`],
		mime: "image/png",
	});

type FetchResult = Pick<borogove.ChatAttachment, "cachedAt">;
type FetchOutcome = () => Promise<FetchResult>;

const returns =
	(result: FetchResult | Promise<FetchResult>): FetchOutcome =>
	async () =>
		result;

const rejects =
	(error: Error): FetchOutcome =>
	async () => {
		throw error;
	};

function setup(
	cases: { attachment: borogove.ChatAttachment; outcomes: FetchOutcome[] }[],
	chat: borogove.Chat = mock<borogove.Chat>({ chatId: "room@example.com" }),
) {
	const names = cases.map(({ attachment }) => attachment.name);
	if (new Set(names).size !== names.length)
		throw new Error("Attachment names must be unique in a test");

	const outcomes = new Map(
		cases.map(({ attachment, outcomes }) => [attachment.name, [...outcomes]]),
	);
	const message = mock<borogove.ChatMessage>({
		fetchAttachment: async (attachment) => {
			const outcome = outcomes.get(attachment.name)?.shift();
			if (!outcome)
				throw new Error(`No fetch outcome configured for ${attachment.name}`);
			return { ...attachment, ...(await outcome()) };
		},
		attachments: cases.map(({ attachment }) => attachment),
	});

	return render(
		<MessageAttachments
			client={mock<borogove.Client>()}
			chat={chat}
			message={message}
		/>,
	);
}

afterEach(cleanup);

describe("MessageAttachments", () => {
	it.each(["image/png", "application/pdf"])(
		"passes the original filename on cached %s links",
		(mime) => {
			const uri = "/.well-known/ni/sha-256/abc";
			const name = "résumé + notes & stuff #1.pdf";
			const view = setup([
				{ attachment: { ...attachment(name, uri), mime }, outcomes: [] },
			]);
			const url = new URL(
				view.getByRole("link").getAttribute("href")!,
				location.href,
			);
			expect(url.pathname).toBe(uri);
			expect(url.searchParams.get("name")).toBe(name);
			if (mime === "image/png")
				expect(view.getByRole("img").getAttribute("src")).toBe(uri);
		},
	);

	it("keeps unnamed cached links unchanged", () => {
		const uri = "/.well-known/ni/sha-256/abc";
		const view = setup([{ attachment: attachment("", uri), outcomes: [] }]);
		expect(view.getByRole("link").getAttribute("href")).toBe(uri);
	});

	it("fetches a whole batch, hides controls during fetching, and reveals content together", async () => {
		const first = attachment("first", null);
		const second = attachment("second", null);
		const { promise: firstFetch, resolve: completeFirstFetch } =
			Promise.withResolvers<FetchResult>();
		const view = setup([
			{ attachment: first, outcomes: [returns(firstFetch)] },
			{ attachment: second, outcomes: [returns({ cachedAt: "blob:second" })] },
		]);
		fireEvent.click(view.getByRole("button", { name: "Fetch 2 attachments" }));
		view.getByRole("progressbar", { name: "Fetching attachments" });
		completeFirstFetch({ cachedAt: "blob:first" });
		expect(await view.findAllByRole("img")).toHaveLength(2);
	});

	it("shows successful attachments alongside a rejection and allows retry", async () => {
		const view = setup([
			{
				attachment: attachment("first", null),
				outcomes: [
					rejects(new Error("offline")),
					returns({ cachedAt: "blob:first" }),
				],
			},
			{
				attachment: attachment("second", null),
				outcomes: [returns({ cachedAt: "blob:second" })],
			},
		]);
		fireEvent.click(view.getByRole("button", { name: "Fetch 2 attachments" }));
		expect((await view.findByRole("alert")).textContent).toBe(
			"Could not fetch all attachments. Try again.",
		);
		expect(view.getByRole("img", { name: "second" }).getAttribute("src")).toBe(
			"blob:second",
		);
		fireEvent.click(
			view.getByRole("button", { name: "Fetch 1 remaining attachment" }),
		);
		await view.findByRole("img", { name: "first" });
		expect(view.queryByRole("alert")).toBeNull();
	});

	it("shows successful attachments alongside a missing cached URI failure and allows retry", async () => {
		const view = setup([
			{
				attachment: attachment("first", null),
				outcomes: [
					returns({ cachedAt: null }),
					returns({ cachedAt: "blob:first" }),
				],
			},
			{
				attachment: attachment("second", null),
				outcomes: [returns({ cachedAt: "blob:second" })],
			},
		]);
		fireEvent.click(view.getByRole("button", { name: "Fetch 2 attachments" }));
		expect((await view.findByRole("alert")).textContent).toBe(
			"Could not fetch all attachments. Try again.",
		);
		expect(view.getByRole("img", { name: "second" }).getAttribute("src")).toBe(
			"blob:second",
		);
		fireEvent.click(
			view.getByRole("button", { name: "Fetch 1 remaining attachment" }),
		);
		await view.findByRole("img", { name: "first" });
		expect(view.queryByRole("alert")).toBeNull();
	});

	it("shows cached content alongside the remaining-fetch button", () => {
		const view = setup([
			{ attachment: attachment("cached", "blob:cached"), outcomes: [] },
			{ attachment: attachment("photo", null), outcomes: [] },
		]);
		expect(view.getByRole("img", { name: "cached" }).getAttribute("src")).toBe(
			"blob:cached",
		);
		view.getByRole("button", { name: "1 attachment" });
		view.getByRole("button", { name: "Fetch 1 remaining attachment" });
	});

	it("pluralizes the remaining-fetch count", () => {
		const view = setup([
			{ attachment: attachment("cached", "blob:cached"), outcomes: [] },
			{ attachment: attachment("first", null), outcomes: [] },
			{ attachment: attachment("second", null), outcomes: [] },
		]);
		view.getByRole("button", { name: "Fetch 2 remaining attachments" });
	});

	it("keeps available content visible while fetching the remainder", async () => {
		const pending = Promise.withResolvers<FetchResult>();
		const view = setup([
			{ attachment: attachment("cached", "blob:cached"), outcomes: [] },
			{
				attachment: attachment("photo", null),
				outcomes: [returns(pending.promise)],
			},
		]);
		fireEvent.click(
			view.getByRole("button", { name: "Fetch 1 remaining attachment" }),
		);
		view.getByRole("progressbar", { name: "Fetching attachments" });
		expect(view.getByRole("img", { name: "cached" }).getAttribute("src")).toBe(
			"blob:cached",
		);
		pending.resolve({ cachedAt: "blob:downloaded-photo" });
		await view.findByRole("img", { name: "photo" });
	});

	it("keeps the remaining-fetch button available when content is collapsed", async () => {
		const view = setup([
			{ attachment: attachment("cached", "blob:cached"), outcomes: [] },
			{
				attachment: attachment("photo", null),
				outcomes: [returns({ cachedAt: "blob:downloaded-photo" })],
			},
		]);
		await view.findByRole("img", { name: "cached" });
		fireEvent.click(view.getByRole("button", { name: "1 attachment" }));
		expect(view.queryByRole("img")).toBeNull();
		fireEvent.click(
			view.getByRole("button", { name: "Fetch 1 remaining attachment" }),
		);
		await view.findByRole("button", { name: "2 attachments" });
		expect(view.queryByRole("img")).toBeNull();
	});

	it("in a trusted public channel it displays an image preview for an attachment on the channel's domain", async () => {
		const chat = mock<borogove.Channel>({
			isPrivate: () => false,
			isTrusted: () => true,
			chatId: "room@example.com",
		});
		// Code checks chat instanceof borogove.Channel
		Object.setPrototypeOf(chat, borogove.Channel.prototype);
		const view = setup(
			[{ attachment: attachment("public", null), outcomes: [] }],
			chat,
		);
		expect((await view.findByRole("img")).getAttribute("src")).toBe(
			"https://example.com/public",
		);
		expect(view.getByRole("link").getAttribute("href")).toBe(
			"https://example.com/public",
		);
	});

	it("in an untrusted public channel it displays an attachment link without an image preview", async () => {
		const chat = mock<borogove.Channel>({
			isPrivate: () => false,
			isTrusted: () => false,
			chatId: "room@example.com",
		});
		// Code checks chat instanceof borogove.Channel
		Object.setPrototypeOf(chat, borogove.Channel.prototype);
		const view = setup(
			[{ attachment: attachment("public", null), outcomes: [] }],
			chat,
		);
		expect(
			(await view.findByRole("link", { name: "public" })).getAttribute("href"),
		).toBe("https://example.com/public");
		expect(view.queryByRole("img")).toBeNull();
	});
});
