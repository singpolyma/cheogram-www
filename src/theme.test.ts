import { describe, expect, it } from "vitest";
import { contrast, defaultTheme, themePresets, themeVariables } from "./theme";

describe("theme presets", () => {
	it("preserves the default Cheogram overrides", () => {
		const vars = themeVariables(themePresets[defaultTheme]);
		expect(vars["--theme-light-accent-surface"]).toBe("#f3daff");
		expect(vars["--theme-light-outgoing-background"]).toBe("#f3daff");
		expect(vars["--theme-light-outgoing-color"]).toBe("#27123a");
		expect(vars["--theme-dark-outgoing-background"]).toBe(
			themePresets[defaultTheme].dark.primary,
		);
		expect(
			contrast(vars["--theme-light-link"], "#f3daff"),
		).toBeGreaterThanOrEqual(4.5);
	});

	it("uses the original Classic bubble colours", () => {
		const vars = themeVariables(themePresets.classic);
		expect(vars["--theme-light-incoming-background"]).toBe("#d6b0f3");
		expect(vars["--theme-light-outgoing-background"]).toBe("#f5e9bc");
		expect(vars["--theme-dark-outgoing-background"]).toBe(
			vars["--theme-dark-secondary-surface"],
		);
		expect(
			contrast(vars["--theme-light-link"], "#d6b0f3"),
		).toBeGreaterThanOrEqual(4.5);
	});

	for (const [preset, palette] of Object.entries(themePresets)) {
		it(`keeps ${preset} text and accent foregrounds readable`, () => {
			const vars = themeVariables(palette);
			for (const mode of ["light", "dark"] as const) {
				const colours = palette[mode];
				const incoming = vars[`--theme-${mode}-incoming-background`];
				const accent = vars[`--theme-${mode}-accent-surface`];
				for (const surface of [incoming, accent]) {
					if (surface === "initial") continue;
					expect(contrast(colours.text, surface)).toBeGreaterThanOrEqual(4.5);
					expect(
						contrast(vars[`--theme-${mode}-link`], surface),
					).toBeGreaterThanOrEqual(4.5);
				}
				expect(
					contrast(
						vars[`--theme-${mode}-outgoing-color`],
						vars[`--theme-${mode}-outgoing-background`],
					),
				).toBeGreaterThanOrEqual(4.5);
				expect(
					contrast(colours.text, colours.background),
				).toBeGreaterThanOrEqual(4.5);
				expect(
					contrast(vars[`--theme-${mode}-link`], colours.background),
				).toBeGreaterThanOrEqual(4.5);
				for (const role of ["primary", "secondary"] as const)
					expect(
						contrast(colours[role], vars[`--theme-${mode}-on-${role}`]),
					).toBeGreaterThanOrEqual(4.5);
			}
		});
	}

	const base = themePresets[defaultTheme];
	for (const primary of [
		"#ffffff",
		"#000000",
		"#ffff00",
		"#00ff00",
		"#ff0000",
		"#0000ff",
		"#777777",
	]) {
		it(`keeps accent text readable with ${primary}`, () => {
			const vars = themeVariables({
				light: { ...base.light, primary },
				dark: { ...base.dark, primary },
			});
			for (const mode of ["light", "dark"] as const) {
				expect(
					contrast(primary, vars[`--theme-${mode}-on-primary`]),
				).toBeGreaterThanOrEqual(4.5);
				expect(
					contrast(vars[`--theme-${mode}-link`], base[mode].background),
				).toBeGreaterThanOrEqual(4.5);
			}
		});
	}
});
