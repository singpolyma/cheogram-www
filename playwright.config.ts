import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 4173);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
	testDir: "./e2e",
	workers: 1,
	retries: 0,
	timeout: 60_000,
	expect: { timeout: 15_000 },
	reporter: [["list"], ["html", { open: "never" }]],
	use: {
		actionTimeout: 15_000,
		baseURL,
		serviceWorkers: "allow",
		trace: "retain-on-failure",
		screenshot: "only-on-failure",
	},
	projects: [
		{ name: "chromium", use: { ...devices["Desktop Chrome"] } },
		{ name: "firefox", use: { ...devices["Desktop Firefox"] } },
		// TODO: webkit fails, possibly need
		// Cross-Origin-Opener-Policy: same-origin
		// Cross-Origin-Embedder-Policy: require-corp
		//{ name: "webkit", use: { ...devices["Desktop Safari"] } },
	],
	webServer: {
		command: `node_modules/.bin/vite preview --host localhost --port ${port} --strictPort`,
		url: `${baseURL}/login`,
		reuseExistingServer: false,
		gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
	},
});
