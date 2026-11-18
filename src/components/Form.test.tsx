// @vitest-environment jsdom

import type * as borogove from "borogove";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FormSection, FormTable, getButtonGridField } from "./Form";

afterEach(cleanup);

type TestOption = Omit<borogove.FormOption, "svg"> & {
	svg?: string | null;
};

type TestField = Omit<Partial<borogove.FormField>, "options"> & {
	options?: TestOption[];
};

const field = ({
	options = [],
	...overrides
}: TestField = {}): borogove.FormField => ({
	name: "choice",
	label: "Choice",
	desc: null,
	value: [],
	required: false,
	type: "list-single",
	datatype: "xs:string",
	open: false,
	rangeMin: null,
	rangeMax: null,
	regex: null,
	mediaSelector: false,
	prefixLabel: null,
	suffixLabel: null,
	...overrides,
	options: options.map((option) => ({ ...option, svg: option.svg ?? null })),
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

it("renders five choices as radio options", () => {
	render(
		<FormSection
			section={section([
				field({
					options: Array.from({ length: 5 }, (_, i) => ({
						label: `Option ${i}`,
						value: String(i),
					})),
				}),
			])}
		/>,
	);
	expect(
		screen.getAllByRole("radio").map((radio) => radio.getAttribute("value")),
	).toEqual(["0", "1", "2", "3", "4"]);
});

it("keeps six choices as a dropdown", () => {
	render(
		<FormSection
			section={section([
				field({
					options: Array.from({ length: 6 }, (_, i) => ({
						label: String(i),
						value: String(i),
					})),
				}),
			])}
		/>,
	);
	expect(screen.getByRole("combobox")).toBeDefined();
	expect(screen.queryByRole("radio")).toBeNull();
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

it("renders a result boolean as a disabled switch", () => {
	const enabled = field({
		name: "enabled",
		label: "Enabled",
		type: "boolean",
		value: ["true"],
	});
	const { container } = render(
		<FormSection section={section([enabled])} isResult />,
	);

	const checkbox = container.querySelector(
		'input[type="checkbox"]',
	) as HTMLInputElement;
	expect(checkbox.disabled).toBe(true);
	expect(checkbox.checked).toBe(true);
});

it("renders an open list result as its current value", () => {
	const result = field({
		open: true,
		value: ["two"],
		options: [
			{ label: "One", value: "one" },
			{ label: "Two", value: "two" },
		],
	});
	render(<FormSection section={section([result])} isResult />);

	expect(screen.queryByRole("combobox")).toBeNull();
	expect(screen.getByText("two")).toBeDefined();
});

it("links result JIDs and phone numbers", () => {
	const jids = field({
		name: "jid",
		label: "JID",
		type: "jid-multi",
		value: ["alice@example.com", "bob@example.com/resource with space"],
	});
	const phone = field({
		name: "phone",
		label: "Phone",
		datatype: "html:tel",
		value: ["tel:+15551234567"],
	});
	render(<FormSection section={section([jids, phone])} isResult />);

	expect(
		screen
			.getByRole("link", { name: "alice@example.com" })
			.getAttribute("href"),
	).toBe("xmpp:alice@example.com");
	expect(
		screen
			.getByRole("link", { name: "bob@example.com/resource with space" })
			.getAttribute("href"),
	).toBe("xmpp:bob@example.com/resource%20with%20space");
	expect(
		screen.getByRole("link", { name: "+1 555 123 4567" }).getAttribute("href"),
	).toBe("tel:+15551234567");
});

it("links result table cells", () => {
	const header = [
		field({ name: "jid", label: "JID", type: "jid-single" }),
		field({ name: "phone", label: "Phone", datatype: "html:tel" }),
	];
	const row = [
		field({
			name: "jid",
			type: "jid-single",
			value: ["alice@example.com"],
		}),
		field({
			name: "phone",
			datatype: "html:tel",
			value: ["+15551234567"],
		}),
	];
	render(<FormTable header={header} rows={[row]} />);

	expect(
		screen
			.getByRole("link", { name: "alice@example.com" })
			.getAttribute("href"),
	).toBe("xmpp:alice@example.com");
	expect(
		screen.getByRole("link", { name: "+1 555 123 4567" }).getAttribute("href"),
	).toBe("tel:+15551234567");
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

it("renders SVG option icons and scales them for media selectors", () => {
	const svg =
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>';
	const mediaChoice = field({
		mediaSelector: true,
		options: [
			{ label: "One", value: "one", svg },
			{ label: "Two", value: "two", svg },
		],
	});
	const { container } = render(
		<form>
			<FormSection
				section={section([mediaChoice])}
				buttonGridField={mediaChoice.name}
			/>
		</form>,
	);

	const icons = container.querySelectorAll("svg");
	expect(icons).toHaveLength(2);
	expect(icons[0].querySelector("circle")).not.toBeNull();
});

it("keeps external images inside option SVGs", () => {
	const imageSvg =
		'<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.com/thumb.png"/></svg>';
	const imageChoice = field({
		options: [{ label: "One", value: "one", svg: imageSvg }],
	});
	const { container } = render(
		<form>
			<FormSection
				section={section([imageChoice])}
				buttonGridField={imageChoice.name}
			/>
		</form>,
	);

	expect(container.querySelector("image")?.getAttribute("href")).toBe(
		"https://example.com/thumb.png",
	);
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

it.each([
	{ type: "text-single", open: false },
	{ type: "text-private", open: false },
	{ type: "list-single", open: false },
	{ type: "list-single", open: true },
	{ type: "list-multi", open: true },
])(
	"renders a suffix on $type (open: $open) without submitting it",
	({ type, open }) => {
		const { container } = render(
			<form>
				<FormSection
					section={section([
						field({
							type,
							open,
							value: ["one"],
							suffixLabel: "minutes",
							options: [{ label: "One", value: "one" }],
						}),
					])}
				/>
			</form>,
		);

		expect(screen.getByText("minutes")).toBeDefined();
		expect(
			new FormData(container.querySelector("form")!).getAll("choice"),
		).toEqual(["one"]);
		if (open)
			expect(screen.getByRole("button", { name: "Open" })).toBeDefined();
		if (type === "text-private") {
			fireEvent.click(
				screen.getByRole("button", { name: "Display the password" }),
			);
			expect(
				container.querySelector('input[name="choice"]')?.getAttribute("type"),
			).toBe("text");
			expect(screen.getByText("minutes")).toBeDefined();
		}
	},
);
