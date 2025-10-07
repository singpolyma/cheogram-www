import Info from "unplugin-info/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { compression } from "vite-plugin-compression2";
import { defineConfig } from "vite";
import eslint from "vite-plugin-eslint";

export default defineConfig({
	plugins: [
		Info({
			git: {
				describe: async (git) =>
					(await git.raw(["describe", "--always"])).trim(),
			},
		}),
		react(),
		eslint({ failOnError: false }),
		VitePWA({
			srcDir: "src",
			strategies: "injectManifest",
			injectManifest: {
				maximumFileSizeToCacheInBytes: 3000000,
			},
			manifest: false,
			registerType: "autoUpdate",
			workbox: {
				sourcemap: true,
			},
			integration: {
				configureCustomSWViteBuild: (config) => {
					config.define ??= {};
					config.define["import.meta.url"] = "self.location.href";
				},
			},
		}),
		compression(),
	],
	build: {
		outDir: "build",
		target: "es2022",
	},
});
