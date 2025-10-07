import {
	ChatProvider,
	IStorage,
	UpdateState,
	UserStatus,
} from "@chatscope/use-chat";
import {
	NavLink,
	href,
	Outlet,
	useOutletContext,
	useParams,
} from "react-router";
import { useState, useCallback } from "react";
import { Context } from "../App";
import { AvatarWithPlaceholder } from "./AvatarWithPlaceholder";

const keys = ["z", "x", "c", "v", "b", "n"];

export const Accounts = () => {
	const { accounts, setAccounts, persistence } = useOutletContext<Context>();
	const params = useParams();
	const account = accounts[params.accountId];

	const serviceFactory = useCallback(
		(storage: IStorage, updateState: UpdateState) => {
			const accountId = storage.getState().currentUser.id;
			if (!accounts[accountId]?.service)
				throw "Cannot get service without account";

			accounts[accountId].service.storage = storage;
			accounts[accountId].service.updateState = () => {
				updateState();
				setAccounts({ ...accounts });
			};
			return accounts[accountId].service;
		},
		[accounts, setAccounts],
	);

	return (
		<>
			<nav id="account-nav">
				{Object.keys(accounts).map((accountId, idx) => {
					const user = accounts[accountId].storage.getState().currentUser;
					return (
						<NavLink to={href("/accounts/:accountId", { accountId })}>
							<AvatarWithPlaceholder
								displayName={user.username}
								title={accountId}
								placeholderUri={user.data?.placeholderUri}
								photoUri={user.avatar}
								status={
									user.presence.status === UserStatus.Unknown ||
									user.presence.status === UserStatus.Unavailable
										? "unavailable"
										: "available"
								}
								accessKey={keys[idx]}
							/>
						</NavLink>
					);
				})}
			</nav>
			<ChatProvider
				serviceFactory={serviceFactory}
				storage={account.storage}
				config={{
					typingThrottleTime: 500,
					typingDebounceTime: 30000,
					debounceTyping: true,
				}}
			>
				<Outlet context={persistence} />
			</ChatProvider>
		</>
	);
};
