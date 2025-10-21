import {
	ChatEvent,
	ChatEventHandler,
	ChatEventType,
	ChatMessage,
	Conversation,
	ConversationRole,
	IChatService,
	IStorage,
	MessageContentType,
	MessageDirection,
	MessageStatus,
	Participant,
	Presence,
	SendMessageServiceParams,
	SendTypingServiceParams,
	Sender,
	SenderType,
	UpdateState,
	User,
	UserStatus,
	UserTypingEvent,
} from "@chatscope/use-chat";
import * as borogove from "borogove";

import { href } from "./util";

type EventHandlers = {
	onMessage: ChatEventHandler<
		ChatEventType.Message,
		ChatEvent<ChatEventType.Message>
	>;
	onConnectionStateChanged: ChatEventHandler<
		ChatEventType.ConnectionStateChanged,
		ChatEvent<ChatEventType.ConnectionStateChanged>
	>;
	onUserConnected: ChatEventHandler<
		ChatEventType.UserConnected,
		ChatEvent<ChatEventType.UserConnected>
	>;
	onUserDisconnected: ChatEventHandler<
		ChatEventType.UserDisconnected,
		ChatEvent<ChatEventType.UserDisconnected>
	>;
	onUserPresenceChanged: ChatEventHandler<
		ChatEventType.UserPresenceChanged,
		ChatEvent<ChatEventType.UserPresenceChanged>
	>;
	onUserTyping: ChatEventHandler<
		ChatEventType.UserTyping,
		ChatEvent<ChatEventType.UserTyping>
	>;
};

export class SnikketChatService implements IChatService {
	storage?: IStorage;
	updateState: UpdateState;
	xmppClient?: borogove.Client;
	callNotification: Notification;
	audioNotification: HTMLAudioElement;
	callNotificationHandled: boolean = false;
	stateTimeout?: ReturnType<typeof setTimeout> = null;
	loadingMessagesFor: Set<string> = new Set();
	removeAccount: (string) => void = () => {};
	needAuth = false;
	notifications = [];

	eventHandlers: EventHandlers = {
		onMessage: () => {},
		onConnectionStateChanged: () => {},
		onUserConnected: () => {},
		onUserDisconnected: () => {},
		onUserPresenceChanged: () => {},
		onUserTyping: () => {},
	};

