// This IChatService implementation is only an example and has no real business value.
// However, this is good start point to make your own implementation.
// Using this service it's possible to connects two or more chats in the same application for a demonstration purposes

import { HtmlContent, IChatService, MessageStatus } from "@chatscope/use-chat";
import { ChatEventType, MessageContentType, MessageDirection } from "@chatscope/use-chat";
import {
  Sender,
  SenderType,
  Conversation,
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
import { uuidv7 } from "uuidv7";

import * as snikket from "snikket-sdk";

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
  onCallAudioTrack: (data:{ chatId: String, track: MediaStreamTrack, streams: Array<MediaStream> }) => void
  [key: string]: any;
};

export class SnikketChatService implements IChatService {
  storage?: IStorage;
  updateState: UpdateState;
  xmppClient?: snikket.Client;
  callNotification: Notification;
  audioNotification: HTMLAudioElement;
  callNotificationHandled: boolean = false;
  stateTimeout?: ReturnType<typeof setTimeout> = null;
  loadingMessagesFor: Set<String> = new Set();

  eventHandlers: EventHandlers = {
    onMessage: () => {},
    onConnectionStateChanged: () => {},
    onUserConnected: () => {},
    onUserDisconnected: () => {},
    onUserPresenceChanged: () => {},
    onUserTyping: () => {},
    onCallAudioTrack: () => {},
  };

