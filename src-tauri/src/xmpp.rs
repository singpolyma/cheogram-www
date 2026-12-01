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
}

#[derive(Default)]
pub struct XmppState {
	next_id: AtomicU64,
	sessions: Mutex<HashMap<u64, Arc<Mutex<Session>>>>,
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
		domain,
		write: None,
		reader: None,
		events: on_event,
	}));
	state.sessions.lock().await.insert(id, session.clone());

	if let Err(e) = open_session(&session, stream_open).await {
		state.sessions.lock().await.remove(&id);
		return Err(e);
	}

	Ok(id)
}

async fn open_session(session: &Arc<Mutex<Session>>, stream_open: String) -> Result<(), String> {
	let mut session = session.lock().await;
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
		&session.domain,
		true,
		stream_open.as_bytes(),
		&mut filter,
		&mut ctx,
		config,
	)
	.await
	.map_err(|e| e.to_string())?;

	session.write = Some(write);

	send_frame(&session.events, FRAME_DATA, &server_open)?;

	let events = session.events.clone();
	session.reader = Some(tauri::async_runtime::spawn(read_loop(read, events)));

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
	let write = session
		.write
		.as_mut()
		.ok_or_else(|| format!("xmpp session {id} is not open"))?;

	write
		.write_all(true, data.as_bytes(), 0, "tauri")
		.await
		.map_err(|e| e.to_string())?;
	write.flush().await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn xmpp_disconnect(state: tauri::State<'_, XmppState>, id: u64) -> Result<(), String> {
	let session = state.sessions.lock().await.remove(&id);

	if let Some(session) = session {
		let mut session = session.lock().await;
		if let Some(reader) = session.reader.take() {
			reader.abort();
		}
		session.write = None;
	}

	Ok(())
}

async fn read_loop(mut read: StanzaRead, events: Channel<InvokeResponseBody>) {
	let mut filter = StanzaFilter::new(MAX_STANZA_SIZE_BYTES);
	// Hack to work around the API needing this for websocket
	// We don't use websocket so this works
	let mut unused_write = StanzaWrite::new(tokio::io::sink());

	loop {
		match read.next(&mut filter, "tauri", &mut unused_write).await {
			Ok(Some((data, _end_of_first_tag))) => {
				if send_frame(&events, FRAME_DATA, data).is_err() {
					return;
				}
			}
			Ok(None) => {
				let _ = send_close(&events, true);
				return;
			}
			Err(e) => {
				let _ = send_frame(&events, FRAME_ERROR, e.to_string().as_bytes());
				let _ = send_close(&events, false);
				return;
			}
		}
	}
}
