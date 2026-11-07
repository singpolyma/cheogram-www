// @vitest-environment jsdom

import * as borogove from "borogove";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mock } from "vitest-mock-extended";
import { MessageBubble } from "./MessageBubble";

afterEach(cleanup);

const html = {
	reduce: () => [0],
	asDOM: () => document.createDocumentFragment(),
	toPlainText: () => "",
} as unknown as borogove.Html;

const message = (senderId: string) =>
	({
		senderId,
		isIncoming: () => true,
		moderationReason: () => "",
		body: () => html,
		subject: () => "",
		attachments: [],
		linkMetadata: [],
		versions: [],
		reactions: new Map(),
		timeSent: new Date().toISOString(),
		serverId: "message-1",
		threadId: "thread-1",
		threadIcon: () => null,
	}) as unknown as borogove.ChatMessage;

const sender = mock<borogove.Member>({
	id: "alice@example.com",
	displayName: "Alice",
});

const setup = (onMention?: (member: borogove.Member) => void) => {
	const setSelectedThread = vi.fn();
	const view = render(
		<MemoryRouter>
			<MessageBubble
				chat={mock<borogove.Chat>({ chatId: "room@example.com" })}
				client={mock<borogove.Client>({ displayName: () => "Me" })}
				members={
					new Map([
						["room@example.com", mock<borogove.Member>()],
						[sender.id, sender],
					])
				}
				m={message(sender.id)}
				position="single"
				setSelectedThread={setSelectedThread}
				onMention={onMention}
			>
				{null}
			</MessageBubble>
		</MemoryRouter>,
	);
	return { ...view, setSelectedThread };
};

describe("MessageBubble nickname", () => {
	it("inserts a mention and selects the thread when the nickname is clicked", () => {
		const onMention = vi.fn();
		const { setSelectedThread } = setup(onMention);

		fireEvent.click(screen.getByText("Alice"));

		expect(onMention).toHaveBeenCalledWith(sender);
		expect(setSelectedThread).toHaveBeenCalledWith("thread-1");
	});

	it("does not make the nickname clickable without a mention handler", () => {
		setup();

		expect(screen.getByText("Alice").className).not.toContain("clickable");
	});
});
