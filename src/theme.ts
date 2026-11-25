export type Palette = {
	background: string;
	text: string;
	primary: string;
	secondary: string;
};

type PresetPalette = Palette & {
	accentSurface?: string;
	incomingBackground?: string;
	outgoingBackground?: string;
	outgoingColor?: string;
};

const cheogramDark: Palette = {
	background: "#191919",
	text: "#f1f1f1",
	primary: "#7401cf",
	secondary: "#ffc700",
};

export const themePresets = {
	cheogram: {
		name: "Cheogram",
		light: {
			background: "#f7f5f0",
			text: "#212121",
			primary: "#7401cf",
			secondary: "#ffc700",
			accentSurface: "#f3daff",
			outgoingBackground: "#f3daff",
			outgoingColor: "#27123a",
		},
		dark: cheogramDark,
	},
	classic: {
		name: "Cheogram Classic",
		light: {
			background: "#ffffff",
			text: "#212121",
			primary: "#7401cf",
			secondary: "#ffc700",
			incomingBackground: "#d6b0f3",
			outgoingBackground: "#f5e9bc",
			outgoingColor: "#212121",
		},
		dark: {
			...cheogramDark,
			incomingBackground: "#3c2951",
			outgoingBackground: "secondarySurface",
		},
	},
	velvet: {
		name: "Velvet",
		light: {
			background: "#eff1f5",
			text: "#4c4f69",
			primary: "#8839ef",
			secondary: "#df8e1d",
			accentSurface: "#ccd0da",
			incomingBackground: "#e6e9ef",
			outgoingBackground: "#e3d5f5",
			outgoingColor: "#4c4f69",
		},
		dark: {
			background: "#1e1e2e",
			text: "#cdd6f4",
			primary: "#a779d6",
			secondary: "#f9e2af",
			accentSurface: "#45475a",
			incomingBackground: "#313244",
			outgoingBackground: "#45365e",
			outgoingColor: "#cdd6f4",
		},
	},
	plum: {
		name: "Plum",
		light: {
			background: "#faf4ed",
			text: "#464261",
			primary: "#826b9b",
			secondary: "#d7827e",
			accentSurface: "#dfdad9",
			incomingBackground: "#f2e9e1",
			outgoingBackground: "#ece2f1",
			outgoingColor: "#464261",
		},
		dark: {
			background: "#191724",
			text: "#e0def4",
			primary: "#744c9b",
			secondary: "#f6c177",
			accentSurface: "#403d52",
			incomingBackground: "#26233a",
			outgoingBackground: "#40314c",
			outgoingColor: "#e0def4",
		},
	},
	solarized: {
		name: "Solarized",
		light: {
			background: "#fdf6e3",
			text: "#51666d",
			primary: "#268bd2",
			secondary: "#b58900",
			accentSurface: "#eee8d5",
			incomingBackground: "#eee8d5",
			outgoingBackground: "#d9ebee",
			outgoingColor: "#51666d",
		},
		dark: {
			background: "#002b36",
			text: "#93a1a1",
			primary: "#268bd2",
			secondary: "#b58900",
			accentSurface: "#073642",
			incomingBackground: "#073642",
			outgoingBackground: "#164654",
			outgoingColor: "#eee8d5",
		},
	},
	hotdogstand: {
		name: "Hot Dog Stand",
		light: {
			background: "#fec701",
			text: "#561029",
			primary: "#b51b00",
			secondary: "#5a1c00",
		},
		dark: {
			background: "#b51b00",
			text: "#fff2cf",
			primary: "#fec701",
			secondary: "#5a1c00",
		},
	},
};

export type Theme = keyof typeof themePresets | "custom";
export const defaultTheme = "cheogram";
export const defaultCustomPalette: Palette = {
	background: themePresets.cheogram.light.background,
	text: themePresets.cheogram.light.text,
	primary: themePresets.cheogram.light.primary,
	secondary: themePresets.cheogram.light.secondary,
};