  constructor(xmppClient: any, storage: IStorage, update: UpdateState) {
    this.xmppClient = xmppClient;

    this.xmppClient.addCallRingListener((session, chatId) => {
      if (this.audioNotification) this.audioNotification.pause();
      this.audioNotification = new Audio("/call.opus");
      this.audioNotification.addEventListener("ended", () => this.audioNotification.play());
      this.audioNotification.play();
      this.callNotification = new Notification(
        "Incoming Call",
        {
          body: "From " + chatId,
          tag: chatId,
          vibrate: [100, 50, 100, 50, 100],
          requireInteraction: true,
          /*actions: [
            { action: "accept", title: "Accept" },
            { action: "reject", title: "Reject" }
          ] TODO: not supported in firefox and chrome only allows from service worker */
        }
      );
      this.callNotificationHandled = false;
      this.callNotification.addEventListener("click", (event: NotificationEvent) => {
        this.callNotificationHandled = true;
        if (!event.action || event.action === "accept") {
          session.accept();
        } else if (event.action == "reject") {
          session.hangup();
        }
      });
      this.callNotification.addEventListener("close", (event) => {
        this.stopCallRinging();
        this.callNotification = null;
        if (!this.callNotificationHandled) session.hangup();
        this.doStateUpdate();
      });
      this.doStateUpdate();
    });

    this.xmppClient.addCallRetractListener((_) => {
      this.stopCallRinging();
      this.doStateUpdate();
    });

    this.xmppClient.addCallRingingListener((_) => {
      this.doStateUpdate();
    });

    this.xmppClient.addCallMediaListener((session, audio, video) => {
      navigator.mediaDevices.getUserMedia({ audio: audio, video: video }).then((stream) => {
        session.supplyMedia([stream]);
      }).catch(console.error);
    });

    this.xmppClient.addCallTrackListener((chatId, track, streams) => {
      if (track.kind === "audio") this.eventHandlers.onCallAudioTrack({ chatId, track, streams });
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

      this.eventHandlers.onUserPresenceChanged(new UserPresenceChangedEvent({type: ChatEventType.UserPresenceChanged, userId: this.xmppClient.accountId(), presence: new Presence({ status: UserStatus.Available, description: "" })}));

      Notification.requestPermission();
      if (!navigator.serviceWorker) return; // If no service worker support, don't bother with push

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
        // this.xmppClient.subscribePush(serviceWorkerRegistration, "push@singpolyma-beefy.lan", keyPair);
      });

      // Refresh active conversation after sync is done
      const activeConversation = this.storage.getState().activeConversation;
      if (activeConversation) {
        activeConversation.data = {...activeConversation.data, loadedToEnd: false };
        try { this.storage.removeMessagesFromConversation(activeConversation.id); } catch (e) { }
        this.loadMessagesBefore(activeConversation.id);
      } else {
        this.doStateUpdate();
      }
    });

    this.xmppClient.addStatusOfflineListener(() => {
      this.eventHandlers.onUserPresenceChanged(new UserPresenceChangedEvent({type: ChatEventType.UserPresenceChanged, userId: this.xmppClient.accountId(), presence: new Presence({ status: UserStatus.Unknown, description: "" })}));
      this.doStateUpdate();
    });

    this.xmppClient.addChatsUpdatedListener((chats) => {
      chats.forEach((chat) => {
        // Add users if not present
        chat.getParticipants().forEach((userId) => {
          storage.addUser(new User({
            id: userId,
            presence: new Presence({status: UserStatus.Unknown, description: ""}),
            firstName: "",
            lastName: "",
            username: userId,
            email: "",
            avatar: null,
            bio: ""
          }));

          const [user, userIdx] = storage.getUser(userId);
          chat.getParticipantDetails(userId, (displayName, photoUri) => {
            user.username = displayName;
            if (user.avatar) URL.revokeObjectURL(user.avatar);
            user.avatar = photoUri;
            this.doStateUpdate();
          });
        });

        if (chat.uiState == snikket.UiState.Closed) {
          storage.removeConversation(chat.chatId, true);
        } else {
          // Add conversation if not present
          if(!storage.addConversation(
            new Conversation({
              id: chat.chatId,
              participants: chat.getParticipants().map((p) =>
                new Participant({
                  id: p,
                  role: new ConversationRole([])
                })
              ),
              description: chat.getDisplayName(),
              data: { chat: chat }
            })
          )) {
            const [conversation, idx] = storage.getConversation(chat.chatId);
            chat.getParticipants().forEach((p) =>
              conversation.addParticipant(new Participant({
                id: p,
                role: new ConversationRole([])
              }))
            );
          }
          this.storage.setUnread(chat.chatId, chat.unreadCount());
          chat.getPhoto((photoUri) => {
            const [conversation, idx] = storage.getConversation(chat.chatId);
            if (conversation.data?.photoUri) URL.revokeObjectURL(conversation.data?.photoUri);
            conversation.data = { ...conversation.data, chat: chat, photoUri: photoUri };
          });
        }

        if(this.storage.getState().activeConversation?.id === chat.chatId && (this.storage.getState().messages[chat.chatId]?.[0]?.messages?.length ?? 0) < 1) {
          this.loadMessagesBefore(chat.chatId);
        }
      });

      var allChats = this.xmppClient.getChats();
      storage.getState().conversations.sort((x, y) => allChats.findIndex((c) => c.chatId === x.id) - allChats.findIndex((c) => c.chatId === y.id));

      this.doStateUpdate();
    });

    this.xmppClient.addUserStateListener((userId, chatId, threadId, state) => {
      this.eventHandlers.onUserTyping(new UserTypingEvent({
        userId: userId,
        conversationId: chatId,
        isTyping: (state == snikket.UserState.Composing),
        content: null
      }));
    });

    this.xmppClient.addChatMessageListener((message) => {
      let status = MessageStatus.DeliveredToCloud;
      if (message.status === snikket.MessageStatus.MessagePending) status = MessageStatus.Sent;
      if (message.status === snikket.MessageStatus.MessageDeliveredToServer) status = MessageStatus.DeliveredToCloud;
      if (message.status === snikket.MessageStatus.MessageDeliveredToDevice) status = MessageStatus.DeliveredToDevice;
      if (message.status === snikket.MessageStatus.MessageFailedToSend) status = MessageStatus.Pending;
      const chatMessage = new ChatMessage({
        id: message.serverId ? message.serverId : (message.isIncoming() ? uuidv7() : message.localId),
        status: status,
        sender: new Sender({id: message.senderId(), type: SenderType.User}),
        direction: message.isIncoming() ? MessageDirection.Incoming : MessageDirection.Outgoing,
        content: { body: message.html() },
        contentType: MessageContentType.TextHtml,
        data: message as any
      });

      const [user, userIdx] = storage.getUser(chatMessage.sender.id);
      if (!user) {
        this.storage.getConversation(message.chatId())?.[0]?.data?.chat?.getParticipantDetails(chatMessage.sender.id, (displayName, photoUri) => {
          storage.addUser(new User({
            id: chatMessage.sender.id,
            presence: new Presence({status: UserStatus.Unknown, description: ""}),
            firstName: "",
            lastName: "",
            username: displayName,
            email: "",
            avatar: photoUri,
            bio: ""
          }));
          this.doStateUpdate();
        });
      }

      var updated = false;
      this.storage.getState().messages[message.chatId()]?.forEach((g) => {
        const [existingMessage, idx] = g.getMessage(message.serverId);
        if (existingMessage && message.serverId) {
          g.replaceMessage(chatMessage, idx as number);
          updated = true;
        } else {
          const [existingMessage, idx] = g.getMessage(message.localId);
          if (existingMessage && message.localId && (!message.isIncoming() || message.versions.length > 0)) {
            g.replaceMessage(chatMessage, idx as number);
            updated = true;
          }
        }
      });
      if (updated) {
        this.doStateUpdate();
        return;
      }

      const [conversation, idx] = storage.getConversation(message.chatId());
      if (!conversation || (this.storage.getState().messages[message.chatId()] || []).length < 1 || conversation.data?.loadedToEnd) {
        conversation.data = { ...conversation.data, loadedToEnd: true };
        this.eventHandlers.onMessage(
          new MessageEvent({
            message: chatMessage,
            conversationId: message.chatId()
          })
        );
      } else if (message.isIncoming()) {
        // Not loaded to end so not safe to inject new messages
        // Just increment the unread counter
        this.storage.setUnread(message.chatId(), conversation.unreadCounter + 1);
      }

      if (message.isIncoming()) {
        if (conversation && (document.hidden || conversation.id !== storage.getState().activeConversation?.id) && (conversation.participants.length < 2 || message.text.indexOf(this.xmppClient.displayName()) >= 0)) {
          new Notification(
            "Message from " + message.chatId(),
            {
              body: message.text,
              tag: message.chatId(),
              vibrate: [50, 50, 50],
              requireInteraction: true,
            }
          ).addEventListener("click", (event: NotificationEvent) => {
            this.jumpTo(message.chatId(), message.serverId || message.localId, message.timestamp);
          });
        }
      } else {
        this.storage.setUnread(message.chatId(), 0);
        this.doStateUpdate();
      }
    });
    this.xmppClient.start();

    this.storage = storage;
    this.updateState = update;
  }

  doStateUpdate() {
    if (this.stateTimeout) clearTimeout(this.stateTimeout);
    this.stateTimeout = setTimeout(this.updateState, 100);
  }

  stopCallRinging() {
    this.callNotificationHandled = true;
    if (this.audioNotification) this.audioNotification.pause();
    this.audioNotification = null;
    if (this.callNotification) this.callNotification.close();
    this.doStateUpdate();
  }

  correctMessage({ editing, message, conversationId }) {
    try {
      var msg = new snikket.ChatMessage();
      msg.set_localId(message.id);
      msg.threadId = message.data?.threadId;
      for (const attachment of message.data?.attachments || []) {
        msg.addAttachment(attachment);
      }
      msg.text = message.content;
      this.storage.getConversation(conversationId)[0].data.chat.correctMessage(editing, msg);
    } catch (e) { console.error(e); }
  }

  sendMessage<T>({ message, conversationId }: SendMessageServiceParams) {
    const data = message.data as any;
    try {
      var msg = new snikket.ChatMessage();
      if (data?.replyToMessage) {
        msg = data.replyToMessage.reply();
      }
      msg.set_localId(message.id);
      msg.threadId = data?.threadId || msg.threadId;
      for (const attachment of data?.attachments || []) {
        msg.addAttachment(attachment);
      }
      msg.text = message.content;
      this.storage.getConversation(conversationId)[0].data.chat.sendMessage(msg);
    } catch (e) { console.error(e); }

    return message;
  }

  sendTyping({
    isTyping,
    content,
    conversationId,
    userId,
  }: SendTypingServiceParams) {
    if (!isTyping) return;
    const chatData = this.storage.getConversation(conversationId)?.[0]?.data;
    chatData?.chat?.typing(chatData?.currentThread, content);
  }

  // You must call doStateUpdate after calling this one or more times
  prependMessage(
    message: ChatMessage<MessageContentType,any>,
    conversationId: ConversationId,
  ): ChatMessage<MessageContentType> {
    if (conversationId in this.storage.getState().messages) {
      var updated = false;
      // In general we shouldn't need to prepend a message that is already there,
      // but things happen and some users have reported it is occuring, so guard
      this.storage.getState().messages[conversationId]?.forEach((g) => {
        const [existingMessage, idx] = g.getMessage(message.id);
        if (existingMessage) {
          g.replaceMessage(message, idx as number);
          updated = true;
        }
      });

      if (updated) return message;

      const groups = this.storage.getState().messages[conversationId];

      const firstGroup = groups[0];

      if (firstGroup?.sender?.id === message.sender.id && (firstGroup?.messages?.[0] as any)?.data?.threadId === message.data?.threadId) {
        // Add message to group

        firstGroup.messages.unshift(message)
        return message;
      }
    }

    const group = new MessageGroup({
      id: this.storage.groupIdGenerator(),
      sender: message.sender,
      direction: message.direction,
    });

    group.addMessage(message);

    this.storage.getState().messages[conversationId] =
      conversationId in this.storage.getState().messages
        ? [group].concat(this.storage.getState().messages[conversationId])
        : [group];

    const [user, userIdx] = this.storage.getUser(message.sender.id);
    if (!user) {
      this.storage.getConversation(conversationId)?.[0]?.data?.chat.getParticipantDetails(message.sender.id, (displayName, photoUri) => {
        this.storage.addUser(new User({
          id: message.sender.id,
          presence: new Presence({status: UserStatus.Unknown, description: ""}),
          firstName: "",
          lastName: "",
          username: displayName,
          email: "",
          avatar: photoUri,
          bio: ""
        }));
      });
   }

    return message;
  }

  loadMessagesBefore(conversationId: string) {
    if (this.loadingMessagesFor.has(conversationId)) return;
    this.loadingMessagesFor.add(conversationId);

    const message = this.storage.getState().messages[conversationId]?.[0]?.messages?.[0];
    const messageId = message?.id;
    const messageTime = message?.createdTime;
    const conversationData = this.storage.getConversation(conversationId)?.[0]?.data;
    conversationData?.chat?.getMessagesBefore(messageId, messageTime, (messages) => {
      messages.reverse().forEach((message) => {
        this.prependMessage(this.useMessage(message), conversationId);
      });
      if (!messageId && !messageTime) conversationData.loadedToEnd = true;
      this.loadingMessagesFor.delete(conversationId);
      if (messages.length > 0) this.doStateUpdate();
    });
  }

  loadMessagesAfter(conversationId: string) {
    if (this.loadingMessagesFor.has(conversationId)) return;

    const conversationMessageGroups = this.storage.getState().messages[conversationId] || [];
    const conversationMessages = conversationMessageGroups[conversationMessageGroups.length - 1]?.messages || [];
    const message = conversationMessages[conversationMessages.length - 1];
    const messageId = message?.id;
    const messageTime = message?.createdTime;
    if (!messageId) return; // Can't get after nothing that's just beginning of time
    const conversationData = this.storage.getConversation(conversationId)?.[0]?.data;
    if (conversationData.loadedToEnd) return;
    this.loadingMessagesFor.add(conversationId);
    conversationData?.chat?.getMessagesAfter(messageId, messageTime, (messages) => {
      messages.forEach((message) => {
        this.storage.addMessage(this.useMessage(message), conversationId, false);
      });
      if (messages.length === 0) conversationData.loadedToEnd = true;
      this.loadingMessagesFor.delete(conversationId);
      if (messages.length > 0) this.doStateUpdate();
    });
  }

  loadMessagesAround(conversationId: string, messageId: string, messageTime: string, callback?: ()=>void) {
    if (this.loadingMessagesFor.has(conversationId)) return;
    this.loadingMessagesFor.add(conversationId);

    const conversation = this.storage.getConversation(conversationId)?.[0];
    if (!conversation) throw "Tried to load messages into a nonexistent conversation " + conversationId;
    conversation.data = {...conversation?.data, loadedToEnd: false };
    this.storage.removeMessagesFromConversation(conversationId);

    conversation.data?.chat?.getMessagesAround(messageId, messageTime, (messages) => {
      messages.forEach((message, index) => {
        this.storage.addMessage(this.useMessage(message), conversationId, false);
      });
      this.storage.getState().messages[conversationId].forEach((group, idx) => {
        const [m, midx] = group.getMessage(messageId);
        if (m) conversation.data.jumpToIndex = idx;
      });
      delete conversation.data.scrollRange;
      this.loadingMessagesFor.delete(conversationId);
      callback ? callback() : this.doStateUpdate();
    });
  }

  jumpTo(conversationId: string, messageId: string, messageTime: string) {
    this.loadMessagesAround(conversationId, messageId, messageTime, () => {
      this.storage.setActiveConversation(conversationId);
      this.doStateUpdate();
    });
  }

  useMessage(message: snikket.ChatMessage) {
    let status = MessageStatus.DeliveredToCloud;
    if (message.status === snikket.MessageStatus.MessagePending) status = MessageStatus.Sent;
    if (message.status === snikket.MessageStatus.MessageDeliveredToServer) status = MessageStatus.DeliveredToCloud;
    if (message.status === snikket.MessageStatus.MessageDeliveredToDevice) status = MessageStatus.DeliveredToDevice;
    if (message.status === snikket.MessageStatus.MessageFailedToSend) status = MessageStatus.Pending;
    return new ChatMessage({
      id: message.serverId || message.localId, // Sometimes we don't know the serverId of a sent message
      status: status,
      sender: new Sender({ id: message.senderId(), type: SenderType.User }),
      direction: message.isIncoming() ? MessageDirection.Incoming : MessageDirection.Outgoing,
      content: { body: message.html() },
      contentType: MessageContentType.TextHtml,
      createdTime: new Date(message.timestamp),
      data: message as any
    });
  }

  logout(completely: boolean) {
    this.xmppClient.logout(completely);

    let unsub = async () => {};
    if (navigator.serviceWorker) {
      unsub = async () => {
        const serviceWorkerRegistration = await navigator.serviceWorker.ready;
        const sub = await serviceWorkerRegistration.pushManager.getSubscription();
        if (!sub) return;
        await sub.unsubscribe();
      }
    }

    unsub().then(() => window.location.reload());
  }

  prepareAttachment(file: File) {
    return new Promise((resolve, reject) => {
      this.xmppClient.prepareAttachment(file, (attachment) => attachment ? resolve(attachment) : reject(null));
    });
  }

  findAvailableChats(q: string, callback: (q: string, chats: Array<snikket.AvailableChat>) => void) {
    this.xmppClient.findAvailableChats(q, callback);
  }

  startChat(availableChat: snikket.AvailableChat) {
    const chat = this.xmppClient.startChat(availableChat);
    chat.bookmark();
    this.storage.setActiveConversation(chat.chatId);
    this.doStateUpdate();
  }

  // The ChatProvider registers callbacks with the service.
  // These callbacks are necessary to notify the provider of the changes.
  // For example, when your service receives a message, you need to run an onMessage callback,
  // because the provider must know that the new message arrived.
  // Here you need to implement callback registration in your service.
  // You can do it in any way you like. It's important that you will have access to it elsewhere in the service.
  on<T extends ChatEventType, H extends ChatEvent<T>>(
    evtType: T | "callAudioTrack",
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
