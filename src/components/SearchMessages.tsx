import { useState, useEffect } from "react";
import { useDebounce } from "usehooks-ts";
import DOMPurify from "dompurify";
import { useNavigate, useSearchParams, useOutletContext } from "react-router";

import { Menu, MenuItem } from "@mui/material";
import {
	Button,
	Avatar,
	ChatContainer,
	ConversationHeader,
	MessageGroup,
	Message,
	MessageList,
} from "@chatscope/chat-ui-kit-react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
	faPencil,
	faReply,
	faSquareCaretDown,
} from "@fortawesome/free-solid-svg-icons";

import {
	useChat,
	ChatMessage,
	MessageContentType,
	MessageDirection,
	MessageStatus,
	MessageGroup as MessageGroupData,
	Sender,
	SenderType,
} from "@chatscope/use-chat";
import { SnikketChatService } from "../SnikketChatService";
import { AvatarWithPlaceholder } from "./AvatarWithPlaceholder";
import { Virtuoso } from "react-virtuoso";
import { href, useEffectEvent } from "../util";

import * as borogove from "borogove";

export const SearchMessages = () => {
	const navigate = useNavigate();
	const { active, persistence } = useOutletContext<{
		active: boolean;
		persistence: borogove.Persistence;
	}>();
	const [searchParams] = useSearchParams();

	const { getUser, service } = useChat();

	const snikketService = service as SnikketChatService;

	const [messageMenus, setMessageMenus] = useState({});
	const [searchMessageResults, setSearchMessageResults] = useState([]);
	const debouncedSearch = useDebounce(searchParams.get("q"), 300);
	const doSearch = useEffectEvent(() => {
		const search = searchParams.get("q");
		if (search) {
			let results = [];
			// TODO: what about sqlite persistence?
			(persistence as borogove.persistence.IDB).searchMessages(
				snikketService.accountId(),
				null,
				search,
				(q, message) => {
					if (q !== search || !message) return false;
					const m = snikketService.fromBorogove(message);
					const group = new MessageGroupData({
						id: snikketService.storage.groupIdGenerator(),
						sender: m.sender,
						direction: m.direction,
					});
					group.addMessage(m);
					results = [group, ...results].sort(
						(x, y) =>
							x.messages[0].createdTime.getTime() -
							y.messages[0].createdTime.getTime(),
					);
					setSearchMessageResults(results);
					return true; // Continue searching
				},
			);
		}
	});
	useEffect(() => {
		doSearch();
	}, [debouncedSearch]);

	const messageContent = (
		m: ChatMessage<MessageContentType, borogove.ChatMessage>,
	) => {
		return [
			m.contentType === MessageContentType.TextHtml && (
				<Message.HtmlContent html={DOMPurify.sanitize(m.content.body)} />
			),
			m.contentType === MessageContentType.TextPlain && (
				<Message.TextContent text={m.content.body} />
			),
			m.data?.attachments?.map((attachment) => attachmentContent(attachment)),
		];
	};

	const attachmentContent = (attachment, size?) => {
		if (attachment?.mime?.indexOf("image/") === 0) {
			return (
				<a href={attachment.uris[0]}>
					<img
						alt="attachment"
						crossOrigin="anonymous"
						src={attachment.uris[0]}
						style={{ height: size || "15em", objectFit: "scale-down" }}
					/>
				</a>
			);
		} else if (attachment?.mime?.indexOf("audio/") === 0) {
			return (
				<audio
					crossOrigin="anonymous"
					src={attachment.uris[0]}
					controls
				></audio>
			);
		} else if (attachment?.mime?.indexOf("video/") === 0) {
			return (
				<video
					crossOrigin="anonymous"
					src={attachment.uris[0]}
					style={{ height: size || "15em", objectFit: "scale-down" }}
					controls
				></video>
			);
		} else {
			return <a href={attachment.uris[0]}>attachment</a>;
		}
	};

	const chatMessageFromSnikketMessage = (data) => {
		if (!data) return null;

		return new ChatMessage({
			id: data.serverId || data.localId, // Sometimes we don't know the serverId of a sent message
			status: MessageStatus.DeliveredToDevice,
			sender: new Sender({ id: data.senderId, type: SenderType.User }),
			direction: data.isIncoming()
				? MessageDirection.Incoming
				: MessageDirection.Outgoing,
			content: { body: data.html() },
			contentType: MessageContentType.TextHtml,
			createdTime: new Date(data.timestamp),
			data: data,
		});
	};

	return (
		<ChatContainer className={active && "active"}>
			<ConversationHeader>
				<ConversationHeader.Back onClick={() => navigate("../")} />
				<ConversationHeader.Content userName="Search Results" />
			</ConversationHeader>
			<div as={MessageList} className="cs-message-list">
				<Virtuoso
					key={`message-list-${searchParams.get("q")}`}
					followOutput={true}
					alignToBottom={true}
					data={searchMessageResults}
					itemContent={(index, g) => (
						<MessageGroup
							key={g.id}
							direction={g.direction}
							sender={g.sender?.id}
						>
							<AvatarWithPlaceholder
								as={Avatar}
								photoUri={getUser(g.sender?.id)?.avatar}
								placeholderUri={getUser(g.sender?.id)?.data?.placeholderUri}
								displayName={getUser(g.sender?.id)?.username}
							/>
							<MessageGroup.Messages>
								{g.messages.map(
									(
										m: ChatMessage<MessageContentType, borogove.ChatMessage>,
										mIdx,
									) => (
										<Message
											key={m.id}
											model={{
												direction: m.direction,
												position: "normal",
											}}
											className={
												m.content.body.length < 25 && !m.data.replyToMessage
													? "small"
													: ""
											}
										>
											<Message.Header
												className={messageMenus[m.id] ? "active" : ""}
											>
												<Button
													icon={<FontAwesomeIcon icon={faSquareCaretDown} />}
													onClick={(e) =>
														setMessageMenus({
															...messageMenus,
															[m.id]: e.currentTarget,
														})
													}
												/>
												<Menu
													open={!!messageMenus[m.id]}
													anchorEl={messageMenus[m.id]}
													onClose={() =>
														setMessageMenus({
															...messageMenus,
															[m.id]: undefined,
														})
													}
												>
													<MenuItem
														onClick={() => {
															navigate(
																href("../chats/:chatId", {
																	chatId: m.data?.chatId(),
																}) + `#message:${m.id}`,
															);
															setMessageMenus({
																...messageMenus,
																[m.id]: undefined,
															});
														}}
													>
														View in Context
													</MenuItem>
												</Menu>
											</Message.Header>
											<Message.CustomContent>
												{m.data?.replyToMessage && (
													<>
														<Button
															icon={<FontAwesomeIcon icon={faReply} />}
															onClick={() =>
																navigate(
																	href("../chats/:chatId", {
																		chatId: m.data?.chatId(),
																	}) +
																		`#message:${m.data.replyToMessage.serverId}`,
																)
															}
														>
															{
																getUser(m.data.replyToMessage.senderId)
																	?.username
															}
														</Button>
														<blockquote className="u-in-reply-to">
															{messageContent(
																chatMessageFromSnikketMessage(
																	m.data.replyToMessage,
																),
															)}
														</blockquote>
													</>
												)}
												{messageContent(m)}
												<div className="meta">
													<div>
														{m.data?.threadId && m.data?.threadIcon && (
															<img
																src={m.data.threadIcon()}
																alt={
																	"thread " + m.data.threadId.substring(0, 5)
																}
																className="thread"
															/>
														)}
														{m.data?.timestamp &&
															mIdx >= g.messages.length - 1 && (
																<time dateTime={m.data?.timestamp}>
																	{new Date(m.data?.timestamp).toLocaleString(
																		[],
																		{ dateStyle: "short", timeStyle: "short" },
																	)}
																</time>
															)}
														{m.data?.versions?.length > 0 && (
															<FontAwesomeIcon
																icon={faPencil}
																title={
																	"Edited " +
																	(m.data.versions.length - 1) +
																	" times"
																}
															/>
														)}
													</div>

													<div className="v-card sender">
														{getUser(g.sender?.id)?.username}
													</div>
												</div>
											</Message.CustomContent>
										</Message>
									),
								)}
							</MessageGroup.Messages>
						</MessageGroup>
					)}
				/>
			</div>
		</ChatContainer>
	);
};
