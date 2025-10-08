import encodeQR from "qr";
import { useOutletContext } from "react-router";
import { ChatContainer, MessageList } from "@chatscope/chat-ui-kit-react";
import { useChat } from "@chatscope/use-chat";
import { SnikketChatService } from "../SnikketChatService";
import { AvatarWithPlaceholder } from "./AvatarWithPlaceholder";

export const Account = () => {
	const { active } = useOutletContext<{ active: boolean }>();
	const { service, currentUser } = useChat();
	const snikketService = service as SnikketChatService;

	return (
		<ChatContainer className={active && "active"}>
			<MessageList className="account">
				<MessageList.Content>
					<h1>Account Details</h1>
					<code>{currentUser.id}</code>

					<AvatarWithPlaceholder
						displayName={snikketService.xmppClient.displayName()}
						placeholderUri={currentUser.data?.placeholderUri}
						photoUri={currentUser.avatar}
					/>

					<form
						onSubmit={(e) => {
							e.preventDefault();
							snikketService.xmppClient.setDisplayName(
								e.currentTarget.fn.value,
							);
						}}
					>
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

					<div
						className="qrcode"
						dangerouslySetInnerHTML={{
							__html: encodeQR(
								"xmpp:" + encodeURIComponent(snikketService.accountId()),
								"svg",
								{ ecc: "high" },
							),
						}}
					/>
				</MessageList.Content>
			</MessageList>
		</ChatContainer>
	);
};
