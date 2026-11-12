// @vitest-environment jsdom

import type * as borogove from "borogove";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FormSection, getButtonGridField } from "./Form";

afterEach(cleanup);

const field = (
	overrides: Partial<borogove.FormField> = {},
): borogove.FormField => ({
	name: "choice",
	label: "Choice",
	desc: null,
	value: [],
	required: false,
	type: "list-single",
	datatype: "xs:string",
	options: [],
	open: false,
	rangeMin: null,
	rangeMax: null,
	regex: null,
	...overrides,
});

const section = (fields: borogove.FormField[]): borogove.FormSection => ({
	title: () => null,
	items: () =>
		fields.map(
			(item) =>
				({
					text: null,
					field: item,
					section: null,
					status: null,
					tableHeader: null,
					tableRows: null,
				}) as borogove.FormItem,
		),
});

const choice = field({
	options: [
		{ label: "One", value: "one" },
		{ label: "Two", value: "two" },
	],
});

it("renders a single-choice field as buttons and submits the selected option", () => {
	const onSubmit = vi.fn();
	const { container } = render(
		<form>
			<FormSection
				section={section([choice])}
				buttonGridField={choice.name}
				onSubmit={onSubmit}
			/>
		</form>,
	);

	fireEvent.click(screen.getByRole("button", { name: "Two" }));

	expect(
		(container.querySelector('input[name="choice"]') as HTMLInputElement).value,
	).toBe("two");
	expect(onSubmit).toHaveBeenCalledOnce();
});

it("synthesizes No and Yes buttons for a boolean field", () => {
	const enabled = field({
		name: "enabled",
		label: "Enabled",
		type: "boolean",
	});
	const { container } = render(
		<form>
			<FormSection
				section={section([enabled])}
				buttonGridField={enabled.name}
			/>
		</form>,
	);

	expect(screen.getByRole("button", { name: "No" })).toBeDefined();
	fireEvent.click(screen.getByRole("button", { name: "Yes" }));

	expect(
		(container.querySelector('input[name="enabled"]') as HTMLInputElement)
			.value,
	).toBe("true");
});

it("does not use a button grid for a boolean that already has a value", () => {
	const enabled = field({
		name: "enabled",
		label: "Enabled",
		type: "boolean",
		value: ["true"],
	});
	const { container } = render(
		<form>
			<FormSection section={section([enabled])} />
		</form>,
	);

	expect(screen.queryByRole("button", { name: "Yes" })).toBeNull();
	expect(container.querySelector('input[type="checkbox"]')).not.toBeNull();
});

it("allows an open button-grid field to submit a custom value", () => {
	const onSubmit = vi.fn();
	const openChoice = field({
		open: true,
		options: [{ label: "One", value: "one" }],
	});
	const { container } = render(
		<form>
			<FormSection
				section={section([openChoice])}
				buttonGridField={openChoice.name}
				onSubmit={onSubmit}
			/>
		</form>,
	);

	fireEvent.click(screen.getByRole("button", { name: "other / custom" }));
	fireEvent.change(screen.getByRole("textbox"), {
		target: { value: "custom" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Go" }));

	expect(
		(container.querySelector('input[name="choice"]') as HTMLInputElement).value,
	).toBe("custom");
	expect(onSubmit).toHaveBeenCalledOnce();
});

it("selects a button grid field only when there is one eligible field", () => {
	const only = field({
		options: [{ label: "One", value: "one" }],
	});
	expect(getButtonGridField(section([only]), [])).toBe(only);

	const enabled = field({
		name: "enabled",
		type: "boolean",
		value: ["true"],
	});
	expect(getButtonGridField(section([enabled]), [])).toBeNull();

	expect(
		getButtonGridField(section([only, field({ name: "other" })]), []),
	).toBeNull();
});
