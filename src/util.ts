import { href as rhref } from "react-router";
import { useRef, useCallback, useEffect } from "react";

export const href = (
	template: string,
	params: Record<string, string>,
	query?: URLSearchParams,
) => {
	const escapedParams = {};
	for (const [k, v] of Object.entries(params)) {
		escapedParams[k] = encodeURIComponent(v).replace(/%40/, "@");
	}
	const url = rhref(template, escapedParams);
	return url + (query?.size ? "?" + query : "");
};

export function useEffectEvent<T extends (...args: unknown[]) => unknown>(
	fn: T,
): T {
	const ref = useRef(fn);

	// Keep the latest function in ref
	useEffect(() => {
		ref.current = fn;
	});

	// Return a stable function that always calls the latest version
	return useCallback((...args: Parameters<T>) => {
		return ref.current(...args);
	}, []) as T;
}

// We never show this while it is changing so it doesn't need to be reactive
export const useDrafts = () => {
	const drafts = useRef({});

	return {
		getDraft: (id) => drafts.current[id],
		setDraft: (id, draft) => (drafts.current[id] = draft),
	};
};
