import * as borogove from "borogove";
import { BasicStorage, Presence, User, UserStatus } from "@chatscope/use-chat";
import { SnikketChatService } from "../SnikketChatService";
import { uuidv7 } from "uuidv7";
import { Navigate, useOutletContext } from "react-router";
import { Context } from "../App";
import { useState } from "react";
import { CircularProgress } from "@mui/material";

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
	const { accounts, setAccounts, persistence, idbp } =
		useOutletContext<Context>();
	const [account, setAccount] = useState(undefined);
	const [, setUpdate] = useState(0);

	const login = (accountId: string) => {
		const theAccount =
			accounts[accountId] || newAccount(accountId, idbp, persistence);
		theAccount.service.updateState = () => setUpdate(new Date().getTime());
		setAccount(theAccount);
		setAccounts({ ...accounts, [accountId]: theAccount });
	};

	if (!account) {
		return (
			<form
				action="#"
				onSubmit={(e) => {
					e.preventDefault();
					login(e.currentTarget.jid.value);
				}}
			>
				<input name="jid" type="text" placeholder="Jabber ID" />
				<button>Continue</button>
			</form>
		);
	} else if (
		account.storage?.getState()?.currentUser?.presence?.status ===
		UserStatus.Unknown
	) {
		return <h1>Connection error</h1>;
	} else if (account.service.needAuth) {
		return (
			<form
				action="#"
				onSubmit={(e) => {
					e.preventDefault();
					account.service.provideAuth(e.currentTarget.password.value);
				}}
			>
				<input
					name="jid"
					type="text"
					value={account.client.accountId()}
					disabled
				/>
				<input name="password" type="password" placeholder="Password" />
				<button>Continue</button>
			</form>
		);
	} else if (
		account.storage?.getState()?.currentUser?.presence?.status ===
		UserStatus.Available
	) {
		return (
			<Navigate
				to={`/accounts/${encodeURIComponent(account.client.accountId()).replace(/%40/, "@")}`}
			/>
		);
	} else {
		return <CircularProgress className="fullscreen" />;
	}
};
