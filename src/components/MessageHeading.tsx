import type { Member } from "borogove";
import type { ReactElement } from "react";

type MessageHeadingProps = {
	sender: Member | undefined;
	showSender: boolean;
	subject: string | null;
	mention: (() => void) | undefined;
};

export function MessageHeading({
	sender,
	showSender,
	subject,
	mention,
}: MessageHeadingProps) {
	const senderName = makeSenderName({ sender, showSender, mention });
	const showSeparator = senderName.visible && subject;

	return (
		<div className="message-heading">
			{senderName.el}
			{showSeparator && <span className="subject-separator">{" · "}</span>}
			{subject}
		</div>
	);
}

function makeSenderName({
	sender,
	showSender,
	mention,
}: Pick<MessageHeadingProps, "sender" | "showSender" | "mention">): {
	el: ReactElement | null;
	visible: boolean;
} {
	if (!sender)
		return {
			el: null,
			visible: false,
		};

	if (!showSender)
		return {
			el: <span className="sr-only sender">{sender.displayName}</span>,
			visible: false,
		};

	return {
		el: (
			<span
				className={mention ? "h-card sender clickable" : "h-card sender"}
				onClick={mention}
			>
				{sender.displayName}
			</span>
		),
		visible: true,
	};
}
