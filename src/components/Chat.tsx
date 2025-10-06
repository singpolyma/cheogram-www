import { useState, useEffect, useRef, useCallback } from "react";
import { useDebounce } from "usehooks-ts";
import { uuidv7 } from "uuidv7";
import DOMPurify from "dompurify";
import emojiData from "@emoji-mart/data";
import Picker from "@emoji-mart/react";
import encodeQR from "qr";
import { QRCanvas, frontalCamera } from "qr/dom.js";
import { sha, abbreviatedSha } from "~build/git";
import {
	useNavigate,
	useParams,
	useSearchParams,
	useLocation,
} from "react-router";

import {
	CircularProgress,
	Menu,
	MenuItem,
	Paper,
	Dialog,
	ListItemIcon,
	Popover,
	Switch,
	FormControlLabel,
} from "@mui/material";
import useMediaQuery from "@mui/material/useMediaQuery";
import Draggable from "react-draggable";
import {
	Button,
	AddUserButton,
	ArrowButton,
	MainContainer,
	Sidebar,
	Conversation,
	Avatar,
	ChatContainer,
	ConversationHeader,
	MessageGroup,
	Message,
	MessageList,
	MessageInput,
	TypingIndicator,
	Search,
} from "@chatscope/chat-ui-kit-react";
import CallMissed from "@mui/icons-material/CallMissed";
import CallMade from "@mui/icons-material/CallMade";
import CallReceived from "@mui/icons-material/CallReceived";
import Dialpad from "@mui/icons-material/Dialpad";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
	faPencil,
	faPhone,
	faVideo,
	faDesktop,
	faGripHorizontal,
	faGripVertical,
	faClock,
	faCheck,
	faCheckDouble,
	faSquareCaretDown,
	fa0,
	fa1,
	fa2,
	fa3,
	fa4,
	fa5,
	fa6,
	fa7,
	fa8,
	fa9,
	faStarOfLife,
	faHashtag,
	faXmark,
	faMagnifyingGlassArrowRight,
	faRightFromBracket,
	faPenToSquare,
	faReply,
	faFaceSmile,
	faAnglesDown,
	faShareNodes,
	faThumbtack,
	faThumbtackSlash,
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
	UserStatus,
} from "@chatscope/use-chat";
import { SnikketChatService } from "../SnikketChatService";
import { AvatarWithPlaceholder } from "./AvatarWithPlaceholder";
import { confirmDialog } from "./ConfirmDialog";
import Fuse from "fuse.js";
import { Virtuoso } from "react-virtuoso";

import * as borogove from "borogove";

declare global {
	// Support for `Array.prototype.findLast` ships with v5.0: https://github.com/microsoft/TypeScript/issues/48829
	interface Array<T> {
		findLast(
			predicate: (element: T, index: number, array: T[]) => unknown,
			thisArg?: any,
		): T | undefined;
	}
}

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

async function loadEnterIsSend(persistence: any) {
	const fromDb = await persistence.get("config#enterIsSend");
	if (fromDb === false || fromDb === "false") return false;
	return true;
}

