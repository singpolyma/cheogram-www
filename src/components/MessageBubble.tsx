import * as borogove from "borogove";
import DOMPurify from "dompurify";
import Picker from "@emoji-mart/react";
import emojiData from "@emoji-mart/data";
import { Button, Message } from "@chatscope/chat-ui-kit-react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Menu, MenuItem, ListItemIcon, Popover } from "@mui/material";
import { useNavigate } from "react-router";
import { useState } from "react";
import {
	faCheck,
	faCheckDouble,
	faCircleExclamation,
	faClock,
	faFaceSmile,
	faPenToSquare,
	faPencil,
	faReply,
	faShareNodes,
	faSquareCaretDown,
} from "@fortawesome/free-solid-svg-icons";
import { User } from "@chatscope/use-chat";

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

export const MessageBubble = ({
	chat,
	currentUser,
	sender,
	parentSender,
	m,
	position,
	setSelectedThread,
	setReplyTo,
	editMessage,
}: {
	chat: borogove.Chat;
	currentUser: User;
	sender: User;
	parentSender: User | null;
	m: borogove.ChatMessage;
	position: "first" | "last" | "single" | "normal";
	setSelectedThread: (string) => void;
	setReplyTo: (m: borogove.ChatMessage) => void;
	editMessage: (m: borogove.ChatMessage) => void;
}) => {
	const [reactionPopover, setReactionPopover] = useState(null);
	const [menu, setMenu] = useState(null);
	const navigate = useNavigate();

	const closeMenu = () => {
		setMenu(null);
	};

	const toggleReaction = (m, reaction: borogove.Reaction) => {
		const myReaction = (m.reactions.get(reaction.key) || []).find(
			(r: borogove.Reaction) => chat.getParticipantDetails(r.senderId).isSelf,
		);
		if (myReaction) {
			chat.removeReaction(m, myReaction);
		} else {
			chat.addReaction(m, reaction);
		}
	};

	const body = DOMPurify.sanitize(m.html());

	return (
		<Message
			model={{ direction: m.isIncoming() ? "incoming" : "outgoing", position }}
			onClick={() => setSelectedThread(m.threadId)}
			id={`message:${m.serverId || m.localId}`}
			data-server-id={m.serverId}
			data-local-id={m.localId}
			className={body.length < 25 && !m.replyToMessage ? "small" : ""}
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
							setSelectedThread(m.threadId);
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
					{!m.isIncoming() && (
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
				{m.replyToMessage && (
					<>
						<Button
							title="Jump to parent"
							icon={<FontAwesomeIcon icon={faReply} />}
							onClick={() => navigate(`#message:${m.replyToMessage.serverId}`)}
						>
							{parentSender?.username}
						</Button>
						<blockquote className="u-in-reply-to">
							<Message.HtmlContent
								html={DOMPurify.sanitize(m.replyToMessage.html())}
							/>
							{m.replyToMessage.attachments.map((attachment) =>
								attachmentContent(attachment),
							)}
						</blockquote>
					</>
				)}
				<Message.HtmlContent html={body} />
				{m.attachments.map((attachment) => attachmentContent(attachment))}
				<div className="meta">
					<div>
						{m.threadId && (
							<img
								src={m.threadIcon()}
								alt={"thread " + m.threadId.substring(0, 5)}
								className="thread"
							/>
						)}
						{m.timestamp && ["last", "single"].includes(position) && (
							<time dateTime={m.timestamp} title={m.timestamp}>
								{shortDateTimeOnlyToday(new Date(m.timestamp))}
							</time>
						)}
						{m.versions.length > 0 && (
							<FontAwesomeIcon
								icon={faPencil}
								title={"Edited " + (m.versions.length - 1) + " times"}
							/>
						)}
						{!m.isIncoming() &&
							m.status === borogove.MessageStatus.MessagePending && (
								<FontAwesomeIcon icon={faClock} title="Sending..." />
							)}
						{!m.isIncoming() &&
							m.status === borogove.MessageStatus.MessageFailedToSend && (
								<FontAwesomeIcon icon={faCircleExclamation} title="Error" />
							)}
						{!m.isIncoming() &&
							m.status === borogove.MessageStatus.MessageDeliveredToServer && (
								<FontAwesomeIcon icon={faCheck} title="Sent" />
							)}
						{!m.isIncoming() &&
							m.status === borogove.MessageStatus.MessageDeliveredToDevice && (
								<FontAwesomeIcon icon={faCheckDouble} title="Received" />
							)}
					</div>

					{(chat.getParticipants().length > 2 || sender?.id !== chat.chatId) &&
						["last", "single"].includes(position) &&
						m.isIncoming() && (
							<div className="v-card sender">{sender?.username}</div>
						)}
				</div>
			</Message.CustomContent>
			<Message.Footer className="reactions">
				{[...(m.reactions?.entries() || [])].map(([key, reactions]) => (
					<Button
						border
						onClick={() =>
							toggleReaction(
								m,
								reactions.find((r) => r.senderId === currentUser.id) ||
									reactions[0],
							)
						}
						key={key}
						className={
							reactions.find((r) => r.senderId === currentUser.id)
								? "reaction mine"
								: "reaction"
						}
						title={reactions
							.map(
								(r) =>
									chat.getParticipantDetails(r.senderId).displayName +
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