	constructor(
		xmppClient: borogove.Client,
		idbp: borogove.persistence.IDB,
		storage: IStorage,
		update: UpdateState,
	) {
		this.xmppClient = xmppClient;

		window.addEventListener("visibilitychange", () => {
			if (document.visibilityState === "hidden") {
				this.xmppClient.setNotInForeground();
			} else {
				this.xmppClient.setInForeground();
			}
		});

		this.xmppClient.addCallRingListener((session) => {
			// Give time for push to probably come in first
			setTimeout(() => this.showCallNotification(session), 500);
		});

		this.xmppClient.addCallRetractListener((chatId: string) => {
			this.stopCallRinging(chatId);
		});

		this.xmppClient.addCallRingingListener(() => {
			this.doStateUpdate();
		});

		this.xmppClient.addCallMediaListener((session, audio, video) => {
			navigator.mediaDevices
				.getUserMedia({ audio: audio, video: video })
				.then((stream) => {
					session.supplyMedia([stream]);
				})
				.catch(console.error);
		});

		this.xmppClient.addCallTrackListener((chatId, track, streams) => {
			if (track.kind === "audio")
				window.dispatchEvent(
					new CustomEvent("call-audio-track", {
						detail: { chatId, track, streams },
					}),
				);
			if (track.kind === "video") {
				track.addEventListener("mute", () => this.doStateUpdate());
				track.addEventListener("unmute", () => this.doStateUpdate());
			}
			track.addEventListener("ended", () => this.doStateUpdate());
		});

		this.xmppClient.addStatusOnlineListener(() => {
			this.needAuth = false;
			if (navigator.storage && navigator.storage.persist) {
				navigator.storage.persist();
			}

			this.storage.setPresence(
				this.xmppClient.accountId(),
				new Presence({
					status: UserStatus.Available,
					description: "",
				}),
			);

			(async () => {
				if (Notification.requestPermission)
					await Notification.requestPermission();
				if (!navigator.serviceWorker || !Notification?.permission) return; // If no service worker support, don't bother with push

				const serviceWorkerRegistration = await navigator.serviceWorker.ready;
				// public key can be computed from private key, but then we need code to do that, so we store both
				let key = (await idbp.get("vapid_key")) as {
					publicKey: ArrayBuffer;
					privateKey: ArrayBuffer;
				};
				let keyPair = { publicKey: null, privateKey: null };
				if (key) {
					keyPair.publicKey = await window.crypto.subtle.importKey(
						"raw",
						key.publicKey,
						{
							name: "ECDSA",
							namedCurve: "P-256",
						},
						true,
						["verify"],
					);
					keyPair.privateKey = await window.crypto.subtle.importKey(
						"pkcs8",
						key.privateKey,
						{
							name: "ECDSA",
							namedCurve: "P-256",
						},
						true,
						["sign"],
					);
				} else {
					keyPair = await window.crypto.subtle.generateKey(
						{
							name: "ECDSA",
							namedCurve: "P-256",
						},
						true,
						["sign", "verify"],
					);
					key = {
						publicKey: await window.crypto.subtle.exportKey(
							"raw",
							keyPair.publicKey,
						),
						privateKey: await window.crypto.subtle.exportKey(
							"pkcs8",
							keyPair.privateKey,
						),
					};
					await idbp.set("vapid_key", key);
				}
				this.xmppClient.subscribePush(
					serviceWorkerRegistration,
					"webpush@bots.cheogram.com",
					keyPair,
					144,
				);
			})();
		});

		this.xmppClient.addStatusOfflineListener(() => {
			this.needAuth = false;
			this.storage.setPresence(
				this.xmppClient.accountId(),
				new Presence({
					status: UserStatus.Unavailable,
					description: "",
				}),
			);
			this.doStateUpdate();
		});

		this.xmppClient.addConnectionFailedListener(() => {
			this.needAuth = false;
			this.storage.setPresence(
				this.xmppClient.accountId(),
				new Presence({
					status: UserStatus.Unknown,
					description: "",
				}),
			);
			this.doStateUpdate();
		});

		this.xmppClient.addPasswordNeededListener(() => {
			this.needAuth = true;
			this.doStateUpdate();
		});

		this.xmppClient.addChatsUpdatedListener((chats) => {
			chats.forEach((chat) => {
				// Add users if not present
				chat.getParticipants().forEach((userId) => {
					storage.addUser(
						new User({
							id: userId,
							presence: new Presence({
								status: UserStatus.Unknown,
								description: "",
							}),
							firstName: "",
							lastName: "",
							username: userId,
							email: "",
							avatar: null,
							bio: "",
						}),
					);

					const [user] = storage.getUser(userId);
					const participant = chat.getParticipantDetails(userId);
					user.username = participant.displayName;
					user.avatar = participant.photoUri ?? participant.placeholderUri;
					user.data = participant;
				});

				if (chat.uiState === borogove.UiState.Closed) {
					storage.removeConversation(chat.chatId, true);
				} else {
					// Add conversation if not present
					if (
						!storage.addConversation(
							new Conversation({
								id: chat.chatId,
								participants: chat.getParticipants().map(
									(p) =>
										new Participant({
											id: p,
											role: new ConversationRole([]),
										}),
								),
								description: chat.getDisplayName(),
								data: { chat: chat },
							}),
						)
					) {
						const [conversation] = storage.getConversation(chat.chatId);
						chat.getParticipants().forEach((p) =>
							conversation.addParticipant(
								new Participant({
									id: p,
									role: new ConversationRole([]),
								}),
							),
						);
					}
					this.storage.setUnread(chat.chatId, chat.unreadCount());
				}
			});

			const allChats = this.xmppClient.getChats();
			const chatOrder = new Map(allChats.map((c, i) => [c.chatId, i]));
			storage
				.getState()
				.conversations.sort(
					(x, y) => chatOrder.get(x.id) - chatOrder.get(y.id),
				);

			this.doStateUpdate();
		});

		this.xmppClient.addUserStateListener((userId, chatId, threadId, state) => {
			this.eventHandlers.onUserTyping(
				new UserTypingEvent({
					userId: userId,
					conversationId: chatId,
					isTyping: state === borogove.UserState.Composing,
					content: null,
				}),
			);
		});

		this.xmppClient.addChatMessageListener((message) => {
			if (message.isIncoming()) {
				const [conversation] = storage.getConversation(message.chatId());
				if (
					conversation &&
					message.type !== borogove.MessageType.MessageCall &&
					(document.hidden ||
						!document.hasFocus() ||
						conversation.id !== storage.getState().activeConversation?.id) &&
					(!conversation.data?.chat?.notificationsFiltered() ||
						(conversation.data?.chat?.notifyMention() &&
							message.text.indexOf(this.xmppClient.displayName()) >= 0) ||
						(conversation.data?.chat?.notifyReply() &&
							message.replyToMessage &&
							conversation.data?.chat?.getParticipantDetails(
								message.replyToMessage.senderId,
							)?.isSelf))
				) {
					this.showNotification(conversation, message);
				}
			}
		});
		this.xmppClient.start();

		this.storage = storage;
		this.updateState = update;
	}

