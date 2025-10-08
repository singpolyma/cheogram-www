/// <reference types="vite/client" />

import type {
	Element,
	ComponentType,
	AriaAttributes,
	DOMAttributes,
	ForwardRefExoticComponent,
} from "react";

declare module "react" {
	interface HTMLAttributes<T> extends AriaAttributes, DOMAttributes<T> {
		as?: string | ComponentType;
	}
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
