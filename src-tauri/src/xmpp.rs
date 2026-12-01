use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};

use anyhow::anyhow;
use tauri::ipc::{Channel, InvokeResponseBody};
use tokio::sync::Mutex;
use xmpp_proxy::common::certs_key::CertsKey;
use xmpp_proxy::common::outgoing::OutgoingConfig;
use xmpp_proxy::context::Context;
use xmpp_proxy::in_out::{StanzaRead, StanzaWrite};
use xmpp_proxy::srv::srv_connect;
use xmpp_proxy::stanzafilter::StanzaFilter;

const MAX_STANZA_SIZE_BYTES: usize = 1_048_576;

const FRAME_DATA: u8 = 0;
const FRAME_ERROR: u8 = 1;
const FRAME_CLOSE: u8 = 2;

type Sessions = Arc<Mutex<HashMap<u64, Arc<Mutex<Session>>>>>;

fn send_frame(
	events: &Channel<InvokeResponseBody>,
	kind: u8,
	payload: &[u8],
) -> Result<(), String> {
	let mut frame = Vec::with_capacity(payload.len() + 1);
	frame.push(kind);
	frame.extend_from_slice(payload);
	events
		.send(InvokeResponseBody::Raw(frame))
		.map_err(|e| e.to_string())
}

fn send_close(events: &Channel<InvokeResponseBody>, clean: bool) -> Result<(), String> {
	send_frame(events, FRAME_CLOSE, &[u8::from(clean)])
}

struct Session {
	domain: String,
	write: Option<StanzaWrite>,
	reader: Option<tauri::async_runtime::JoinHandle<()>>,
	events: Channel<InvokeResponseBody>,
	closed: bool,
}

#[derive(Default)]
pub struct XmppState {
	next_id: AtomicU64,
	sessions: Sessions,
}

fn normalize_domain(service: &str) -> String {
	let service = service
		.strip_prefix("xmpps://")
		.or_else(|| service.strip_prefix("xmpp://"))
		.or_else(|| service.strip_prefix("xmpp:"))
		.unwrap_or(service);

	service
		.split('/')
		.next()
		.unwrap_or(service)
		.trim_end_matches('.')
		.to_string()
}

async fn session(state: &XmppState, id: u64) -> Result<Arc<Mutex<Session>>, String> {
	state
		.sessions
		.lock()
		.await
		.get(&id)
		.cloned()
		.ok_or_else(|| format!("unknown xmpp session {id}"))
}

async fn teardown(
	sessions: &Sessions,
	id: u64,
	session: &Arc<Mutex<Session>>,
) -> Option<(String, usize)> {
	let active = {
		let mut sessions = sessions.lock().await;
		sessions.remove(&id);
		sessions.len()
	};

	let mut session = session.lock().await;
	if session.closed {
		return None;
	}

	session.closed = true;
	session.write = None;
	session.reader = None;
	Some((session.domain.clone(), active))
}

#[tauri::command]
pub async fn xmpp_open(
	state: tauri::State<'_, XmppState>,
	service: String,
	stream_open: String,
	on_event: Channel<InvokeResponseBody>,
) -> Result<u64, String> {
	let domain = normalize_domain(&service);
	if domain.is_empty() {
		return Err("empty xmpp domain".into());
	}

	let id = state.next_id.fetch_add(1, Ordering::Relaxed);
	let session = Arc::new(Mutex::new(Session {
		domain: domain.clone(),
		write: None,
		reader: None,
		events: on_event,
		closed: false,
	}));
	state.sessions.lock().await.insert(id, session.clone());
	let active = state.sessions.lock().await.len();

	log::info!(target: "xmpp", "session {id} ({domain}) opening (active sessions: {active})");

	if let Err(e) = open_session(&session, id, state.sessions.clone(), stream_open).await {
		if let Some((domain, active)) = teardown(&state.sessions, id, &session).await {
			log::warn!(target: "xmpp", "session {id} ({domain}) failed to open: {e} (active sessions: {active})");
		}
		return Err(e);
	}

	log::info!(target: "xmpp", "session {id} ({domain}) opened");
	Ok(id)
}

