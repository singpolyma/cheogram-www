import encodeQR from "qr";
import { useOutletContext } from "react-router";
import { ChatContainer, MessageList } from "@chatscope/chat-ui-kit-react";
import { useChat } from "@chatscope/use-chat";
import { SnikketChatService } from "../SnikketChatService";

export const Account = () => {
	const { active } = useOutletContext<{ active: boolean }>();
	const { service } = useChat();
	const snikketService = service as SnikketChatService;

	return (
		<ChatContainer className={active && "active"}>
			<MessageList>
				<MessageList.Content>
					<div
						style={{ padding: "1em", width: "15em", background: "#fff" }}
						dangerouslySetInnerHTML={{
							__html: encodeQR(
								"xmpp:" + encodeURIComponent(snikketService.accountId()),
								"svg",
								{ ecc: "high" },
							),
						}}
					/>

					<form
						onSubmit={(e) => {
							e.preventDefault();
							snikketService.xmppClient.setDisplayName(
								e.currentTarget.fn.value,
							);
						}}
					>
						Display name:{" "}
						<input
							key={
								"nicknameWithDefault" + snikketService.xmppClient.displayName()
							}
							type="text"
							name="fn"
							autoComplete="nickname"
							defaultValue={snikketService.xmppClient.displayName()}
						/>
						<button>Save</button>
					</form>

					{snikketService.needAuth && (
						<form
							onSubmit={(e) => {
								e.preventDefault();
								snikketService.provideAuth(e.currentTarget.password.value);
							}}
						>
							Please enter your password again:
							<input type="password" name="password" />
							<button>Login</button>
						</form>
					)}
				</MessageList.Content>
			</MessageList>
		</ChatContainer>
	);
};
