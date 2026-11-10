// @vitest-environment jsdom

import * as borogove from "borogove";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mock } from "vitest-mock-extended";
import { NewChatDialog } from "./NewChatDialog";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const availableChat = (
	chatId: string,
	displayName: string,
	isChannel = false,
	id = chatId,
) => {
	const chat = mock<borogove.AvailableChat>({
		chatId,
		displayName,
		note: "",
		isChannel: () => isChannel,
		canAudioCall: () => false,
		canVideoCall: () => false,
	});
	Object.assign(chat, { id });
	return chat;
};

const iterator = (chats: borogove.AvailableChat[]) =>
	(async function* () {
		yield* chats;
	})() as unknown as borogove.AvailableChatIterator;

const setup = (chats: borogove.AvailableChat[] = []) => {
	const chat = mock<borogove.Chat>();
	const multiChat = mock<borogove.DirectChat>();
	const findAvailableChats = vi.fn<borogove.Client["findAvailableChats"]>(() =>
		iterator(chats),
	);
	const availableChatSources = vi
		.fn<borogove.Client["availableChatSources"]>()
		.mockResolvedValue(["Name", "URI"]);
	const startChat = vi.fn<borogove.Client["startChat"]>(() => chat);
	const startMultiChat = vi
		.fn<borogove.Client["startMultiChat"]>()
		.mockReturnValue(multiChat);
	const client = mock<borogove.Client>({
		accountId: () => "me@example.com",
		availableChatSources,
		findAvailableChats,
		startChat,
		startMultiChat,
	});
	const onClose = vi.fn();
	const onStarted = vi.fn();
	const view = render(
		<NewChatDialog
			open
			client={client}
			onClose={onClose}
			onStarted={onStarted}
		/>,
	);

	return {
		...view,
		chat,
		multiChat,
		findAvailableChats,
		startChat,
		startMultiChat,
		onClose,
		onStarted,
	};
};

const search = async (q: string, result: string) => {
	fireEvent.change(screen.getByRole("textbox"), { target: { value: q } });
	return await screen.findByText(result);
};

