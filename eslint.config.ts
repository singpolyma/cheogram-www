import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import pluginReact from "eslint-plugin-react";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
	tseslint.configs.recommended,
	pluginReact.configs.flat.recommended,
	pluginReact.configs.flat["jsx-runtime"],
	globalIgnores(["build/**"]),
	{
		files: ["**/*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
		plugins: { js },
		extends: ["js/recommended"],
		languageOptions: {
			globals: { ...globals.browser, ...globals.serviceworker },
		},
		rules: {
			"@typescript-eslint/no-unused-expressions": "off",
			"no-unused-vars": "off", // redundant vs @typscript no-unused
			"no-undef": "off", // redundant vs typscript
			"react/no-unknown-property": "off", // redundant vs typescript
			"no-empty": "off",
		},
		settings: {
			react: {
				version: "detect",
			},
		},
	},
]);
