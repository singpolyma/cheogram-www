import * as borogove from "borogove";
import { BasicStorage, Presence, User, UserStatus } from "@chatscope/use-chat";
import { SnikketChatService } from "../SnikketChatService";
import { uuidv7 } from "uuidv7";
import { Navigate, useOutletContext } from "react-router";
import { Context } from "../App";
import { useState } from "react";
import { Alert, CircularProgress } from "@mui/material";

export const newAccount = (
	accountId: string,
	idbp: borogove.persistence.IDB,
	persistence: borogove.Persistence,
) => {
	const storage = new BasicStorage({
		groupIdGenerator: uuidv7,
		messageIdGenerator: () => uuidv7(),
	});

	const client = new borogove.Client(accountId, persistence);
	storage.addUser(
		new User({
			id: accountId,
			presence: new Presence({
				status: UserStatus.Unavailable,
				description: "",
			}),
			firstName: "",
			lastName: "",
			username: client.displayName(),
			email: "",
			avatar: "",
			bio: "",
		}),
	);
	storage.setCurrentUser(storage.getUser(accountId)[0]);

	return {
		client,
		storage,
		service: new SnikketChatService(client, idbp, storage, () => {}),
	};
};

export const Login = () => {
	"use no memo"; // Because of the needsauth on service hack is mutation
	const { accounts, setAccounts, persistence, idbp } =
		useOutletContext<Context>();
	const [account, setAccount] = useState(undefined);
	const [, setUpdate] = useState(0);
	const [authAttempts, setAuthAttempts] = useState(0);

	const login = (accountId: string) => {
		const theAccount =
			accounts[accountId] || newAccount(accountId, idbp, persistence);
		theAccount.service.setup(() => setUpdate(new Date().getTime()));
		setAccount(theAccount);
		setAccounts({ ...accounts, [accountId]: theAccount });
	};

	if (
		account?.storage?.getState()?.currentUser?.presence?.status ===
		UserStatus.Available
	) {
		return (
			<Navigate
				to={`/accounts/${encodeURIComponent(account.client.accountId()).replace(/%40/, "@")}`}
			/>
		);
	}

	const connectError =
		account?.storage?.getState()?.currentUser?.presence?.status ===
		UserStatus.Unknown;
	return (
		<div id="login">
			<form
				onSubmit={(e) => {
					e.preventDefault();
					if (!account) {
						setAuthAttempts(0);
						login(e.currentTarget.jid.value);
					} else {
						setAuthAttempts(authAttempts + 1);
						account.service.provideAuth(e.currentTarget.password.value);
					}
				}}
			>
				<h1>Cheogram</h1>
				<p className="slogan">Connect to all your contacts</p>
				<input
					name="jid"
					type="text"
					placeholder="Jabber ID"
					value={account?.client?.accountId()}
					disabled={!!account && !connectError}
				/>
				{connectError && (
					<Alert severity="error">Server connection failed</Alert>
				)}
				{account?.service?.needAuth && (
					<input
						name="password"
						type="password"
						placeholder="Enter your password"
					/>
				)}
				{account?.service?.needAuth && authAttempts > 0 && (
					<Alert severity="error">Login failed. Please try again.</Alert>
				)}
				{!account || account.service.needAuth ? (
					<button>{account ? "Login" : "Next"}</button>
				) : (
					<CircularProgress />
				)}
			</form>
		</div>
	);
};
