import {
	useState,
	useEffect,
	useRef,
	useSyncExternalStore,
	useCallback,
	useContext,
} from "react";
import { useDebounce } from "usehooks-ts";
import { QRCanvas, frontalCamera } from "qr/dom.js";
import {
	Outlet,
	Navigate,
	useNavigate,
	useParams,
	useSearchParams,
	useLocation,
	useOutletContext,
} from "react-router";
import Fuse from "fuse.js";
import { Virtuoso } from "react-virtuoso";
import { Menu, MenuItem, Paper, Dialog } from "@mui/material";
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
	ConversationHeader,
	TypingIndicator,
	Search,
} from "@chatscope/chat-ui-kit-react";
import Dialpad from "@mui/icons-material/Dialpad";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
	faPencil,
	faPhone,
	faDesktop,
	faGripHorizontal,
	faGripVertical,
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
	faThumbtack,
	faThumbtackSlash,
} from "@fortawesome/free-solid-svg-icons";

import { SnikketChatService } from "../SnikketChatService";
import { AvatarWithPlaceholder } from "./AvatarWithPlaceholder";
import { confirmDialog } from "./ConfirmDialog";
import { SettingsContext } from "./Settings";
import { href, showNotification, useEffectEvent, useDrafts } from "../util";

import * as borogove from "borogove";

borogove.Config.relativeHashUri = true;