const channels = (hex: string) =>
	[1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));

function mix(color: string, background: string, weight: number) {
	const base = channels(background);
	return (
		"#" +
		channels(color)
			.map((channel, i) =>
				Math.round(channel * weight + base[i] * (1 - weight))
					.toString(16)
					.padStart(2, "0"),
			)
			.join("")
	);
}

// https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html#dfn-relative-luminance
function luminance(color: string) {
	return channels(color).reduce((sum, channel, i) => {
		const value = channel / 255;
		return (
			sum +
			(value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4) *
				[0.2126, 0.7152, 0.0722][i]
		);
	}, 0);
}

export function contrast(a: string, b: string) {
	const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (values[0] + 0.05) / (values[1] + 0.05);
}

function foreground(background: string) {
	return contrast(background, "#ffffff") > contrast(background, "#000000")
		? "#ffffff"
		: "#000000";
}

function linkColor(
	accent: string,
	backgrounds: string[],
	target: string,
	minimumContrast = 4.5,
) {
	let link = accent;
	for (
		let step = 1;
		backgrounds.some((bg) => contrast(link, bg) < minimumContrast) &&
		step <= 100;
		step++
	)
		link = mix(accent, target, 1 - step / 100);
	return link;
}

export function themeVariables(theme: {
	light: PresetPalette;
	dark: PresetPalette;
}) {
	const variables: Record<string, string> = {};
	for (const mode of ["light", "dark"] as const) {
		const {
			background,
			text,
			primary,
			secondary,
			accentSurface,
			incomingBackground,
		} = theme[mode];
		const secondarySurface = mix(secondary, background, 0.3);
		const outgoingBackground =
			theme[mode].outgoingBackground === "secondarySurface"
				? secondarySurface
				: (theme[mode].outgoingBackground ?? primary);
		const outgoingColor =
			theme[mode].outgoingColor ?? foreground(outgoingBackground);
		const outgoingLinkTint = mix(secondary, outgoingColor, 0.15);
		const outgoingLink =
			[secondary, outgoingLinkTint, outgoingColor].find(
				(color) => contrast(color, outgoingBackground) >= 4.5,
			) ?? foreground(outgoingBackground);
		const backgrounds = [
			background,
			incomingBackground ?? mix(text, background, 0.07),
			accentSurface ?? mix(primary, background, 0.13),
			accentSurface ?? mix(primary, background, 0.24),
			secondarySurface,
		];
		const target = foreground(background);
		const chatLink =
			mode === "light"
				? linkColor(primary, backgrounds, target, 6)
				: linkColor(secondary, backgrounds, target);
		const colours = {
			background,
			text,
			primary,
			secondary,
			"secondary-surface": secondarySurface,
			"accent-surface": accentSurface ?? "initial",
			"incoming-background": incomingBackground ?? "initial",
			"outgoing-background": outgoingBackground,
			"outgoing-color": outgoingColor,
			"outgoing-link":
				mode === "dark"
					? outgoingLink
					: contrast(chatLink, outgoingBackground) >= 4.5
						? chatLink
						: linkColor(
								primary,
								[outgoingBackground],
								foreground(outgoingBackground),
							),
			"on-primary": foreground(primary),
			"on-secondary": foreground(secondary),
			"on-app": foreground(primary),
			link: linkColor(primary, backgrounds, target),
			"chat-link": chatLink,
		};
		for (const [role, colour] of Object.entries(colours))
			variables[`--theme-${mode}-${role}`] = colour;
	}
	return variables;
}

export function applyTheme(theme: Theme, customPalette: Palette) {
	const palettes =
		theme === "custom"
			? { light: customPalette, dark: customPalette }
			: themePresets[theme];
	for (const [name, colour] of Object.entries(themeVariables(palettes)))
		document.documentElement.style.setProperty(name, colour);
}
