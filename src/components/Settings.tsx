import * as borogove from "borogove";
import { createContext, useContext } from "react";
import { useOutletContext } from "react-router";
import { Switch, FormControlLabel } from "@mui/material";

export type SettingsData = { enterIsSend: boolean };
export const SettingsContext = createContext<SettingsData | undefined>(
	undefined,
);

export const Settings = () => {
	const { persistence, setSettings } = useOutletContext<{
		persistence: borogove.persistence.KeyValueStore;
		setSettings: (SettingsData) => void;
	}>();
	const { enterIsSend } = useContext(SettingsContext);

	return (
		<section>
			<h1>Settings</h1>
			<FormControlLabel
				control={
					<Switch
						checked={enterIsSend}
						onChange={(e) => {
							persistence.set(
								"config#enterIsSend",
								e.target.checked ? undefined : "false",
							);
							setSettings({ enterIsSend: e.target.checked });
						}}
					/>
				}
				label="Enter is Send"
			/>
		</section>
	);
};
