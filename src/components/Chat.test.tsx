// @vitest-environment jsdom

import { act, cleanup, render } from "@testing-library/react";
import type { Chat, Client, Persistence, persistence } from "borogove";
import Quill from "quill";
import { Await, MemoryRouter, Outlet, Route, Routes } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { mock } from "vitest-mock-extended";
import { ChatInner } from "./Chat";

vi.mock("./AvatarWithPlaceholder", () => ({
	AvatarWithPlaceholder: () => null,
}));

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it("reports an empty typing string when the composer is cleared", async () => {
	const createRange = document.createRange.bind(document);
	vi.spyOn(document, "createRange").mockImplementation(() =>
		Object.assign(createRange(), {
			getBoundingClientRect: () => new DOMRect(),
			getClientRects: () => [],
		}),
	);
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	const activeChat = mock<Chat>({
		chatId: "bob@example.com",
		getDisplayName: () => "Bob",
		isTrusted: () => true,
		callStatus: () => 0,
		canSend: () => true,
	});
	const context = {
		active: true,
		activeChat,
		client: mock<Client>(),
		getChatExtras: () => undefined,
		setChatExtras: vi.fn(),
		innerChatRef: { current: { addMention: vi.fn(), moderateRecent: vi.fn() } },
		isInvite: false,
		persistence: mock<Persistence & persistence.KeyValueStore>({
			get: async () => null,
		}),
		typingMembers: [],
	};
	const { container } = render(
		<MemoryRouter>
			<Routes>
				<Route element={<Outlet context={context} />}>
					<Route
						index
						element={
							<Await resolve={{ messages: [], members: new Map() }}>
								<ChatInner />
							</Await>
						}
					/>
				</Route>
			</Routes>
		</MemoryRouter>,
	);
	const editorContainer = container.querySelector(".ql-container");
	if (!editorContainer) throw new Error("Composer container was not rendered");

	const editor = Quill.find(editorContainer);
	if (!(editor instanceof Quill))
		throw new Error("Composer is not a Quill instance");

	await act(async () => editor.setText("hello", "user"));
	expect(activeChat.typing).toHaveBeenLastCalledWith(null, "hello\n");

	await act(async () => editor.setText("", "user"));
	expect(editor.getText()).toBe("\n");
	expect(activeChat.typing).toHaveBeenLastCalledWith(null, "");
});

it("opens the mention menu for the word before the cursor when Tab is pressed", async () => {
	const createRange = document.createRange.bind(document);
	vi.spyOn(document, "createRange").mockImplementation(() =>
		Object.assign(createRange(), {
			getBoundingClientRect: () => new DOMRect(),
			getClientRects: () => [],
		}),
	);
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	const members = ["Bob", "Alice", "Carol", "Dave"].map((displayName, i) => ({
		id: `user${i}`,
		displayName,
		roles: [],
		showPresence: 0,
	}));
	const activeChat = mock<Chat>({
		chatId: "bob@example.com",
		getDisplayName: () => "Bob",
		isTrusted: () => true,
		callStatus: () => 0,
		canSend: () => true,
		members: (async () => members) as unknown as Chat["members"],
	});
	const context = {
		active: true,
		activeChat,
		client: mock<Client>(),
		getChatExtras: () => undefined,
		setChatExtras: vi.fn(),
		innerChatRef: { current: { addMention: vi.fn(), moderateRecent: vi.fn() } },
		isInvite: false,
		persistence: mock<Persistence & persistence.KeyValueStore>({
			get: async () => null,
		}),
		typingMembers: [],
	};
	const { container } = render(
		<MemoryRouter>
			<Routes>
				<Route element={<Outlet context={context} />}>
					<Route
						index
						element={
							<Await resolve={{ messages: [], members: new Map() }}>
								<ChatInner />
							</Await>
						}
					/>
				</Route>
			</Routes>
		</MemoryRouter>,
	);
	const editorContainer = container.querySelector(".ql-container");
	if (!editorContainer) throw new Error("Composer container was not rendered");

	const editor = Quill.find(editorContainer);
	if (!(editor instanceof Quill))
		throw new Error("Composer is not a Quill instance");
	vi.spyOn(editor, "hasFocus").mockReturnValue(true);

	await act(async () => {
		editor.setText("bo", "user");
		editor.setSelection(2, 0, "user");
	});
	await act(async () => {
		editor.root.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Tab",
				bubbles: true,
				cancelable: true,
			}),
		);
		await new Promise((resolve) => setTimeout(resolve, 80));
	});

	expect(editor.getText()).toBe("@bo\n");
	const items = container.querySelectorAll("#quill-mention-list li");
	expect(items.length).toBeGreaterThan(0);
	expect(items[0]?.getAttribute("data-value")).toBe("Bob");
});
