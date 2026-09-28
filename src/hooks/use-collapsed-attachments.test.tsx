// @vitest-environment jsdom

import type { persistence } from "borogove";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	attachmentCollapseKey,
	AttachmentsMessage,
	useCollapsedAttachments,
} from "./use-collapsed-attachments";

const message = {
	senderId: "bob@example.net",
	localId: "0194c8a4-7b2e-7c31-9d45-2f6a8e1b3c90",
	serverId: null,
	account: () => "alice@example.com",
	chatId: () => "room@conference.example.com",
};

const childMessage = {
	senderId: "alice@example.net",
	localId: "ff8e2871-ae8f-4093-a538-3f8a09f07f2c",
	serverId: "2718fdba-4837-4f03-a3d1-fd9bdd8e7ca2",
	account: () => "bob@example.com",
	chatId: () => "room@conference.example.com",
};

function TestComponent({
	persistence,
	message,
	childMessage,
}: {
	persistence: persistence.KeyValueStore;
	message: AttachmentsMessage;
	childMessage?: AttachmentsMessage;
}) {
	const [collapsed, setCollapsed] = useCollapsedAttachments(
		persistence,
		message,
		childMessage,
	);
	return (
		<button onClick={() => void setCollapsed(!collapsed)}>
			{collapsed ? "collapsed" : "open"}
		</button>
	);
}

describe("useCollapsedAttachments", () => {
	afterEach(cleanup);

	it("loads a collapsed preference and saves it when opened", async () => {
		const expectedKey = attachmentCollapseKey([message]);
		const persistence = {
			get: vi.fn(async () => "collapsed"),
			set: vi.fn(async () => true),
		};

		const { findByRole } = render(
			<TestComponent persistence={persistence} message={message} />,
		);

		expect(persistence.get).toHaveBeenCalledWith(expectedKey);
		const button = await findByRole("button", { name: "collapsed" });
		expect(button.textContent).toBe("collapsed");

		fireEvent.click(button);
		expect(button.textContent).toBe("open");
		expect(persistence.set).toHaveBeenCalledWith(expectedKey, null);
	});

	it("stores and looks up with different key when there is a child message", async () => {
		const expectedKey = attachmentCollapseKey([message, childMessage]);
		const persistence = {
			get: vi.fn(async () => "collapsed"),
			set: vi.fn(async () => true),
		};

		const { findByRole } = render(
			<TestComponent
				persistence={persistence}
				message={message}
				childMessage={childMessage}
			/>,
		);

		expect(persistence.get).toHaveBeenCalledWith(expectedKey);

		fireEvent.click(await findByRole("button"));

		expect(persistence.set).toHaveBeenCalledWith(expectedKey, null);
	});
});

describe("attachmentCollapseKey", () => {
	it("starts with ui#collapsedAttachments", () => {
		expect(attachmentCollapseKey([message])).toMatch(
			/^ui#collapsedAttachments/,
		);
	});

	it("includes all messages in the key", () => {
		expect(attachmentCollapseKey([message, childMessage])).toEqual(
			[
				"ui#collapsedAttachments",
				...[
					message.account(),
					message.chatId(),
					message.senderId,
					message.localId,
					message.serverId,
					childMessage.account(),
					childMessage.chatId(),
					childMessage.senderId,
					childMessage.localId,
					childMessage.serverId,
				],
			].join("/"),
		);
	});
});