	async showNotification(
		conversation: Conversation,
		message: borogove.ChatMessage,
	) {
		if (!Notification?.permission) return;

		const tag = this.xmppClient.accountId() + ">" + message.chatId();
		if (navigator.serviceWorker) {
			const serviceWorkerRegistration = await navigator.serviceWorker.ready;
			const notifs = await serviceWorkerRegistration.getNotifications({
				tag: tag,
			});
			for (const notif of notifs) {
				if (notif.data.messageId === (message.serverId || message.localId))
					return;
			}
		}

		const title = "Message from " + message.chatId();
		const options = {
			body: message.text,
			tag: tag,
			timestamp: new Date(message.timestamp).getTime(),
			vibrate: [50, 50, 50],
			requireInteraction: true,
			data: {
				accountId: this.xmppClient.accountId(),
				chatId: message.chatId(),
				messageId: message.serverId || message.localId,
				timestamp: message.timestamp,
			},
		};
		if (navigator.serviceWorker) {
			const serviceWorkerRegistration = await navigator.serviceWorker.ready;
			await serviceWorkerRegistration.showNotification(title, options);
		} else {
			const notif = new Notification(title, options);
			notif.addEventListener("click", () => {
				history.pushState(
					null,
					"",
					href("/accounts/:accountId/chats/:chatId", {
						accountId: this.accountId(),
						chatId: message.chatId(),
					}) + `#message:${message.serverId || message.localId}`,
				);
				window.dispatchEvent(new PopStateEvent("popstate")); // Notify React Router
			});
			this.notifications.push();
		}
	}

	accountId() {
		return this.xmppClient.accountId();
	}

	setup(
		cb: UpdateState,
		storage?: IStorage,
		removeAccount: (string) => void = () => {},
	) {
		this.updateState = cb;
		if (storage) this.storage = storage;
		this.removeAccount = removeAccount;
	}

	doStateUpdate() {
		if (this.stateTimeout) clearTimeout(this.stateTimeout);
		this.stateTimeout = setTimeout(this.updateState, 100);
	}