export const Chats = () => {
	const location = useLocation();
	const params = useParams();
	const navigate = useNavigate();
	const [searchParams, setSearchParams] = useSearchParams();
	const { persistence, client, logout, snikketService } = useOutletContext<{
		persistence: borogove.Persistence & borogove.persistence.KeyValueStore;
		client: borogove.Client;
		logout: (completely: boolean) => void;
		snikketService: SnikketChatService;
	}>();
	const { audibleNotifications } = useContext(SettingsContext);

	const showSidebar = !params.chatId;
	const showRightSidebar = location.pathname.endsWith("/details");

	const chatProxies = useRef(new WeakMap()).current;
	const chatsRef = useRef<borogove.Chat[] | null>(client.getChats());
	const chats: borogove.Chat[] = useSyncExternalStore(
		(callback) => {
			const token = client.addChatsUpdatedListener((updatedChats) => {
				for (const chat of updatedChats) {
					chatProxies.delete(chat);
				}

				chatsRef.current = null;
				callback();
			});

			return () => {
				client.removeEventListener(token);
			};
		},
		() => {
			if (chatsRef.current != null) return chatsRef.current;

			return (chatsRef.current = client.getChats().map((chat) => {
				if (!chatProxies.has(chat)) {
					chatProxies.set(chat, new Proxy(chat, {}));
				}
				return chatProxies.get(chat);
			}));
		},
	);

	const activeChat = params.chatId
		? chats.find((c) => c.chatId === params.chatId)
		: null;
	let activeChatNotifications: "all" | "mute" | "mention" | "reply" = "all";
	if (activeChat) {
		if (activeChat.notificationsFiltered()) {
			if (activeChat.notifyReply()) {
				activeChatNotifications = "reply";
			} else if (activeChat.notifyMention()) {
				activeChatNotifications = "mention";
			} else {
				activeChatNotifications = "mute";
			}
		}
	}

	const openNotificationsRef = useRef([] as Notification[]);
	const notificationEvent = useEffectEvent((message: borogove.ChatMessage) => {
		(async () => {
			if (message.type === borogove.MessageType.MessageCall) return;
			const chat = client.getChat(message.chatId());
			if (!chat) return;

			if (
				!document.hidden &&
				document.hasFocus() &&
				message.chatId() === activeChat?.chatId
			)
				return;
			if (
				!chat.notificationsFiltered() ||
				(chat.notifyMention() &&
					(message.text ?? "").indexOf(client.displayName()) >= 0) ||
				(chat.notifyReply() &&
					message.replyToMessage &&
					chat.getParticipantDetails(message.replyToMessage.senderId)?.isSelf)
			) {
				if (audibleNotifications) new Audio("/message.opus").play();
				const notif = await showNotification(client.accountId(), message);
				if (notif) openNotificationsRef.current.push(notif);
			}
		})();
	});

	const [typingUsers, setTypingUsers] = useState<Record<string, string[]>>({});
	useEffect(() => {
		chatsRef.current = null;
		const userStateToken = client.addUserStateListener(
			(userId, chatId, threadId, state) => {
				void threadId;

				if (state === borogove.UserState.Composing) {
					setTypingUsers((existing) => ({
						...existing,
						[chatId]: [...(existing[chatId] || []), userId],
					}));
				} else {
					setTypingUsers((existing) => ({
						...existing,
						[chatId]: (existing[chatId] || []).filter((id) => id !== userId),
					}));
				}
			},
		);

		const messageToken = client.addChatMessageListener(
			(message: borogove.ChatMessage) => {
				if (message.isIncoming()) notificationEvent(message);
			},
		);

		return () => {
			client.removeEventListener(userStateToken);
			client.removeEventListener(messageToken);
		};
	}, [client]);

	const { getDraft, setDraft } = useDrafts();

	const [audioTracks, setAudioTracks] = useState<
		Array<{ chatId: string; track: MediaStreamTrack; streams: MediaStream[] }>
	>([]);
	useEffect(() => {
		const callAudioHandler = (ev: Event) => {
			const e = ev as CustomEvent;
			setAudioTracks((audioTracks) => audioTracks.concat(e.detail));
			e.detail.track.addEventListener("ended", () => {
				setAudioTracks((audioTracks) =>
					audioTracks.filter((item) => item.track.id === e.detail.track.id),
				);
			});
		};
		window.addEventListener("call-audio-track", callAudioHandler);

		return () => {
			window.removeEventListener("call-audio-track", callAudioHandler);
		};
	}, []);

	useEffect(() => {
		const clickHandler = (e: MouseEvent) => {
			const target =
				e.target instanceof HTMLElement ? e.target.closest("a") : null;

			if (target && target.href.startsWith("xmpp:")) {
				e.preventDefault();
				if (screen.width < 576) {
					navigate(
						href(
							"/accounts/:accountId/chats",
							{
								accountId: client.accountId(),
							},
							new URLSearchParams({ q: target.href }),
						),
					);
				} else {
					setSearchParams({ q: target.href });
				}
			}
		};
		document.addEventListener("click", clickHandler);

		return () => {
			document.removeEventListener("click", clickHandler);
		};
	}, [setSearchParams, client, navigate]);

	const searchQ = searchParams.get("q");
	const debouncedSearch = useDebounce(searchQ, 300);
	const [availableChats, setAvailableChats] = useState({
		q: "",
		chats: [] as borogove.AvailableChat[],
	});
	const [showDtmf, setShowDtmf] = useState(false);
	const [addContactAnchorEl, setAddContactAnchorEl] =
		useState<null | HTMLElement>(null);

	const [scanQRCode, setScanQRCode] = useState(false);
	const [qrStatus, setQRStatus] = useState("Loading camera...");
	const qrDecodeTimeout = useRef<number | null>(null);
	const qrCamera = useRef<Awaited<ReturnType<typeof frontalCamera>> | null>(
		null,
	);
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
								setSearchParams({ q: data });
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
		[scanQRCode, setSearchParams],
	);

	const confirmThenLogout = () => {
		confirmDialog({
			message:
				"Do you want to also delete all chats and messages from this device?",
			accept: () => logout(true),
			reject: () => logout(false),
		});
	};

	const startChat = (availableChat: borogove.AvailableChat, trust: boolean) => {
		const chat = client.startChat(availableChat);
		if (trust) chat.setTrusted(trust);
		chat.bookmark();
		return chat;
	};

	const conversationInfo = (c: borogove.Chat) => {
		let info: string | JSX.Element = c.preview();
		const draft = getDraft(c.chatId);
		if (c.chatId !== params.chatId && draft?.text) {
			info = "Draft: " + draft.text;
		}
		if (c.syncing()) {
			info = `Syncing (${c.inSync ? "S" : "s"}${c.livePresence() ? "L" : "l"}) ...`;
		}
		if (c.callStatus() === borogove.CallStatus.Incoming) {
			info = "📲 " + info;
		}
		if (c.callStatus() === borogove.CallStatus.Ongoing) {
			info = "📞 " + info;
		}
		if ((typingUsers[c.chatId] || []).length > 0) {
			info = <TypingIndicator content={info} />;
		}

		return {
			fn: c.getDisplayName(),
			photo: c.getPhoto(),
			placeholder: c.getPlaceholder(),
			info,
		};
	};

	const conversationSearch = new Fuse<borogove.Chat>(chats, {
		useExtendedSearch: true,
		keys: [
			{
				name: "fn",
				weight: 2,
				getFn: (c: borogove.Chat) => c.getDisplayName(),
			},
			"chatId",
		],
	});

	const searchChats = useEffectEvent(() => {
		const search = searchQ;
		if (search) {
			client.findAvailableChats(search, (q, chats) => {
				if (search === q) setAvailableChats({ q: q, chats: chats });
				return search !== q;
			});
		}
	});
	useEffect(() => {
		searchChats();
	}, [debouncedSearch]);

	const ringbackTimer = useRef<number | null>(null);
	const ongoingCall = chats.find(
		(c) => c.callStatus() === borogove.CallStatus.Ongoing,
	);
	const outgoingCall = chats.find(
		(c) => c.callStatus() === borogove.CallStatus.Outgoing,
	);
	const incomingCall = chats.find(
		(c) => c.callStatus() === borogove.CallStatus.Incoming,
	);

	const oneDtmf = (
		digit:
			| "1"
			| "2"
			| "3"
			| "4"
			| "5"
			| "6"
			| "7"
			| "8"
			| "9"
			| "0"
			| "*"
			| "#",
	) => {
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

		ongoingCall?.dtmf()?.insertDTMF(digit, duration);

		setTimeout(() => {
			oscillator1.stop();
			oscillator2.stop();
			audioContext.close();
		}, duration);
	};

	const playRingback = useCallback(() => {
		const play = () => {
			if (
				!outgoingCall ||
				outgoingCall.callStatus() !== borogove.CallStatus.Outgoing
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
			oscillator1.frequency.setValueAtTime(
				frequency1,
				audioContext.currentTime,
			);

			const oscillator2 = audioContext.createOscillator();
			oscillator2.type = "sine";
			oscillator2.frequency.setValueAtTime(
				frequency2,
				audioContext.currentTime,
			);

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

			ringbackTimer.current = setTimeout(play, duration * 1.5);
		};
		play();
	}, [outgoingCall]);

	useEffect(() => {
		if (outgoingCall) {
			playRingback();
		}

		return () => {
			if (ringbackTimer.current) {
				clearTimeout(ringbackTimer.current);
				ringbackTimer.current = null;
			}
		};
	}, [outgoingCall, playRingback]);

	const renderConversations: Array<
		{ item: borogove.Chat } | borogove.AvailableChat
	> = searchQ
		? (searchQ === availableChats.q
				? availableChats.chats.filter(
						(result) => !chats.find((c) => c.chatId === result.chatId),
					)
				: ([] as Array<Fuse.FuseResult<borogove.Chat> | borogove.AvailableChat>)
			).concat(conversationSearch.search(searchQ))
		: chats.map((c) => ({ item: c }));

	return (
		<MainContainer responsive>
			<Sidebar
				position="left"
				scrollable={false}
				className={showSidebar ? "active" : ""}
			>
				<ConversationHeader>
					<ConversationHeader.Content>
						<h1>Messages</h1>
					</ConversationHeader.Content>
					<ConversationHeader.Actions>
						<Button
							title="Start new chat"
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
										const q = e.currentTarget.querySelector("input")?.value;
										setSearchParams(q ? { q } : {});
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
							title="Remove this account"
							icon={<FontAwesomeIcon icon={faRightFromBracket} />}
							onClick={confirmThenLogout}
						/>
					</ConversationHeader.Actions>
				</ConversationHeader>
				<Search
					placeholder="Search by name, ID"
					value={searchQ || ""}
					onChange={(q) => setSearchParams(q ? { q } : {})}
					onClearClick={() => setSearchParams({})}
				/>
				{searchQ && searchQ.length > 0 && (
					<Conversation
						name={"Search messages for"}
						info={searchQ}
						onClick={() => {
							navigate(
								href(
									"/accounts/:accountId/search",
									{
										accountId: client.accountId(),
									},
									searchParams,
								),
							);
						}}
					>
						<Conversation.Operations visible>
							<Button
								icon={<FontAwesomeIcon icon={faMagnifyingGlassArrowRight} />}
								onClick={() => {
									navigate(
										href(
											"/accounts/:accountId/search",
											{
												accountId: client.accountId(),
											},
											searchParams,
										),
									);
								}}
							/>
						</Conversation.Operations>
					</Conversation>
				)}
				<Virtuoso
					totalCount={renderConversations.length}
					itemContent={(index) => {
						const result = renderConversations[index];
						if (!("item" in result)) {
							return (
								<Conversation
									key={result.chatId}
									name={result.displayName}
									info={result.note}
									onClick={() =>
										navigate(
											href(
												"./chats/:chatId",
												{
													chatId: startChat(result, false)?.chatId,
												},
												searchParams,
											),
										)
									}
								>
									<Conversation.Operations visible>
										{!result.isChannel() && (
											<AddUserButton
												onClick={() =>
													navigate(
														href(
															"./chats/:chatId",
															{
																chatId: startChat(result, true)?.chatId,
															},
															searchParams,
														),
													)
												}
											/>
										)}
										{result.isChannel() && (
											<ArrowButton
												direction="right"
												onClick={() =>
													navigate(
														href(
															"./chats/:chatId",
															{
																chatId: startChat(result, true)?.chatId,
															},
															searchParams,
														),
													)
												}
											/>
										)}
									</Conversation.Operations>
								</Conversation>
							);
						}

						const c: borogove.Chat = result.item;

						// Helper for getting the data of the first participant
						const info = conversationInfo(c);

						return (
							<Conversation
								key={c.chatId}
								name={info.fn}
								info={info.info}
								active={params.chatId === c.chatId}
								unreadCnt={c.unreadCount()}
								accessKey={index < 10 ? "" + (index + 1) : undefined}
								onClick={() => {
									const scrollTo = getDraft(c.chatId)?.scrollTo;
									navigate(
										href(
											"./chats/:chatId",
											{ chatId: c.chatId },
											searchParams,
										) +
											(scrollTo || c.readUpTo()
												? `#message:${scrollTo || c.readUpTo()}`
												: ""),
									);
								}}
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

			{params.chatId && !activeChat ? (
				<Navigate
					to={href("/accounts/:accountId", { accountId: client.accountId() })}
				/>
			) : (
				<Outlet
					context={{
						active: !showSidebar && !showRightSidebar,
						activeChat,
						persistence,
						getDraft,
						setDraft,
						client,
						snikketService,
						openNotificationsRef,
						typingUsers: params.chatId ? typingUsers[params.chatId] || [] : [],
					}}
				/>
			)}

			{activeChat && (
				<Sidebar position="right" className={showRightSidebar ? "active" : ""}>
					<Button
						icon={<FontAwesomeIcon icon={faXmark} />}
						onClick={() =>
							navigate(location.pathname.replace(/\/details$/, ""))
						}
						style={{ float: "right" }}
					/>
					<h2>Chat details</h2>
					<code>{activeChat.chatId}</code>

					<section>
						<h3>Settings</h3>
						<Button
							icon={
								<FontAwesomeIcon
									icon={
										activeChat.uiState === borogove.UiState.Pinned
											? faThumbtackSlash
											: faThumbtack
									}
								/>
							}
							onClick={() => activeChat.togglePinned()}
						>
							{activeChat.uiState === borogove.UiState.Pinned
								? "Unpin Chat"
								: "Pin Chat"}
						</Button>
						<Button onClick={() => activeChat.close()}>
							{activeChat.getParticipants().length > 2
								? "Leave chat"
								: "Archive chat"}
						</Button>

						<label>
							<span>Notifications</span>
							<select
								onChange={(e) => {
									if (e.target.value === "all") {
										activeChat.setNotifications(false, true, true);
									} else if (e.target.value === "mute") {
										activeChat.setNotifications(true, false, false);
									} else if (e.target.value === "mention") {
										activeChat.setNotifications(true, true, false);
									} else if (e.target.value === "reply") {
										activeChat.setNotifications(true, true, true);
									}
								}}
							>
								<option
									value="all"
									selected={activeChatNotifications === "all"}
								>
									All Messages
								</option>
								<option
									value="mention"
									selected={activeChatNotifications === "mention"}
								>
									Mentions Only
								</option>
								<option
									value="reply"
									selected={activeChatNotifications === "reply"}
								>
									Mentions and Replies Only
								</option>
								<option
									value="mute"
									selected={activeChatNotifications === "mute"}
								>
									Mute
								</option>
							</select>
						</label>

						{activeChat.isBlocked && (
							<Button onClick={() => activeChat.unblock(true)}>Unblock</Button>
						)}
						{!activeChat.isBlocked && (
							<Button onClick={() => activeChat.block(null, true)}>
								Block
							</Button>
						)}
						{!activeChat.isBlocked && (
							<Button
								onClick={() => activeChat.block(activeChat.lastMessage, true)}
							>
								Report Spam
							</Button>
						)}

						{activeChat.getParticipants().length > 2 && (
							<>
								<h3>Members</h3>
								<ul>
									{activeChat
										.getParticipants()
										.sort()
										.map((p) => (
											<li key={`participant-${p}`}>
												{activeChat.getParticipantDetails(p).displayName}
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
							{ongoingCall.videoTracks().length > 0 && (
								<div className="container">
									<div className="row">
										{ongoingCall.videoTracks().map((track) => (
											<div key={`video-${track.id}`} className="col">
												<div className="embed-responsive embed-responsive-4by3">
													<video
														className="embed-responsive-item"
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
										onClick={() => oneDtmf("1")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={fa2} />}
										onClick={() => oneDtmf("2")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={fa3} />}
										onClick={() => oneDtmf("3")}
									/>
								</div>
								<div>
									<Button
										icon={<FontAwesomeIcon icon={fa4} />}
										onClick={() => oneDtmf("4")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={fa5} />}
										onClick={() => oneDtmf("5")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={fa6} />}
										onClick={() => oneDtmf("6")}
									/>
								</div>
								<div>
									<Button
										icon={<FontAwesomeIcon icon={fa7} />}
										onClick={() => oneDtmf("7")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={fa8} />}
										onClick={() => oneDtmf("8")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={fa9} />}
										onClick={() => oneDtmf("9")}
									/>
								</div>
								<div>
									<Button
										icon={<FontAwesomeIcon icon={faStarOfLife} />}
										onClick={() => oneDtmf("*")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={fa0} />}
										onClick={() => oneDtmf("0")}
									/>
									<Button
										icon={<FontAwesomeIcon icon={faHashtag} />}
										onClick={() => oneDtmf("#")}
									/>
								</div>
							</div>
							<FontAwesomeIcon
								icon={faGripVertical}
								style={{ marginRight: "1em" }}
							/>
							<AvatarWithPlaceholder
								photoUri={ongoingCall.getPhoto()}
								placeholderUri={ongoingCall.getPlaceholder()}
								displayName={ongoingCall.getDisplayName()}
								style={{ display: "inline-block", marginRight: "1em" }}
								onClick={() =>
									navigate(
										href(
											"./chats/:chatId",
											{ chatId: ongoingCall.chatId },
											searchParams,
										),
									)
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

							{ongoingCall.dtmf() && (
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
										.then((stream) => activeChat?.addMedia([stream]))
								}
								style={{ margin: 0 }}
							/>

							<Button
								icon={<FontAwesomeIcon icon={faPhone} />}
								onClick={() => ongoingCall.hangup()}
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
									photoUri={outgoingCall.getPhoto()}
									placeholderUri={outgoingCall.getPlaceholder()}
									displayName={outgoingCall.getDisplayName()}
									style={{ display: "inline-block", marginRight: "1em" }}
									onClick={() =>
										navigate(
											href(
												"./chats/:chatId",
												{ chatId: outgoingCall.chatId },
												searchParams,
											),
										)
									}
								/>
								{outgoingCall.getDisplayName()}
							</div>

							<Button
								onClick={() => outgoingCall.hangup()}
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
									photoUri={incomingCall.getPhoto()}
									placeholderUri={incomingCall.getPlaceholder()}
									displayName={incomingCall.getDisplayName()}
									style={{ display: "inline-block", marginRight: "1em" }}
									onClick={() =>
										navigate(
											href(
												"./chats/:chatId",
												{ chatId: incomingCall.chatId },
												searchParams,
											),
										)
									}
								/>
								{incomingCall.getDisplayName()}
							</div>

							<div style={{ marginTop: "1.5em" }}>
								<Button
									border
									onClick={() => {
										incomingCall.acceptCall();
										snikketService.stopCallRinging(incomingCall.chatId);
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
										incomingCall.hangup();
										snikketService.stopCallRinging(incomingCall.chatId);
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
