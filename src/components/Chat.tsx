import * as borogove from "borogove";
import DOMPurify from "dompurify";
import Fuse from "fuse.js";
import QuillInner from "quill";
import { CircularProgress, Divider } from "@mui/material";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Mention } from "quill-mention";
import { Quill } from "./Quill";
import { Virtuoso } from "react-virtuoso";
import { useNavigate, useLocation, useOutletContext } from "react-router";
import { useState, useEffect, useRef, useCallback, useContext } from "react";
import { uuidv7 } from "uuidv7";
import {
	Button,
	AttachmentButton,
	AddUserButton,
	Avatar,
	ChatContainer,
	ConversationHeader,
	MessageGroup,
	Message,
	MessageList,
	MessageInput,
	SendButton,
	TypingIndicator,
} from "@chatscope/chat-ui-kit-react";
import {
	faPencil,
	faPhone,
	faVideo,
	faAnglesDown,
	faEllipsisVertical,
} from "@fortawesome/free-solid-svg-icons";
import {
	useChat,
	ChatMessage,
	Conversation,
	MessageContentType,
	MessageDirection,
	MessageStatus,
	MessageGroup as MessageGroupData,
	Sender,
	SenderType,
} from "@chatscope/use-chat";

import { SnikketChatService } from "../SnikketChatService";
import { AvatarWithPlaceholder } from "./AvatarWithPlaceholder";
import { MessageBubble, attachmentContent } from "./MessageBubble";
import { CallMessage } from "./CallMessage";
import { SettingsContext } from "./Settings";
import { useEffectEvent } from "../util";

borogove.Config.relativeHashUri = true;
DOMPurify.setConfig({ FORBID_TAGS: ["style"] });

