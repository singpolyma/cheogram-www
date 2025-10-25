/// <reference types="vite/client" />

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

declare module "quill-autoformat";
