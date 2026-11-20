// @vitest-environment jsdom

import type * as borogove from "borogove";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { mock } from "vitest-mock-extended";
import { CommandSession } from "./CommandSession";

afterEach(() => {
	cleanup();
});

const setup = async () => {
	const session = mock<borogove.CommandSession>({
		status: "executing",
		forms: [
			mock<borogove.Form>({
				isResult: () => false,
				items: () => [
					mock<borogove.FormItem>({
						section: null,
						tableHeader: null,
						field: mock<borogove.FormField>({
							name: "name",
							label: "Name",
							type: "text-single",
							datatype: "xs:string",
							required: true,
							value: [],
							options: [],
						}),
					}),
				],
			}),
		],
		actions: ["next", "complete", "execute", "custom", "cancel", "prev"].map(
			(value) => ({ label: value, value, svg: null }),
		),
	});

	render(
		<CommandSession
			session={Promise.resolve(session)}
			idx={0}
			updateSession={vi.fn()}
		/>,
	);

	const input = await screen.findByLabelText(/^Name/);

	// Without this we get an error when the button is clicked because it tries
	// to submit the form and jsdom doesn't implement native submit.
	//
	// In real life updating the session causes the button not to be rendered
	// and the form doesn't get submitted anyway.
	input
		.closest("form")!
		.addEventListener("submit", (event) => event.preventDefault());

	return session;
};

it.each(["next", "complete", "execute", "custom"])(
	"blocks %s on an invalid form",
	async (action) => {
		const session = await setup();

		fireEvent.change(screen.getByLabelText(/^Name/), {
			target: { value: "" },
		});
		fireEvent.click(screen.getByRole("button", { name: action }));

		expect(session.execute).not.toHaveBeenCalled();
	},
);

it.each(["next", "complete", "execute", "custom"])(
	"submits %s on a valid form",
	async (action) => {
		const session = await setup();

		fireEvent.change(screen.getByLabelText(/^Name/), {
			target: { value: "Alice" },
		});
		fireEvent.click(screen.getByRole("button", { name: action }));

		expect(session.execute).toHaveBeenCalledWith(action, expect.any(FormData));
		expect((session.execute.mock.calls[0][1] as FormData).get("name")).toBe(
			"Alice",
		);
	},
);

it.each(["cancel", "prev"])(
	"allows %s with an incomplete form",
	async (action) => {
		const session = await setup();

		fireEvent.change(screen.getByLabelText(/^Name/), {
			target: { value: "" },
		});
		fireEvent.click(screen.getByRole("button", { name: action }));

		expect(session.execute).toHaveBeenCalledWith(action, expect.any(FormData));
	},
);