describe("NewChatDialog", () => {
	it("shows the available search sources in the label", async () => {
		setup();

		await waitFor(() =>
			expect(
				screen.getByRole("textbox", { name: "Search by Name, URI" }),
			).toBeTruthy(),
		);
	});

	it("starts a chat when one result is selected", async () => {
		const alice = availableChat("alice@example.com", "Alice");
		const { startChat, onStarted, chat, findAvailableChats } = setup([alice]);

		fireEvent.click(await search("Ali", "Alice"));
		fireEvent.click(screen.getByRole("button", { name: "Start Chat" }));

		await waitFor(() => expect(onStarted).toHaveBeenCalledWith(chat));
		expect(findAvailableChats).toHaveBeenCalledWith("Ali");
		expect(startChat).toHaveBeenCalledWith(alice);
	});

	it("starts a multiDM when EXPERIMENTAL is set", async () => {
		localStorage.setItem("EXPERIMENTAL", "1");
		const alice = availableChat("alice@example.com", "Alice");
		const bob = availableChat("bob@example.com", "Bob");
		const { startMultiChat, onStarted, multiChat } = setup([alice, bob]);

		fireEvent.click(await search("example.com", "Alice"));
		fireEvent.click(screen.getByText("Bob"));
		fireEvent.click(screen.getByRole("button", { name: "Start Chat" }));

		await waitFor(() => expect(onStarted).toHaveBeenCalledWith(multiChat));
		expect(startMultiChat).toHaveBeenCalledWith([alice, bob]);
	});

	it("replaces non-Cheogram selections when EXPERIMENTAL is not set", async () => {
		const alice = availableChat("alice@example.com", "Alice");
		const bob = availableChat("bob@example.com", "Bob");
		const { startChat, startMultiChat, onStarted, chat } = setup([alice, bob]);

		fireEvent.click(await search("example.com", "Alice"));
		fireEvent.click(screen.getByText("Bob"));
		fireEvent.click(screen.getByRole("button", { name: "Start Chat" }));

		await waitFor(() => expect(onStarted).toHaveBeenCalledWith(chat));
		expect(startChat).toHaveBeenCalledWith(bob);
		expect(startMultiChat).not.toHaveBeenCalled();
	});

	it("does not offer the current account as a counterpart", async () => {
		const me = availableChat("me@example.com", "Me");
		const alice = availableChat("alice@example.com", "Alice");
		const { startChat, onStarted, chat } = setup([me, alice]);

		const result = await search("example.com", "Alice");
		expect(screen.queryByText("Me")).toBeNull();
		fireEvent.click(result);
		fireEvent.click(screen.getByRole("button", { name: "Start Chat" }));

		await waitFor(() => expect(onStarted).toHaveBeenCalledWith(chat));
		expect(startChat).toHaveBeenCalledWith(alice);
	});

	it("treats resources of the same JID as one counterpart", async () => {
		const alice = availableChat("alice@example.com", "Alice");
		const aliceDevice = availableChat(
			"alice@example.com/phone",
			"Alice on phone",
			false,
			"alice@example.com",
		);
		const { startChat, onStarted, chat } = setup([alice, aliceDevice]);

		fireEvent.click(await search("Ali", "Alice"));
		fireEvent.click(screen.getByRole("button", { name: "Start Chat" }));

		await waitFor(() => expect(onStarted).toHaveBeenCalledWith(chat));
		expect(startChat).toHaveBeenCalledWith(alice);
	});

	it("replaces Cheogram selections when mixing with other counterparts", async () => {
		const sms = availableChat("15551234567@cheogram.com", "SMS");
		const alice = availableChat("alice@example.com", "Alice");
		const { startChat, onStarted, chat } = setup([sms, alice]);

		fireEvent.click(await search("example.com", "SMS"));
		fireEvent.click(screen.getByText("Alice"));

		expect(screen.queryByRole("alert")).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "Start Chat" }));

		await waitFor(() => expect(onStarted).toHaveBeenCalledWith(chat));
		expect(startChat).toHaveBeenCalledWith(alice);
	});

	it("starts a group text with a sorted Cheogram target", async () => {
		const first = availableChat("789@cheogram.com", "Seven");
		const second = availableChat("123@cheogram.com", "One");
		const { startMultiChat, onStarted, multiChat } = setup([first, second]);

		fireEvent.click(await search("cheogram.com", "Seven"));
		fireEvent.click(screen.getByText("One"));

		fireEvent.click(screen.getByRole("button", { name: "Start Group Text" }));

		await waitFor(() => expect(onStarted).toHaveBeenCalledWith(multiChat));
		expect(startMultiChat).toHaveBeenCalledWith(
			[first, second],
			"123,789@cheogram.com",
		);
	});

	it("deduplicates comma-separated Cheogram targets", async () => {
		const first = availableChat("789@cheogram.com", "Seven");
		const group = availableChat("123,456@cheogram.com", "Group");
		const duplicate = availableChat("456@cheogram.com", "Four");
		const { startMultiChat, onStarted, multiChat } = setup([
			first,
			group,
			duplicate,
		]);

		fireEvent.click(await search("cheogram.com", "Seven"));
		fireEvent.click(screen.getByText("Group"));
		fireEvent.click(screen.getByText("Four"));

		fireEvent.click(screen.getByRole("button", { name: "Start Group Text" }));

		await waitFor(() => expect(onStarted).toHaveBeenCalledWith(multiChat));
		expect(startMultiChat).toHaveBeenCalledWith(
			[first, group, duplicate],
			"123,456,789@cheogram.com",
		);
	});

	it("does not mix channels with other selections", async () => {
		const alice = availableChat("alice@example.com", "Alice");
		const channel = availableChat("room@example.com", "Room", true);
		const { startChat, onStarted, chat } = setup([alice, channel]);

		fireEvent.click(await search("example.com", "Alice"));
		fireEvent.click(screen.getByText("Room"));
		fireEvent.click(screen.getByRole("button", { name: "Start Chat" }));

		await waitFor(() => expect(onStarted).toHaveBeenCalledWith(chat));
		expect(startChat).toHaveBeenCalledWith(channel);
	});

	it("shows an error and keeps the dialog open when starting fails", async () => {
		const alice = availableChat("alice@example.com", "Alice");
		const { startChat, onClose, onStarted } = setup([alice]);
		startChat.mockImplementation(() => {
			throw new Error("Cannot start chat");
		});

		fireEvent.click(await search("Ali", "Alice"));
		fireEvent.click(screen.getByRole("button", { name: "Start Chat" }));

		expect((await screen.findByRole("alert")).textContent).toContain(
			"Cannot start chat",
		);
		expect(onStarted).not.toHaveBeenCalled();
		expect(onClose).not.toHaveBeenCalled();
	});
});
