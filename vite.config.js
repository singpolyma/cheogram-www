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
	return {
		plugins: [
			Info({
				git: {
					describe: async (git) =>
						(await git.raw(["describe", "--always"])).trim(),
				},
			}),
			react({
				babel: {
					plugins: [["babel-plugin-react-compiler", { target: "18" }]],
				},
			}),
			svgr(),
			eslint({ failOnError: false }),
			VitePWA({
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
				crossorigin: "anonymous",
			}),
			compression(),
		],
		resolve: {
			alias: {
				// https://github.com/xmppjs/xmpp.js/issues/1093
				"node:dns": "./src/dns-stub.js",
			},
		},
		build: {
			chunkSizeWarningLimit: 3000000,
			outDir: "build",
			sourcemap: true,
			target: "es2022",
			rollupOptions: {
				output: {
					manualChunks: {
						vendor: [
							"react",
							"react-dom",
							"react-router",
							"react-virtuoso",
							"dompurify",
							"@mui/material",
							"@sqlite.org/sqlite-wasm",
							"@xmpp/client",
							"@sentry/browser",
							"material-react-table",
						],
						composer: [
							"emoji-mart",
							"@emoji-mart/react",
							"@emoji-mart/data",
							"quill",
							"quill-mention",
							"quill-delta",
						],
						borogove: ["borogove"],
					},
				},
			},
		},
	};
});
