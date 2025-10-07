import "./App.scss";
import { CircularProgress } from "@mui/material";
import { newAccount } from "./components/Login";
import { Suspense, useEffect, useState } from "react";
import * as borogove from "borogove";
import * as Sentry from "@sentry/browser";
import { stem } from "porter2";
import { Await, useAsyncValue, Outlet } from "react-router";

Sentry.init({
	dsn: "https://ec9ae5aef68e4035937d4c5943c4156c@app.glitchtip.com/7125",

	integrations: [
		Sentry.browserTracingIntegration(),
		Sentry.replayIntegration(),
	],

	tracesSampleRate: 0.0,
	tracePropagationTargets: [],

	replaysSessionSampleRate: 0.0,
	replaysOnErrorSampleRate: 1.0,
});

const ios = navigator.userAgent.match(/(iPad|iPhone|iPod)/g);
const webkit =
	navigator.userAgent.match(/AppleWebKit/) &&
	!navigator.userAgent.match(/Chrom/);

const mediaStore = borogove.persistence.MediaStoreCache("snikket");
const idbp = await borogove.persistence.IDB("snikket", mediaStore, null, stem);
let persistence = null;
if (navigator.storage?.getDirectory && (webkit || ios)) {
	persistence = new borogove.persistence.Sqlite("snikket.sqlite3", mediaStore);
	mediaStore.setKV(idbp); // Use IDB for media KV for now because we can't use opfs-sahpool from service worker
} else {
	persistence = idbp;
}

type Accounts = Record<string, ReturnType<typeof newAccount>>;

export type Context = {
	accounts: Accounts;
	setAccounts: (Accounts) => void;
	persistence: borogove.Persistence & borogove.persistence.KeyValueStore;
	idbp: borogove.persistence.IDB;
	initialSelectedAccount: string | null;
};

const AppInner = () => {
	const { initialAccounts, initialSelectedAccount } = useAsyncValue() as {
		initialAccounts: Accounts;
		initialSelectedAccount: string;
	};
	const [accounts, setAccounts] = useState(initialAccounts);

	useEffect(() => {
		if (!navigator.serviceWorker) return;
		const handler = (event) => {
			if (event.data.event === "notificationclick") {
				accounts[event.data.data.accountId]?.service?.jumpTo(
					event.data.data.chatId,
					event.data.data.messageId,
					event.data.data.timestamp,
				);
				if (event.data.data.type === borogove.MessageType.MessageCall) {
					accounts[event.data.data.accountId]?.service?.stopCallRinging(
						event.data.data.chatId,
					);
					if (event.data.data.callStatus === "propose") {
						setTimeout(
							() =>
								accounts[event.data.data.accountId]?.service?.acceptCall(
									event.data.data.chatId,
								),
							100,
						);
					}
					accounts[event.data.data.accountId]?.service?.doStateUpdate();
				}
			}
			if (event.data.event === "notificationclose") {
				if (event.data.data.type === borogove.MessageType.MessageCall) {
					accounts[event.data.data.accountId]?.service?.stopCallRinging(
						event.data.data.chatId,
					);
				}
			}
		};
		navigator.serviceWorker.addEventListener("message", handler);

		return () =>
			navigator.serviceWorker.removeEventListener("message", handler);
	}, [accounts]);

	return (
		<Outlet
			context={{
				accounts,
				setAccounts,
				persistence,
				idbp,
				initialSelectedAccount,
			}}
		/>
	);
};

const loadAccounts = async () => {
	const accountIds = await persistence.listAccounts();
	const initialSelectedAccount =
		(await persistence.get("ui#selectedAccount")) || accountIds[0];
	return {
		initialAccounts: Object.fromEntries(
			accountIds.map((id) => [id, newAccount(id, idbp, persistence)]),
		),
		initialSelectedAccount,
	};
};

const accountDataP = loadAccounts();

export const App = () => {
	return (
		<Suspense fallback={<CircularProgress className="fullscreen" />}>
			<Await resolve={accountDataP}>
				<AppInner />
			</Await>
		</Suspense>
	);
};
