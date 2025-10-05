import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import replace from "@rollup/plugin-replace";
import Info from "unplugin-info/vite";

export default defineConfig({
	plugins: [
		Info(),
		react(),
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
					config.plugins = [
						replace({
							"import.meta.url": "self.location.href",
							preventAssignment: true,
						}),
					];
				},
			},
		}),
	],
	build: {
		outDir: "build",
		target: "es2022",
	},
});
