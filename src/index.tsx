import React from "react";
import ReactDOM from "react-dom";
import "./index.css";
import { BrowserRouter, Route, Routes } from "react-router";
import App from "./App";
import * as serviceWorkerRegistration from "./serviceWorkerRegistration";
import { ConfirmDialog } from "./components/ConfirmDialog";

export * from "core-js/stable";

ReactDOM.render(
	<React.StrictMode>
		<ConfirmDialog />
		<BrowserRouter>
			<Routes>
				<Route index element={<App />} />
				<Route path="chats/:chatId?/details?" element={<App />} />
			</Routes>
		</BrowserRouter>
	</React.StrictMode>,
	document.getElementById("root"),
);

// If you want your app to work offline and load faster, you can change
// unregister() to register() below. Note this comes with some pitfalls.
// Learn more about service workers: https://cra.link/PWA
serviceWorkerRegistration.register();
