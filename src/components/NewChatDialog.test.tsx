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

vi.mock("./QRCodeScanner", () => ({
	QRCodeScanner: ({ onScanned }: { onScanned: (uri: string) => void }) => (
		<button onClick={() => onScanned("xmpp:alice@example.com")}>
			QR Result
		</button>
	),
}));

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
	const channel = mock<borogove.Channel>();
	const createChannelInstant = vi
		.fn<borogove.Client["createChannelInstant"]>()
		.mockResolvedValue(channel);
	const client = mock<borogove.Client>({
		accountId: () => "me@example.com",
		availableChatSources,
		findAvailableChats,
		startChat,
		startMultiChat,
		createChannelInstant,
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
		channel,
		createChannelInstant,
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

	it("clears the search query", async () => {
		const alice = availableChat("alice@example.com", "Alice");
		setup([alice]);

		await search("Ali", "Alice");

		fireEvent.click(screen.getByRole("button", { name: "Clear search" }));

		expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("");
		expect(screen.queryByText("Alice")).toBeNull();
	});

	it("selects the only chat found after scanning a QR code", async () => {
		const alice = availableChat("alice@example.com", "Alice");
		const { startChat, onStarted, chat } = setup([alice]);

		fireEvent.click(screen.getByRole("button", { name: "Scan QR Code" }));
		fireEvent.click(screen.getByText("QR Result"));

		await waitFor(() =>
			expect(
				(
					screen.getByRole("button", {
						name: "Start Chat",
					}) as HTMLButtonElement
				).disabled,
			).toBe(false),
		);

		fireEvent.click(screen.getByRole("button", { name: "Start Chat" }));

		await waitFor(() => expect(onStarted).toHaveBeenCalledWith(chat));
		expect(startChat).toHaveBeenCalledWith(alice);
	});

	it("returns to search when QR scanning is cancelled", async () => {
		const { onClose } = setup();

		fireEvent.click(screen.getByRole("button", { name: "Scan QR Code" }));
		expect(screen.getByText("QR Result")).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

		expect(onClose).not.toHaveBeenCalled();
		expect(screen.getByRole("textbox")).toBeTruthy();
	});

	it("shows results after scanning a QR code with several matches", async () => {
		const alice = availableChat("alice@example.com", "Alice");
		const bob = availableChat("bob@example.com", "Bob");
		setup([alice, bob]);

		fireEvent.click(screen.getByRole("button", { name: "Scan QR Code" }));
		fireEvent.click(screen.getByText("QR Result"));

		expect(await screen.findByText("Bob")).toBeTruthy();
		expect(screen.getByText("Alice")).toBeTruthy();
		expect(screen.queryByText("Starting a chat with:")).toBeNull();
		expect(screen.getByRole("textbox")).toBeTruthy();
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

	it("keeps searching for multiple non-Cheogram chats without EXPERIMENTAL", async () => {
		const alice = availableChat("alice@example.com", "Alice");
		const bob = availableChat("bob@example.com", "Bob");
		setup([alice, bob]);

		fireEvent.click(await search("example.com", "Alice"));
		fireEvent.click(screen.getByText("Bob"));

		expect(screen.getByRole("textbox")).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Start Chat" })).toBeNull();
		const create = screen.getByRole("button", {
			name: "Create Private Channel",
		});
		expect(create.className).toContain("MuiButton-contained");
	});

	it("goes back to searching after a non-combinable selection", async () => {
		const alice = availableChat("alice@example.com", "Alice");
		const room = availableChat("room@example.com", "Room", true);
		const { startChat, onStarted, chat } = setup([alice, room]);

		fireEvent.click(await search("example.com", "Room"));
		fireEvent.click(screen.getByRole("button", { name: "Back to Search" }));

		expect(screen.getByRole("textbox")).toBeTruthy();
		fireEvent.click(screen.getByText("Alice"));
		fireEvent.click(screen.getByRole("button", { name: "Start Chat" }));

		await waitFor(() => expect(onStarted).toHaveBeenCalledWith(chat));
		expect(startChat).toHaveBeenCalledWith(alice);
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

	it("filters results to chats compatible with a non-Cheogram selection", async () => {
		const sms = availableChat("15551234567@cheogram.com", "SMS");
		const alice = availableChat("alice@example.com", "Alice");
		setup([sms, alice]);

		await search("a", "Alice");
		expect(screen.getByText("SMS")).toBeTruthy();

		fireEvent.click(screen.getByText("Alice"));

		expect(screen.getByRole("textbox")).toBeTruthy();
		expect(screen.queryByText("SMS")).toBeNull();
	});

	it("filters results to chats compatible with a Cheogram selection", async () => {
		const sms = availableChat("15551234567@cheogram.com", "SMS");
		const phone = availableChat("15559876543@cheogram.com", "Phone");
		const alice = availableChat("alice@example.com", "Alice");
		setup([sms, phone, alice]);

		fireEvent.click(await search("a", "SMS"));

		expect(screen.getByRole("textbox")).toBeTruthy();
		expect(screen.getByText("Phone")).toBeTruthy();
		expect(screen.queryByText("Alice")).toBeNull();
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

	it("shows Start Chat disabled when nothing is selected", () => {
		setup();

		const start = screen.getByRole("button", {
			name: "Start Chat",
		}) as HTMLButtonElement;
		expect(start.disabled).toBe(true);
	});

	it("creates an empty private channel when nothing is selected", async () => {
		const { createChannelInstant, onStarted, channel } = setup();

		fireEvent.click(
			screen.getByRole("button", { name: "Create Private Channel" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Create Channel" }));

		await waitFor(() => expect(onStarted).toHaveBeenCalledWith(channel));
		expect(createChannelInstant).toHaveBeenCalledWith(null);
	});

	it("creates a private channel with a trimmed, optional name", async () => {
		const { createChannelInstant, onStarted, channel } = setup();

		fireEvent.click(
			screen.getByRole("button", { name: "Create Private Channel" }),
		);
		fireEvent.change(screen.getByLabelText("Channel name"), {
			target: { value: "  Team Chat  " },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create Channel" }));

		await waitFor(() => expect(onStarted).toHaveBeenCalledWith(channel));
		expect(createChannelInstant).toHaveBeenCalledWith("Team Chat");
	});

	it("creates a private channel and invites the selected chats", async () => {
		const alice = availableChat("alice@example.com", "Alice");
		const bob = availableChat("bob@example.com", "Bob");
		const { createChannelInstant, startChat, channel, onStarted } = setup([
			alice,
			bob,
		]);

		fireEvent.click(await search("example.com", "Alice"));
		fireEvent.click(screen.getByText("Bob"));

		expect(screen.queryByRole("button", { name: "Start Chat" })).toBeNull();

		fireEvent.click(
			screen.getByRole("button", { name: "Create Private Channel" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Create Channel" }));

		await waitFor(() => expect(onStarted).toHaveBeenCalledWith(channel));
		expect(createChannelInstant).toHaveBeenCalledWith(null);
		expect(startChat).toHaveBeenCalledWith(alice);
		expect(startChat).toHaveBeenCalledWith(bob);
		expect(channel.invite).toHaveBeenCalledTimes(2);
	});

	it("does not offer a private channel with a Cheogram selection", async () => {
		const sms = availableChat("15551234567@cheogram.com", "SMS");
		const other = availableChat("15559876543@cheogram.com", "Phone");
		setup([sms, other]);

		fireEvent.click(await search("a", "SMS"));

		expect(
			screen.queryByRole("button", { name: "Create Private Channel" }),
		).toBeNull();
	});

	it("shows an error and keeps the dialog open when creating a channel fails", async () => {
		const { createChannelInstant, onClose, onStarted } = setup();
		createChannelInstant.mockRejectedValue(
			new Error("No default service on which to make a channel"),
		);

		fireEvent.click(
			screen.getByRole("button", { name: "Create Private Channel" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Create Channel" }));

		expect((await screen.findByRole("alert")).textContent).toContain(
			"No default service on which to make a channel",
		);
		expect(onStarted).not.toHaveBeenCalled();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("stops searching after selecting a channel", async () => {
		const alice = availableChat("alice@example.com", "Alice");
		const channel = availableChat("room@example.com", "Room", true);
		const { startChat, onStarted, chat } = setup([alice, channel]);

		fireEvent.click(await search("example.com", "Room"));

		expect(screen.queryByRole("textbox")).toBeNull();
		expect(screen.queryByText("Alice")).toBeNull();
		expect(
			screen.queryByRole("button", { name: "Create Private Channel" }),
		).toBeNull();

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
