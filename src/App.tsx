import "./App.scss";
import {
	BasicStorage,
	ChatMessage,
	ChatProvider,
	IStorage,
	MessageContentType,
	Presence,
	UpdateState,
	User,
	UserStatus,
} from "@chatscope/use-chat";
import { CircularProgress } from "@mui/material";
import { SnikketChatService } from "./SnikketChatService";
import { Chat } from "./components/Chat";
import { useEffect, useState } from "react";
import * as borogove from "borogove";
import * as Sentry from "@sentry/browser";
import { stem } from "porter2";
import { uuidv7 } from "uuidv7";
import { sha } from "~build/git";
import "~build/console";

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

(window as any).borogove = borogove;

const pwa = window.matchMedia("(display-mode: standalone)").matches;
const ios = navigator.userAgent.match(/(iPad|iPhone|iPod)/g);
const webkit =
	navigator.userAgent.match(/AppleWebKit/) &&
	!navigator.userAgent.match(/Chrom/);

// sendMessage and addMessage methods can automagically generate id for messages and groups
// This allows you to omit doing this manually, but you need to provide a message generator
// The message id generator is a function that receives message and returns id for this message
// The group id generator is a function that returns string
const messageIdGenerator = (message: ChatMessage<MessageContentType>) =>
	uuidv7();

let mediaStore = borogove.persistence.MediaStoreCache("snikket");
const idbp = await borogove.persistence.IDB("snikket", mediaStore, null, stem);
let persistence = null;
if (navigator.storage?.getDirectory && (webkit || ios)) {
	persistence = new borogove.persistence.Sqlite("snikket.sqlite3", mediaStore);
	mediaStore.setKV(idbp); // Use IDB for media KV for now because we can't use opfs-sahpool from service worker
} else {
	persistence = idbp;
}
(window as any).persistence = persistence;
(window as any).mediaStore = mediaStore;

