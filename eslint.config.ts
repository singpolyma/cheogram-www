import globals from "globals";
import js from "@eslint/js";
import pluginReact from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
	tseslint.configs.recommended,
	pluginReact.configs.flat.recommended,
	pluginReact.configs.flat["jsx-runtime"],
	reactHooks.configs.flat.recommended,
	globalIgnores(["build/**"]),
	{
		files: ["**/*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
		plugins: { js },
		extends: ["js/recommended"],
		languageOptions: {
			globals: { ...globals.browser, ...globals.serviceworker },
		},
		rules: {
			"no-unused-vars": "off", // redundant vs @typscript no-unused
			"no-undef": "off", // redundant vs typscript
			"react/no-unknown-property": "off", // redundant vs typescript
			"react-hooks/immutability": "off", // We mutate activeConversation.data which comes from the useChat hook
			"no-empty": "off",
		},
		settings: {
			react: {
				version: "detect",
			},
		},
	},
]);
