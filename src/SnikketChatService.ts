import * as borogove from "borogove";

export class SnikketChatService {
	updateState: () => void;
	xmppClient?: borogove.Client;
	callNotification: Notification;
	audioNotification: HTMLAudioElement;
	callNotificationHandled: boolean = false;
	stateTimeout?: ReturnType<typeof setTimeout> = null;
	removeAccount: (string) => void = () => {};

	constructor(
		xmppClient: borogove.Client,
		idbp: borogove.persistence.IDB,
		update: () => void,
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
			if (navigator.storage && navigator.storage.persist) {
				navigator.storage.persist();
			}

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

		this.xmppClient.start();

		this.updateState = update;
	}

	setup(cb: () => void, removeAccount: (string) => void = () => {}) {
		this.updateState = cb;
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
					tag: this.xmppClient.accountId() + ">" + chatId + ">call",
				});
				notifs.forEach((notif) => notif.close());
			});
		}
		this.doStateUpdate();
	}

	acceptCall(chatId: string) {
		this.xmppClient.getChat(chatId).acceptCall();
	}

	async logout(completely: boolean) {
		this.xmppClient.logout(completely);

		if (navigator.serviceWorker) {
			const serviceWorkerRegistration = await navigator.serviceWorker.ready;
			const sub = await serviceWorkerRegistration.pushManager.getSubscription();
			if (!sub) return;
			await sub.unsubscribe();
		}

		this.removeAccount(this.xmppClient.accountId());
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
}
