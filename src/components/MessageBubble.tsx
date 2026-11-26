import * as borogove from "borogove";
import { MessageDebugger } from "./MessageDebugger";
import { MessageHeading } from "./MessageHeading";
import DOMPurify from "dompurify";
import { Button, Message } from "@chatscope/chat-ui-kit-react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { visualDomDiff } from "visual-dom-diff";
import { useNavigate } from "react-router";
import { MessageAttachments } from "./MessageAttachments";
import { ReactNode, useRef, useLayoutEffect, useState } from "react";
import hljs from "highlight.js";
import { createPortal } from "react-dom";
import { shortDateTimeOnlyToday } from "../util";
import {
	Dialog,
	DialogContent,
	List,
	ListItem,
	ListItemText,
} from "@mui/material";
import {
	faCheck,
	faCheckDouble,
	faCircleExclamation,
	faClock,
	faLock,
	faPencil,
	faReply,
} from "@fortawesome/free-solid-svg-icons";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";

const deliveryByStatus = {
	[borogove.MessageStatus.MessagePending]: {
		icon: faClock,
		text: "Sending...",
	},
	[borogove.MessageStatus.MessageFailedToSend]: {
		icon: faCircleExclamation,
		text: "Error",
	},
	[borogove.MessageStatus.MessageDeliveredToServer]: {
		icon: faCheck,
		text: "Sent",
	},
	[borogove.MessageStatus.MessageDeliveredToDevice]: {
		icon: faCheckDouble,
		text: "Received",
	},
} satisfies Record<
	borogove.ChatMessage["status"],
	{ icon: IconDefinition; text: string }
>;

const renderReaction = (reaction: borogove.Reaction) => {
	return reaction.render<JSX.Element | string>(
		(text: string) => text,
		(alt: string, uri: string) => (
			<img crossOrigin="anonymous" alt={alt} src={uri} />
		),
	);
};

const linkMeta = (meta: borogove.LinkMetadata) => {
	const image = meta.image.find((image) => image.match(/^(data|https):/));

	return (
		<a
			className="h-item"
			href={meta.url}
			title={"Description of " + meta.about}
		>
			{image && <img className="u-photo" src={image} alt="Image of link" />}
			<div className="link-preview-text">
				{meta.title && <div className="p-name">{meta.title}</div>}
				<div className="u-url">{meta.url}</div>
				{meta.description && (
					<div className="p-summary">{meta.description}</div>
				)}
			</div>
		</a>
	);
};

const formatMention = (dom: Node, name: string) => {
	const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const regex = new RegExp(`(\\b${escapeRegExp(name)}\\b)`, "g");

	const walker = document.createTreeWalker(dom, NodeFilter.SHOW_TEXT, {
		acceptNode: (node) => {
			if (regex.test(node?.nodeValue ?? "")) {
				return NodeFilter.FILTER_ACCEPT;
			}
			return NodeFilter.FILTER_REJECT;
		},
	});

	while (walker.nextNode()) {
		const textNode = walker.currentNode;
		if (!textNode?.nodeValue) continue;

		const parts = textNode.nodeValue.split(regex);

		const fragment = document.createDocumentFragment();
		for (const [index, part] of parts.entries()) {
			if (!part) continue;

			// Odd indices are the matched names (due to capture group)
			if (index % 2 === 1) {
				const span = document.createElement("span");
				span.className = "self";
				span.textContent = part;
				fragment.appendChild(span);
			} else {
				fragment.appendChild(document.createTextNode(part));
			}
		}

		textNode.parentNode?.replaceChild(fragment, textNode);
	}

	return dom;
};

