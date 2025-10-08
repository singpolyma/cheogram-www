import { useState, useEffect, useRef, useCallback, useContext } from "react";
import { uuidv7 } from "uuidv7";
import DOMPurify from "dompurify";
import emojiData from "@emoji-mart/data";
import Picker from "@emoji-mart/react";
import { useNavigate, useLocation, useOutletContext } from "react-router";

import {
	CircularProgress,
	Menu,
	MenuItem,
	ListItemIcon,
	Popover,
} from "@mui/material";
import {
	Button,
	AddUserButton,
	Avatar,
	ChatContainer,
	ConversationHeader,
	MessageGroup,
	Message,
	MessageList,
	MessageInput,
	TypingIndicator,
} from "@chatscope/chat-ui-kit-react";
import CallMissed from "@mui/icons-material/CallMissed";
import CallMade from "@mui/icons-material/CallMade";
import CallReceived from "@mui/icons-material/CallReceived";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
	faPencil,
	faPhone,
	faVideo,
	faClock,
	faCheck,
	faCheckDouble,
	faSquareCaretDown,
	faPenToSquare,
	faReply,
	faFaceSmile,
	faAnglesDown,
	faShareNodes,
	faEllipsisVertical,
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
import { SettingsContext } from "./Settings";
import { Virtuoso } from "react-virtuoso";

import * as borogove from "borogove";

borogove.Config.relativeHashUri = true;
DOMPurify.setConfig({ FORBID_TAGS: ["style"] });

function shortDateTimeOnlyToday(date: Date) {
	const today =
		new Date().toLocaleString([], { dateStyle: "short" }) ===
		date.toLocaleString([], { dateStyle: "short" });
	return date.toLocaleString([], {
		dateStyle: today ? undefined : "short",
		timeStyle: "short",
	});
}

