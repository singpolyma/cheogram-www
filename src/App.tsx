import "bootstrap/dist/css/bootstrap.min.css";
import './App.css';
import "@chatscope/chat-ui-kit-styles/dist/default/styles.min.css";
import {
    BasicStorage,
    ChatMessage,
    ChatProvider,
    Conversation,
    ConversationId,
    ConversationRole,
    IStorage,
    MessageContentType,
    Participant,
    Presence,
    TypingUsersList,
    UpdateState,
    User,
    UserStatus
} from "@chatscope/use-chat";
import {SnikketChatService} from "./SnikketChatService";
import {Chat} from "./components/Chat";
import {nanoid} from "nanoid";
import {Col, Container, Row} from "react-bootstrap";
import {AutoDraft} from "@chatscope/use-chat/dist/enums/AutoDraft";
import { useState } from 'react';
import { xmpp } from "./snikket";
import localForage from "localforage";

// sendMessage and addMessage methods can automagically generate id for messages and groups
// This allows you to omit doing this manually, but you need to provide a message generator
// The message id generator is a function that receives message and returns id for this message
// The group id generator is a function that returns string
const messageIdGenerator = (message: ChatMessage<MessageContentType>) => nanoid();
const groupIdGenerator = () => nanoid();

const storage = new BasicStorage({groupIdGenerator, messageIdGenerator});

const services = {};
const serviceFactory = (xmppClient: any) => (storage: IStorage, updateState: UpdateState) => {
    if (services[xmppClient.jid]) {
        services[xmppClient.jid].storage = storage;
        services[xmppClient.jid].updateState = updateState;
        return services[xmppClient.jid];
    } else {
        return (services[xmppClient.jid] = new SnikketChatService(xmppClient, storage, updateState));
    }
};

let persistence = null;
localForage.config({ name: "snikket" });
localForage.ready().then(() => {
    persistence = xmpp.persistence.browser("snikket");
});

// catch it if we're on login screen or something
navigator.serviceWorker.addEventListener("message", (event) => {
    if (event.data.event === "notificationclick") {
        storage.setActiveConversation(event.data.data.chatId);
    }
});

function App() {
    const state = storage.getState();
    const [xmppClient, setXmppClient] = useState(undefined);

    function login(e) {
        e.preventDefault();
        const password = e.target.password.value;
        const newXmppClient = new xmpp.Client(e.target.jid.value, persistence);
        newXmppClient.on("auth/password-needed", (data) => {
            newXmppClient.usePassword(password);
            return xmpp.EventResult.EventHandled;
        });
        setXmppClient(newXmppClient);
        storage.addUser(new User({
            id: e.target.jid.value,
            presence: new Presence({status: UserStatus.Unavailable, description: ""}),
            firstName: "",
            lastName: "",
            username: e.target.jid.value,
            email: "",
            avatar: "",
            bio: ""
        }));
        storage.setCurrentUser(storage.getUser(e.target.jid.value)[0]);
    }

    if (state.currentUser) {
        return (
            <ChatProvider serviceFactory={serviceFactory(xmppClient)} storage={storage} config={{
                typingThrottleTime: 250,
                typingDebounceTime: 900,
                debounceTyping: true,
                autoDraft: AutoDraft.Save | AutoDraft.Restore
            }}>
                <Chat user={state.currentUser}/>
            </ChatProvider>
        );
    } else {
        return (<>
            <h1>Login</h1>
            <form action="#" onSubmit={login}>
                <input name="jid" type="text" placeholder="Jabber ID" />
                <input name="password" type="password" placeholder="Password" />
                <button>Login</button>
            </form>
        </>);
    }
}

export default App;
