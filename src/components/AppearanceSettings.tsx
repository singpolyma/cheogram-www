import type { persistence } from "borogove";
import { useState } from "react";
import { contrast, themePresets, type Palette, type Theme } from "../theme";
import type { SettingsData } from "./Settings";
import {
	MenuItem,
	TextField,
	FormLabel,
	FormControl,
	RadioGroup,
	Radio,
	FormControlLabel,
	useColorScheme,
} from "@mui/material";
import { capitalize } from "@mui/material/utils";

const colourRoles = ["background", "text", "primary", "secondary"] as const;

function ColourField({
	role,
	value,
	onChange,
}: {
	role: keyof Palette;
	value: string;
	onChange: (value: string) => void;
}) {
	const [draft, setDraft] = useState(value);
	const isColour = (value: string) => /^#[\da-f]{6}$/i.test(value);
	const change = (value: string) => {
		setDraft(value);
		if (isColour(value.trim())) onChange(value.trim());
	};
	const invalid = !isColour(draft.trim());
	return (
		<div className="theme-colour">
			<TextField
				fullWidth
				size="small"
				label={`${capitalize(role)} colour`}
				value={draft}
				error={invalid}
				helperText={invalid ? "Use a six-digit hex colour." : undefined}
				onChange={(event) => change(event.target.value)}
			/>
			<input
				type="color"
				aria-label={`Choose ${role} colour`}
				value={value}
				onChange={(event) => change(event.target.value)}
			/>
		</div>
	);
}

export function AppearanceSettings({
	settings,
	setSettings,
	persistence,
}: {
	settings: SettingsData;
	setSettings: (settings: SettingsData) => void;
	persistence: persistence.KeyValueStore;
}) {
	const { customPalette } = settings;
	const { systemMode } = useColorScheme();
	return (
		<section className="settings-appearance" aria-labelledby="appearance-title">
			<h2 id="appearance-title">Appearance</h2>

			<FormControl>
				<FormLabel id="appearance-label">Mode</FormLabel>
				<RadioGroup
					aria-labelledby="appearance-label"
					row
					value={settings.appearance}
					onChange={(_, value) => {
						const appearance = value as SettingsData["appearance"];
						persistence.set("config#appearance", appearance);
						setSettings({ ...settings, appearance });
					}}
				>
					<FormControlLabel value="system" control={<Radio />} label="System" />
					<FormControlLabel value="light" control={<Radio />} label="Light" />
					<FormControlLabel value="dark" control={<Radio />} label="Dark" />
				</RadioGroup>
			</FormControl>

			<TextField
				select
				label="Theme"
				value={settings.theme}
				onChange={(event) => {
					const theme = event.target.value as Theme;
					let palette = customPalette;
					if (theme === "custom" && settings.theme !== "custom") {
						const mode =
							settings.appearance === "system"
								? systemMode
								: settings.appearance;
						const { background, text, primary, secondary } =
							themePresets[settings.theme][mode ?? "light"];
						palette = { background, text, primary, secondary };
						persistence.set("config#customPalette", JSON.stringify(palette));
					}
					persistence.set("config#themePreset", theme);
					setSettings({ ...settings, theme, customPalette: palette });
				}}
			>
				{Object.entries(themePresets).map(([id, preset]) => (
					<MenuItem key={id} value={id}>
						{preset.name}
					</MenuItem>
				))}
				<MenuItem value="custom">Custom</MenuItem>
			</TextField>
			{settings.theme === "custom" && (
				<>
					{colourRoles.map((role) => (
						<ColourField
							key={role}
							role={role}
							value={customPalette[role]}
							onChange={(value) => {
								const palette = { ...customPalette, [role]: value };
								persistence.set(
									"config#customPalette",
									JSON.stringify(palette),
								);
								setSettings({ ...settings, customPalette: palette });
							}}
						/>
					))}
					{contrast(customPalette.text, customPalette.background) < 4.5 && (
						<p role="status">Text and background have low contrast.</p>
					)}
				</>
			)}
		</section>
	);
}
