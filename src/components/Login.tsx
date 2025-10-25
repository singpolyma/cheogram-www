import * as borogove from "borogove";
import { SnikketChatService } from "../SnikketChatService";
import { Navigate, useOutletContext } from "react-router";
import { Context } from "../App";
import { useState } from "react";
import { Alert, CircularProgress } from "@mui/material";

export const newAccount = (
	accountId: string,
	idbp: Awaited<ReturnType<typeof borogove.persistence.IDB>>,
	persistence: borogove.Persistence,
) => {
	const client = new borogove.Client(accountId, persistence);

	return {
		client,
		service: new SnikketChatService(client, idbp, () => {}),
		status: "connecting",
	};
};

export const Login = () => {
	const { accounts, setAccounts, persistence, idbp } =
		useOutletContext<Context>();
	const [accountId, setAccountId] = useState(undefined);
	const [, setUpdate] = useState(0);
	const [authAttempts, setAuthAttempts] = useState(0);

	const account = accountId ? accounts[accountId] : null;
	account?.service?.setup(() => setUpdate((x) => x + 1));

	const setStatus = (status: string) => {
		if (!accountId) return;

		setAccounts({
			...accounts,
			[accountId]: { ...accounts[accountId], status },
		});
	};

	if (account?.status === "online") {
		return (
			<Navigate
				to={`/accounts/${encodeURIComponent(account.client.accountId()).replace(/%40/, "@")}`}
			/>
		);
	}

	const connectError = account?.status === "error";
	const needAuth = account?.status === "auth";
	return (
		<div id="login">
			<form
				onSubmit={(e) => {
					e.preventDefault();
					if (!account) {
						setAuthAttempts(0);
						const accountId = e.currentTarget.jid.value;
						setAccountId(accountId);
						if (!accounts[accountId]) {
							setAccounts({
								...accounts,
								[accountId]: newAccount(accountId, persistence, idbp),
							});
						}
					} else {
						setAuthAttempts(authAttempts + 1);
						account.client.usePassword(e.currentTarget.password.value);
						setStatus("connecting");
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
				{needAuth && (
					<input
						name="password"
						type="password"
						placeholder="Enter your password"
					/>
				)}
				{needAuth && authAttempts > 0 && (
					<Alert severity="error">Login failed. Please try again.</Alert>
				)}
				{!account || needAuth ? (
					<button>{account ? "Login" : "Next"}</button>
				) : (
					<CircularProgress />
				)}
			</form>
		</div>
	);
};
