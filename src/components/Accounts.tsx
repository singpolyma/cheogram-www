import {
	AutoDraft,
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
import { useCallback, useEffect } from "react";
import { Context } from "../App";
import { AvatarWithPlaceholder } from "./AvatarWithPlaceholder";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
	faPlus,
	faGear,
	faCircleInfo,
} from "@fortawesome/free-solid-svg-icons";

const keys = ["z", "x", "c", "v", "b", "n"];

export const Accounts = () => {
	const { accounts, setAccounts, persistence, setSettings } =
		useOutletContext<Context>();
	const params = useParams();
	const account = accounts[params.accountId];

	useEffect(() => {
		persistence.set("ui#selectedAccount", params.accountId);
	}, [params.accountId, persistence]);

	const accountsUnread = Object.fromEntries(
		Object.keys(accounts).map((accountId) => [
			accountId,
			accounts[accountId].client
				.getChats()
				.map((c) => c.unreadCount())
				.reduce((x, y) => x + y, 0),
		]),
	);
	const totalUnread = Object.values(accountsUnread).reduce((x, y) => x + y, 0);

	useEffect(() => {
		if (navigator.setAppBadge) {
			navigator.setAppBadge(totalUnread);
		}
		const icon = document.querySelector("link[rel*=icon]") as HTMLLinkElement;
		if (totalUnread < 1) {
			icon.href = "/favicon.ico";
		} else {
			const img = new Image();
			img.addEventListener("load", () => {
				const canvas = document.createElement("canvas");
				canvas.height = 64;
				canvas.width = 64;
				const ctx = canvas.getContext("2d");
				ctx.drawImage(img, 0, 0, 64, 64);
				ctx.fillStyle = "red";
				ctx.arc(64 - 17, 17, 17, 0, 2 * Math.PI, false);
				ctx.fill();
				ctx.font = "32px sans-serif";
				ctx.fillStyle = "white";
				ctx.textBaseline = "top";
				ctx.fillText("" + totalUnread, 64 - 28, 2, 26);
				icon.href = canvas.toDataURL();
			});
			img.src = icon.href;
		}
	}, [totalUnread]);

	const serviceFactory = useCallback(
		(storage: IStorage, updateState: UpdateState) => {
			const accountId = storage.getState().currentUser.id;
			if (!accounts[accountId]?.service)
				throw "Cannot get service without account";

			accounts[accountId].service.removeAccount = (accountId: string) => {
				delete accounts[accountId];
				setAccounts({ ...accounts });
			};
			accounts[accountId].service.storage = storage;
			accounts[accountId].service.updateState = () => {
				updateState();
				setAccounts({ ...accounts });
			};
			return accounts[accountId].service;
		},
		[accounts, setAccounts],
	);

	if (!account) {
		for (const accountId of Object.keys(accounts)) {
			accounts[accountId].service.updateState = () => {
				setAccounts({ ...accounts });
			};
		}
	}

	return (
		<>
			<nav id="account-nav">
				{Object.keys(accounts).map((accountId, idx) => {
					const user = accounts[accountId].storage.getState().currentUser;
					return (
						<NavLink
							key={`account-${accountId}`}
							to={href("/accounts/:accountId", { accountId })}
						>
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
							{!accountsUnread[accountId] || accountsUnread[accountId] < 1 ? (
								""
							) : (
								<div
									className="cs-conversation__unread"
									title={"" + accountsUnread[accountId]}
								>
									{accountsUnread[accountId]}
								</div>
							)}
						</NavLink>
					);
				})}
				<NavLink to="/login">
					<FontAwesomeIcon icon={faPlus} />
				</NavLink>
				<NavLink to="/settings">
					<FontAwesomeIcon icon={faGear} />
				</NavLink>
				<NavLink to="/about">
					<FontAwesomeIcon icon={faCircleInfo} />
				</NavLink>
			</nav>
			{account ? (
				<ChatProvider
					key={`chats-${params.accountId}`}
					serviceFactory={serviceFactory}
					storage={account.storage}
					config={{
						typingThrottleTime: 500,
						typingDebounceTime: 30000,
						debounceTyping: true,
						autoDraft: AutoDraft.None,
					}}
				>
					<Outlet context={persistence} />
				</ChatProvider>
			) : (
				<Outlet context={{ persistence, setSettings }} />
			)}
		</>
	);
};
