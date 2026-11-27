import createCache from "@emotion/cache";
import { prefixer } from "stylis";

export const muiStyleCache = createCache({
	key: "mui",
	stylisPlugins: [
		(rule) => {
			if (rule.type === "@media") {
				rule.value = rule.value.replace(/\(\s*hover\s*:/g, "(any-hover:");
			}
		},
		// Prefixer is part of the default plugins list. Since we have a custom
		// plugin we now need to include it ourselves.
		//
		// https://emotion.sh/docs/@emotion/cache#stylisplugins
		prefixer,
	],
});
