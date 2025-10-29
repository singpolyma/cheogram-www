import * as borogove from "borogove";

export class SnikketChatService {
	updateState: () => void;
	xmppClient: borogove.Client;
	stateTimeout?: ReturnType<typeof setTimeout> = undefined;
	removeAccount: (id: string) => void = () => {};

	constructor(
		xmppClient: borogove.Client,
		idbp: Awaited<ReturnType<typeof borogove.persistence.IDB>>,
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
				let keyPair;
				if (key) {
					const publicKey = await window.crypto.subtle.importKey(
						"raw",
						key.publicKey,
						{
							name: "ECDSA",
							namedCurve: "P-256",
						},
						true,
						["verify"],
					);
					const privateKey = await window.crypto.subtle.importKey(
						"pkcs8",
						key.privateKey,
						{
							name: "ECDSA",
							namedCurve: "P-256",
						},
						true,
						["sign"],
					);
					keyPair = { publicKey, privateKey };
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

	setup(cb: () => void, removeAccount: (id: string) => void = () => {}) {
		this.updateState = cb;
		this.removeAccount = removeAccount;
	}

	doStateUpdate() {
		if (this.stateTimeout) clearTimeout(this.stateTimeout);
		this.stateTimeout = setTimeout(this.updateState, 100);
	}
}