	async showCallNotification(session: borogove.calls.Session) {
		if (!Notification?.permission) return;

		const tag =
			this.xmppClient.accountId() + ">" + session.get_chatId() + ">call";
		if (navigator.serviceWorker) {
			const serviceWorkerRegistration = await navigator.serviceWorker.ready;
			const notifs = await serviceWorkerRegistration.getNotifications({
				tag: tag,
			});
			if (notifs.length > 0) return; // Already notified, probably from push
			// We could check session id here, but we only do call control per chat right now in UI anyway
		}
		const title = "Incoming Call";
		const options = {
			body: "From " + session.get_chatId(),
			tag: tag,
			vibrate: [50, 100, 50, 100],
			requireInteraction: true,
			data: {
				accountId: this.xmppClient.accountId(),
				chatId: session.get_chatId(),
				type: borogove.MessageType.MessageCall,
				callStatus: "propose",
			},
		};
		if (navigator.serviceWorker) {
			navigator.serviceWorker.ready.then(async (serviceWorkerRegistration) => {
				serviceWorkerRegistration.showNotification(title, options);
			});
		} else {
			this.callNotificationHandled = false;
			this.callNotification = new Notification(title, options);

			this.callNotification.addEventListener("click", () => {
				session.accept();
				this.stopCallRinging(session.get_chatId());
			});
			this.callNotification.addEventListener("close", () => {
				this.callNotification = null;
				if (!this.callNotificationHandled) session.hangup();
				this.stopCallRinging(session.get_chatId());
			});
		}

		this.doStateUpdate();
		this.startCallRinging();
	}

	startCallRinging() {
		if (this.audioNotification) this.audioNotification.pause();
		this.audioNotification = new Audio("/call.opus");
		this.audioNotification.addEventListener("ended", () =>
			this.audioNotification?.play(),
		);
		this.audioNotification.play();
	}

	stopCallRinging(chatId: string) {
		this.callNotificationHandled = true;
		if (this.audioNotification) this.audioNotification.pause();
		this.audioNotification = null;
		if (this.callNotification) this.callNotification.close();
		if (navigator.serviceWorker) {
			navigator.serviceWorker.ready.then(async (serviceWorkerRegistration) => {
				const notifs = await serviceWorkerRegistration.getNotifications({
					tag: this.accountId() + ">" + chatId + ">call",
				});
				notifs.forEach((notif) => notif.close());
			});
		}
		this.doStateUpdate();
	}

	correctMessage({ editing, message, conversationId }) {
		const data = message.data as borogove.ChatMessage;
		try {
			const msg = data?.replyToMessage
				? data.replyToMessage.reply()
				: new borogove.ChatMessageBuilder();
			msg.localId = message.id;
			msg.threadId = message.data?.threadId;
			for (const attachment of message.data?.attachments || []) {
				msg.addAttachment(attachment);
			}
			if (message.contentType === MessageContentType.TextHtml) {
				msg.setHtml(message.content.body);
			} else {
				msg.text = message.content.body;
			}
			this.storage
				.getConversation(conversationId)[0]
				.data.chat.correctMessage(editing, msg);
		} catch (e) {
			console.error(e);
		}
	}

	sendMessage({ message, conversationId }: SendMessageServiceParams) {
		const data = message.data as borogove.ChatMessage;
		try {
			const msg = data?.replyToMessage
				? data.replyToMessage.reply()
				: new borogove.ChatMessageBuilder();
			msg.localId = message.id;
			msg.threadId = data?.threadId || msg.threadId;
			for (const attachment of data?.attachments || []) {
				msg.addAttachment(attachment);
			}
			if (message.contentType === MessageContentType.TextHtml) {
				msg.setHtml(message.content.body);
			} else {
				msg.text = message.content.body;
			}
			this.storage
				.getConversation(conversationId)[0]
				.data.chat.sendMessage(msg);
		} catch (e) {
			console.error(e);
		}

		return message;
	}

	sendTyping({ isTyping, content, conversationId }: SendTypingServiceParams) {
		if (!isTyping) return;
		const chatData = this.storage.getConversation(conversationId)?.[0]?.data;
		chatData?.chat?.typing(chatData?.currentThread, content);
	}