export const Chat = ({ persistence }: { persistence: any }) => {
	// Get all chat related values and methods from useChat hook
	const {
		currentMessages,
		conversations,
		activeConversation,
		setActiveConversation,
		sendMessage,
		getUser,
		currentMessage,
		setCurrentMessage,
		sendTyping,
		service,
		removeMessagesFromConversation,
		getConversation,
		currentUser,
	} = useChat();

	const navigate = useNavigate();

	const totalUnread = conversations
		.map((c) => c.unreadCounter)
		.reduce((x, y) => x + y, 0);
	useEffect(() => {
		if ((navigator as any).setAppBadge) {
			(navigator as any).setAppBadge(totalUnread);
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

	const snikketService = service as SnikketChatService;

	const [enterIsSend, setEnterIsSend] = useState(true);
	const [audioTracks, setAudioTracks] = useState([]);
	useEffect(() => {
		(async () => {
			setEnterIsSend(await loadEnterIsSend(persistence));
		})();
		snikketService.on("callAudioTrack", (data: any) => {
			setAudioTracks(audioTracks.concat(data));
			data.track.addEventListener("ended", (event) => {
				setAudioTracks(
					audioTracks.filter((item) => item.track.id === data.track.id),
				);
			});
		});
	}, []);

	const messageList = useRef(null);
	const previousConversation = useRef(null);
	const currentlyShowing = useRef([]);
	const [reactionPopovers, setReactionPopovers] = useState({});
	const [messageMenus, setMessageMenus] = useState({});
	const [showSidebar, setShowSidebar] = useState(true);
	const [showRightSidebar, setShowRightSidebar] = useState(false);
	const [replyTo, setReplyTo] = useState(null);
	const [editing, setEditing] = useState(null);
	const [searchMessages, setSearchMessages] = useState(false);
	const [searchMessageResults, setSearchMessageResults] = useState([]);
	const [editChatName, setEditChatName] = useState(false);
	const [readUpTo, setReadUpTo] = useState(undefined);
	const [search, setSearch] = useState("");

	const params = useParams();
	const [searchParams, setSearchParams] = useSearchParams();
	const location = useLocation();
	let didNav = false;
	useEffect(() => {
		const chatId = params.chatId === "" ? null : params.chatId;
		if (chatId === activeConversation?.id) return;

		didNav = true;
		if (chatId === null || chatId === undefined) {
			setActiveConversation(null);
			setShowSidebar(true);
		} else {
			snikketService.jumpTo(chatId, null, null);
		}
	}, [params.chatId]);

	useEffect(() => {
		if (location.pathname.endsWith("/details") && !showRightSidebar) {
			didNav = true;
			setShowRightSidebar(true);
		} else if (!location.pathname.endsWith("/details") && showRightSidebar) {
			didNav = true;
			setShowRightSidebar(false);
		}
	}, [location]);

	useEffect(() => {
		const q = searchParams.get("q") ? searchParams.get("q") : "";
		if (q === search) return;

		didNav = true;
		setSearch(q);
	}, [searchParams]);

	useEffect(() => {
		if (didNav) return;

		if (showRightSidebar) {
			if (!location.pathname.endsWith("/details")) navigate("./details");
		} else {
			if (location.pathname.endsWith("/details"))
				navigate(location.pathname.replace(/\/details$/, ""));
		}
	}, [showRightSidebar]);

	useEffect(() => {
		if (didNav) return;

		if (search) {
			setSearchParams({ q: search });
		} else {
			setSearchParams({});
		}
	}, [search]);

	// When conversation has changed
	useEffect(() => {
		if (didNav) return;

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
		setSearchMessages(false);
		setReplyTo(null);
		setSearchMessages(false);
		setSearchMessageResults([]);
		if (previousConversation.current) {
			previousConversation.current.draft = currentMessage;
		}
		setCurrentMessage(activeConversation?.draft || "");
		if (activeConversation) {
			setShowSidebar(false);
			activeConversation.draft = "";
		} else {
			setShowRightSidebar(false);
		}
		setEditChatName(false);
		previousConversation.current = activeConversation;
		let path = `/chats/${activeConversation ? encodeURIComponent(activeConversation.id).replace(/%40/, "@") : ""}`;
		if (showRightSidebar) path += "/details";
		if (search) path += `?q=${search}`;
		navigate(path);
	}, [activeConversation]);

	let jumpTo = null;
	if (activeConversation && activeConversation?.data?.jumpToIndex) {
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
		if (activeConversation) {
			activeConversation.data = {
				...activeConversation?.data,
				scrollRange: { ...range },
			};
			const stillAtBottom =
				Number.MAX_SAFE_INTEGER -
					(activeConversation?.data?.scrollRange?.endIndex || 0) <
				2;
			if (atBottom !== stillAtBottom) setAtBottom(stillAtBottom);
		}
	};

	const onItemsRendered = (items) => {
		currentlyShowing.current = items;
	};

	const inputRef = useRef();
	const debouncedSearch = useDebounce(search, 300);
	const [availableChats, setAvailableChats] = useState({ q: "", chats: [] });
	const [showDtmf, setShowDtmf] = useState(false);
	const [currentThread, setCurrentThread] = useState({});
	const [addContactAnchorEl, setAddContactAnchorEl] =
		useState<null | HTMLElement>(null);

	const [scanQRCode, setScanQRCode] = useState(false);
	const [qrStatus, setQRStatus] = useState("Loading camera...");
	const qrDecodeTimeout = useRef(null);
	const qrCamera = useRef(null);
	const qrScanVideo = useCallback(
		(video: HTMLVideoElement) => {
			if (qrDecodeTimeout.current) {
				clearTimeout(qrDecodeTimeout.current);
				qrDecodeTimeout.current = null;
			}
			if (qrCamera.current) {
				qrCamera.current.stop();
				qrCamera.current = null;
			}
			if (scanQRCode && video) {
				const canvas = new QRCanvas({}, { cropToSquare: false });
				frontalCamera(video).then((camera) => {
					qrCamera.current = camera;
					const checkForQR = () => {
						const data = camera.readFrame(canvas);
						if (data) {
							if (data.startsWith("xmpp:")) {
								setSearch(data);
								setScanQRCode(false);
							} else {
								setQRStatus("Invalid QR Code found: " + data);
							}
						} else {
							setQRStatus("No QR Code found");
						}
						qrDecodeTimeout.current = setTimeout(() => {
							checkForQR();
						}, 100);
					};
					checkForQR();
				});
			}
		},
		[scanQRCode],
	);

	const logout = () => {
		confirmDialog({
			message:
				"Do you want to also delete all chats and messages from this device?",
			accept: () => snikketService.logout(true),
			reject: () => snikketService.logout(false),
		});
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

	const canShare = (m) => {
		return navigator.canShare && navigator.canShare(shareData(m));
	};

	const share = (m) => {
		navigator.share(shareData(m));
	};

	const setSelectedThread = (threadId: string) => {
		if (!activeConversation || !activeConversation.data) return;
		activeConversation.data.currentThread = threadId;
		activeConversation.data?.chat?.setActive(
			true,
			activeConversation.data?.currentThread,
		);
		setCurrentThread({ ...currentThread, [activeConversation.id]: threadId });
	};

	const getTypingIndicator = () => {
		if (activeConversation) {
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
							<TypingIndicator content={`${typingUserG.username} is typing`} />
						);
					}
				}

				return null;
			});
		}

		return [];
	};

	const onYReachStart = () => {
		if (!activeConversation) return;

		snikketService.loadMessagesBefore(activeConversation.id);
	};

	const onYReachEnd = () => {
		if (!activeConversation) return;

		snikketService.loadMessagesAfter(activeConversation.id);
	};

	const handleBackClick = () => {
		setActiveConversation(null);
		setShowSidebar(true);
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
					<time dateTime={"PT0H" + duration.replace(/:/, "M") + "S"}>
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

	const renderReaction = (reaction) => {
		return reaction.render(
			(text) => text,
			(alt, uri) => <img crossOrigin="anonymous" alt={alt} src={uri} />,
		);
	};

	const conversationInfo = (c) => {
		var info = c.data.chat.preview();
		if (c.draft) {
			const mkText = document.createElement("div");
			mkText.innerHTML = c.draft;
			info = "Draft: " + mkText.textContent;
		}
		if (c.data.chat.syncing()) {
			info = "Syncing...";
		}
		if (c.data.chat.callStatus() === borogove.CallStatus.Incoming) {
			info = "📲 " + info;
		}
		if (c.data.chat.callStatus() === borogove.CallStatus.Ongoing) {
			info = "📞 " + info;
		}
		if (
			c.typingUsers.items.filter((typingUser) => typingUser.isTyping).length > 0
		) {
			info = <TypingIndicator content={info} />;
		}

		let notificationSettings: "all" | "mute" | "mention" | "reply" = "all";
		if (c.data.chat.notificationsFiltered()) {
			if (c.data.chat.notifyReply()) {
				notificationSettings = "reply";
			} else if (c.data.chat.notifyMention()) {
				notificationSettings = "mention";
			} else {
				notificationSettings = "mute";
			}
		}

		return {
			fn: c.data.chat.getDisplayName(),
			photo: c.data.chat.getPhoto(),
			placeholder: c.data.chat.getPlaceholder(),
			info,
			notificationSettings,
		};
	};

	const conversationSearch = new Fuse(conversations, {
		useExtendedSearch: true,
		keys: [
			{ name: "fn", weight: 2, getFn: (c) => c.data?.chat?.getDisplayName() },
			"id",
		],
	});

	useEffect(() => {
		if (search) {
			if (searchMessages) {
				let results = [];
				persistence.searchMessages(
					snikketService.accountId(),
					null,
					search,
					(q, message) => {
						if (!searchMessages || q !== search || !message) return false;
						const m = snikketService.useMessage(message);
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
			} else {
				snikketService.findAvailableChats(search, (q, chats) => {
					if (search === q) setAvailableChats({ q: q, chats: chats });
				});
			}
		}
	}, [debouncedSearch, searchMessages]);

	const ringbackTimer = useRef(null);
	const ongoingCall = conversations.find(
		(c) => c.data.chat.callStatus() === borogove.CallStatus.Ongoing,
	);
	const outgoingCall = conversations.find(
		(c) => c.data.chat.callStatus() === borogove.CallStatus.Outgoing,
	);
	const incomingCall = conversations.find(
		(c) => c.data.chat.callStatus() === borogove.CallStatus.Incoming,
	);

	const oneDtmf = (digit: string) => {
		const audioContext = new AudioContext();
		const duration = 500; // Duration in milliseconds

		const frequencies = {
			"1": [697, 1209],
			"2": [697, 1336],
			"3": [697, 1477],
			"4": [770, 1209],
			"5": [770, 1336],
			"6": [770, 1477],
			"7": [852, 1209],
			"8": [852, 1336],
			"9": [852, 1477],
			"*": [941, 1209],
			"0": [941, 1336],
			"#": [941, 1477],
		};

		const oscillator1 = audioContext.createOscillator();
		oscillator1.type = "sine";
		oscillator1.frequency.setValueAtTime(
			frequencies[digit][0],
			audioContext.currentTime,
		);

		const oscillator2 = audioContext.createOscillator();
		oscillator2.type = "sine";
		oscillator2.frequency.setValueAtTime(
			frequencies[digit][1],
			audioContext.currentTime,
		);

		const gainNode = audioContext.createGain();
		gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);

		oscillator1.connect(gainNode);
		oscillator2.connect(gainNode);
		gainNode.connect(audioContext.destination);

		oscillator1.start();
		oscillator2.start();

		ongoingCall.data.chat.dtmf().insertDTMF(digit, duration);

		setTimeout(() => {
			oscillator1.stop();
			oscillator2.stop();
			audioContext.close();
		}, duration);
	};

	const playRingback = () => {
		if (
			!outgoingCall ||
			outgoingCall.data.chat.callStatus() !== borogove.CallStatus.Outgoing
		) {
			ringbackTimer.current = null;
			return;
		}

		const audioContext = new AudioContext();
		const duration = 2000; // Duration in milliseconds for each tone
		const volume = 0.2; // Adjust the volume as needed

		// Define the frequencies for the ringback tone (e.g., 440Hz and 480Hz)
		const frequency1 = 440;
		const frequency2 = 480;

		const gainNode = audioContext.createGain();
		gainNode.gain.setValueAtTime(volume, audioContext.currentTime);

		const oscillator1 = audioContext.createOscillator();
		oscillator1.type = "sine";
		oscillator1.frequency.setValueAtTime(frequency1, audioContext.currentTime);

		const oscillator2 = audioContext.createOscillator();
		oscillator2.type = "sine";
		oscillator2.frequency.setValueAtTime(frequency2, audioContext.currentTime);

		oscillator1.connect(gainNode);
		oscillator2.connect(gainNode);
		gainNode.connect(audioContext.destination);

		// Start the oscillators
		oscillator1.start();
		oscillator2.start();

		// Stop the oscillators and close the audio context after the duration
		setTimeout(() => {
			oscillator1.stop();
			oscillator2.stop();
			audioContext.close();
		}, duration);

		ringbackTimer.current = setTimeout(() => {
			playRingback();
		}, duration * 1.5);
	};

	if (outgoingCall && !ringbackTimer.current) {
		playRingback();
	}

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

	const activeConversationInfo =
		activeConversation && conversationInfo(activeConversation);

	if (activeConversation && (!document.hidden || !document.hasFocus())) {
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

	const displayMessageGroups = searchMessages
		? searchMessageResults
		: currentMessages;

	function escapeHtml(unsafe) {
		return unsafe
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;");
	}

	const avatarClick = (group: MessageGroupData) => {
		if (!activeConversation) return;
		const user = getUser(group.sender?.id);
		setSelectedThread((group.messages[0]?.data as any)?.threadId);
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
		(inputRef.current as any)?.focus();
	};

	const [attachments, setAttachments] = useState({});
	const [attachmentProgress, setAttachmentProgress] = useState(false);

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
					} catch (e) {}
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
				!!(el.style as any).whiteSpaceCollapse)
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
				!!(el.style as any).whiteSpaceCollapse)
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
		if (activeConversation) {
			sendTyping({
				conversationId: activeConversation?.id,
				isTyping: true,
				userId: currentUser.id,
				content: textContent, // Note! Most often you don't want to send what the user types, as this can violate his privacy!
				throttle: true,
			});
		}
	};

	const handleSend = (
		innerHTML: string,
		textContent: string,
		innerText: string,
		content: NodeList,
	) => {
		if (!activeConversation) return;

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

	const messageContent = (m: ChatMessage<any, borogove.ChatMessage>) => {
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

	const renderConversations = search
		? (search === availableChats.q
				? availableChats.chats.filter(
						(result) => !getConversation(result.chatId),
					)
				: []
			).concat(conversationSearch.search(search))
		: conversations.map((c) => ({ item: c }));
	return (
		<MainContainer responsive>
			<Sidebar
				position="left"
				scrollable={false}
				className={showSidebar ? "active" : ""}
			>
				<ConversationHeader>
					<AvatarWithPlaceholder
						as={Avatar}
						displayName={currentUser.username}
						placeholderUri={currentUser.data?.placeholderUri}
						photoUri={currentUser.avatar}
						status={
							currentUser.presence.status === UserStatus.Unknown ||
							currentUser.presence.status === UserStatus.Unavailable
								? "unavailable"
								: "available"
						}
						accessKey="a"
						onClick={() => {
							setShowSidebar(false);
							setActiveConversation(null);
						}}
						style={{ cursor: "pointer" }}
					/>
					<ConversationHeader.Content>
						<h1>Messages</h1>
					</ConversationHeader.Content>
					<ConversationHeader.Actions>
						<Button
							icon={<FontAwesomeIcon icon={faPencil} />}
							onClick={(e) => setAddContactAnchorEl(e.currentTarget)}
						/>
						<Menu
							open={!!addContactAnchorEl}
							anchorEl={addContactAnchorEl}
							onClose={() => setAddContactAnchorEl(null)}
						>
							<MenuItem>
								<form
									onSubmit={(e) => {
										e.preventDefault();
										setSearch(e.currentTarget.querySelector("input").value);
										setAddContactAnchorEl(null);
									}}
								>
									<Search placeholder="Search by name, ID" />
								</form>
							</MenuItem>
							<MenuItem
								onClick={() => {
									setScanQRCode(true);
									setAddContactAnchorEl(null);
								}}
							>
								Scan QR Code
							</MenuItem>
						</Menu>
						<Button
							icon={<FontAwesomeIcon icon={faRightFromBracket} />}
							onClick={() => logout()}
						/>
					</ConversationHeader.Actions>
				</ConversationHeader>
				<Search
					placeholder="Search by name, ID"
					value={search}
					onChange={setSearch}
					onClearClick={() => setSearch("")}
				/>
				{search && search.length > 0 && (
					<Conversation
						name={"Search messages for"}
						info={search}
						onClick={(e) => {
							setActiveConversation(null);
							setShowSidebar(false);
							setSearchMessages(true);
						}}
					>
						<Conversation.Operations visible>
							<Button
								icon={<FontAwesomeIcon icon={faMagnifyingGlassArrowRight} />}
								onClick={(e) => {
									setActiveConversation(null);
									setShowSidebar(false);
									setSearchMessages(true);
								}}
							/>
						</Conversation.Operations>
					</Conversation>
				)}
				<Virtuoso
					totalCount={renderConversations.length}
					itemContent={(index) => {
						const result = renderConversations[index];
						if (!result.item) {
							return (
								<Conversation
									key={result.chatId}
									name={result.displayName}
									info={result.note}
									onClick={() => snikketService.startChat(result, false)}
								>
									<Conversation.Operations visible>
										{!result.caps.isChannel(result.chatId) && (
											<AddUserButton
												onClick={() => snikketService.startChat(result, true)}
											/>
										)}
										{result.caps.isChannel(result.chatId) && (
											<ArrowButton
												direction="right"
												onClick={() => snikketService.startChat(result, true)}
											/>
										)}
									</Conversation.Operations>
								</Conversation>
							);
						}

						const c = result.item;

						// Helper for getting the data of the first participant
						const info = conversationInfo(c);

						return (
							<Conversation
								key={c.id}
								name={info.fn}
								info={info.info}
								active={activeConversation?.id === c.id}
								unreadCnt={c.unreadCounter}
								accessKey={index < 10 ? "" + (index + 1) : undefined}
								onClick={() =>
									activeConversation?.id === c.id
										? setShowSidebar(false)
										: getConversation(c.id)?.data?.scrollRange?.startIndex
											? setActiveConversation(c.id)
											: snikketService.jumpTo(
													c.id,
													c.data?.chat?.readUpTo(),
													null,
												)
								}
							>
								<AvatarWithPlaceholder
									as={Avatar}
									photoUri={info.photo}
									placeholderUri={info.placeholder}
									displayName={info.fn}
								/>
							</Conversation>
						);
					}}
				/>
			</Sidebar>

			<ChatContainer className={showSidebar ? "" : "active"}>
				{
					<ConversationHeader>
						<ConversationHeader.Back onClick={handleBackClick} />
						{activeConversation && (
							<AvatarWithPlaceholder
								as={Avatar}
								photoUri={activeConversationInfo?.photo}
								placeholderUri={activeConversationInfo?.placeholder}
								displayName={activeConversationInfo?.fn}
								onClick={() => setShowRightSidebar(!showRightSidebar)}
								style={{ cursor: "pointer" }}
							/>
						)}
						<ConversationHeader.Content
							userName={
								searchMessages ? "Search Results" : activeConversationInfo?.fn
							}
							onClick={() =>
								!editChatName && setShowRightSidebar(!showRightSidebar)
							}
							style={{ cursor: "pointer" }}
						>
							{!editChatName ? undefined : (
								<input
									type="text"
									defaultValue={activeConversation?.data?.chat?.getDisplayName()}
									autoFocus={true}
									onBlur={(e) => setEditChatName(false)}
									onKeyPress={(e) => {
										if (e.key === "Enter") {
											activeConversation?.data?.chat?.setDisplayName(
												(e.target as HTMLInputElement).value,
											);
											setEditChatName(false);
										}
									}}
								/>
							)}
						</ConversationHeader.Content>
						{activeConversation && (
							<ConversationHeader.Actions>
								{activeConversation.data.chat && (
									<Button
										icon={<FontAwesomeIcon icon={faPencil} />}
										onClick={(e) => setEditChatName(true)}
									/>
								)}
								{!activeConversation.data.chat.isTrusted() && (
									<AddUserButton
										onClick={(e) => {
											activeConversation.data.chat.setTrusted(true);
											activeConversation.data.chat.bookmark();
										}}
									/>
								)}
								{activeConversation.data.chat.callStatus() ===
									borogove.CallStatus.NoCall &&
									activeConversation.data.chat.canVideoCall() && (
										<Button
											icon={
												<FontAwesomeIcon
													icon={faVideo}
													onClick={(e) =>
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
											icon={
												<FontAwesomeIcon
													icon={faPhone}
													onClick={(e) =>
														activeConversation.data.chat.startCall(true, false)
													}
												/>
											}
										/>
									)}
								<Button
									icon={<FontAwesomeIcon icon={faEllipsisVertical} />}
									onClick={(e) => setShowRightSidebar(!showRightSidebar)}
								/>
							</ConversationHeader.Actions>
						)}
					</ConversationHeader>
				}
				{!activeConversation && !searchMessages && (
					<MessageList>
						<MessageList.Content>
							<form
								onSubmit={(e) => {
									e.preventDefault();
									snikketService.xmppClient.setDisplayName(
										(e.target as any).fn.value,
									);
								}}
							>
								Display name:{" "}
								<input
									key={
										"nicknameWithDefault" +
										snikketService.xmppClient.displayName()
									}
									type="text"
									name="fn"
									autoComplete="nickname"
									defaultValue={snikketService.xmppClient.displayName()}
								/>
								<button>Save</button>
							</form>

							<p>
								You are running version{" "}
								<a
									href={`https://git.singpolyma.net/snikket-react/tree/${sha}`}
								>
									{abbreviatedSha}
								</a>{" "}
								based on Borogove {borogove.VERSION}
							</p>
							<div
								style={{ padding: "1em", width: "15em", background: "#fff" }}
								dangerouslySetInnerHTML={{
									__html: encodeQR(
										"xmpp:" + encodeURIComponent(currentUser.id),
										"svg",
										{ ecc: "high" },
									),
								}}
							/>
							<FormControlLabel
								control={
									<Switch
										checked={enterIsSend}
										onChange={(e) => {
											persistence.set(
												"config#enterIsSend",
												e.target.checked ? undefined : "false",
											);
											setEnterIsSend(e.target.checked);
										}}
									/>
								}
								label="Enter is Send"
							/>
						</MessageList.Content>
					</MessageList>
				)}
				{(activeConversation || searchMessages) && (
					<div {...({} as any)} as={MessageList} className="cs-message-list">
						{displayMessageGroups.length > 0 && (
							<Virtuoso
								key={`message-list-${searchMessages ? "search" : activeConversation.id}-${jumpTo}`}
								ref={messageList}
								followOutput={true}
								alignToBottom={true}
								startReached={onYReachStart}
								endReached={onYReachEnd}
								rangeChanged={onMessagesRangeChanged}
								itemsRendered={onItemsRendered}
								firstItemIndex={
									Number.MAX_SAFE_INTEGER - displayMessageGroups.length
								}
								initialTopMostItemIndex={
									jumpTo
										? jumpTo
										: (activeConversation?.data?.scrollRange?.startIndex ||
													-1) >= 0
											? displayMessageGroups.length -
												(Number.MAX_SAFE_INTEGER -
													(activeConversation?.data?.scrollRange?.startIndex ||
														0))
											: { index: "LAST" }
								}
								data={displayMessageGroups}
								itemContent={(index, g) => (
									<MessageGroup
										key={g.id}
										direction={g.direction}
										sender={g.sender?.id}
									>
										{(!activeConversation ||
											activeConversation.participants.length > 1 ||
											(g.sender?.id !== activeConversation.id &&
												g.direction === MessageDirection.Incoming)) && (
											<AvatarWithPlaceholder
												as={Avatar}
												photoUri={getUser(g.sender?.id)?.avatar}
												placeholderUri={
													getUser(g.sender?.id)?.data?.placeholderUri
												}
												displayName={getUser(g.sender?.id)?.username}
												onClick={() => avatarClick(g)}
											/>
										)}
										<MessageGroup.Messages>
											{g.messages.map(
												(m: ChatMessage<MessageContentType, any>, mIdx) =>
													m.data?.type === borogove.MessageType.MessageCall ? (
														renderCall(m.data)
													) : (
														<Message
															onClick={() =>
																setSelectedThread(m.data?.threadId)
															}
															key={m.id}
															model={{
																direction: m.direction,
																position: "normal",
															}}
															className={
																(m.id === readUpTo ? "read-up-to" : m.id) +
																" " +
																(m.content.body.length < 25 &&
																!m.data.replyToMessage
																	? "small"
																	: "")
															}
														>
															<Message.Header
																className={messageMenus[m.id] ? "active" : ""}
															>
																<Button
																	icon={
																		<FontAwesomeIcon icon={faSquareCaretDown} />
																	}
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
																	{m.direction ===
																		MessageDirection.Outgoing && (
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
																{searchMessages && (
																	<Button
																		border
																		onClick={(e) =>
																			snikketService.jumpTo(
																				m.data?.chatId(),
																				m.id,
																				m.data.timestamp,
																			)
																		}
																	>
																		jump
																	</Button>
																)}
																{m.data?.replyToMessage && (
																	<>
																		<Button
																			icon={
																				<FontAwesomeIcon
																					icon={faReply}
																					onClick={(e) => {
																						setReplyTo(m);
																						setSelectedThread(m.data?.threadId);
																					}}
																				/>
																			}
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
																					"thread " +
																					m.data.threadId.substring(0, 5)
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
																		{m.direction ===
																			MessageDirection.Outgoing &&
																			m.status === MessageStatus.Pending && (
																				<FontAwesomeIcon
																					icon={faClock}
																					title="Waiting..."
																				/>
																			)}
																		{m.direction ===
																			MessageDirection.Outgoing &&
																			m.status === MessageStatus.Sent && (
																				<FontAwesomeIcon
																					icon={faClock}
																					title="Sending..."
																				/>
																			)}
																		{m.direction ===
																			MessageDirection.Outgoing &&
																			m.status ===
																				MessageStatus.DeliveredToCloud && (
																				<FontAwesomeIcon
																					icon={faCheck}
																					title="Sent"
																				/>
																			)}
																		{m.direction ===
																			MessageDirection.Outgoing &&
																			m.status ===
																				MessageStatus.DeliveredToDevice && (
																				<FontAwesomeIcon
																					icon={faCheckDouble}
																					title="Received"
																				/>
																			)}
																		{m.direction ===
																			MessageDirection.Outgoing &&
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
																		activeConversation.participants.length >
																			2 ||
																		g.sender?.id !== activeConversation.id) &&
																		mIdx >= g.messages.length - 1 &&
																		g.direction ===
																			MessageDirection.Incoming && (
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
																				onClick={(e) =>
																					toggleReaction(
																						m,
																						reactions.find(
																							(r) =>
																								r.senderId === currentUser.id,
																						) || reactions[0],
																					)
																				}
																				key={m.id + ":reaction:" + key}
																				className={
																					reactions.find(
																						(r) =>
																							r.senderId === currentUser.id,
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
															)
														</Message>
													),
											)}
										</MessageGroup.Messages>
									</MessageGroup>
								)}
							/>
						)}
						{getTypingIndicator()}
						<Button
							className={"jump-to-bottom " + (atBottom ? "" : "visible")}
							icon={
								<FontAwesomeIcon
									icon={faAnglesDown}
									onClick={(e) => jumpToBottom()}
								/>
							}
						/>
					</div>
				)}

				<div
					as={MessageInput}
					style={{ borderTop: "1px solid #d1dbe3" }}
					{...({} as any)}
				>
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
								onClick={(e) => {
									setReplyTo(null);
									setSelectedThread(null);
								}}
							>
								cancel reply
							</Button>
						)}
						{editing && (
							<Button
								onClick={(e) => {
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
							disabled={!activeConversation}
							border
							title="Thread selector"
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
									alt="Thread selector"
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
							disabled={!activeConversation}
							onAttachClick={handleAttach}
							attachButton={true}
							placeholder="Send message"
							style={{ flex: 1, borderTop: 0, flexShrink: "initital" }}
						/>
					</div>
				</div>
			</ChatContainer>

			{activeConversation && (
				<Sidebar position="right" className={showRightSidebar ? "active" : ""}>
					<Button
						icon={<FontAwesomeIcon icon={faXmark} />}
						onClick={() => setShowRightSidebar(false)}
						style={{ float: "right" }}
					/>
					<h2>Chat details</h2>
					<code>{activeConversation.id}</code>

					<section>
						<h3>Settings</h3>
						<Button
							icon={
								<FontAwesomeIcon
									icon={
										activeConversation.data.chat.uiState ===
										borogove.UiState.Pinned
											? faThumbtackSlash
											: faThumbtack
									}
								/>
							}
							onClick={(e) => activeConversation.data.chat.togglePinned()}
						>
							{activeConversation.data.chat.uiState === borogove.UiState.Pinned
								? "Unpin Chat"
								: "Pin Chat"}
						</Button>
						<Button onClick={(e) => activeConversation.data.chat.close()}>
							{activeConversation.participants.length > 2
								? "Leave chat"
								: "Archive chat"}
						</Button>

						<label>
							<span>Notifications</span>
							<select
								onChange={(e) => {
									if (e.target.value === "all") {
										activeConversation.data.chat.setNotifications(
											false,
											true,
											true,
										);
									} else if (e.target.value === "mute") {
										activeConversation.data.chat.setNotifications(
											true,
											false,
											false,
										);
									} else if (e.target.value === "mention") {
										activeConversation.data.chat.setNotifications(
											true,
											true,
											false,
										);
									} else if (e.target.value === "reply") {
										activeConversation.data.chat.setNotifications(
											true,
											true,
											true,
										);
									}
								}}
							>
								<option
									value="all"
									selected={
										activeConversationInfo.notificationSettings === "all"
									}
								>
									All Messages
								</option>
								<option
									value="mention"
									selected={
										activeConversationInfo.notificationSettings === "mention"
									}
								>
									Mentions Only
								</option>
								<option
									value="reply"
									selected={
										activeConversationInfo.notificationSettings === "reply"
									}
								>
									Mentions and Replies Only
								</option>
								<option
									value="mute"
									selected={
										activeConversationInfo.notificationSettings === "mute"
									}
								>
									Mute
								</option>
							</select>
						</label>

						{activeConversation.data.chat.isBlocked && (
							<Button
								onClick={() => activeConversation.data.chat.unblock(true)}
							>
								Unblock
							</Button>
						)}
						{!activeConversation.data.chat.isBlocked && (
							<Button
								onClick={() => activeConversation.data.chat.block(null, true)}
							>
								Block
							</Button>
						)}
						{!activeConversation.data.chat.isBlocked && (
							<Button
								onClick={() =>
									activeConversation.data.chat.block(
										currentMessages
											.findLast(() => true)
											?.messages?.findLast(() => true)?.data,
										true,
									)
								}
							>
								Report Spam
							</Button>
						)}

						{activeConversation.participants.length > 2 && (
							<>
								<h3>Members</h3>
								<ul>
									{activeConversation.participants.sort().map((p) => (
										<li>
											{
												activeConversation.data.chat.getParticipantDetails(p.id)
													.displayName
											}
										</li>
									))}
								</ul>
							</>
						)}
					</section>
				</Sidebar>
			)}

			{audioTracks.map((data) => (
				<audio
					key={data.chatId + "/" + (data.streams[0]?.id || "")}
					ref={(audio) => {
						if (audio) {
							audio.srcObject = new MediaStream([data.track]);
							audio.play();
						}
					}}
				></audio>
			))}

			{ongoingCall && (
				<Draggable allowMobileScroll={true}>
					<div
						style={{
							position: "fixed",
							top: "50%",
							left: "50%",
							zIndex: 100,
							width: "max-content",
						}}
					>
						<Paper
							elevation={4}
							sx={{
								transform: "translateX(-50%)",
								border: "1px solid red",
								padding: "0.5em 1em",
								borderRadius: "1em",
							}}
						>
							{ongoingCall.data.chat.videoTracks().length > 0 && (
								<div className="container">
									<div className="row">
										{ongoingCall.data.chat.videoTracks().map((track) => (
											<div className="col">
												<div className="embed-responsive embed-responsive-4by3">
													<video
														className="embed-responsive-item"
														key={track.id}
														ref={(video) => {
															if (video) {
																video.srcObject = new MediaStream([track]);
																video.play();
															}
														}}
													></video>
												</div>
											</div>
										))}
									</div>
								</div>
							)}

							<div
								style={{
									display: showDtmf ? "block" : "none",
									textAlign: "center",
								}}
							>
								<div>
									<Button
										icon={<FontAwesomeIcon icon={fa1} />}
										onClick={(e) => oneDtmf("1")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={fa2} />}
										onClick={(e) => oneDtmf("2")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={fa3} />}
										onClick={(e) => oneDtmf("3")}
									/>
								</div>
								<div>
									<Button
										icon={<FontAwesomeIcon icon={fa4} />}
										onClick={(e) => oneDtmf("4")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={fa5} />}
										onClick={(e) => oneDtmf("5")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={fa6} />}
										onClick={(e) => oneDtmf("6")}
									/>
								</div>
								<div>
									<Button
										icon={<FontAwesomeIcon icon={fa7} />}
										onClick={(e) => oneDtmf("7")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={fa8} />}
										onClick={(e) => oneDtmf("8")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={fa9} />}
										onClick={(e) => oneDtmf("9")}
									/>
								</div>
								<div>
									<Button
										icon={<FontAwesomeIcon icon={faStarOfLife} />}
										onClick={(e) => oneDtmf("*")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={fa0} />}
										onClick={(e) => oneDtmf("0")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={faHashtag} />}
										onClick={(e) => oneDtmf("#")}
									/>
								</div>
							</div>
							<FontAwesomeIcon
								icon={faGripVertical}
								style={{ marginRight: "1em" }}
							/>
							<AvatarWithPlaceholder
								photoUri={ongoingCall.data.chat.getPhoto()}
								placeholderUri={ongoingCall.data.chat.getPlaceholder()}
								displayName={ongoingCall.data.chat.getDisplayName()}
								style={{ display: "inline-block", marginRight: "1em" }}
								onClick={() =>
									snikketService.jumpTo(ongoingCall.id, null, null)
								}
							/>
							<span
								style={{
									display: "inline-block",
									width: "7em",
									maxWidth: "16vw",
									minWidth: "4em",
								}}
							>
								On call…
							</span>

							{ongoingCall.data.chat.dtmf() && (
								<Button
									icon={<Dialpad />}
									onClick={() => setShowDtmf(!showDtmf)}
									style={{ margin: 0 }}
								/>
							)}

							<Button
								icon={<FontAwesomeIcon icon={faDesktop} />}
								onClick={() =>
									navigator.mediaDevices
										.getDisplayMedia()
										.then((stream) =>
											activeConversation.data.chat.addMedia([stream]),
										)
								}
								style={{ margin: 0 }}
							/>

							<Button
								icon={<FontAwesomeIcon icon={faPhone} />}
								onClick={() => ongoingCall.data.chat.hangup()}
								style={{
									background: "red",
									borderRadius: "100%",
									color: "white",
									width: "2.3em",
									height: "2.3em",
									marginLeft: "0.75em",
								}}
							/>
						</Paper>
					</div>
				</Draggable>
			)}

			{outgoingCall && (
				<Draggable allowMobileScroll={true}>
					<div
						style={{ position: "fixed", top: "50%", left: "50%", zIndex: 100 }}
					>
						<Paper
							elevation={4}
							sx={{
								transform: "translateX(-50%)",
								padding: "1em 4em",
								borderRadius: "1em",
								textAlign: "center",
							}}
						>
							<FontAwesomeIcon
								icon={faGripHorizontal}
								style={{ marginBottom: "1em" }}
							/>

							<h2 style={{ padding: 0, fontSize: "1.5em" }}>Calling…</h2>

							<div style={{ marginTop: "1.5em" }}>
								<AvatarWithPlaceholder
									photoUri={outgoingCall.data.chat.getPhoto()}
									placeholderUri={outgoingCall.data.chat.getPlaceholder()}
									displayName={outgoingCall.data.chat.getDisplayName()}
									style={{ display: "inline-block", marginRight: "1em" }}
									onClick={() =>
										snikketService.jumpTo(outgoingCall.id, null, null)
									}
								/>
								{outgoingCall.data.chat.getDisplayName()}
							</div>

							<Button
								onClick={() => outgoingCall.data.chat.hangup()}
								style={{
									background: "red",
									borderRadius: "10em",
									color: "white",
									padding: "0.5em 2em",
									marginTop: "1.5em",
								}}
							>
								Cancel
							</Button>
						</Paper>
					</div>
				</Draggable>
			)}

			{incomingCall && (
				<Draggable allowMobileScroll={true}>
					<div
						style={{ position: "fixed", top: "50%", left: "50%", zIndex: 100 }}
					>
						<Paper
							elevation={4}
							sx={{
								transform: "translateX(-50%)",
								padding: "1em 4em",
								borderRadius: "1em",
								textAlign: "center",
							}}
						>
							<FontAwesomeIcon
								icon={faGripHorizontal}
								style={{ marginBottom: "1em" }}
							/>

							<h2 style={{ padding: 0, fontSize: "1.5em" }}>Incoming call</h2>

							<div style={{ marginTop: "1.5em" }}>
								<AvatarWithPlaceholder
									photoUri={incomingCall.data.chat.getPhoto()}
									placeholderUri={incomingCall.data.chat.getPlaceholder()}
									displayName={incomingCall.data.chat.getDisplayName()}
									style={{ display: "inline-block", marginRight: "1em" }}
									onClick={() =>
										snikketService.jumpTo(incomingCall.id, null, null)
									}
								/>
								{incomingCall.data.chat.getDisplayName()}
							</div>

							<div style={{ marginTop: "1.5em" }}>
								<Button
									border
									onClick={() => {
										incomingCall.data.chat.acceptCall();
										snikketService.stopCallRinging(incomingCall.id);
									}}
									style={{
										borderRadius: "10em",
										padding: "0.5em 2em",
									}}
								>
									Join Call
								</Button>
								<Button
									onClick={() => {
										incomingCall.data.chat.hangup();
										snikketService.stopCallRinging(incomingCall.id);
									}}
									style={{
										background: "red",
										borderRadius: "10em",
										color: "white",
										padding: "0.5em 2em",
									}}
								>
									Decline
								</Button>
							</div>
						</Paper>
					</div>
				</Draggable>
			)}

			<Dialog
				open={scanQRCode}
				onClose={() => setScanQRCode(false)}
				fullScreen={useMediaQuery("(max-width: 576px)")}
				onClick={() => setScanQRCode(false)}
			>
				<video ref={qrScanVideo}></video>
				<p style={{ textAlign: "center", marginTop: "1em" }}>{qrStatus}</p>
			</Dialog>
		</MainContainer>
	);
};
