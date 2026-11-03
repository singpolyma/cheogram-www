declare module "@xmpp/client" {
	import type { XmppClient } from "@xmpp/client-core";

	export function client(options?: Record<string, unknown>): XmppClient;
}

declare module "@xmpp/client-core" {
	export interface XmppClient {
		transports: unknown[];
		connect(service: string): Promise<void>;
		[key: string]: unknown;
	}

	export class Client {
		constructor(options?: Record<string, unknown>);
		connect(service: string): Promise<void>;
		[key: string]: unknown;
	}
}

declare module "@xmpp/connection" {
	import { EventEmitter } from "@xmpp/events";

	export interface XmppElement {
		name: string;
		attrs: Record<string, string | undefined>;
		toString(): string;
	}

	export default class Connection extends EventEmitter {
		constructor(options?: Record<string, unknown>);
		jid: unknown;
		status: string;
		timeout: number;
		root: XmppElement | null;
		socket: EventEmitter | null;
		parser: EventEmitter | null;
		Parser: new (...args: unknown[]) => EventEmitter;
		_status(status: string, ...args: unknown[]): void;
		_attachParser(parser: EventEmitter): void;
		_detachParser(): void;
		headerElement(): XmppElement;
		header(el: XmppElement): string;
		footer(el?: XmppElement): string;
		footerElement(): XmppElement | undefined;
		write(data: string): Promise<void>;
		connect(service: string): Promise<void>;
		open(options: { domain: string; lang?: string }): Promise<unknown>;
		_closeStream(timeout?: number): Promise<unknown>;
		[key: string]: unknown;
	}
}

declare module "@xmpp/events" {
	export class EventEmitter {
		constructor(...args: unknown[]);
		on(event: string, listener: (...args: unknown[]) => void): void;
		once(event: string, listener: (...args: unknown[]) => void): void;
		off(event: string, listener: (...args: unknown[]) => void): void;
		emit(event: string, ...args: unknown[]): void;
	}

	export function promise(
		target: EventEmitter,
		event: string,
		rejectEvent?: string,
		timeout?: number,
	): Promise<unknown>;
}

declare module "@xmpp/xml" {
	export class Parser extends import("@xmpp/events").EventEmitter {
		constructor(...args: unknown[]);
	}
}
