// @vitest-environment jsdom

import { cleanup, fireEvent, render, within } from "@testing-library/react";
import type { Member } from "borogove";
import type { ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { mock } from "vitest-mock-extended";
import { MessageHeading } from "./MessageHeading";

afterEach(cleanup);

const sender = mock<Member>({ displayName: "Alice" });

function renderHeading(props: Partial<ComponentProps<typeof MessageHeading>>) {
	return render(
		<MessageHeading
			sender={sender}
			showSender
			subject={null}
			mention={undefined}
			{...props}
		/>,
	);
}

it("renders nothing without a sender or subject", () => {
	const { container } = renderHeading({
		sender: undefined,
		subject: null,
	});

	expect(container.textContent).toBe("");
});

it("renders the subject without a sender", () => {
	const { container } = renderHeading({
		sender: undefined,
		subject: "Project updates",
	});

	expect(container.textContent).toBe("Project updates");
});

it("shows the sender name on its own when there is no subject", () => {
	const { container } = renderHeading({
		sender,
		showSender: true,
		subject: null,
	});

	expect(container.textContent).toBe("Alice");
});

it("appends the subject after a separator", () => {
	const { container } = renderHeading({
		sender,
		showSender: true,
		subject: "Project updates",
	});

	expect(container.textContent).toBe("Alice · Project updates");
});

it("keeps the hidden sender name available to screen readers", () => {
	const { container } = renderHeading({
		sender,
		showSender: false,
	});

	expect(container.querySelector(".sr-only")?.textContent).toBe("Alice");
});

it("renders the subject without a separator when the sender is hidden", () => {
	const { container } = renderHeading({
		sender,
		showSender: false,
		subject: "Project updates",
	});

	expect(container.textContent).toContain("Project updates");
	expect(container.querySelector(".subject-separator")).toBeNull();
});

it("calls the mention handler when the sender name is clicked", () => {
	const mention = vi.fn();
	const { container } = renderHeading({ sender, showSender: true, mention });

	fireEvent.click(within(container).getByText("Alice"));

	expect(mention).toHaveBeenCalledOnce();
});
