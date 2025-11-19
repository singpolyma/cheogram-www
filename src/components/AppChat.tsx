import * as borogove from "borogove";
import { MenuList, CircularProgress, Tabs, Tab } from "@mui/material";
import { Await, useNavigate, useOutletContext } from "react-router";
import { Suspense, useState, useEffect } from "react";
import {
	Avatar,
	ChatContainer,
	ConversationHeader,
	MessageList,
} from "@chatscope/chat-ui-kit-react";

import { AvatarWithPlaceholder } from "./AvatarWithPlaceholder";
import { CommandMenuInner } from "./CommandMenu";
import { CommandSession } from "./CommandSession";
import { useEffectEvent } from "../util";

export const AppChat = () => {
	const navigate = useNavigate();
	const { active, activeChat } = useOutletContext<{
		active: boolean;
		activeChat: borogove.Chat;
	}>();

	const [commandsChatId, setCommandsChatId] = useState("");
	const [commands, setCommands] = useState(
		Promise.resolve([] as borogove.Command[]),
	);

	const newChat = useEffectEvent(() => {
		setCommandsChatId(activeChat.chatId);
		setCommands(activeChat.commands());
	});
	useEffect(() => {
		newChat();
	}, [activeChat.chatId]);

	const reloadCommands = () => {
		setCommands(activeChat.commands());
	};

	const [commandSessions, setCommandSessions] = useState<
		Promise<borogove.CommandSession>[]
	>([]);
	const [tabNames, setTabNames] = useState<string[]>([]);
	const [tabIndex, setTabIndex] = useState(0);

	const addCommandSession = (
		name: string,
		session: Promise<borogove.CommandSession>,
	) => {
		setTabNames((existing) => existing.concat([name]));
		setCommandSessions((existing) => {
			const idx = existing.length;
			setTabIndex(idx + 1);
			session.then((s) =>
				setTabNames((existing) =>
					existing.map((value, i) => (i === idx ? s.name : value)),
				),
			);
			return existing.concat([session]);
		});
	};

	const updateCommandSession = (
		idx: number,
		session: Promise<borogove.CommandSession> | undefined,
	) => {
		reloadCommands();
		if (session === undefined) {
			setTabIndex(0);
		} else {
			session.then((s) =>
				setTabNames((existing) =>
					existing.map((value, i) => (i === idx ? s.name : value)),
				),
			);
		}
		setCommandSessions((existing) =>
			existing
				.map((value, i) => (i === idx ? session : value))
				.filter((v) => !!v),
		);
	};

	return (
		<ChatContainer className={active ? "active" : undefined}>
			<ConversationHeader>
				<ConversationHeader.Back onClick={() => navigate("../")} />
				<AvatarWithPlaceholder
					as={Avatar}
					photoUri={activeChat.getPhoto()}
					placeholderUri={activeChat.getPlaceholder()}
					displayName={activeChat.getDisplayName()}
				/>
				<ConversationHeader.Content userName={activeChat.getDisplayName()} />
				<ConversationHeader.Actions></ConversationHeader.Actions>
			</ConversationHeader>
			<div as={MessageList} className="cs-message-list">
				<Tabs
					value={tabIndex}
					variant="fullWidth"
					onChange={(e, idx) => setTabIndex(idx)}
				>
					<Tab label="Menu" />
					{commandSessions.map((session, idx) => (
						<Tab key={idx} label={tabNames[idx]} />
					))}
				</Tabs>
				{tabIndex === 0 && (
					<Suspense key={commandsChatId} fallback={<CircularProgress />}>
						<Await resolve={commands}>
							<MenuList>
								<CommandMenuInner
									closeMenu={() => {}}
									addSession={addCommandSession}
								/>
							</MenuList>
						</Await>
					</Suspense>
				)}
				{tabIndex > 0 && (
					<CommandSession
						session={commandSessions[tabIndex - 1]}
						updateSession={updateCommandSession}
						idx={tabIndex - 1}
					/>
				)}
			</div>
		</ChatContainer>
	);
};
