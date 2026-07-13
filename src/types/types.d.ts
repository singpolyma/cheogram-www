/// <reference types="vite/client" />
/// <reference types="vite-plugin-svgr/client" />

declare module "unsplash-react" {
	import React from "react";

	export interface Props {
		onFinishedUploading?: (url: string) => void;
		[key: string]: any;
	}

	export const InsertIntoApplicationUploader: React.FC<any>;

	const UnsplashPicker: React.FC<Props>;
	export default UnsplashPicker;
}

declare module "react-img-placeholder" {
	const Image: ForwardRefExoticComponent<{
		src: string;
		alt: string;
		placeholder: Element;
	}>;
}

declare module "~build/git" {
	export const describe: string;
}

interface ImportMeta {
	readonly env: Record<string, string>;
}

interface Window {
	accounts: Record<string, unknown>;
	bundle: any;
	libsignal: any;
}

declare module "quill-autoformat";
