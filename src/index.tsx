import { StrictMode } from "react";
import { CacheProvider } from "@emotion/react";
import { isTauri } from "@tauri-apps/api/core";
import { readyServiceWorker, serviceWorker } from "./util";
import ReactDOM from "react-dom/client";
import { About } from "./components/About";
import { Account } from "./components/Account";
import { Accounts } from "./components/Accounts";
import { App } from "./App";
import { BrowserRouter, Route, Routes } from "react-router";
import { AppChat } from "./components/AppChat";
import { Chat } from "./components/Chat";
import { ChatDetails } from "./components/ChatDetails";
import { Chats } from "./components/Chats";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { Home } from "./components/Home";
import { Login } from "./components/Login";
import { Register } from "./components/Register";
import { NuqsAdapter } from "nuqs/adapters/react-router/v7";
import { SearchMessages } from "./components/SearchMessages";
import { Settings } from "./components/Settings";
import { ThemeProvider as MuiThemeProvider, createTheme } from "@mui/material";
import { muiStyleCache } from "./muiStyleCache";
import * as libsignal from "@privacyresearch/libsignal-protocol-typescript";
import "./ext";
import "~build/console";

// Pass to borogove via global for now
window.libsignal = libsignal;

const muiTheme = createTheme({
	cssVariables: { nativeColor: true, colorSchemeSelector: "data-theme" },
	shape: { borderRadius: 6 },
	components: { MuiIconButton: { defaultProps: { color: "primary" } } },
	colorSchemes: Object.fromEntries(
		["light", "dark"].map((mode) => [
			mode,
			{
				palette: {
					primary: {
						main: "var(--theme-primary)",
						contrastText: "var(--theme-on-primary)",
					},
					secondary: {
						main: "var(--theme-secondary)",
						contrastText: "var(--theme-on-secondary)",
					},
					background: {
						default: "var(--default-bg-color)",
						paper: "var(--paper-background)",
					},
					text: {
						primary: "var(--color-text)",
						secondary: "var(--color-text-medium)",
						disabled: "var(--color-text-disabled)",
					},
					divider: "var(--divider-color)",
					action: {
						hover: "var(--color-bg-hover)",
						selected: "var(--color-bg-focus)",
						focus: "var(--color-bg-focus)",
						disabled: "var(--color-text-disabled)",
					},
				},
			},
		]),
	),
});

const overlayTitlebar = isTauri() && navigator.platform.startsWith("Mac");
const rootElement = document.getElementById("root")!;
rootElement.classList.toggle("tauri-overlay", overlayTitlebar);
const root = ReactDOM.createRoot(rootElement);
const app = (
	<StrictMode>
		{overlayTitlebar && (
			<div className="tauri-titlebar" data-tauri-drag-region />
		)}
		<MuiThemeProvider theme={muiTheme} storageManager={null}>
			<ConfirmDialog />
			<div
				id="chat-messages-aria-live"
				className="sr-only"
				aria-live="polite"
				aria-atomic="true"
			/>
			<NuqsAdapter defaultOptions={{ shallow: false }}>
				<BrowserRouter>
					<Routes>
						<Route element={<App />}>
							<Route index element={<Home />} />
							<Route path="login" element={<Login />} />
							<Route path="register" element={<Register />} />
							<Route path="accounts" element={<Accounts />}>
								<Route path=":accountId" element={<Chats />}>
									<Route index element={<Account />} />
									<Route path="search" element={<SearchMessages />} />
									<Route path="chats">
										<Route index element={<div />} />
										<Route path=":chatId" element={<Chat />}>
											<Route path="details" element={<ChatDetails />} />
										</Route>
									</Route>
									<Route path="apps">
										<Route index element={<div />} />
										<Route path=":chatId" element={<AppChat />} />
									</Route>
									<Route path="requests">
										<Route index element={<div />} />
										<Route path=":chatId" element={<Chat />}>
											<Route path="details" element={<ChatDetails />} />
										</Route>
									</Route>
								</Route>
							</Route>
							<Route element={<Accounts />}>
								<Route path="about" element={<About />} />
								<Route path="settings" element={<Settings />} />
							</Route>
						</Route>
					</Routes>
				</BrowserRouter>
			</NuqsAdapter>
		</MuiThemeProvider>
	</StrictMode>
);
root.render(<CacheProvider value={muiStyleCache}>{app}</CacheProvider>);

if (serviceWorker) {
	if (import.meta.env.PROD) serviceWorker.register("/sw.js", { scope: "/" });
	(async () => {
		const reg = await readyServiceWorker;
		if (!serviceWorker.controller) {
			// There is a service worker but it's not attached
			// Force attach
			// Needed at least in Firefox for hard-reload
			reg?.active?.postMessage("clientsClaim");
		}
	})();
}
