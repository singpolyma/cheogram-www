// This IChatService implementation is only an example and has no real business value.
// However, this is good start point to make your own implementation.
// Using this service it's possible to connects two or more chats in the same application for a demonstration purposes

import { IChatService, MessageStatus } from "@chatscope/use-chat";
import { ChatEventType, MessageContentType, MessageDirection } from "@chatscope/use-chat";
import {
  Conversation,
  UserConnectedEvent,
  UserPresenceChangedEvent,
  Participant,
  ConversationRole,
  TypingUsersList,
  ChatEventHandler,
  SendMessageServiceParams,
  SendTypingServiceParams,
  UpdateState,
  User,
  Presence,
  UserStatus,
  MessageContent,
  TextContent,
  ConversationId,
} from "@chatscope/use-chat";
import { MessageGroup } from "@chatscope/use-chat/dist/MessageGroup";
import { IStorage } from "@chatscope/use-chat";
import { ChatEvent, MessageEvent, UserTypingEvent } from "@chatscope/use-chat";
import { ChatMessage } from "@chatscope/use-chat";
import * as localForage from "localforage";

import { xmpp } from "./snikket";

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
  [key: string]: any;
};

export class SnikketChatService implements IChatService {
  storage?: IStorage;
  updateState: UpdateState;
  xmppClient?: any;

  eventHandlers: EventHandlers = {
    onMessage: () => {},
    onConnectionStateChanged: () => {},
    onUserConnected: () => {},
    onUserDisconnected: () => {},
    onUserPresenceChanged: () => {},
    onUserTyping: () => {},
  };