	acceptCall(conversationId: string) {
		const conversation = this.storage.getConversation(conversationId)?.[0];
		if (!conversation) {
			setTimeout(() => this.acceptCall(conversationId), 500);
			return;
		}
		conversation.data.chat.acceptCall();
	}

	jumpTo(conversationId: string, messageId: string, messageTime: string) {
		const conversation = this.storage.getConversation(conversationId)?.[0];
		if (!conversation) {
			setTimeout(
				() => this.jumpTo(conversationId, messageId, messageTime),
				500,
			);
			return;
		}
		this.storage.setActiveConversation(conversationId);
		this.doStateUpdate();
	}

	fromBorogove(message: borogove.ChatMessage) {
		let status = MessageStatus.DeliveredToCloud;
		if (message.status === borogove.MessageStatus.MessagePending)
			status = MessageStatus.Sent;
		if (message.status === borogove.MessageStatus.MessageDeliveredToServer)
			status = MessageStatus.DeliveredToCloud;
		if (message.status === borogove.MessageStatus.MessageDeliveredToDevice)
			status = MessageStatus.DeliveredToDevice;
		if (message.status === borogove.MessageStatus.MessageFailedToSend)
			status = MessageStatus.Pending;
		return new ChatMessage({
			id: message.serverId || message.localId, // Sometimes we don't know the serverId of a sent message
			status: status,
			sender: new Sender({ id: message.senderId, type: SenderType.User }),
			direction: message.isIncoming()
				? MessageDirection.Incoming
				: MessageDirection.Outgoing,
			content: { body: message.html() },
			contentType: MessageContentType.TextHtml,
			createdTime: new Date(message.timestamp),
			// The library has a bug in the types where this must be undefined here
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			data: message as any,
		});
	}

	provideAuth(password: string) {
		this.xmppClient.usePassword(password);
		this.needAuth = false;
		this.doStateUpdate();
	}

	async logout(completely: boolean) {
		this.xmppClient.logout(completely);

		if (navigator.serviceWorker) {
			const serviceWorkerRegistration = await navigator.serviceWorker.ready;
			const sub = await serviceWorkerRegistration.pushManager.getSubscription();
			if (!sub) return;
			await sub.unsubscribe();
		}

		this.removeAccount(this.accountId());
	}

	prepareAttachment(file: File) {
		return this.xmppClient.prepareAttachment(file);
	}

	findAvailableChats(
		q: string,
		callback: (q: string, chats: Array<borogove.AvailableChat>) => void,
	) {
		this.xmppClient.findAvailableChats(q, callback);
	}

	startChat(availableChat: borogove.AvailableChat, trust: boolean) {
		const chat = this.xmppClient.startChat(availableChat);
		if (trust) chat.setTrusted(trust);
		chat.bookmark();
		return chat;
	}

	// The ChatProvider registers callbacks with the service.
	// These callbacks are necessary to notify the provider of the changes.
	// For example, when your service receives a message, you need to run an onMessage callback,
	// because the provider must know that the new message arrived.
	// Here you need to implement callback registration in your service.
	// You can do it in any way you like. It's important that you will have access to it elsewhere in the service.
	on<T extends ChatEventType, H extends ChatEvent<T>>(
		evtType: T,
		evtHandler: ChatEventHandler<T, H>,
	) {
		const key = `on${evtType.charAt(0).toUpperCase()}${evtType.substring(1)}`;

		if (key in this.eventHandlers) {
			this.eventHandlers[key] = evtHandler;
		}
	}

	// The ChatProvider can unregister the callback.
	// In this case remove it from your service to keep it clean.
	off<T extends ChatEventType, H extends ChatEvent<T>>(
		evtType: T,
		eventHandler: ChatEventHandler<T, H>,
	) {
		void evtType;
		void eventHandler;
		// Just use the old one on race condition, better than dropping events
		/*const key = `on${evtType.charAt(0).toUpperCase()}${evtType.substring(1)}`;
		if (key in this.eventHandlers) {
			this.eventHandlers[key] = () => {};
		}*/
	}
}
