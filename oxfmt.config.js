import { defineConfig } from "oxfmt";

export default defineConfig({
	useTabs: true,
	printWidth: 80,
	sortPackageJson: false,
	ignorePatterns: ["build", "public"],
	endOfLine: process.platform === "win32" ? "crlf" : "lf",
});