  constructor(xmppClient: any, storage: IStorage, update: UpdateState) {
    this.xmppClient = xmppClient;

    this.xmppClient.on("status/online", (data) => {
      this.eventHandlers.onUserConnected(new UserConnectedEvent(this.xmppClient.jid));
      this.eventHandlers.onUserPresenceChanged(new UserPresenceChangedEvent({type: ChatEventType.UserPresenceChanged, userId: this.xmppClient.jid, presence: new Presence({ status: UserStatus.Available, description: "" })}));

      navigator.serviceWorker.ready.then(async (serviceWorkerRegistration) => {
        // public key can be computed from private key, but then we need code to do that, so we store both
        let key = await localForage.getItem("vapid_key") as { publicKey: ArrayBuffer, privateKey: ArrayBuffer };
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
            publicKey: await window.crypto.subtle.exportKey("raw", keyPair.publicKey),
            privateKey: await window.crypto.subtle.exportKey("pkcs8", keyPair.privateKey)
          }
          await localForage.setItem("vapid_key", key);
        }
        this.xmppClient.subscribePush(serviceWorkerRegistration, "push@singpolyma-beefy.lan", keyPair);
      });

      // Refresh active conversation after sync is done
      const activeConversation = this.storage.getState().activeConversation;
      if (activeConversation) {
        try { this.storage.removeMessagesFromConversation(activeConversation.id); } catch (e) { }
        this.loadMessagesBefore(activeConversation.id);
      } else {
        this.updateState();
      }
			return xmpp.EventResult.EventHandled;
    });

    this.xmppClient.on("chats/update", (chats) => {
      chats.forEach((chat) => {
        // Add user if not present
        storage.addUser(new User({
          id: chat.chatId,
          presence: new Presence({status: UserStatus.Unknown, description: ""}),
          firstName: "",
          lastName: "",
          username: chat.chatId,
          email: "",
          avatar: null,
          bio: ""
        }));

        // Update user
        const [user, userIdx] = storage.getUser(chat.chatId);
        chat.getPhoto((uri) => {
          user.avatar = uri;
          this.updateState();
        });
        user.username = chat.getDisplayName();

        // Add conversation if not presetn
        storage.addConversation(
          new Conversation({
            data: chat,
            id: chat.chatId,
            participants: [
              new Participant({
                id: chat.chatId,
                role: new ConversationRole([])
              })
            ],
            unreadCounter: 0,
            typingUsers: new TypingUsersList({items: []}),
            draft: ""
          })
        );
      });

      var allChats = this.xmppClient.getChats();
      storage.getState().conversations.sort((x, y) => allChats.findIndex((c) => c.chatId === x.id) - allChats.findIndex((c) => c.chatId === y.id));

      this.updateState();
			return xmpp.EventResult.EventHandled;
    });

    this.xmppClient.addChatMessageListener((message) => {
      this.eventHandlers.onMessage(
        new MessageEvent({
          message: new ChatMessage({
            id: message.serverId,
            status: MessageStatus.DeliveredToCloud,
            senderId: message.from,
            direction: message.isIncoming() ? MessageDirection.Incoming : MessageDirection.Outgoing,
            content: message.text as unknown as MessageContent<TextContent>,
            contentType: MessageContentType.TextHtml
          }),
          conversationId: message.conversation()
        })
      );
      if (!message.isIncoming()) {
        this.storage.setUnread(message.conversation(), 0);
        this.updateState();
      }
    });
    this.xmppClient.start();

    this.storage = storage;
    this.updateState = update;
  }

  sendMessage({ message, conversationId }: SendMessageServiceParams) {
    try {
      var msg = new xmpp.ChatMessage();
      msg.localId = message.id;
      msg.to = conversationId;
      msg.text = message.content;
      this.storage.getConversation(conversationId)[0].data.sendMessage(msg);
    } catch (e) { console.error(e); }

    return message;
  }

  sendTyping({
    isTyping,
    content,
    conversationId,
    userId,
  }: SendTypingServiceParams) {
    // We send the "typing" signalization using a CustomEvent dispatched to the window object.
    // It is received in the callback assigned in the constructor
    // In a real application, instead of dispatching the event here,
    // you will implement sending signalization to your chat server.
    const typingEvent = new CustomEvent("chat-protocol", {
      detail: {
        type: "typing",
        isTyping,
        content,
        conversationId,
        userId,
        sender: this,
      },
    });

    window.dispatchEvent(typingEvent);
  }

  prependMessage(
    message: ChatMessage<MessageContentType>,
    conversationId: ConversationId,
  ): ChatMessage<MessageContentType> {
    if (conversationId in this.storage.getState().messages) {
      const groups = this.storage.getState().messages[conversationId];

      const firstGroup = groups[0];

      if (firstGroup.senderId === message.senderId) {
        // Add message to group

        firstGroup.messages.unshift(message)
        return message;
      }
    }

    const group = new MessageGroup({
      id: this.storage.groupIdGenerator(),
      senderId: message.senderId,
      direction: message.direction,
    });

    group.addMessage(message);

    this.storage.getState().messages[conversationId] =
      conversationId in this.storage.getState().messages
        ? [group].concat(this.storage.getState().messages[conversationId])
        : [group];

    return message;
  }

  loadMessagesBefore(conversationId: string) {
    const message = this.storage.getState().messages[conversationId]?.[0]?.messages?.[0];
    const messageId = message?.id;
    const messageTime = message?.createdTime;
    this.xmppClient.getDirectChat(conversationId, false).getMessages(messageId, messageTime, (messages) => {
      messages.reverse().forEach((message) => {
        this.prependMessage(
          new ChatMessage({
            id: message.serverId,
            status: MessageStatus.Pending,
            senderId: message.isIncoming() ? message.from : message.to,
            direction: message.isIncoming() ? MessageDirection.Incoming : MessageDirection.Outgoing,
            content: message.text as unknown as MessageContent<TextContent>,
            contentType: MessageContentType.TextPlain,
            createdTime: new Date(message.timestamp)
          }),
          conversationId
        );
      });
      if (messages.length > 0) this.updateState();
    });
  }

  findAvailableChats(q: string, callback: (q: string, chatIds: Array<string>) => void) {
    this.xmppClient.findAvailableChats(q, callback);
  }

  addContact(conversationId: string) {
    this.xmppClient.getDirectChat(conversationId).bookmark();
    this.storage.setActiveConversation(conversationId);
    this.updateState();
  }

  // The ChatProvider registers callbacks with the service.
  // These callbacks are necessary to notify the provider of the changes.
  // For example, when your service receives a message, you need to run an onMessage callback,
  // because the provider must know that the new message arrived.
  // Here you need to implement callback registration in your service.
  // You can do it in any way you like. It's important that you will have access to it elsewhere in the service.
  on<T extends ChatEventType, H extends ChatEvent<T>>(
    evtType: T,
    evtHandler: ChatEventHandler<T, H>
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
    eventHandler: ChatEventHandler<T, H>
  ) {
    const key = `on${evtType.charAt(0).toUpperCase()}${evtType.substring(1)}`;
    if (key in this.eventHandlers) {
      this.eventHandlers[key] = () => {};
    }
  }
}