const MessageContent = ({
	m,
	selfName,
	sender,
	hook,
	timestamp,
	metadata,
	statusCount = 0,
}: {
	m: borogove.ChatMessage;
	selfName: string;
	sender: borogove.Member | undefined;
	hook?: (frag: DocumentFragment) => DocumentFragment;
	timestamp?: string;
	metadata?: ReactNode;
	statusCount?: number;
}) => {
	const contentRef = useRef<HTMLDivElement | null>(null);
	const senderRef = useRef(sender);
	const [metadataHost] = useState(() => {
		const host = document.createElement("span");
		host.className = "message-time";
		return host;
	});

	useLayoutEffect(() => {
		if (!contentRef.current) return;

		const html = m.body(senderRef.current).asDOM();
		DOMPurify.sanitize(formatMention(html, selfName));
		const toInsert = hook ? hook(html) : html;

		contentRef.current.classList.remove("message-timed-text");
		delete contentRef.current.dataset.time;
		contentRef.current.replaceChildren(toInsert);
		for (const el of contentRef.current.querySelectorAll<HTMLElement>(
			"pre > code",
		)) {
			el.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
			if (!el.className) el.className = "language-plaintext";
			hljs.highlightElement(el);
		}
		if (timestamp || statusCount) {
			let target = contentRef.current;
			while (target.lastElementChild?.matches("div, p, blockquote")) {
				target = target.lastElementChild as HTMLDivElement;
			}
			target.classList.add("message-timed-text");
			target.dataset.time = timestamp ?? "";
			target.style.setProperty("--message-status-count", String(statusCount));
			target.append(metadataHost);
		}
	}, [m, selfName, hook, timestamp, statusCount, metadataHost]);

	return (
		<>
			{createPortal(metadata, metadataHost)}
			{!m.moderationReason() &&
				m.encryption?.status !==
					borogove.EncryptionStatus.DecryptionFailure && (
					<div className="cs-message__html-content" ref={contentRef} />
				)}
			{m.encryption &&
				m.encryption?.status ===
					borogove.EncryptionStatus.DecryptionFailure && (
					<div
						className="decryption-failure"
						title={m.encryption.methodName ?? m.encryption.method}
					>
						<FontAwesomeIcon icon={faCircleExclamation} />
						{" " + (m.encryption.reasonText ?? m.encryption.reason)}
					</div>
				)}
			{m.moderationReason() && (
				<div className="moderated">{m.moderationReason()}</div>
			)}
		</>
	);
};

const EditHistory = ({
	open,
	onClose,
	versions,
	selfName,
	sender,
}: {
	open: boolean;
	onClose: () => void;
	versions: borogove.ChatMessage[];
	selfName: string;
	sender: borogove.Member | undefined;
}) => {
	return (
		<Dialog open={open} onClose={onClose}>
			<DialogContent>
				<h1>Edit History</h1>
				<List>
					{versions.map((version, idx) => (
						<ListItem divider={idx < versions.length - 1} key={version.localId}>
							<ListItemText
								primary={
									<>
										<MessageDebugger m={version} />
										<MessageContent
											m={version}
											selfName={selfName}
											sender={sender}
											hook={
												idx < versions.length - 1
													? (frag) => {
															const old = versions[idx + 1]
																.body(sender)
																.asDOM();
															return visualDomDiff(old, frag);
														}
													: undefined
											}
										/>
									</>
								}
								secondary={
									<>
										{(idx === 0 ? "Current Version @ " : "") +
											shortDateTimeOnlyToday(new Date(version.timeSent)) +
											" "}
										{version.threadId && (
											<img
												src={version.threadIcon() ?? undefined}
												alt={"thread " + version.threadId.substring(0, 5)}
												className="thread"
											/>
										)}
									</>
								}
							/>
						</ListItem>
					))}
				</List>
			</DialogContent>
		</Dialog>
	);
};

