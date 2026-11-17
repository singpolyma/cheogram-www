import * as borogove from "borogove";
import { useEffect, useRef, useState } from "react";
import {
	Button,
	Chip,
	CircularProgress,
	Dialog,
	DialogActions,
	DialogContent,
	DialogContentText,
	DialogTitle,
	IconButton,
	InputAdornment,
	List,
	ListItemButton,
	ListItemText,
	Stack,
	TextField,
} from "@mui/material";
import ClearIcon from "@mui/icons-material/Clear";
import QrCodeScannerIcon from "@mui/icons-material/QrCodeScanner";
import { useDebounce } from "../hooks/use-debounce";

import { findAvailableChats } from "../util";
import { QRCodeScanner } from "./QRCodeScanner";

const CHEOGRAM_DOMAIN = "@cheogram.com";

const isCheogramChat = (availableChat: borogove.AvailableChat) =>
	availableChat.chatId.endsWith(CHEOGRAM_DOMAIN);

const canCombine = (a: borogove.AvailableChat, b: borogove.AvailableChat) => {
	if (a.isChannel() || b.isChannel()) return false;
	return isCheogramChat(a) === isCheogramChat(b);
};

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
	const [channelName, setChannelName] = useState("");
	const [creatingChannel, setCreatingChannel] = useState(false);
	const [scanning, setScanning] = useState(false);
	const scanTarget = useRef<string | null>(null);
	const [starting, setStarting] = useState<"chat" | "channel" | null>(null);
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
				await findAvailableChats(
					client,
					scanTarget.current ?? search,
					(availableChat) => {
						if (!open) return;
						if (!availableChat || availableChat.chatId === selfId) return;

						setResults((existing) => {
							const chats = existing.q === search ? existing.chats : [];
							if (chats.some((c) => c.chatId === availableChat.chatId)) {
								return existing;
							}

							return { q: search, chats: [...chats, availableChat] };
						});
					},
				);
			} catch (e) {
				if (open) {
					setError(e instanceof Error ? e.message : String(e));
				}
			}
			if (open) {
				setResults((existing) => {
					if (
						scanTarget.current === existing.q &&
						existing.chats.length === 1
					) {
						setSelected(existing.chats);
					}
					scanTarget.current = null;
					return existing.q === search ? existing : { q: search, chats: [] };
				});
				setCompletedQuery(search);
			}
		})();
	}, [open, query, debouncedQuery, client, selfId]);

	const reset = () => {
		setQuery("");
		setResults({ q: "", chats: [] });
		setCompletedQuery(null);
		setSelected([]);
		setChannelName("");
		setCreatingChannel(false);
		setScanning(false);
		scanTarget.current = null;
		setStarting(null);
		setError(null);
	};

	const close = () => {
		if (starting) return;
		reset();
		onClose();
	};

	const handleScanned = (uri: string) => {
		reset();
		scanTarget.current = uri;
		setQuery(uri);
	};

	const isSelected = (availableChat: borogove.AvailableChat) => {
		return selected.some((c) => c.chatId === availableChat.chatId);
	};

	const toggleSelected = (availableChat: borogove.AvailableChat) => {
		setSelected((existing) => {
			if (existing.some((c) => c.chatId === availableChat.chatId)) {
				return existing.filter((c) => c.chatId !== availableChat.chatId);
			}

			// An incompatible selection replaces any other selections.
			if (existing.some((c) => !canCombine(c, availableChat))) {
				return [availableChat];
			}

			return [...existing, availableChat];
		});
	};

	const canJoinSelection = (availableChat: borogove.AvailableChat) =>
		selected.length === 0 || canCombine(selected[0], availableChat);

	const canKeepSearching =
		selected.length === 0 || canJoinSelection(selected[0]);

	const multiDMEnabled = localStorage.getItem("EXPERIMENTAL") !== null;
	const allCheogram = selected.length > 1 && selected.every(isCheogramChat);
	const showStartChat =
		!allCheogram && (selected.length <= 1 || multiDMEnabled);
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
		if (selected.length > 1 && !allCheogram && !multiDMEnabled) return;

		setStarting("chat");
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
		setStarting(null);
	};

	const createPrivateChannel = async () => {
		if (starting) return;

		setStarting("channel");
		setError(null);

		try {
			const channel = await client.createChannelInstant(
				channelName.trim() || null,
			);
			for (const availableChat of selected) {
				channel.invite(client.startChat(availableChat));
			}
			reset();
			onStarted(channel);
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		}
		setStarting(null);
	};

	const currentQuery = query.trim();
	const showResults = currentQuery !== "" && results.q === currentQuery;
	const compatibleResults = results.chats.filter(canJoinSelection);
	const searchComplete = completedQuery === currentQuery;
	const searchDescription =
		sources.length > 0 ? `Search by ${sources.join(", ")}` : "Search";

	return (
		<Dialog open={open} onClose={close} fullWidth maxWidth="sm">
			<DialogTitle>
				{scanning
					? "Scan QR Code"
					: creatingChannel
						? "New Private Channel"
						: "New Chat"}
			</DialogTitle>
			<form onSubmit={startChat}>
				<DialogContent>
					{scanning ? (
						<QRCodeScanner onScanned={handleScanned} />
					) : creatingChannel ? (
						<>
							<DialogContentText>
								Create an invite-only channel.
							</DialogContentText>
							<TextField
								autoFocus
								fullWidth
								margin="dense"
								label="Channel name"
								helperText="Optional. Leave blank to generate one automatically."
								value={channelName}
								onChange={(e) => setChannelName(e.target.value)}
								disabled={starting !== null}
								error={!!error}
							/>
						</>
					) : !canKeepSearching ? (
						<>
							<DialogContentText sx={{ mt: 1 }}>
								Starting a chat with:
							</DialogContentText>
							<List dense>
								{selected.map((availableChat) => (
									<ListItemButton
										key={availableChat.chatId}
										selected
										disabled={starting !== null}
									>
										<ListItemText
											primary={
												availableChat.displayName || availableChat.chatId
											}
											secondary={availableChat.note || undefined}
										/>
									</ListItemButton>
								))}
							</List>
							<Button
								onClick={() => setSelected([])}
								disabled={starting !== null}
							>
								Back to Search
							</Button>
						</>
					) : (
						<>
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
								disabled={starting !== null}
								error={!!error}
								slotProps={{
									input: {
										endAdornment: (
											<InputAdornment position="end">
												{currentQuery !== "" && !searchComplete && !error && (
													<CircularProgress size={20} />
												)}
												{query !== "" && (
													<IconButton
														aria-label="Clear search"
														title="Clear search"
														onClick={() => {
															setQuery("");
															setResults({ q: "", chats: [] });
															setCompletedQuery(null);
															setError(null);
														}}
														disabled={starting !== null}
													>
														<ClearIcon />
													</IconButton>
												)}
												<IconButton
													aria-label="Scan QR Code"
													title="Scan QR Code"
													edge="end"
													onClick={() => {
														setScanning(true);
														setError(null);
													}}
													disabled={starting !== null}
												>
													<QrCodeScannerIcon />
												</IconButton>
											</InputAdornment>
										),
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
											disabled={starting !== null}
										/>
									))}
								</Stack>
							)}
							{showResults && (
								<List dense sx={{ maxHeight: 300, overflow: "auto", mt: 1 }}>
									{compatibleResults.map((availableChat) => {
										return (
											<ListItemButton
												key={availableChat.chatId}
												selected={isSelected(availableChat)}
												onClick={() => toggleSelected(availableChat)}
												disabled={starting !== null}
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
								compatibleResults.length === 0 &&
								!error && (
									<DialogContentText>No chats found.</DialogContentText>
								)}
						</>
					)}
					{error && (
						<DialogContentText role="alert" color="error">
							{error}
						</DialogContentText>
					)}
				</DialogContent>
				<DialogActions>
					<Button
						onClick={scanning ? () => setScanning(false) : close}
						disabled={starting !== null}
					>
						Cancel
					</Button>
					{!scanning &&
						(creatingChannel ? (
							<Button
								type="button"
								variant="contained"
								onClick={createPrivateChannel}
								disabled={starting !== null}
							>
								{starting === "channel" ? "Creating..." : "Create Channel"}
							</Button>
						) : (
							<>
								{!selected.some(
									(availableChat) =>
										isCheogramChat(availableChat) || availableChat.isChannel(),
								) && (
									<Button
										type="button"
										variant={showStartChat ? "text" : "contained"}
										onClick={() => {
											setCreatingChannel(true);
											setError(null);
										}}
										disabled={starting !== null}
									>
										Create Private Channel
									</Button>
								)}
								{(showStartChat || allCheogram) && (
									<Button
										type="submit"
										variant="contained"
										disabled={starting !== null || selected.length === 0}
									>
										{starting === "chat"
											? "Starting..."
											: allCheogram
												? "Start Group Text"
												: "Start Chat"}
									</Button>
								)}
							</>
						))}
				</DialogActions>
			</form>
		</Dialog>
	);
};
