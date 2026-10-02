// @vitest-environment jsdom

import * as borogove from "borogove";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mock } from "vitest-mock-extended";
import { Status, useAttachmentFetch } from "./use-attachment-fetch";

vi.mock("borogove", () => ({ Channel: class {} }));

afterEach(cleanup);

const attachment = (name: string, cachedAt: string | null = null) =>
	mock<borogove.ChatAttachment>({
		name,
		cachedAt,
		uris: [`https://example.com/${name}`],
	});

function TestComponent({
	client,
	chat,
	message,
}: {
	client: borogove.Client;
	chat: borogove.Chat;
	message: borogove.ChatMessage;
}) {
	const [state, fetchAttachments] = useAttachmentFetch(client, chat, message);
	return (
		<>
			<div role="status">{Status[state.status]}</div>
			<button onClick={() => void fetchAttachments()}>Fetch</button>
			{state.status !== Status.Fetching && (
				<ul aria-label="Fetched">
					{[...state.fetched].map(([attachment, result]) => (
						<li key={attachment.name}>
							<a href={result.uri} data-embeddable={result.embeddable}>
								{attachment.name}
							</a>
						</li>
					))}
				</ul>
			)}
			{state.status === Status.Unfetched && (
				<ul aria-label="Unfetched">
					{[...state.unfetched.keys()].map((attachment) => (
						<li key={attachment.name}>{attachment.name}</li>
					))}
				</ul>
			)}
			{state.status === Status.Failed &&
				[...state.failed.keys()].map((attachment) => (
					<div role="alert" key={attachment.name}>
						{attachment.name}
					</div>
				))}
		</>
	);
}

function setup(
	attachments: borogove.ChatAttachment[],
	chat: borogove.Chat = mock<borogove.Chat>(),
) {
	const client = mock<borogove.Client>();
	const message = mock<borogove.ChatMessage>({ attachments });
	const view = render(
		<TestComponent client={client} chat={chat} message={message} />,
	);
	return { ...view, client, message };
}

describe("useAttachmentFetch", () => {
	it("starts with an empty batch fetched", () => {
		const view = setup([]);
		expect(view.getByRole("status").textContent).toBe("Fetched");
	});

	it("waits for the whole batch", async () => {
		const first = attachment("first");
		const second = attachment("second");
		const pending = Promise.withResolvers<borogove.ChatAttachment>();
		const view = setup([first, second]);
		view.message.fetchAttachment
			.mockReturnValueOnce(pending.promise)
			.mockResolvedValueOnce(attachment("second", "blob:second"));

		await act(async () => {
			fireEvent.click(view.getByRole("button", { name: "Fetch" }));
		});
		expect(view.getByRole("status").textContent).toBe("Fetching");

		await act(async () => {
			pending.resolve(attachment("first", "blob:first"));
		});
		expect(view.getByRole("status").textContent).toBe("Fetched");
	});

	it("retains successes when retrying after a rejection", async () => {
		const first = attachment("first");
		const second = attachment("second");
		const view = setup([first, second]);
		view.message.fetchAttachment.mockRejectedValueOnce(new Error("offline"));
		view.message.fetchAttachment.mockResolvedValueOnce(
			attachment("second", "blob:second"),
		);

		fireEvent.click(view.getByRole("button", { name: "Fetch" }));

		await view.findByRole("alert");
		expect(
			view.getByRole("link", { name: "second" }).getAttribute("href"),
		).toBe("blob:second");

		view.message.fetchAttachment.mockResolvedValueOnce(
			attachment("first", "blob:first"),
		);
		fireEvent.click(view.getByRole("button", { name: "Fetch" }));

		await view.findByRole("link", { name: "first" });
		expect(
			view.getByRole("link", { name: "second" }).getAttribute("href"),
		).toBe("blob:second");
	});

	it("retains successes when retrying after a missing cached URI", async () => {
		const first = attachment("first");
		const second = attachment("second");
		const view = setup([first, second]);
		view.message.fetchAttachment.mockResolvedValueOnce(first);
		view.message.fetchAttachment.mockResolvedValueOnce(
			attachment("second", "blob:second"),
		);

		fireEvent.click(view.getByRole("button", { name: "Fetch" }));

		await view.findByRole("alert");
		expect(
			view.getByRole("link", { name: "second" }).getAttribute("href"),
		).toBe("blob:second");

		view.message.fetchAttachment.mockResolvedValueOnce(
			attachment("first", "blob:first"),
		);
		fireEvent.click(view.getByRole("button", { name: "Fetch" }));

		await view.findByRole("link", { name: "first" });
		expect(
			view.getByRole("link", { name: "second" }).getAttribute("href"),
		).toBe("blob:second");
	});

	it.each([
		{ trusted: true, uri: "https://example.com/file", embeddable: true },
		{ trusted: false, uri: "https://example.com/file", embeddable: false },
		{ trusted: true, uri: "https://elsewhere.test/file", embeddable: false },
	])(
		"uses public URI $uri with embeddable=$embeddable when trusted=$trusted",
		({ trusted, uri, embeddable }) => {
			const chat = mock<borogove.Channel>({
				chatId: "room@example.com",
				isPrivate: () => false,
				isTrusted: () => trusted,
			});
			Object.setPrototypeOf(chat, borogove.Channel.prototype);
			const file = mock<borogove.ChatAttachment>({
				name: "public",
				cachedAt: null,
				uris: [uri],
			});
			const view = setup([file], chat);

			const link = view.getByRole("link", { name: "public" });
			expect(link.getAttribute("href")).toBe(uri);
			expect(link.getAttribute("data-embeddable")).toBe(String(embeddable));
		},
	);

	it("requires fetching HTTP attachments in private channels", () => {
		const chat = mock<borogove.Channel>({
			chatId: "room@example.com",
			isPrivate: () => true,
			isTrusted: () => true,
		});
		Object.setPrototypeOf(chat, borogove.Channel.prototype);
		const view = setup([attachment("private")], chat);

		expect(view.getByRole("list", { name: "Unfetched" }).textContent).toBe(
			"private",
		);
	});
});
