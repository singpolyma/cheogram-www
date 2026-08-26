import { describe, expect, it } from "vitest";
import { typingIndicatorText } from "./typing";

describe("typingIndicatorText", () => {
	it("returns null when there are no names", () => {
		expect(typingIndicatorText([])).toBeNull();
	});

	it("uses singular grammar for one person", () => {
		expect(typingIndicatorText(["michael.scott"])).toBe(
			"michael.scott is typing",
		);
	});

	it("joins two people with and", () => {
		expect(typingIndicatorText(["michael.scott", "jan.levinson"])).toBe(
			"michael.scott and jan.levinson are typing",
		);
	});

	it("joins three or more people with an Oxford comma", () => {
		expect(
			typingIndicatorText(["michael.scott", "ryan.howard", "david.wallace"]),
		).toBe("michael.scott, ryan.howard, and david.wallace are typing");
	});

	it("shows 'Several people are typing' when more than 4 people are typing", () => {
		expect(
			typingIndicatorText([
				"michael.scott",
				"jim.halpert",
				"dwight.schrute",
				"pam.beesly",
				"stanley.hudson",
			]),
		).toBe("Several people are typing");
	});
});