function escapeHtml(unsafe) {
	return unsafe
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

export const Chat = () => {
	const { enterIsSend } = useContext(SettingsContext);
	const navigate = useNavigate();
	const { active } = useOutletContext<{ active: boolean }>();

	const {
		currentMessages,
		activeConversation,
		sendMessage,
		getUser,
		currentMessage,
		setCurrentMessage,
		sendTyping,
		service,
		removeMessagesFromConversation,
		currentUser,
	} = useChat();

	const snikketService = service as SnikketChatService;

	const [attachments, setAttachments] = useState({});
	const [attachmentProgress, setAttachmentProgress] = useState(false);
	const [currentThread, setCurrentThread] = useState({});
	const [editing, setEditing] = useState(null);
	const [replyTo, setReplyTo] = useState(null);
	const [readUpTo, setReadUpTo] = useState(undefined);
	const [reactionPopovers, setReactionPopovers] = useState({});
	const [messageMenus, setMessageMenus] = useState({});
	const [editChatName, setEditChatName] = useState(false);
	const previousConversation = useRef(null);
	const currentlyShowing = useRef([]);
	const inputRef = useRef<HTMLInputElement>();
	const messageListContainer = useRef(null);
	const messageList = useRef(null);

	useEffect(() => {
		if (
			activeConversation &&
			(currentMessages.length < 1 ||
				(activeConversation.data?.loadedToEnd && currentMessages.length < 50))
		) {
			snikketService.loadMessagesBefore(activeConversation.id);
		}
		if (
			previousConversation.current &&
			activeConversation?.id !== previousConversation.current.id
		) {
			const prevData = previousConversation.current.data || {};
			delete prevData.jumpToIndex;
			prevData?.chat?.setActive(false, prevData?.currentThread);
			if (
				Number.MAX_SAFE_INTEGER - (prevData?.scrollRange?.endIndex || 0) <
				2
			) {
				delete prevData.scrollRange;
				prevData.loadedToEnd = false;
				removeMessagesFromConversation(previousConversation.current.id);
			}
		}
		const upTo = activeConversation?.data?.chat?.readUpTo();
		setReadUpTo(
			upTo !== activeConversation?.data?.chat?.lastMessageId()
				? upTo
				: undefined,
		);
		activeConversation?.data?.chat?.setActive(
			true,
			activeConversation?.data?.currentThread,
		);
		setReactionPopovers({});
		setMessageMenus({});
		if (editing) {
			clearAttachments();
			setCurrentMessage("");
			setEditing(null);
		}
		setReplyTo(null);
		if (previousConversation.current) {
			previousConversation.current.draft = currentMessage;
		}
		setCurrentMessage(activeConversation?.draft || "");
		if (activeConversation) {
			activeConversation.draft = "";
		}
		setEditChatName(false);
		previousConversation.current = activeConversation;
	}, [activeConversation]);

	const setSelectedThread = (threadId: string) => {
		if (!activeConversation || !activeConversation.data) return;
		activeConversation.data.currentThread = threadId;
		activeConversation.data?.chat?.setActive(
			true,
			activeConversation.data?.currentThread,
		);
		setCurrentThread({ ...currentThread, [activeConversation.id]: threadId });
	};

	const avatarClick = (group: MessageGroupData) => {
		const user = getUser(group.sender?.id);
		setSelectedThread(
			(group.messages[0]?.data as borogove.ChatMessage)?.threadId,
		);
		const matchData = currentMessage.match(/^([^:]+):/);
		if (matchData) {
			setCurrentMessage(
				matchData[1] +
					", <span class='h-card'>" +
					escapeHtml(user.username) +
					"</span>: " +
					currentMessage.replace(/^[^:]+:/, ""),
			);
		} else {
			setCurrentMessage(
				"<span class='h-card'>" +
					escapeHtml(user.username) +
					"</span>: " +
					currentMessage,
			);
		}
		inputRef.current?.focus();
	};

	const location = useLocation();
	const toggleDetails = useCallback(() => {
		if (location.pathname.endsWith("/details")) {
			navigate(location.pathname.replace(/\/details$/, ""));
		} else {
			navigate("./details");
		}
	}, [location, navigate]);

	const handleChangeNode = (el: Node, index: number) => {
		const conversation = activeConversation?.id;
		if (el instanceof HTMLImageElement) {
			(async function () {
				let attachment;
				if (el.src.startsWith("http")) {
					let mime = "image/*";
					let size = null;
					try {
						// Unfortunately this requires CORS and there is no way to get this data from the HTMLImageElement
						// We also don't compute hashes, which we could if the fetch works but otherwise can't
						const response = await fetch(el.src, { method: "HEAD" });
						mime = response.headers.get("content-type");
						size = response.headers.get("content-length");
					} catch {}
					attachment = new borogove.ChatAttachment(
						el.src.split("/").pop(),
						mime,
						size,
						[el.src],
						[],
					);
				} else {
					const response = await fetch(el.src);
					const blob = await response.blob();
					const file = new File([blob], "data", { type: blob.type });
					setAttachmentProgress(true);
					attachment = await snikketService.prepareAttachment(file);
					setAttachmentProgress(false);
				}
				attachments[conversation] = (attachments[conversation] || []).concat([
					{ attachment: attachment, uri: el.src },
				]);
				setAttachments({ ...attachments });
			})();
			return "";
		} else if (
			el instanceof HTMLDivElement &&
			(el.className.match(/__/) ||
				el.attributes.length < 1 ||
				!!el.style.whiteSpaceCollapse)
		) {
			return (
				(index > 0 ? "<br>" : "") +
				Array.from(el.childNodes)
					.map(handleChangeNode)
					.join("")
					.replace("\n", "")
			);
		} else if (
			el instanceof HTMLSpanElement &&
			(el.className.match(/__/) ||
				el.attributes.length < 1 ||
				!!el.style.whiteSpaceCollapse)
		) {
			return Array.from(el.childNodes).map(handleChangeNode).join("");
		} else if (el instanceof Element) {
			const outer = el.outerHTML;
			const startTag = outer.substring(0, outer.indexOf(">") + 1);
			const hasEndTag = outer.endsWith(
				"</" + el.nodeName.toLocaleLowerCase() + ">",
			);
			return (
				startTag +
				Array.from(el.childNodes).map(handleChangeNode).join("") +
				(hasEndTag ? "</" + el.nodeName.toLowerCase() + ">" : "")
			);
		} else {
			return new XMLSerializer().serializeToString(el);
		}
	};

	const handleChange = (
		innerHTML: string,
		textContent: string,
		innerText: string,
		content: NodeList,
	) => {
		// NOTE: innerHTML sometimes has trailing <br> or is just <br> when it should be blank
		// Send typing indicator to the active conversation
		// You can call this method on each onChange event
		// because sendTyping method can throttle sending this event
		// So typing event will not be send to often to the server
		// NOTE: \u002b is a silly hack to work around https://github.com/chatscope/chat-ui-kit-react/issues/136
		let html = "";
		content.forEach((el, index) => {
			html += handleChangeNode(el, index);
		});
		// Unfortunately it seems chrome sticks your cursor at the end due to the following
		// if you shift+enter in the middle
		html = html.replace(/^\u200b|\u200b$/, "").replace(/\n/, "<br>");
		setCurrentMessage(html === "<br>" ? "" : html);
		sendTyping({
			conversationId: activeConversation?.id,
			isTyping: true,
			userId: currentUser.id,
			content: textContent, // Note! Most often you don't want to send what the user types, as this can violate his privacy!
			throttle: true,
		});
	};

	const handleSend = (
		innerHTML: string,
		textContent: string,
		innerText: string,
		content: NodeList,
	) => {
		const isPlainText = Array.from(content).every(
			(node) =>
				node.nodeName === "#text" ||
				node.nodeName === "BR" ||
				(node instanceof HTMLSpanElement && node.className === "h-card"),
		);

		const body = (isPlainText ? innerText : innerHTML)
			.replace(/\n$/, "")
			.replace(/^\u200b|\u200b$/, "");
		const attaches = attachments[activeConversation?.id] || [];
		if (body.length < 1 && attaches.length < 1) return;
		const message = new ChatMessage({
			id: uuidv7(),
			content: { body: body },
			contentType: isPlainText
				? MessageContentType.TextPlain
				: MessageContentType.TextHtml,
			sender: new Sender({ id: currentUser.id, type: SenderType.User }),
			direction: MessageDirection.Outgoing,
			status: MessageStatus.Sent,
			data: {
				threadId: currentThread[activeConversation.id],
				attachments: attaches.map((x) => x.attachment),
				replyToMessage: replyTo?.data,
				// The library has a bug in the types where this must be undefined here
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
			} as any,
		});

		if (editing) {
			snikketService.correctMessage({
				editing,
				message,
				conversationId: activeConversation.id,
			});
			setCurrentMessage("");
			setEditing(null);
		} else {
			sendMessage({
				message,
				conversationId: activeConversation.id,
				senderId: currentUser.id,
				generateId: false,
			});
		}

		clearAttachments();
		setReplyTo(null);
	};

	const handleAttach = () => {
		const conversation = activeConversation?.id;
		if (!conversation) return;
		const input = document.createElement("input");
		input.type = "file";
		input.multiple = true;
		input.addEventListener("change", async () => {
			if (input.files.length < 1) return; // Nothing selected
			setAttachmentProgress(true);
			await Promise.all(
				Array.from(input.files).map((file) =>
					snikketService.prepareAttachment(file).then((attachment) => {
						attachments[conversation] = (
							attachments[conversation] || []
						).concat([
							{ attachment: attachment, uri: URL.createObjectURL(file) },
						]);
						setAttachments({ ...attachments });
					}),
				),
			);
			setAttachmentProgress(false);
		});
		input.click();
	};

	const removeAttachment = (toRemove) => {
		const conversation = activeConversation?.id;
		if (!conversation) return;
		URL.revokeObjectURL(toRemove.uri);
		setAttachments({
			...attachments,
			[conversation]: (attachments[conversation] || []).filter(
				(attachment) => attachment.uri !== toRemove.uri,
			),
		});
	};

	const clearAttachments = () => {
		const conversation = activeConversation?.id;
		if (!conversation) return;
		for (const attachment of attachments[conversation] || []) {
			URL.revokeObjectURL(attachment.uri);
		}
		setAttachments({ ...attachments, [conversation]: [] });
		setAttachmentProgress(false);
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

	const editMessage = (m) => {
		const content =
			m.contentType === MessageContentType.TextPlain
				? escapeHtml(m.content.body)
				: DOMPurify.sanitize(m.content.body);
		handleChange(
			content,
			"",
			"",
			new DOMParser().parseFromString(content, "text/html").childNodes,
		);
		attachments[activeConversation?.id] = (m.data?.attachments || []).map(
			(attachment) => ({ attachment: attachment, uri: attachment.uris[0] }),
		);
		setAttachments(attachments);
		setReplyTo(chatMessageFromSnikketMessage(m.data?.replyToMessage));
		setSelectedThread(m.data?.threadId);
		setEditing(m.data?.localId ?? m.id);
	};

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

	const renderCall = (m) => {
		const missedCall = m.callStatus() === "retract";
		const duration = m.callDuration();
		return (
			<div className="call">
				{missedCall && <CallMissed />}
				{!missedCall && m.isIncoming() && <CallReceived />}
				{!missedCall && !m.isIncoming() && <CallMade />}
				{duration && [
					"(",
					<time
						key={`callDuration-${m.id}`}
						dateTime={"PT0H" + duration.replace(/:/, "M") + "S"}
					>
						{duration}
					</time>,
					") · ",
				]}
				<time dateTime={m.timestamp}>
					{new Date(m.timestamp).toLocaleString([], { timeStyle: "short" })}
				</time>
			</div>
		);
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

	const toggleReaction = (m, reaction: borogove.Reaction) => {
		const myReaction = (m.data.reactions.get(reaction.key) || []).find(
			(r: borogove.Reaction) =>
				activeConversation.data.chat.getParticipantDetails(r.senderId).isSelf,
		);
		if (myReaction) {
			activeConversation.data.chat.removeReaction(m.data, myReaction);
		} else {
			activeConversation.data.chat.addReaction(m.data, reaction);
		}
	};

	const getTypingIndicator = () => {
		return activeConversation.typingUsers.items.map((typingUser) => {
			const typingUserId = typingUser.userId;
			// Check if typing user participates in the conversation
			if (
				typingUser.isTyping &&
				activeConversation.participantExists(typingUserId)
			) {
				const typingUserG = getUser(typingUserId);
				if (typingUserG) {
					return (
						<TypingIndicator
							key={`typing-${typingUserId}`}
							content={`${typingUserG.username} is typing`}
						/>
					);
				}
			}

			return null;
		});
	};

	const renderReaction = (reaction) => {
		return reaction.render(
			(text) => text,
			(alt, uri) => <img crossOrigin="anonymous" alt={alt} src={uri} />,
		);
	};

	const canShare = (m) => {
		return navigator.canShare && navigator.canShare(shareData(m));
	};

	const share = (m) => {
		navigator.share(shareData(m));
	};

	const shareData = (m) => {
		const data: ShareData = { text: m.data?.text };
		if (m.data?.attachments?.length === 1) {
			data.url = m.data.attachments[0].uris[0];
		} else if (m.data?.attachments?.length > 1) {
			for (const attach of m.data.attachments) {
				data.text += "\n" + attach.uris[0];
			}
		}
		return data;
	};

	const waitForImagesLoaded = useCallback(() => {
		const content = messageListContainer.current;
		if (!content) return Promise.resolve();

		const images = content.getElementsByTagName("img");
		if (images.length === 0) return Promise.resolve();

		const promises = Array.from(images).map((img: HTMLImageElement) => {
			if (img.complete) return Promise.resolve();
			return new Promise((resolve) => {
				img.onload = resolve;
				img.onerror = resolve;
			});
		});

		return Promise.all(promises);
	}, []);

	const onYReachStart = () => {
		snikketService.loadMessagesBefore(activeConversation.id);
	};

	const onYReachEnd = () => {
		snikketService.loadMessagesAfter(activeConversation.id);
	};

	const onItemsRendered = (items) => {
		currentlyShowing.current = items;
	};

	let jumpTo = null;
	if (activeConversation?.data?.jumpToIndex) {
		jumpTo = activeConversation.data.jumpToIndex;
		// messageList?.current?.scrollToIndex({ index: jumpTo });
	}

	const jumpToBottom = () => {
		if (activeConversation?.data?.loadedToEnd && messageList.current) {
			messageList.current.scrollToIndex({ index: Number.MAX_SAFE_INTEGER });
		} else if (activeConversation) {
			removeMessagesFromConversation(activeConversation.id);
			snikketService.loadMessagesBefore(activeConversation.id);
		}
	};

	const [atBottom, setAtBottom] = useState(true);
	const onMessagesRangeChanged = (range) => {
		activeConversation.data = {
			...activeConversation?.data,
			scrollRange: { ...range },
		};
		const stillAtBottom =
			Number.MAX_SAFE_INTEGER -
				(activeConversation?.data?.scrollRange?.endIndex || 0) <
			2;
		if (atBottom !== stillAtBottom) setAtBottom(stillAtBottom);
	};

	useEffect(() => {
		if (atBottom) {
			(async () => {
				await waitForImagesLoaded();
				messageList.current?.scrollToIndex({ index: Number.MAX_SAFE_INTEGER });
			})();
		}
	}, [currentMessages.slice(-1)?.[0]?.messages, atBottom]);

	// Navigated here by URL by the state hasn't been updated yet
	if (!activeConversation) return <div />;

	if (!document.hidden || !document.hasFocus()) {
		const showingMessages = currentlyShowing.current.findLast((g) =>
			g.data?.messages?.findLast((m) => m.data.serverId),
		)?.data?.messages;
		const mostRecentMessage = showingMessages
			? showingMessages.findLast((m) => m.data.serverId)?.data
			: null;
		if (mostRecentMessage !== null && mostRecentMessage !== undefined) {
			setTimeout(async () => {
				activeConversation.data.chat.markReadUpTo(mostRecentMessage);
				activeConversation.data.notifications?.forEach((notif) =>
					notif.close(),
				);
				activeConversation.data.notifications = [];
				if (navigator.serviceWorker) {
					const serviceWorkerRegistration = await navigator.serviceWorker.ready;
					if (serviceWorkerRegistration.getNotifications) {
						const notifs = await serviceWorkerRegistration.getNotifications({
							tag: snikketService.accountId() + ">" + activeConversation.id,
						});
						notifs.forEach((notif) => notif.close());
					}
				}
			}, 0);
		}
	}

	return (
		<ChatContainer className={active && "active"}>
			<ConversationHeader>
				<ConversationHeader.Back onClick={() => navigate("../")} />
				<AvatarWithPlaceholder
					as={Avatar}
					photoUri={activeConversation?.data?.chat?.getPhoto()}
					placeholderUri={activeConversation?.data?.chat?.getPlaceholder()}
					displayName={activeConversation?.data?.chat?.getDisplayName()}
					onClick={() => toggleDetails()}
					style={{ cursor: "pointer" }}
				/>
				<ConversationHeader.Content
					userName={activeConversation?.data?.chat?.getDisplayName()}
					onClick={() => !editChatName && toggleDetails()}
					style={{ cursor: "pointer" }}
				>
					{!editChatName ? undefined : (
						<input
							type="text"
							defaultValue={activeConversation?.data?.chat?.getDisplayName()}
							autoFocus={true}
							onBlur={() => setEditChatName(false)}
							onKeyPress={(e) => {
								if (e.key === "Enter") {
									activeConversation?.data?.chat?.setDisplayName(
										e.currentTarget.value,
									);
									setEditChatName(false);
								}
							}}
						/>
					)}
				</ConversationHeader.Content>
				<ConversationHeader.Actions>
					{activeConversation.data.chat && (
						<Button
							title="Edit chat name"
							icon={<FontAwesomeIcon icon={faPencil} />}
							onClick={() => setEditChatName(true)}
						/>
					)}
					{!activeConversation.data.chat.isTrusted() && (
						<AddUserButton
							title="Trust this chat"
							onClick={() => {
								activeConversation.data.chat.setTrusted(true);
								activeConversation.data.chat.bookmark();
							}}
						/>
					)}
					{activeConversation.data.chat.callStatus() ===
						borogove.CallStatus.NoCall &&
						activeConversation.data.chat.canVideoCall() && (
							<Button
								title="Start video call"
								icon={
									<FontAwesomeIcon
										icon={faVideo}
										onClick={() =>
											activeConversation.data.chat.startCall(true, true)
										}
									/>
								}
							/>
						)}
					{activeConversation.data.chat.callStatus() ===
						borogove.CallStatus.NoCall &&
						activeConversation.data.chat.canAudioCall() && (
							<Button
								title="Start audio call"
								icon={
									<FontAwesomeIcon
										icon={faPhone}
										onClick={() =>
											activeConversation.data.chat.startCall(true, false)
										}
									/>
								}
							/>
						)}
					<Button
						title="Show chat details"
						icon={<FontAwesomeIcon icon={faEllipsisVertical} />}
						onClick={() => toggleDetails()}
					/>
				</ConversationHeader.Actions>
			</ConversationHeader>
			<div
				as={MessageList}
				className="cs-message-list"
				ref={messageListContainer}
			>
				<Virtuoso
					key={`message-list-${activeConversation.id}-${jumpTo}`}
					ref={messageList}
					followOutput={true}
					alignToBottom={true}
					startReached={onYReachStart}
					endReached={onYReachEnd}
					rangeChanged={onMessagesRangeChanged}
					itemsRendered={onItemsRendered}
					firstItemIndex={Number.MAX_SAFE_INTEGER - currentMessages.length}
					initialTopMostItemIndex={
						jumpTo
							? jumpTo
							: (activeConversation?.data?.scrollRange?.startIndex || -1) >= 0
								? currentMessages.length -
									(Number.MAX_SAFE_INTEGER -
										(activeConversation?.data?.scrollRange?.startIndex || 0))
								: { index: "LAST" }
					}
					data={currentMessages}
					itemContent={(index, g) => (
						<MessageGroup
							key={g.id}
							direction={g.direction}
							sender={g.sender?.id}
						>
							{(activeConversation.participants.length > 2 ||
								(g.sender?.id !== activeConversation.id &&
									g.direction === MessageDirection.Incoming)) && (
								<AvatarWithPlaceholder
									as={Avatar}
									photoUri={getUser(g.sender?.id)?.avatar}
									placeholderUri={getUser(g.sender?.id)?.data?.placeholderUri}
									displayName={getUser(g.sender?.id)?.username}
									onClick={() => avatarClick(g)}
								/>
							)}
							<MessageGroup.Messages>
								{g.messages.map(
									(
										m: ChatMessage<MessageContentType, borogove.ChatMessage>,
										mIdx,
									) =>
										m.data?.type === borogove.MessageType.MessageCall ? (
											renderCall(m.data)
										) : (
											<Message
												onClick={() => setSelectedThread(m.data?.threadId)}
												key={m.id}
												model={{
													direction: m.direction,
													position: "normal",
												}}
												className={
													(m.id === readUpTo ? "read-up-to" : m.id) +
													" " +
													(m.content.body.length < 25 && !m.data.replyToMessage
														? "small"
														: "")
												}
											>
												<Message.Header
													className={messageMenus[m.id] ? "active" : ""}
												>
													<Button
														title="Open message menu"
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
																setReplyTo(m);
																setSelectedThread(m.data?.threadId);
																setMessageMenus({
																	...messageMenus,
																	[m.id]: undefined,
																});
															}}
														>
															<ListItemIcon>
																<FontAwesomeIcon icon={faReply} />
															</ListItemIcon>
															Reply
														</MenuItem>
														<MenuItem
															onClick={() => {
																setReactionPopovers({
																	...reactionPopovers,
																	[m.id]: messageMenus[m.id],
																});
																setMessageMenus({
																	...messageMenus,
																	[m.id]: undefined,
																});
															}}
														>
															<ListItemIcon>
																<FontAwesomeIcon icon={faFaceSmile} />
															</ListItemIcon>
															React
														</MenuItem>
														{m.direction === MessageDirection.Outgoing && (
															<MenuItem
																onClick={() => {
																	editMessage(m);
																	setMessageMenus({
																		...messageMenus,
																		[m.id]: undefined,
																	});
																}}
															>
																<ListItemIcon>
																	<FontAwesomeIcon icon={faPenToSquare} />
																</ListItemIcon>
																Edit
															</MenuItem>
														)}
														{canShare(m) && (
															<MenuItem
																onClick={() => {
																	share(m);
																	setMessageMenus({
																		...messageMenus,
																		[m.id]: undefined,
																	});
																}}
															>
																<ListItemIcon>
																	<FontAwesomeIcon icon={faShareNodes} />
																</ListItemIcon>
																Share
															</MenuItem>
														)}
													</Menu>
													<Popover
														open={!!reactionPopovers[m.id]}
														anchorEl={reactionPopovers[m.id]}
														onClose={() =>
															setReactionPopovers({
																...reactionPopovers,
																[m.id]: undefined,
															})
														}
													>
														<Picker
															data={emojiData}
															maxFrequentRows={1}
															onEmojiSelect={(emoji) => {
																toggleReaction(
																	m,
																	borogove.Reaction.unicode(emoji.native),
																);
																setReactionPopovers({
																	...reactionPopovers,
																	[m.id]: undefined,
																});
															}}
														/>
													</Popover>
												</Message.Header>
												<Message.CustomContent>
													{m.data?.replyToMessage && (
														<>
															<Button
																title="Jump to parent"
																icon={<FontAwesomeIcon icon={faReply} />}
																onClick={() =>
																	snikketService.jumpTo(
																		activeConversation.id,
																		m.data.replyToMessage.serverId,
																		m.data.replyToMessage.timestamp,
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
																		{shortDateTimeOnlyToday(
																			new Date(m.data?.timestamp),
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
															{m.direction === MessageDirection.Outgoing &&
																m.status === MessageStatus.Pending && (
																	<FontAwesomeIcon
																		icon={faClock}
																		title="Waiting..."
																	/>
																)}
															{m.direction === MessageDirection.Outgoing &&
																m.status === MessageStatus.Sent && (
																	<FontAwesomeIcon
																		icon={faClock}
																		title="Sending..."
																	/>
																)}
															{m.direction === MessageDirection.Outgoing &&
																m.status === MessageStatus.DeliveredToCloud && (
																	<FontAwesomeIcon
																		icon={faCheck}
																		title="Sent"
																	/>
																)}
															{m.direction === MessageDirection.Outgoing &&
																m.status ===
																	MessageStatus.DeliveredToDevice && (
																	<FontAwesomeIcon
																		icon={faCheckDouble}
																		title="Received"
																	/>
																)}
															{m.direction === MessageDirection.Outgoing &&
																m.status === MessageStatus.Seen && (
																	<FontAwesomeIcon
																		icon={faCheckDouble}
																		title="Seen"
																		style={{
																			fill: "var(--color-primary)",
																		}}
																	/>
																)}
														</div>

														{(!activeConversation ||
															activeConversation.participants.length > 2 ||
															g.sender?.id !== activeConversation.id) &&
															mIdx >= g.messages.length - 1 &&
															g.direction === MessageDirection.Incoming && (
																<div className="v-card sender">
																	{getUser(g.sender?.id)?.username}
																</div>
															)}
													</div>
												</Message.CustomContent>
												<Message.Footer className="reactions">
													{activeConversation &&
														[...(m.data?.reactions?.entries() || [])].map(
															([key, reactions]) => (
																<Button
																	border
																	onClick={() =>
																		toggleReaction(
																			m,
																			reactions.find(
																				(r) => r.senderId === currentUser.id,
																			) || reactions[0],
																		)
																	}
																	key={m.id + ":reaction:" + key}
																	className={
																		reactions.find(
																			(r) => r.senderId === currentUser.id,
																		)
																			? "reaction mine"
																			: "reaction"
																	}
																	title={reactions
																		.map(
																			(r) =>
																				activeConversation.data.chat.getParticipantDetails(
																					r.senderId,
																				).displayName +
																				" @ " +
																				shortDateTimeOnlyToday(
																					new Date(r.timestamp),
																				),
																		)
																		.join("\n")}
																>
																	{renderReaction(reactions[0])}{" "}
																	{" " + reactions.length}
																</Button>
															),
														)}
												</Message.Footer>
											</Message>
										),
								)}
							</MessageGroup.Messages>
						</MessageGroup>
					)}
				/>
				{getTypingIndicator()}
				<Button
					title="Jump to bottom"
					className={"jump-to-bottom " + (atBottom ? "" : "visible")}
					icon={
						<FontAwesomeIcon
							icon={faAnglesDown}
							onClick={() => jumpToBottom()}
						/>
					}
				/>
			</div>

			<div as={MessageInput} style={{ borderTop: "1px solid #d1dbe3" }}>
				{replyTo && (
					<div style={{ borderBottom: "2px dotted #d1dbe3", padding: "1em" }}>
						{replyTo.contentType === MessageContentType.TextHtml && (
							<Message.HtmlContent
								html={DOMPurify.sanitize(replyTo.content.body)}
							/>
						)}
						{replyTo.contentType === MessageContentType.TextPlain && (
							<Message.TextContent text={replyTo.content.body} />
						)}
						{replyTo.data?.attachments?.map((attachment) =>
							attachmentContent(attachment, "5em"),
						)}
					</div>
				)}
				{attachmentProgress && <CircularProgress />}
				{(attachments[activeConversation?.id] || []).map((attachment) => (
					<img
						crossOrigin="anonymous"
						key={attachment.attachment.uri}
						src={attachment.uri}
						alt={attachment.attachment.name}
						style={{ maxHeight: "3em" }}
						onClick={() => removeAttachment(attachment)}
					/>
				))}
				<div>
					{replyTo && (
						<Button
							onClick={() => {
								setReplyTo(null);
								setSelectedThread(null);
							}}
						>
							cancel reply
						</Button>
					)}
					{editing && (
						<Button
							onClick={() => {
								setEditing(null);
								setCurrentMessage("");
								clearAttachments();
							}}
						>
							cancel editing
						</Button>
					)}
				</div>
				<div style={{ display: "flex", flexDirection: "row" }}>
					<Button
						onClick={() => setSelectedThread(uuidv7())}
						border
						title="Thread to send this message to, tap to start new"
						style={{ fontSize: "1rem" }}
						icon={
							<img
								src={
									currentThread[activeConversation?.id]
										? borogove.Identicon.svg(
												currentThread[activeConversation?.id],
											)
										: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' height='0' width='0'/>"
								}
								alt="Thread icon"
								style={{ width: "1em", height: "1em" }}
							/>
						}
					/>
					<MessageInput
						ref={inputRef}
						fancyScroll={false}
						autoFocus={true}
						key={"MessageInput" + activeConversation?.id}
						value={currentMessage || "\u200b"}
						onChange={handleChange}
						sendDisabled={
							currentMessage.length === 0 &&
							(attachments[activeConversation?.id] || []).length === 0
						}
						sendOnReturnDisabled={!enterIsSend}
						onSend={handleSend}
						onAttachClick={handleAttach}
						attachButton={true}
						placeholder="Send message"
						style={{ flex: 1, borderTop: 0, flexShrink: "initital" }}
					/>
				</div>
			</div>
		</ChatContainer>
	);
};
