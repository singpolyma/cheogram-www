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
import { useEffectEvent, ChatExtras } from "../util";

export const AppChat = () => {
	const navigate = useNavigate();
	const { active, activeChat, getChatExtras, setChatExtras } =
		useOutletContext<{
			active: boolean;
			activeChat: borogove.Chat;
			getChatExtras: (id: string) => ChatExtras | undefined;
			setChatExtras: (id: string, d: Partial<ChatExtras>) => void;
		}>();

	const [commandsChatId, setCommandsChatId] = useState("");
	const [commands, setCommands] = useState(
		Promise.resolve([] as borogove.Command[]),
	);
	const [commandSessions, setCommandSessions] = useState<
		Promise<borogove.CommandSession>[]
	>([]);
	const [tabNames, setTabNames] = useState<string[]>([]);
	const [tabIndex, setTabIndex] = useState(0);

	const newChat = useEffectEvent(() => {
		setCommandsChatId(activeChat.chatId);
		setCommands(activeChat.commands());

		const extras = getChatExtras(activeChat.chatId);
		setTabIndex(extras?.tabIndex ?? 0);
		setTabNames(extras?.tabNames ?? []);
		const sessions = extras?.commandSessions ?? [];
		setCommandSessions(sessions);
		sessions.forEach((session, idx) =>
			session.then((s) =>
				setTabNames((existing) =>
					existing.map((value, i) => (i === idx ? s.name : value)),
				),
			),
		);
	});
	useEffect(() => {
		newChat();
	}, [activeChat.chatId]);

	useEffect(() => {
		setChatExtras(commandsChatId, { commandSessions, tabNames, tabIndex });
	}, [commandsChatId, commandSessions, tabNames, tabIndex, setChatExtras]);

	const reloadCommands = () => {
		setCommands(activeChat.commands());
	};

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
