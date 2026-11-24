import { fileURLToPath, URL } from "node:url";
import Info from "unplugin-info/vite";
import eslint from "vite-plugin-eslint";
import react from "@vitejs/plugin-react";
import sri from "vite-plugin-sri-gen";
import svgr from "vite-plugin-svgr";
import { VitePWA } from "vite-plugin-pwa";
import { compression } from "vite-plugin-compression2";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), "");
	const isTest = Boolean(process.env.VITEST);
	return {
		test: {
			include: ["src/**/*.test.{ts,tsx}"],
			setupFiles: ["./src/test-helper.js"],
			silent: "passed-only",
			server: { deps: { inline: ["borogove"] } },
		},
		plugins: [
			Info({
				git: {
					describe: async (git) =>
						(await git.raw(["describe", "--always"])).trim(),
				},
			}),
			react({
				compiler: {
					target: "18",
					panicThreshold: mode === "compiler-test" ? "all_errors" : "none",
				},
			}),
			svgr(),
			!isTest && eslint({ failOnError: false }),
			VitePWA({
				injectRegister: false,
				srcDir: "src",
				strategies: "injectManifest",
				manifestFilename: "manifest.json",
				manifest: {
					short_name: env.VITE_APP_TITLE,
					name: env.VITE_APP_TITLE,
					icons: [
						{
							src: "/favicon.ico",
							sizes: "64x64 32x32 24x24 16x16",
							type: "image/x-icon",
						},
						{
							src: "/logo.svg",
							sizes: "any",
							type: "image/svg+xml",
						},
					],
					start_url: ".",
					display: "standalone",
					theme_color: "#7401cf",
					background_color: "#ffffff",
				},
				registerType: "autoUpdate",
				workbox: {
					sourcemap: true,
				},
				integration: {
					configureOptions: (viteOptions, options) => {
						options.includeAssets = [
							"call.opus",
							"message.opus",
							"cheogram.svg",
							"gloop01.svg",
							"gloop02.svg",
							"spool.svg",
							"bitcoincash.svg",
							"jabber.svg",
							"liberapay.svg",
						];
					},
					configureCustomSWViteBuild: (config) => {
						config.define ??= {};
						config.define["import.meta.url"] = "self.location.href";
						config.build.chunkSizeWarningLimit = 100000;
					},
				},
			}),
			sri({
				importMapIntegrity: false,
				preloadDynamicChunks: true,
				crossorigin: "anonymous",
			}),
			compression(),
		],
		resolve: {
			alias: {
				// https://github.com/xmppjs/xmpp.js/issues/1093
				"node:dns": fileURLToPath(
					new URL("./src/dns-stub.js", import.meta.url),
				),
			},
		},
		build: {
			chunkSizeWarningLimit: 3000000,
			outDir: "build",
			sourcemap: true,
			target: "es2022",

			rolldownOptions: {
				output: {
					codeSplitting: {
						groups: [
							{
								name: "composer",
								test: /node_modules\/(emoji-mart|@emoji-mart|@emotion|quill|highlight)/,
							},
							{
								name: "framework",
								test: /node_modules\/(react|mui|material|@sentry|dompurify)/,
							},
							{
								name: "borogove",
								test: /node_modules\/borogove/,
							},
							{
								name: "vendor",
								test: /node_modules/,
							},
						],
					},
				},
			},
		},
	};
});
