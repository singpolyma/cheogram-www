// @vitest-environment jsdom

import * as borogove from "borogove";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mock } from "vitest-mock-extended";
import { CreateChannelDialog } from "./CreateChannelDialog";

afterEach(cleanup);

const setup = () => {
	const channel = mock<borogove.Channel>();
	const createChannelInstant = vi
		.fn<borogove.Client["createChannelInstant"]>()
		.mockResolvedValue(channel);
	const client = mock<borogove.Client>({ createChannelInstant });
	const onClose = vi.fn();
	const onCreated = vi.fn();
	const view = render(
		<CreateChannelDialog
			open
			client={client}
			onClose={onClose}
			onCreated={onCreated}
		/>,
	);

	return { ...view, channel, createChannelInstant, onClose, onCreated };
};

describe("CreateChannelDialog", () => {
	it("creates a private channel with a trimmed, optional name", async () => {
		const { createChannelInstant, onCreated, channel } = setup();

		fireEvent.change(screen.getByLabelText("Channel name"), {
			target: { value: "  Team Chat  " },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create Channel" }));

		await waitFor(() => expect(onCreated).toHaveBeenCalledWith(channel));
		expect(createChannelInstant).toHaveBeenCalledWith("Team Chat");
	});

	it("leaves the name unset when the field is blank", async () => {
		const { createChannelInstant, onCreated, channel } = setup();

		fireEvent.click(screen.getByRole("button", { name: "Create Channel" }));

		await waitFor(() => expect(onCreated).toHaveBeenCalledWith(channel));
		expect(createChannelInstant).toHaveBeenCalledWith(null);
	});

	it("shows an error and keeps the dialog open when creation fails", async () => {
		const { createChannelInstant, onClose, onCreated } = setup();
		createChannelInstant.mockRejectedValue(
			new Error("No default service on which to make a channel"),
		);

		fireEvent.click(screen.getByRole("button", { name: "Create Channel" }));

		expect((await screen.findByRole("alert")).textContent).toContain(
			"No default service on which to make a channel",
		);
		expect(onCreated).not.toHaveBeenCalled();
		expect(onClose).not.toHaveBeenCalled();
	});
});