function escapeHtml(unsafe) {
	return unsafe
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

export const Chat = () => {
	const { enterIsSend, richTextToolbar } = useContext(SettingsContext);
	const navigate = useNavigate();
	const { active } = useOutletContext<{ active: boolean }>();

	const {
		currentMessages,
		activeConversation,
		sendMessage,
		getUser,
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
	const [editChatName, setEditChatName] = useState(false);
	const [sendDisabled, setSendDisabled] = useState(true);
	const [atBottom, setAtBottom] = useState(true);
	const currentlyShowing = useRef([]);
	const inputRef = useRef<QuillInner>();
	const messageListContainer = useRef(null);
	const messageList = useRef(null);

	const clearAttachments = () => {
		const conversation = activeConversation ? activeConversation.id : null;
		if (!conversation) return;
		for (const attachment of attachments[conversation] || []) {
			URL.revokeObjectURL(attachment.uri);
		}
		setAttachments({ ...attachments, [conversation]: [] });
		setAttachmentProgress(false);
	};

	const updateSendDisabled = () => {
		if (!activeConversation) return;

		const newValue =
			(inputRef.current?.getLength() || 0) < 2 &&
			(attachments[activeConversation.id] || []).length === 0;
		if (newValue !== sendDisabled) setSendDisabled(newValue);
	};

	const newActiveConversation = useEffectEvent((conversation: Conversation) => {
		setAtBottom(!conversation?.data?.jumpToIndex);
		if (
			conversation &&
			(currentMessages.length < 1 ||
				(conversation.data?.loadedToEnd && currentMessages.length < 50))
		) {
			snikketService.loadMessagesBefore(conversation.id);
		}
		const upTo = conversation?.data?.chat?.readUpTo();
		setReadUpTo(
			upTo !== conversation?.data?.chat?.lastMessageId() ? upTo : undefined,
		);
		conversation?.data?.chat?.setActive(
			true,
			conversation?.data?.currentThread,
		);
		if (editing) {
			clearAttachments();
			setEditing(null);
		}
		setReplyTo(null);
		inputRef.current?.setContents(conversation?.data?.draft);
		setEditChatName(false);
		updateSendDisabled();
	});

	const cleanupConversation = useEffectEvent((conversation: Conversation) => {
		const prevData = conversation.data || {};
		delete prevData.jumpToIndex;
		prevData?.chat?.setActive(false, prevData?.currentThread);
		if (Number.MAX_SAFE_INTEGER - (prevData?.scrollRange?.endIndex || 0) < 2) {
			delete prevData.scrollRange;
			prevData.loadedToEnd = false;
			removeMessagesFromConversation(conversation.id);
		}
	});

	useEffect(() => {
		newActiveConversation(activeConversation);

		return () => {
			if (!activeConversation) return;
			cleanupConversation(activeConversation);
		};
	}, [activeConversation]);

	useEffect(() => {
		if (inputRef.current) {
			inputRef.current.focus();
			inputRef.current.setSelection(inputRef.current.getLength());
		}
	}, [inputRef, activeConversation]);

	const setSelectedThread = (threadId: string) => {
		if (!activeConversation || !activeConversation.data) return;
		snikketService.attachKeysToActiveConversation({ threadId });
		activeConversation.data?.chat?.setActive(
			true,
			activeConversation.data?.currentThread,
		);
		setCurrentThread({ ...currentThread, [activeConversation.id]: threadId });
	};

	const avatarClick = (group: MessageGroupData) => {
		const mention = inputRef.current.getModule("mention") as Mention;
		const user = getUser(group.sender?.id);
		setSelectedThread(
			(group.messages[0]?.data as borogove.ChatMessage)?.threadId,
		);

		const sel = inputRef.current.getSelection();
		const colonBefore = inputRef.current.getText(sel.index - 2, 2).indexOf(":");
		if (inputRef.current.getLength() < 2) {
			mention.insertItem(
				{ denotationChar: "@", id: user.id, value: user.username },
				true,
				{ spaceAfterInsert: false },
			);
			inputRef.current.insertText(inputRef.current.getLength() - 1, ": ");
		} else if (inputRef.current.getText(sel.index, 2).indexOf(":") >= 0) {
			inputRef.current.insertText(sel.index, ", ");
			inputRef.current.setSelection(sel.index + 2);
			mention.insertItem(
				{ denotationChar: "@", id: user.id, value: user.username },
				true,
				{ spaceAfterInsert: false },
			);
		} else if (colonBefore >= 0) {
			const start = inputRef.current.getLength() - 1 - (2 - colonBefore);
			inputRef.current.insertText(start, ", ");
			inputRef.current.setSelection(start + 2);
			mention.insertItem(
				{ denotationChar: "@", id: user.id, value: user.username },
				true,
				{ spaceAfterInsert: false },
			);
			inputRef.current.setSelection(sel.index + 3);
		} else {
			mention.insertItem(
				{ denotationChar: "@", id: user.id, value: user.username },
				true,
			);
		}
	};

	const location = useLocation();
	const toggleDetails = useCallback(() => {
		if (location.pathname.endsWith("/details")) {
			navigate(location.pathname.replace(/\/details$/, ""));
		} else {
			navigate("./details");
		}
	}, [location, navigate]);

	const handleChange = () => {
		if (!activeConversation) return;

		updateSendDisabled();
		sendTyping({
			conversationId: activeConversation.id,
			isTyping: true,
			userId: currentUser.id,
			content: inputRef.current?.getText(),
			throttle: true,
		});

		const txt = (inputRef.current?.getText() || "").replace(/\s*\n/, "");
		snikketService.setDraft(txt, inputRef.current?.getContents());
	};

	const mentionHandler = (searchTerm, renderList, mentionChar) => {
		if (!activeConversation) return;

		const participants =
			activeConversation?.data?.chat?.getParticipants() || [];
		const possibleMentions = participants.map((p) => ({
			id: p,
			value: activeConversation.data.chat.getParticipantDetails(p).displayName,
		}));
		if (mentionChar === "@" && participants.length > 2) {
			renderList(
				new Fuse(possibleMentions, {
					useExtendedSearch: true,
					keys: ["value"],
				})
					.search(searchTerm)
					.map((x) => x.item),
			);
		} else {
			renderList([]);
		}
	};

	const getXHTML = () => {
		const html = inputRef.current.getSemanticHTML().replace(/&nbsp;/g, " "); // Quill replaces *every* space with nbsp...
		const doc = new DOMParser().parseFromString(html, "text/html");
		return new XMLSerializer().serializeToString(doc);
	};

	const handleSend = () => {
		if (!activeConversation) return;

		const isPlainText = inputRef.current
			.getContents()
			.ops.every((op) => !op.attributes && typeof op.insert !== "object");

		const body = isPlainText
			? inputRef.current.getText().replace(/\n$/, "")
			: getXHTML();
		const attaches = attachments[activeConversation.id] || [];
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
			setEditing(null);
		} else {
			sendMessage({
				message,
				conversationId: activeConversation.id,
				senderId: currentUser.id,
				generateId: false,
			});
		}

		inputRef.current.setText("");
		clearAttachments();
		setReplyTo(null);
	};

	const handleAttach = () => {
		if (!activeConversation) return;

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
		if (!activeConversation) return;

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

	const editMessage = (m) => {
		if (!activeConversation) return;

		const content =
			m.contentType === MessageContentType.TextPlain
				? escapeHtml(m.content.body)
				: DOMPurify.sanitize(m.content.body);
		setAttachments({
			...attachments,
			[activeConversation.id]: (m.data?.attachments || []).map(
				(attachment) => ({ attachment: attachment, uri: attachment.uris[0] }),
			),
		});
		setReplyTo(snikketService.fromBorogove(m.data?.replyToMessage));
		setSelectedThread(m.data?.threadId);
		setEditing(m.data?.localId ?? m.id);
		inputRef.current.clipboard.dangerouslyPasteHTML(content);
		inputRef.current.focus();
		inputRef.current.setSelection(inputRef.current.getLength());
	};

	const getTypingIndicator = () => {
		if (!activeConversation) return;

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
		if (!activeConversation) return;

		snikketService.loadMessagesBefore(activeConversation.id);
	};

	const onYReachEnd = () => {
		if (!activeConversation) return;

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
		if (!activeConversation) return;

		if (activeConversation?.data?.loadedToEnd && messageList.current) {
			messageList.current.scrollToIndex({ index: Number.MAX_SAFE_INTEGER });
		} else if (activeConversation) {
			removeMessagesFromConversation(activeConversation.id);
			snikketService.loadMessagesBefore(activeConversation.id);
		}
	};

	const onMessagesRangeChanged = (range) => {
		if (!activeConversation) return;

		snikketService.attachKeysToActiveConversation({
			scrollRange: { ...range },
		});
		const stillAtBottom =
			Number.MAX_SAFE_INTEGER -
				(activeConversation?.data?.scrollRange?.endIndex || 0) <
			2;
		if (atBottom !== stillAtBottom) setAtBottom(stillAtBottom);
	};

	const lastMessage = currentMessages.slice(-1)?.[0]?.messages;
	useEffect(() => {
		if (atBottom) {
			(async () => {
				await waitForImagesLoaded();
				messageList.current?.scrollToIndex({ index: Number.MAX_SAFE_INTEGER });
			})();
		}
	}, [lastMessage, atBottom, waitForImagesLoaded]);

	useEffect(() => {
		if (!activeConversation) return;

		if (!document.hidden || !document.hasFocus()) {
			const showingMessages = currentlyShowing.current.findLast((g) =>
				g.data?.messages?.findLast((m) => m.data?.serverId),
			)?.data?.messages;
			const mostRecentMessage = showingMessages
				? showingMessages.findLast((m) => m.data?.serverId)?.data
				: null;
			if (mostRecentMessage !== null && mostRecentMessage !== undefined) {
				setTimeout(async () => {
					activeConversation.data.chat.markReadUpTo(mostRecentMessage);
					activeConversation.data.notifications?.forEach((notif) =>
						notif.close(),
					);
					snikketService.attachKeysToActiveConversation({ notifications: [] });
					if (navigator.serviceWorker) {
						const serviceWorkerRegistration =
							await navigator.serviceWorker.ready;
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
	});

	const itemsToList = (currentMessages || []).map((g) => ({
		id: g.id,
		sender: g.sender,
		direction: g.direction,
		messages: g.messages.flatMap((m) =>
			m.id === readUpTo ? [m, "readUpToMarker"] : [m],
		),
	}));

	// Navigated here by URL but the state hasn't been updated yet
	if (!activeConversation) return <div />;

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
					firstItemIndex={Number.MAX_SAFE_INTEGER - itemsToList.length}
					initialTopMostItemIndex={
						jumpTo
							? jumpTo
							: (activeConversation?.data?.scrollRange?.startIndex || -1) >= 0
								? itemsToList.length -
									(Number.MAX_SAFE_INTEGER -
										(activeConversation?.data?.scrollRange?.startIndex || 0))
								: { index: "LAST" }
					}
					data={itemsToList}
					itemContent={(index, g: MessageGroupData) => (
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
									onMouseDown={(e) => e.preventDefault()}
									onClick={() => avatarClick(g)}
								/>
							)}
							<MessageGroup.Messages>
								{g.messages.map(
									(
										m:
											| ChatMessage<MessageContentType, borogove.ChatMessage>
											| "readUpToMarker",
										mIdx,
									) =>
										m === "readUpToMarker" ? (
											<Divider
												key="readUpToMarker"
												variant="middle"
												textAlign="center"
											>
												you read up to this point
											</Divider>
										) : m.data?.type === borogove.MessageType.MessageCall ? (
											<CallMessage key={m.id} m={m.data} />
										) : (
											<MessageBubble
												key={m.id}
												activeConversation={activeConversation}
												isLast={mIdx >= g.messages.length - 1}
												currentUser={currentUser}
												sender={getUser(g.sender?.id)}
												parentSender={
													m.data?.replyToMessage &&
													getUser(m.data.replyToMessage.senderId)
												}
												snikketService={snikketService}
												setSelectedThread={setSelectedThread}
												setReplyTo={setReplyTo}
												editMessage={editMessage}
												m={m}
												direction={g.direction}
											/>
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
								inputRef.current.setText("");
								clearAttachments();
							}}
						>
							cancel editing
						</Button>
					)}
				</div>
				<div
					style={{ display: "flex", flexDirection: "row" }}
					className="cs-message-input"
				>
					<div className="cs-message-input__tools">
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
						<AttachmentButton onClick={handleAttach} />
					</div>
					<Quill
						className="cs-message-input__content-editor-wrapper"
						ref={inputRef}
						toolbar={richTextToolbar}
						onTextChange={handleChange}
						enterIsSend={enterIsSend && handleSend}
						mentionHandler={mentionHandler}
						placeholder="Send message"
					/>
					<div className="cs-message-input__tools">
						<SendButton onClick={handleSend} disabled={sendDisabled} />
					</div>
				</div>
			</div>
		</ChatContainer>
	);
};
