import * as borogove from "borogove";
import { Button } from "@chatscope/chat-ui-kit-react";
import { Suspense, useRef } from "react";
import { useAsyncValue, Await } from "react-router";
import { CircularProgress } from "@mui/material";

import { FormSection } from "./Form";
import { ios, webkit } from "../util";

const CommandSessionInner = ({
	idx,
	updateSession,
}: {
	idx: number;
	updateSession: (
		idx: number,
		session: Promise<borogove.CommandSession> | undefined,
	) => void;
}) => {
	const session = useAsyncValue() as borogove.CommandSession;
	const formRef = useRef<HTMLFormElement>(null);
	const form = session.forms[0];

	if (!form && ["completed", "canceled"].includes(session.status)) {
		updateSession(idx, undefined);
	}

	if (!form) {
		return (
			<div className="command-session">
				<p>{session.status}</p>
			</div>
		);
	}

	const commandActions = () => {
		return (
			<div className="command-actions">
				{session.actions.toReversed().map((action) => (
					<Button
						key={action.value}
						onClick={() =>
							updateSession(
								idx,
								session.execute(action.value, new FormData(formRef.current!)),
							)
						}
					>
						{action.label}
					</Button>
				))}
				{session.status !== "executing" && (
					<Button onClick={() => updateSession(idx, undefined)}>Close</Button>
				)}
			</div>
		);
	};

	return (
		<div className="command-session">
			{form.url() ? (
				<>
					{ios || webkit ? (
						<a target="_blank" rel="opener" href={form.url() ?? undefined}>
							{form.title() ?? "click here"}
						</a>
					) : (
						<iframe src={form.url() ?? undefined}></iframe>
					)}
					{commandActions()}
				</>
			) : (
				<form method="dialog" ref={formRef}>
					<FormSection section={session.forms[0]} isResult={form.isResult()} />
					{commandActions()}
				</form>
			)}
		</div>
	);
};

export const CommandSession = ({
	session,
	idx,
	updateSession,
}: {
	session: Promise<borogove.CommandSession>;
	idx: number;
	updateSession: (
		idx: number,
		session: Promise<borogove.CommandSession> | undefined,
	) => void;
}) => {
	return (
		<Suspense key={idx} fallback={<CircularProgress />}>
			<Await resolve={session}>
				<CommandSessionInner idx={idx} updateSession={updateSession} />
			</Await>
		</Suspense>
	);
};
