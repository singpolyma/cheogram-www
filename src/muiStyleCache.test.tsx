// @vitest-environment jsdom

import { CacheProvider } from "@emotion/react";
import { ListItemButton } from "@mui/material";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { muiStyleCache } from "./muiStyleCache";

afterEach(cleanup);

it("emits MUI hover resets only when no pointing device can hover", () => {
	render(
		<CacheProvider value={muiStyleCache}>
			<ListItemButton selected>Search result</ListItemButton>
		</CacheProvider>,
	);
	const css = Array.from(document.styleSheets)
		.flatMap((sheet) => Array.from(sheet.cssRules, (rule) => rule.cssText))
		.join("\n");
	expect(css).toMatch(/@media\s*\(any-hover:\s*none\).*:hover/s);
	expect(css).not.toMatch(/@media\s*\(hover:\s*none\)/);
});