async fn open_session(
	session: &Arc<Mutex<Session>>,
	id: u64,
	sessions: Sessions,
	stream_open: String,
) -> Result<(), String> {
	let mut guard = session.lock().await;
	let mut filter = StanzaFilter::new(MAX_STANZA_SIZE_BYTES);
	let mut ctx = Context::new(
		"tauri",
		"0.0.0.0:0"
			.parse()
			.map_err(|e| format!("invalid local address: {e}"))?,
	);
	ctx.set_c2s_stream_open(true, stream_open.as_bytes());

	let config = OutgoingConfig {
		max_stanza_size_bytes: MAX_STANZA_SIZE_BYTES,
		certs_key: Arc::new(CertsKey::new(Err(anyhow!(
			"no client certificate configured"
		)))),
	};

	let (write, read, server_open) = srv_connect(
		&guard.domain,
		true,
		stream_open.as_bytes(),
		&mut filter,
		&mut ctx,
		config,
	)
	.await
	.map_err(|e| e.to_string())?;

	guard.write = Some(write);

	send_frame(&guard.events, FRAME_DATA, &server_open)?;

	let events = guard.events.clone();
	guard.reader = Some(tauri::async_runtime::spawn(read_loop(
		id,
		sessions,
		session.clone(),
		read,
		events,
	)));

	Ok(())
}

#[tauri::command]
pub async fn xmpp_write(
	state: tauri::State<'_, XmppState>,
	id: u64,
	data: String,
) -> Result<(), String> {
	let session = session(&state, id).await?;
	let mut session = session.lock().await;
	let domain = session.domain.clone();
	let write = session
		.write
		.as_mut()
		.ok_or_else(|| format!("xmpp session {id} is not open"))?;

	if let Err(e) = write.write_all(true, data.as_bytes(), 0, "tauri").await {
		log::warn!(target: "xmpp", "session {id} ({domain}) write failed: {e}");
		return Err(e.to_string());
	}

	if let Err(e) = write.flush().await {
		log::warn!(target: "xmpp", "session {id} ({domain}) flush failed: {e}");
		return Err(e.to_string());
	}

	Ok(())
}

#[tauri::command]
pub async fn xmpp_disconnect(state: tauri::State<'_, XmppState>, id: u64) -> Result<(), String> {
	let session = state.sessions.lock().await.remove(&id);

	if let Some(session) = session {
		let reader = session.lock().await.reader.take();
		if let Some(reader) = reader {
			reader.abort();
			let _ = reader.await;
		}

		if let Some((domain, active)) = teardown(&state.sessions, id, &session).await {
			log::info!(target: "xmpp", "session {id} ({domain}) closed: disconnected by frontend (active sessions: {active})");
		}
	}

	Ok(())
}

async fn read_loop(
	id: u64,
	sessions: Sessions,
	session: Arc<Mutex<Session>>,
	mut read: StanzaRead,
	events: Channel<InvokeResponseBody>,
) {
	let mut filter = StanzaFilter::new(MAX_STANZA_SIZE_BYTES);
	// Hack to work around the API needing this for websocket
	// We don't use websocket so this works
	let mut unused_write = StanzaWrite::new(tokio::io::sink());

	let (reason, clean) = loop {
		match read.next(&mut filter, "tauri", &mut unused_write).await {
			Ok(Some((data, _end_of_first_tag))) => {
				if send_frame(&events, FRAME_DATA, data).is_err() {
					break ("frontend channel closed".to_string(), false);
				}
			}
			Ok(None) => {
				break ("remote closed the stream".to_string(), true);
			}
			Err(e) => {
				let error = e.to_string();
				let _ = send_frame(&events, FRAME_ERROR, error.as_bytes());
				break (format!("read error: {error}"), false);
			}
		}
	};

	if let Some((domain, active)) = teardown(&sessions, id, &session).await {
		log::info!(target: "xmpp", "session {id} ({domain}) closed: {reason} (active sessions: {active})");
	}

	let _ = send_close(&events, clean);
}

#[cfg(test)]
mod tests {
	use super::*;

	fn channel() -> Channel<InvokeResponseBody> {
		Channel::new(|_| Ok(()))
	}

	fn session(domain: &str) -> Arc<Mutex<Session>> {
		Arc::new(Mutex::new(Session {
			domain: domain.to_string(),
			write: None,
			reader: None,
			events: channel(),
			closed: false,
		}))
	}

	#[test]
	fn teardown_removes_session_and_is_idempotent() {
		tauri::async_runtime::block_on(async {
			let sessions: Sessions = Default::default();
			let session = session("example.org");
			sessions.lock().await.insert(7, session.clone());

			let (domain, active) = teardown(&sessions, 7, &session).await.unwrap();
			assert_eq!(domain, "example.org");
			assert_eq!(active, 0);
			assert!(session.lock().await.closed);
			assert!(sessions.lock().await.is_empty());

			assert!(teardown(&sessions, 7, &session).await.is_none());
		});
	}
}