export const MessageBubble = ({
	chat,
	client,
	members,
	m,
	position,
	setSelectedThread,
	className,
	children,
	onMention,
}: {
	chat: borogove.Chat;
	client: borogove.Client;
	members: Map<string, borogove.Member>;
	m: borogove.ChatMessage;
	position: "first" | "last" | "single" | "normal";
	setSelectedThread: (id: string | null) => void;
	className?: string;
	children: ReactNode;
	onMention?: (member: borogove.Member) => void;
}) => {
	const navigate = useNavigate();

	const toggleReaction = (
		m: borogove.ChatMessage,
		reaction: borogove.Reaction,
	) => {
		const myReaction = (m.reactions.get(reaction.key) || []).find(
			(r: borogove.Reaction) => members.get(r.senderId)?.isSelf,
		);
		if (myReaction) {
			chat.removeReaction(m, myReaction);
		} else {
			chat.addReaction(m, reaction);
		}
	};

	const [showEdits, setShowEdits] = useState(false);
	const parentMessage = m.replyToMessage;
	const reactionEntries = [...(m.reactions.entries() || [])];
	const shortDateTimeHuman = shortDateTimeOnlyToday(new Date(m.timeSent));
	const fullDateTimeHuman = new Date(m.timeSent)
		.toLocaleString([], {
			dateStyle: "full",
			timeStyle: "long",
		})
		.replace(/\s*\b[A-Z]{2,4}$/, ""); // remove trailing TZ abbrev

	const delivery = m.isIncoming() ? undefined : deliveryByStatus[m.status];

	const timestamp = ["last", "single"].includes(position)
		? shortDateTimeHuman
		: undefined;
	const inlineTime =
		!m.attachments.length &&
		!m.linkMetadata.length &&
		!m.moderationReason() &&
		m.encryption?.status !== borogove.EncryptionStatus.DecryptionFailure;
	const sender = members.get(m.senderId);
	const subject = m.subject();
	const showSender =
		m.senderId !== chat.chatId &&
		["first", "single"].includes(position) &&
		!m.moderationReason() &&
		m.isIncoming();
	const mention = sender && onMention ? () => onMention(sender) : undefined;

	const encrypted =
		m.encryption?.status === borogove.EncryptionStatus.EncryptionInfoSuccess;
	const statusCount =
		Number(m.versions.length > 0) +
		Number(!!delivery) +
		Number(!!m.threadId) +
		Number(encrypted);
	const metadata = (timestamp || statusCount > 0) && (
		<>
			{timestamp && <time dateTime={m.timeSent}>{timestamp}</time>}
			{m.versions.length > 0 && (
				<button
					type="button"
					className="message-badge"
					title={"Edited " + (m.versions.length - 1) + " times"}
					onClick={() => setShowEdits(true)}
				>
					<FontAwesomeIcon icon={faPencil} />
				</button>
			)}
			{delivery && (
				<span className="message-badge">
					<FontAwesomeIcon
						icon={delivery.icon}
						title={m.statusText ?? delivery.text}
					/>
				</span>
			)}
			{m.threadId && (
				<span className="message-badge">
					<img
						src={m.threadIcon() ?? undefined}
						alt={"thread " + m.threadId.substring(0, 5)}
						className="thread"
					/>
				</span>
			)}
			{encrypted && (
				<span className="message-badge">
					<FontAwesomeIcon
						icon={faLock}
						title={m.encryption!.methodName ?? m.encryption!.method}
					/>
				</span>
			)}
		</>
	);

	return (
		<Message
			model={{
				direction: m.isIncoming() ? "incoming" : "outgoing",
				position,
			}}
			onClick={() => setSelectedThread(m.threadId)}
			id={`message:${m.serverId || m.localId}`}
			data-server-id={m.serverId}
			data-local-id={m.localId}
			className={
				m.type === borogove.MessageType.MessageChannelPrivate
					? `invite ${className ?? ""}`
					: className
			}
		>
			{children}
			<Message.CustomContent>
				<div title={fullDateTimeHuman}>
					<MessageHeading
						sender={sender}
						showSender={showSender}
						subject={subject}
						mention={mention}
					/>
					<MessageDebugger m={m} />
					{parentMessage && (
						<>
							<Button
								title="Jump to parent"
								icon={<FontAwesomeIcon icon={faReply} />}
								onClick={() => navigate(`#message:${parentMessage.serverId}`)}
							>
								{members.get(parentMessage.senderId)?.displayName}
							</Button>
							<blockquote className="u-in-reply-to">
								<MessageContent
									m={parentMessage}
									selfName={client.displayName()}
									sender={members.get(parentMessage.senderId)}
								/>
								{parentMessage.attachments.length > 0 && (
									<MessageAttachments
										client={client}
										chat={chat}
										message={parentMessage}
										childMessage={m}
									/>
								)}
							</blockquote>
						</>
					)}
					<MessageContent
						m={m}
						selfName={client.displayName()}
						sender={sender}
						timestamp={inlineTime ? timestamp : undefined}
						statusCount={inlineTime ? statusCount : 0}
						metadata={metadata}
					/>
					{m.attachments.length > 0 && (
						<MessageAttachments client={client} chat={chat} message={m} />
					)}
					{m.linkMetadata.map((meta) => linkMeta(meta))}
					{!inlineTime && metadata && (
						<div className="message-time-row">
							<span className="message-time">{metadata}</span>
						</div>
					)}
				</div>
				<EditHistory
					open={showEdits}
					onClose={() => setShowEdits(false)}
					versions={m.versions}
					selfName={client.displayName()}
					sender={sender}
				/>
			</Message.CustomContent>
			{reactionEntries.length > 0 && (
				<Message.Footer className="reactions">
					{reactionEntries.map(([key, reactions]) => (
						<Button
							onClick={() =>
								toggleReaction(
									m,
									reactions.find((r) => members.get(r.senderId)?.isSelf) ||
										reactions[0],
								)
							}
							key={key}
							className={
								reactions.find((r) => members.get(r.senderId)?.isSelf)
									? "reaction mine"
									: "reaction"
							}
							title={reactions
								.map(
									(r) =>
										members.get(r.senderId)?.displayName +
										" @ " +
										shortDateTimeOnlyToday(new Date(r.timestamp)),
								)
								.join("\n")}
						>
							<span>{renderReaction(reactions[0])}</span>
							{reactions.length > 1 && " " + reactions.length}
						</Button>
					))}
				</Message.Footer>
			)}
		</Message>
	);
};