function App() {
	const [accounts, setAccounts] = useState({});
	const [needPassword, setNeedPassword] = useState(false);
	const [accountList, setAccountList] = useState([]);
	const [connectionFailed, setConnectionFailed] = useState(false);
	const [loading, setLoading] = useState(navigator.onLine);

	const serviceFactory = (storage: IStorage, updateState: UpdateState) => {
		const accountId = storage.getState().currentUser.id;
		if (!accounts[accountId]?.service)
			throw "Cannot get service without account";

		accounts[accountId].service.storage = storage;
		accounts[accountId].service.updateState = updateState;
		return accounts[accountId].service;
	};

	useEffect(() => {
		(async () => {
			const accountIds = await persistence.listAccounts();
			const accountDetails = await Promise.all(
				accountIds.map(persistence.getLogin),
			);
			setAccountList(
				await Promise.all(
					accountDetails.map(async (details, idx) => ({
						accountId: accountIds[idx],
						fn: details.displayName,
						hasToken: !!details.token,
						hasSession: !!(await persistence.getStreamManagement()),
					})),
				),
			);
			if (navigator.onLine) setTimeout(() => setLoading(false), 1000);
		})();
	}, []);

	useEffect(() => {
		if (!navigator.serviceWorker) return;
		const handler = (event) => {
			if (event.data.event === "notificationclick") {
				if (!accounts[event.data.data.accountId])
					login(event.data.data.accountId);
				accounts[event.data.data.accountId]?.service?.jumpTo(
					event.data.data.chatId,
					event.data.data.messageId,
					event.data.data.timestamp,
				);
				if (event.data.data.type === borogove.MessageType.MessageCall) {
					accounts[event.data.data.accountId]?.service?.stopCallRinging();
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
					accounts[event.data.data.accountId]?.service?.stopCallRinging();
				}
			}
		};
		navigator.serviceWorker.addEventListener("message", handler);

		return () =>
			navigator.serviceWorker.removeEventListener("message", handler);
	}, []);

	function login(accountId: string) {
		setLoading(navigator.onLine);
		const storage = new BasicStorage({
			groupIdGenerator: uuidv7,
			messageIdGenerator,
		});

		const newXmppClient = new borogove.Client(accountId, persistence);
		newXmppClient.addPasswordNeededListener((_) => {
			setNeedPassword(true);
		});
		storage.addUser(
			new User({
				id: accountId,
				presence: new Presence({
					status: UserStatus.Unavailable,
					description: "",
				}),
				firstName: "",
				lastName: "",
				username: newXmppClient.displayName(),
				email: "",
				avatar: "",
				bio: "",
			}),
		);
		storage.setCurrentUser(storage.getUser(accountId)[0]);

		newXmppClient.addStatusOnlineListener(() => {
			setTimeout(() => setLoading(false), 1000);
		});

		newXmppClient.addConnectionFailedListener(() => {
			setConnectionFailed(true);
		});

		window.addEventListener("visibilitychange", (event) => {
			if (document.visibilityState === "hidden") {
				newXmppClient.setNotInForeground();
			} else {
				newXmppClient.setInForeground();
			}
		});
		setAccounts({
			...accounts,
			[accountId]: {
				client: newXmppClient,
				storage,
				service: new SnikketChatService(newXmppClient, idbp, storage, () => {}),
			},
		});
	}

	function usePassword(e) {
		accounts[e.target.jid.value].client.usePassword(e.target.password.value);
		setNeedPassword(false);
	}

	(window as any).accounts = accounts;
	const oneAccount = accounts[Object.keys(accounts)[0]];

	if (connectionFailed) {
		return <h1>connection failed, is your server up and supported?</h1>;
	} else if (needPassword) {
		return (
			<>
				<h1>Login</h1>
				<form action="#" onSubmit={usePassword}>
					<input
						name="jid"
						type="text"
						placeholder="Jabber ID"
						value={oneAccount.storage.getState().currentUser.id}
						disabled
					/>
					<input
						name="password"
						type="password"
						placeholder="Password"
						autoFocus={true}
						autoComplete="current-password"
					/>
					<button>Continue</button>
				</form>
			</>
		);
	} else if (loading) {
		return <CircularProgress className="fullscreen" />;
	} else if (oneAccount) {
		return (
			<ChatProvider
				serviceFactory={serviceFactory}
				storage={oneAccount.storage}
				config={{
					typingThrottleTime: 500,
					typingDebounceTime: 30000,
					debounceTyping: true,
				}}
			>
				<Chat persistence={persistence} />
			</ChatProvider>
		);
	} else if (!pwa && ios) {
		return (
			<section id="ios">
				<h1>Borogove Demo App</h1>
				<p>
					This is an early prototype demo. It works best if you install it to
					your homescreen:
				</p>
				<img
					src="/safari_toolbar.webp"
					alt="Select share from Safari toolbar"
				/>
				<img
					src="/safari_menu.webp"
					alt="Select add to Home Screen from Safari menu"
				/>
				<img src="/safari_add.webp" alt="Select add button in top right" />
			</section>
		);
	} else {
		return (
			<>
				<section id="login">
					<h1>Connect</h1>
					<ul>
						{accountList.map((account) => (
							<li onClick={() => login(account.accountId)}>
								{account.fn} (
								{account.accountId +
									(account.hasSession ? ", session" : "") +
									(account.hasToken ? ", token" : "")}
								){" "}
								<button
									onClick={(e) => {
										e.stopPropagation();
										persistence.removeAccount(account.accountId, true);
										setAccountList(
											accountList.filter(
												(a) => a.accountId !== account.accountId,
											),
										);
									}}
								>
									X
								</button>
							</li>
						))}
					</ul>
					{accountList.length > 0 && <p>or other</p>}
					<form
						action="#"
						onSubmit={(e) => {
							e.preventDefault();
							login((e.target as any).jid.value);
						}}
					>
						<input name="jid" type="text" placeholder="Jabber ID" />
						<button>Continue</button>
					</form>
				</section>
				<h1>Borogove Demo App</h1>
				<p>
					This is a demo of the current prototype of{" "}
					<a href="https://borogove.dev">Borogove</a>. The UI is mostly slapped
					together in order to be able to demonstrate all of the capabilities of
					the SDK. While it is a working client, it is under heavy development
					with most focus on the SDK and not the app itself.
				</p>
				<section>
					<h1>Is this safe?</h1>
					<p>
						This app is highly experimental and under heavy development.
						Nevertheless, at least one person uses it as their full time desktop
						client and has had no bad events so far. Data loss is very unlikely.
						Connections are made via websockets directly to your server with no
						proxy. Since this is not a standard feature of XMPP servers you may
						not be able to use the client because of that, but at least all
						Snikket instances should work. This code is only tested against
						Snikket instances and similarly configured prosody, and may behave
						more erattically in other contexts.
					</p>
					<p>
						This app stores possibly sensitive data, including message history,
						on your computer. Do not use this client from devices you do not
						trust, such as library computers, etc.
					</p>
				</section>
				<section>
					<h1>Is this going to become Snikket Web and/or Cheogram Web?</h1>
					<p>Probably, once it's ready for alpha.</p>
				</section>
				<section>
					<h1>Why release this now?</h1>
					<p>
						Because we need testing and feedback about the behaviour in order to
						find bugs and missing features in the SDK.
					</p>
				</section>
				Any and all questions are welcome in the Sopranica discussion room.
				AGPLv3,{" "}
				<a href={`https://git.singpolyma.net/snikket-react/tree/${sha}`}>
					source code
				</a>
			</>
		);
	}
}

export default App;
