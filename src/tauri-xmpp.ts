import * as borogove from "borogove";
import { Channel, invoke } from "@tauri-apps/api/core";
import { client as xmppClient } from "@xmpp/client";
import { Client as XmppClientCore } from "@xmpp/client-core";
import Connection from "@xmpp/connection";
import { EventEmitter } from "@xmpp/events";
import { Parser } from "@xmpp/xml";

const NS_STREAM = "http://etherx.jabber.org/streams";

const FRAME_DATA = 0;
const FRAME_ERROR = 1;
const FRAME_CLOSE = 2;

const UTF8 = new TextDecoder("utf-8", { fatal: true });

class TauriSocket extends EventEmitter {
	secure = true;
	id: number | null = null;
	closed = false;
	service: string | null = null;
	events: Channel<ArrayBuffer> | null = null;
	opening: Promise<number> | null = null;

	async connect(service: string) {
		this.service = service;
		this.id = null;
		this.closed = false;
		this.opening = null;

		this.events = new Channel<ArrayBuffer>();
		this.events.onmessage = (buffer) => {
			if (this.closed) return;

			const frame = new Uint8Array(buffer);
			const kind = frame[0];
			const payload = frame.subarray(1);
			switch (kind) {
				case FRAME_DATA:
					this.emit("data", UTF8.decode(payload));
					break;
				case FRAME_ERROR:
					this.emit("error", new Error(UTF8.decode(payload)));
					break;
				case FRAME_CLOSE:
					this.#close(payload[0] === 1);
					break;
				default:
					this.emit("error", new Error(`unknown xmpp frame type ${kind}`));
			}
		};

		// Connection.connect attaches its "connect" listener after this method
		// returns, so don't emit synchronously.
		await Promise.resolve();
		this.emit("connect");
	}

	write(data: string, fn?: (err?: Error) => void) {
		if (this.closed) {
			fn?.(new Error("xmpp transport is closed"));
			return;
		}

		const fail = (e: unknown) => {
			const error = e instanceof Error ? e : new Error(String(e));
			this.emit("error", error);
			fn?.(error);
		};

		if (this.opening) {
			this.opening.then(() => this.write(data, fn), fail);
			return;
		}

		const events = this.events;
		const service = this.service;
		if (!events || !service) {
			fail(new Error("xmpp transport is not connected"));
			return;
		}

		if (this.id != null) {
			invoke("xmpp_write", { id: this.id, data }).then(() => fn?.(), fail);
		} else {
			const opening = invoke<number>("xmpp_open", {
				service,
				streamOpen: data,
				onEvent: events,
			});
			this.opening = opening;
			opening.then(
				(id) => {
					this.id = id;
					this.opening = null;
					if (this.closed) {
						invoke("xmpp_disconnect", { id }).catch(() => {});
					}
					fn?.();
				},
				(e) => {
					this.opening = null;
					fail(e);
				},
			);
		}
	}

	end() {
		const disconnect = (id: number) =>
			invoke("xmpp_disconnect", { id })
				.catch(() => {})
				.finally(() => this.#close(true));

		if (this.id != null) {
			disconnect(this.id);
		} else if (this.opening) {
			this.opening.then(disconnect, () => this.#close(true));
		} else {
			this.#close(true);
		}
	}

	#close(clean: boolean) {
		if (this.closed) return;
		this.closed = true;
		this.events = null;
		this.emit("close", !clean, {});
	}
}

class TauriConnection extends Connection {
	socketParameters(service: string) {
		return service;
	}

	headerElement() {
		const el = super.headerElement();
		el.name = "stream:stream";
		el.attrs.xmlns = "jabber:client";
		el.attrs["xmlns:stream"] = NS_STREAM;
		return el;
	}

	async sendMany(elements: Array<{ parent?: unknown; toString(): string }>) {
		let fragment = "";

		for (const element of elements) {
			element.parent = this.root;
			fragment += element.toString();
		}

		await this.write(fragment);

		for (const element of elements) {
			this.emit("send", element);
		}
	}

	header(el: { toString(): string }) {
		return `<?xml version='1.0'?>${el.toString().slice(0, -2)}>`;
	}

	footer() {
		return "</stream:stream>";
	}
}

Object.assign(TauriConnection.prototype, {
	Socket: TauriSocket,
	Parser,
});

export const createTauriXmppClient = (options: Record<string, unknown>) => {
	const xmpp = xmppClient(options);
	xmpp.transports = [TauriConnection];

	// @xmpp/client installs @xmpp/resolve, which replaces connect() and does
	// SRV/TXT/host-meta lookups in the webview. xmpp-proxy does discovery on the
	// Rust side, so restore the plain transport-selecting connect() method.
	xmpp.connect = (service: string) =>
		XmppClientCore.prototype.connect.call(xmpp, service);

	return xmpp;
};

export const installTauriXmppTransport = (client: borogove.Client) => {
	(
		client as unknown as {
			stream: { createClient: typeof createTauriXmppClient };
		}
	).stream.createClient = createTauriXmppClient;
};
