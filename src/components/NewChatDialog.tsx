import * as borogove from "borogove";
import { useEffect, useState } from "react";
import {
	Button,
	Chip,
	CircularProgress,
	Dialog,
	DialogActions,
	DialogContent,
	DialogContentText,
	DialogTitle,
	InputAdornment,
	List,
	ListItemButton,
	ListItemText,
	Stack,
	TextField,
} from "@mui/material";
import { useDebounce } from "../hooks/use-debounce";

import { findAvailableChats } from "../util";

const CHEOGRAM_DOMAIN = "@cheogram.com";

const isCheogramChat = (availableChat: borogove.AvailableChat) =>
	availableChat.chatId.endsWith(CHEOGRAM_DOMAIN);

export const NewChatDialog = ({
	open,
	client,
	onClose,
	onStarted,
}: {
	open: boolean;
	client: borogove.Client;
	onClose: () => void;
	onStarted: (chat: borogove.Chat) => void;
}) => {
	const [query, setQuery] = useState("");
	const debouncedQuery = useDebounce(query, 300);
	const [results, setResults] = useState({
		q: "",
		chats: [] as borogove.AvailableChat[],
	});
	const [completedQuery, setCompletedQuery] = useState<string | null>(null);
	const [selected, setSelected] = useState<borogove.AvailableChat[]>([]);
	const [starting, setStarting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [sources, setSources] = useState<string[]>([]);

	const selfId = client.accountId();

	useEffect(() => {
		client
			.availableChatSources()
			.then((availableSources) => setSources(availableSources));
	}, [client]);

	useEffect(() => {
		if (!open) return;

		const search = debouncedQuery.trim();
		if (debouncedQuery !== query || !search) return;

		(async () => {
			try {
				await findAvailableChats(client, search, (availableChat) => {
					if (!open) return;
					if (!availableChat || availableChat.chatId === selfId) return;

					setResults((existing) => {
						const chats = existing.q === search ? existing.chats : [];
						if (chats.some((c) => c.chatId === availableChat.chatId)) {
							return existing;
						}

						return { q: search, chats: [...chats, availableChat] };
					});
				});
			} catch (e) {
				if (open) {
					setError(e instanceof Error ? e.message : String(e));
				}
			}
			if (open) {
				setResults((existing) =>
					existing.q === search ? existing : { q: search, chats: [] },
				);
				setCompletedQuery(search);
			}
		})();
	}, [open, query, debouncedQuery, client, selfId]);

	const reset = () => {
		setQuery("");
		setResults({ q: "", chats: [] });
		setCompletedQuery(null);
		setSelected([]);
		setStarting(false);
		setError(null);
	};

	const close = () => {
		if (starting) return;
		reset();
		onClose();
	};

	const isSelected = (availableChat: borogove.AvailableChat) => {
		return selected.some((c) => c.chatId === availableChat.chatId);
	};

	const toggleSelected = (availableChat: borogove.AvailableChat) => {
		setSelected((existing) => {
			if (existing.some((c) => c.chatId === availableChat.chatId)) {
				return existing.filter((c) => c.chatId !== availableChat.chatId);
			}

			// MultiDMs are experimental, and cannot include a channel. Cheogram
			// contacts can only be grouped with other Cheogram contacts, so an
			// incompatible selection replaces any other selections.
			const multiDMEnabled =
				isCheogramChat(availableChat) ||
				localStorage.getItem("EXPERIMENTAL") !== null;
			if (
				!multiDMEnabled ||
				availableChat.isChannel() ||
				existing.some((c) => c.isChannel()) ||
				(existing.length > 0 &&
					isCheogramChat(availableChat) !== existing.every(isCheogramChat))
			) {
				return [availableChat];
			}

			return [...existing, availableChat];
		});
	};

	const allCheogram = selected.length > 1 && selected.every(isCheogramChat);
	const groupTextTarget = allCheogram
		? [
				...new Set(
					selected.flatMap((c) =>
						c.chatId
							.slice(0, -CHEOGRAM_DOMAIN.length)
							.split(",")
							.filter((part) => part !== ""),
					),
				),
			]
				.sort()
				.join(",") + CHEOGRAM_DOMAIN
		: null;

	const startChat = (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (starting || selected.length === 0) return;

		setStarting(true);
		setError(null);

		try {
			const chat =
				selected.length === 1
					? client.startChat(selected[0])
					: groupTextTarget
						? client.startMultiChat(selected, groupTextTarget)
						: client.startMultiChat(selected);
			reset();
			onStarted(chat);
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		}
		setStarting(false);
	};

	const currentQuery = query.trim();
	const showResults = currentQuery !== "" && results.q === currentQuery;
	const searchComplete = completedQuery === currentQuery;
	const searchDescription =
		sources.length > 0 ? `Search by ${sources.join(", ")}` : "Search";

	return (
		<Dialog open={open} onClose={close} fullWidth maxWidth="sm">
			<DialogTitle>New Chat</DialogTitle>
			<form onSubmit={startChat}>
				<DialogContent>
					<TextField
						autoFocus
						fullWidth
						margin="dense"
						label={searchDescription}
						value={query}
						onChange={(e) => {
							setQuery(e.target.value);
							setCompletedQuery(null);
							setError(null);
						}}
						disabled={starting}
						error={!!error}
						slotProps={{
							input: {
								endAdornment:
									currentQuery !== "" && !searchComplete && !error ? (
										<InputAdornment position="end">
											<CircularProgress size={20} />
										</InputAdornment>
									) : undefined,
							},
						}}
					/>
					{selected.length > 0 && (
						<Stack
							direction="row"
							spacing={1}
							useFlexGap
							flexWrap="wrap"
							sx={{ mt: 1 }}
						>
							{selected.map((availableChat) => (
								<Chip
									key={availableChat.chatId}
									label={availableChat.displayName || availableChat.chatId}
									onDelete={() => toggleSelected(availableChat)}
									disabled={starting}
								/>
							))}
						</Stack>
					)}
					{showResults && (
						<List dense sx={{ maxHeight: 300, overflow: "auto", mt: 1 }}>
							{results.chats.map((availableChat) => {
								return (
									<ListItemButton
										key={availableChat.chatId}
										selected={isSelected(availableChat)}
										onClick={() => toggleSelected(availableChat)}
										disabled={starting}
									>
										<ListItemText
											primary={
												availableChat.displayName || availableChat.chatId
											}
											secondary={availableChat.note || undefined}
										/>
									</ListItemButton>
								);
							})}
						</List>
					)}
					{showResults &&
						searchComplete &&
						results.chats.length === 0 &&
						!error && <DialogContentText>No chats found.</DialogContentText>}
					{error && (
						<DialogContentText role="alert" color="error">
							{error}
						</DialogContentText>
					)}
				</DialogContent>
				<DialogActions>
					<Button onClick={close} disabled={starting}>
						Cancel
					</Button>
					<Button
						type="submit"
						variant="contained"
						disabled={starting || selected.length === 0}
					>
						{starting
							? "Starting..."
							: allCheogram
								? "Start Group Text"
								: "Start Chat"}
					</Button>
				</DialogActions>
			</form>
		</Dialog>
	);
};
