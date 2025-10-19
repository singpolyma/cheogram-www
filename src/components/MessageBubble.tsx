import * as borogove from "borogove";
import DOMPurify from "dompurify";
import Picker from "@emoji-mart/react";
import emojiData from "@emoji-mart/data";
import { Button, Message } from "@chatscope/chat-ui-kit-react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Menu, MenuItem, ListItemIcon, Popover } from "@mui/material";
import { useState } from "react";
import {
	faPencil,
	faClock,
	faCheck,
	faCheckDouble,
	faSquareCaretDown,
	faPenToSquare,
	faReply,
	faFaceSmile,
	faShareNodes,
} from "@fortawesome/free-solid-svg-icons";
import {
	ChatMessage,
	Conversation,
	MessageContentType,
	MessageDirection,
	MessageStatus,
	User,
} from "@chatscope/use-chat";

import { SnikketChatService } from "../SnikketChatService";

function shortDateTimeOnlyToday(date: Date) {
	const today =
		new Date().toLocaleString([], { dateStyle: "short" }) ===
		date.toLocaleString([], { dateStyle: "short" });
	return date.toLocaleString([], {
		dateStyle: today ? undefined : "short",
		timeStyle: "short",
	});
}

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

export const attachmentContent = (attachment, size?) => {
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
			<audio crossOrigin="anonymous" src={attachment.uris[0]} controls></audio>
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

export const MessageBubble = ({
	activeConversation,
	currentUser,
	sender,
	parentSender,
	m,
	direction,
	isLast,
	snikketService,
	readUpTo,
	setSelectedThread,
	setReplyTo,
	editMessage,
}: {
	activeConversation: Conversation;
	currentUser: User;
	sender: User;
	parentSender: User | null;
	m: ChatMessage<MessageContentType, borogove.ChatMessage>;
	direction: MessageDirection;
	isLast: boolean;
	snikketService: SnikketChatService;
	readUpTo: string;
	setSelectedThread: (string) => void;
	setReplyTo: (
		m: ChatMessage<MessageContentType, borogove.ChatMessage>,
	) => void;
	editMessage: (
		m: ChatMessage<MessageContentType, borogove.ChatMessage>,
	) => void;
}) => {
	const [reactionPopover, setReactionPopover] = useState(null);
	const [menu, setMenu] = useState(null);

	const closeMenu = () => {
		setMenu(null);
	};

	const toggleReaction = (m, reaction: borogove.Reaction) => {
		if (!activeConversation) return;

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

	return (
		<Message
			onClick={() => setSelectedThread(m.data?.threadId)}
			model={{
				direction: m.direction,
				position: "normal",
			}}
			className={
				(m.id === readUpTo ? "read-up-to" : m.id) +
				" " +
				(m.content.body.length < 25 && !m.data.replyToMessage ? "small" : "")
			}
		>
			<Message.Header className={menu ? "active" : ""}>
				<Button
					title="Open message menu"
					icon={<FontAwesomeIcon icon={faSquareCaretDown} />}
					onClick={(e) => setMenu(e.currentTarget)}
				/>
				<Menu open={!!menu} anchorEl={menu} onClose={closeMenu}>
					<MenuItem
						onClick={() => {
							setReplyTo(m);
							setSelectedThread(m.data?.threadId);
							closeMenu();
						}}
					>
						<ListItemIcon>
							<FontAwesomeIcon icon={faReply} />
						</ListItemIcon>
						Reply
					</MenuItem>
					<MenuItem
						onClick={() => {
							setReactionPopover(menu);
							closeMenu();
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
								closeMenu();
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
								closeMenu();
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
					open={!!reactionPopover}
					anchorEl={reactionPopover}
					onClose={() => setReactionPopover(null)}
				>
					<Picker
						data={emojiData}
						maxFrequentRows={1}
						onEmojiSelect={(emoji) => {
							toggleReaction(m, borogove.Reaction.unicode(emoji.native));
							setReactionPopover(null);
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
							{parentSender?.username}
						</Button>
						<blockquote className="u-in-reply-to">
							{messageContent(
								snikketService.fromBorogove(m.data.replyToMessage),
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
								alt={"thread " + m.data.threadId.substring(0, 5)}
								className="thread"
							/>
						)}
						{m.data?.timestamp && isLast && (
							<time dateTime={m.data?.timestamp}>
								{shortDateTimeOnlyToday(new Date(m.data?.timestamp))}
							</time>
						)}
						{m.data?.versions?.length > 0 && (
							<FontAwesomeIcon
								icon={faPencil}
								title={"Edited " + (m.data.versions.length - 1) + " times"}
							/>
						)}
						{m.direction === MessageDirection.Outgoing &&
							m.status === MessageStatus.Pending && (
								<FontAwesomeIcon icon={faClock} title="Waiting..." />
							)}
						{m.direction === MessageDirection.Outgoing &&
							m.status === MessageStatus.Sent && (
								<FontAwesomeIcon icon={faClock} title="Sending..." />
							)}
						{m.direction === MessageDirection.Outgoing &&
							m.status === MessageStatus.DeliveredToCloud && (
								<FontAwesomeIcon icon={faCheck} title="Sent" />
							)}
						{m.direction === MessageDirection.Outgoing &&
							m.status === MessageStatus.DeliveredToDevice && (
								<FontAwesomeIcon icon={faCheckDouble} title="Received" />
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

					{(activeConversation.participants.length > 2 ||
						sender?.id !== activeConversation.id) &&
						isLast &&
						direction === MessageDirection.Incoming && (
							<div className="v-card sender">{sender?.username}</div>
						)}
				</div>
			</Message.CustomContent>
			<Message.Footer className="reactions">
				{activeConversation &&
					[...(m.data?.reactions?.entries() || [])].map(([key, reactions]) => (
						<Button
							border
							onClick={() =>
								toggleReaction(
									m,
									reactions.find((r) => r.senderId === currentUser.id) ||
										reactions[0],
								)
							}
							key={m.id + ":reaction:" + key}
							className={
								reactions.find((r) => r.senderId === currentUser.id)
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
										shortDateTimeOnlyToday(new Date(r.timestamp)),
								)
								.join("\n")}
						>
							{renderReaction(reactions[0])} {" " + reactions.length}
						</Button>
					))}
			</Message.Footer>
		</Message>
	);
};
