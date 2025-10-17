import { useState, useEffect, useRef, useCallback } from "react";
import { useDebounce } from "usehooks-ts";
import { QRCanvas, frontalCamera } from "qr/dom.js";
import {
	Outlet,
	useNavigate,
	useParams,
	useSearchParams,
	useLocation,
	useOutletContext,
} from "react-router";
import { href } from "../util";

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

import { useChat } from "@chatscope/use-chat";
import { SnikketChatService } from "../SnikketChatService";
import { AvatarWithPlaceholder } from "./AvatarWithPlaceholder";
import { confirmDialog } from "./ConfirmDialog";
import Fuse from "fuse.js";
import { Virtuoso } from "react-virtuoso";

import * as borogove from "borogove";

borogove.Config.relativeHashUri = true;

export const Chats = () => {
	const persistence = useOutletContext<
		borogove.Persistence & borogove.persistence.KeyValueStore
	>();

	// Get all chat related values and methods from useChat hook
	const {
		currentMessages,
		conversations,
		activeConversation,
		setActiveConversation,
		service,
		getConversation,
		removeMessagesFromConversation,
	} = useChat();

	const navigate = useNavigate();

	const snikketService = service as SnikketChatService;

	const [audioTracks, setAudioTracks] = useState([]);
	useEffect(() => {
		window.addEventListener("call-audio-track", (e: CustomEvent) => {
			setAudioTracks(audioTracks.concat(e.detail));
			e.detail.track.addEventListener("ended", () => {
				setAudioTracks(
					audioTracks.filter((item) => item.track.id === e.detail.track.id),
				);
			});
		});
	}, []);

	const previousConversation = useRef(null);
	const [showSidebar, setShowSidebar] = useState(true);
	const [showRightSidebar, setShowRightSidebar] = useState(false);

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
		if (didNav) return;

		if (showRightSidebar) {
			if (!location.pathname.endsWith("/details")) navigate("./details");
		} else {
			if (location.pathname.endsWith("/details"))
				navigate(location.pathname.replace(/\/details$/, ""));
		}
	}, [showRightSidebar]);

	useEffect(() => {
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

		previousConversation.current = activeConversation;

		if (didNav) return;
		if (location.pathname.endsWith("/search") && !activeConversation) return;

		if (activeConversation) {
			setShowSidebar(false);
			setShowRightSidebar(false);
		}

		let path = href("/accounts/:accountId/chats/:chatId", {
			accountId: snikketService.accountId(),
			chatId: activeConversation?.id || "",
		});
		if (showRightSidebar && activeConversation) path += "/details";
		if (searchParams.size > 0) path += "?" + searchParams;
		navigate(path);
	}, [activeConversation]);

	const debouncedSearch = useDebounce(searchParams.get("q"), 300);
	const [availableChats, setAvailableChats] = useState({ q: "", chats: [] });
	const [showDtmf, setShowDtmf] = useState(false);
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
		[scanQRCode],
	);

	const logout = () => {
		confirmDialog({
			message:
				"Do you want to also delete all chats and messages from this device?",
			accept: () => snikketService.logout(true).then(() => navigate("/")),
			reject: () => snikketService.logout(false).then(() => navigate("/")),
		});
	};

	const conversationInfo = (c) => {
		let info = c.data.chat.preview();
		if (c.id !== activeConversation?.id && c.draft) {
			info = "Draft: " + c.draft;
		}
		if (c.data.chat.syncing()) {
			info = `Syncing (${c.data.chat.inSync ? "S" : "s"}${c.data.chat.livePresence() ? "L" : "l"}) ...`;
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
		if (debouncedSearch) {
			snikketService.findAvailableChats(debouncedSearch, (q, chats) => {
				if (debouncedSearch === q) setAvailableChats({ q: q, chats: chats });
			});
		}
	}, [debouncedSearch]);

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

	const activeConversationInfo =
		activeConversation && conversationInfo(activeConversation);

	const renderConversations = searchParams.get("q")
		? (searchParams.get("q") === availableChats.q
				? availableChats.chats.filter(
						(result) => !getConversation(result.chatId),
					)
				: []
			).concat(conversationSearch.search(searchParams.get("q")))
		: conversations.map((c) => ({ item: c }));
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
										const q = e.currentTarget.querySelector("input").value;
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
							onClick={() => logout()}
						/>
					</ConversationHeader.Actions>
				</ConversationHeader>
				<Search
					placeholder="Search by name, ID"
					value={searchParams.get("q") || ""}
					onChange={(q) => setSearchParams(q ? { q } : {})}
					onClearClick={() => setSearchParams({})}
				/>
				{searchParams.get("q") && searchParams.get("q").length > 0 && (
					<Conversation
						name={"Search messages for"}
						info={searchParams.get("q")}
						onClick={() => {
							setShowSidebar(false);
							navigate(
								href(
									"/accounts/:accountId/search",
									{
										accountId: snikketService.accountId(),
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
									setShowSidebar(false);
									navigate(
										href(
											"/accounts/:accountId/search",
											{
												accountId: snikketService.accountId(),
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

			<Outlet
				context={{ active: !showSidebar && !showRightSidebar, persistence }}
			/>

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
							onClick={() => activeConversation.data.chat.togglePinned()}
						>
							{activeConversation.data.chat.uiState === borogove.UiState.Pinned
								? "Unpin Chat"
								: "Pin Chat"}
						</Button>
						<Button onClick={() => activeConversation.data.chat.close()}>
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
										<li key={`participant-${p.id}`}>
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
