import * as borogove from "borogove";
import { href, readyServiceWorker } from "./util";

export const showMessageNotification = async (
	accountId: string,
	sender: borogove.Member,
	message: borogove.ChatMessage,
) => {
	if (!Notification?.permission) return;

	const serviceWorker = await readyServiceWorker;
	const tag = accountId + ">" + message.chatId();
	if (serviceWorker) {
		// Check if we already notified this message
		const notifs = await serviceWorker.getNotifications({
			tag: tag,
		});
		for (const notif of notifs) {
			if (notif.data.messageId === (message.serverId || message.localId))
				return;
		}
	}

	const title = "Message from " + (sender?.displayName ?? message.chatId());
	let icon = sender.photoUri ?? sender.placeholderUri;
	if (!icon.startsWith("data:")) {
		const response = await fetch(icon);
		const mime = response.headers.get("Content-Type");
		if (response.ok && mime) {
			const buffer = await response.arrayBuffer();
			const base64 = btoa(String.fromCharCode(...new Uint8Array(buffer)));
			icon = `data:${mime};base64,${base64}`;
		}
	}
	const body = message.body().toPlainText();
	const options = {
		body: !body && message.attachments.length > 0 ? "Media" : body,
		icon,
		tag,
		renotify: true,
		timestamp: new Date(message.timeSent).getTime(),
		vibrate: [50, 50, 50],
		data: {
			accountId,
			chatId: message.chatId(),
			messageId: message.serverId || message.localId,
			timestamp: message.timeSent,
		},
	};
	if (serviceWorker) {
		await serviceWorker.showNotification(title, options);
	} else {
		const notif = new Notification(title, options);
		notif.addEventListener("click", () => {
			history.pushState(
				null,
				"",
				href("/accounts/:accountId/chats/:chatId", {
					accountId: accountId,
					chatId: message.chatId(),
				}) + `#message:${message.serverId || message.localId}`,
			);
			window.dispatchEvent(new PopStateEvent("popstate")); // Notify React Router
		});
		return notif;
	}
};

export const showCallNotification = async (
	accountId: string,
	session: borogove.calls.Session,
	callerDisplayName: string,
) => {
	if (!Notification?.permission) return null;

	const serviceWorker = await readyServiceWorker;
	const tag = accountId + ">" + session.get_chatId() + ">call";
	if (serviceWorker) {
		const notifs = await serviceWorker.getNotifications({
			tag: tag,
		});
		if (notifs.length > 0) return null; // Already notified, probably from push
		// We could check session id here, but we only do one call at a time in UI anyway
	}
	const title = "Incoming Call";
	const options = {
		body: "From " + callerDisplayName,
		tag: tag,
		vibrate: [50, 100, 50, 100],
		data: {
			accountId: accountId,
			chatId: session.get_chatId(),
			type: borogove.MessageType.MessageCall,
			callStatus: "propose",
		},
	};

	let notification = null;
	if (serviceWorker) {
		await serviceWorker.showNotification(title, options);
	} else {
		notification = new Notification(title, options);

		let clicked = false;
		notification.addEventListener("click", () => {
			clicked = true;
			session.accept();
		});
		notification.addEventListener("close", () => {
			if (!clicked) session.hangup();
		});
	}

	return notification;
};

export const showLoginRequestNotification = async (
	req: borogove.LoginRequest,
) => {
	if (!Notification?.permission) return null;

	const title = "Login Request";
	const options = {
		body: req.method + " " + req.url,
		tag: req.id,
	};

	const serviceWorker = await readyServiceWorker;
	if (serviceWorker) {
		await serviceWorker.showNotification(title, options);
	} else {
		new Notification(title, options);
	}
};
