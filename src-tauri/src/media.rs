mod hash;
mod store;
mod upload_slot;

use hash::MediaHash;
pub use store::MediaCache;
use upload_slot::UploadSlot;

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use std::{io, sync::Mutex, time::Duration};
use tauri::{
	Manager,
	http::{Response, StatusCode, header::HeaderValue},
};

struct UploadResource {
	upload: Mutex<UploadSlot>,
}

impl tauri::Resource for UploadResource {}

#[tauri::command]
pub async fn begin_media<R: tauri::Runtime>(
	webview: tauri::Webview<R>,
	mime: String,
) -> Result<tauri::ResourceId, String> {
	let mime = HeaderValue::from_str(&mime).map_err(|error| error.to_string())?;
	let upload = UploadSlot::new(mime).map_err(|error| error.to_string())?;

	Ok(webview.resources_table().add(UploadResource {
		upload: Mutex::new(upload),
	}))
}

#[tauri::command]
pub async fn write_media<R: tauri::Runtime>(
	webview: tauri::Webview<R>,
	request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
	let rid = request
		.headers()
		.get("X-Media-Id")
		.and_then(|value| value.to_str().ok())
		.and_then(|value| value.parse::<tauri::ResourceId>().ok())
		.ok_or("Missing media resource ID")?;

	let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
		return Err("Expected binary media data".into());
	};

	let resource = webview
		.resources_table()
		.get::<UploadResource>(rid)
		.map_err(|error| error.to_string())?;

	resource
		.upload
		.lock()
		.unwrap()
		.write(data)
		.map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn finish_media<R: tauri::Runtime>(
	cache: tauri::State<'_, MediaCache>,
	webview: tauri::Webview<R>,
	rid: tauri::ResourceId,
) -> Result<String, String> {
	let resource = webview
		.resources_table()
		.take::<UploadResource>(rid)
		.map_err(|error| error.to_string())?;

	let resource = std::sync::Arc::try_unwrap(resource)
		.map_err(|_| "Media upload is still in use".to_owned())?;

	resource
		.upload
		.into_inner()
		.unwrap()
		.finish(&cache)
		.map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn has_media(
	cache: tauri::State<'_, MediaCache>,
	algorithm: String,
	hex: String,
) -> Result<Option<String>, String> {
	if !matches!(algorithm.as_str(), "sha-1" | "sha-256") {
		return Ok(None);
	}

	let hash = MediaHash::from_hex(&algorithm, &hex).map_err(|error| error.to_string())?;
	cache.has(&hash).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn remove_media(
	cache: tauri::State<'_, MediaCache>,
	algorithm: String,
	hex: String,
) -> Result<(), String> {
	if !matches!(algorithm.as_str(), "sha-1" | "sha-256") {
		return Ok(());
	}

	let hash = MediaHash::from_hex(&algorithm, &hex).map_err(|error| error.to_string())?;
	cache.remove(&hash).map_err(|error| error.to_string())
}

// Only intercept navigations to this app's media URLs, never resource requests.
pub fn open_navigation<R: tauri::Runtime>(app: &tauri::AppHandle<R>, url: &tauri::Url) -> bool {
	// Windows/Android use http(s)://tauri.localhost; macOS/Linux use tauri://localhost.
	// https://docs.rs/tauri/latest/tauri/struct.Builder.html#method.register_uri_scheme_protocol
	let local = (url.scheme() == "tauri" && url.host_str() == Some("localhost"))
		|| (matches!(url.scheme(), "http" | "https") && url.host_str() == Some("tauri.localhost"))
		|| (cfg!(debug_assertions)
			&& app
				.config()
				.build
				.dev_url
				.as_ref()
				.is_some_and(|dev| dev.origin() == url.origin()));
	if !local {
		return false;
	}
	let Some(hash) = parse_path(url.path()) else {
		return false;
	};
	let name = url
		.query_pairs()
		.find_map(|(key, value)| (key == "name").then(|| value.into_owned()));
	let app = app.clone();
	tauri::async_runtime::spawn(async move {
		use tauri_plugin_opener::OpenerExt;
		let cache = app.state::<MediaCache>();
		let result = cache
			.prepare_open(&hash, name.as_deref())
			.map_err(|error| error.to_string())
			.and_then(|file| {
				app.opener()
					.open_path(file.to_string_lossy(), None::<&str>)
					.map_err(|e| e.to_string())
			});
		if let Err(error) = result {
			log::error!("Could not open cached attachment: {error}");
		}
	});
	true
}

fn parse_path(path: &str) -> Option<MediaHash> {
	let (algorithm, encoded) = path.strip_prefix("/.well-known/ni/")?.split_once('/')?;
	let bytes = URL_SAFE_NO_PAD.decode(encoded).ok()?;
	MediaHash::from_bytes(algorithm, &bytes)
}

fn error_response(status: StatusCode) -> Response<Vec<u8>> {
	Response::builder().status(status).body(vec![]).unwrap()
}

pub fn protocol<R: tauri::Runtime>(
	context: tauri::UriSchemeContext<'_, R>,
	request: tauri::http::Request<Vec<u8>>,
	responder: tauri::UriSchemeResponder,
) {
	let app = context.app_handle().clone();
	let path = request.uri().path().to_owned();
	let head = request.method() == tauri::http::Method::HEAD;
	if path.starts_with("/.well-known/ni/") {
		let Some(hash) = parse_path(&path) else {
			responder.respond(error_response(StatusCode::BAD_REQUEST));
			return;
		};
		if !head && request.method() != tauri::http::Method::GET {
			responder.respond(error_response(StatusCode::METHOD_NOT_ALLOWED));
			return;
		}
		tauri::async_runtime::spawn(async move {
			let cache = app.state::<MediaCache>();
			match wait_response(&cache, hash, head, Duration::from_secs(5)).await {
				Ok(response) => responder.respond(response),
				Err(error) => {
					log::error!("Failed to serve cached media: {error}");
					responder.respond(error_response(StatusCode::INTERNAL_SERVER_ERROR));
				}
			}
		});
	} else {
		tauri::async_runtime::spawn_blocking(move || {
			if let Some(asset) = app
				.asset_resolver()
				.get_for_scheme(path, request.uri().scheme_str() == Some("https"))
			{
				let mut response = Response::builder().header("Content-Type", asset.mime_type);
				if let Some(csp) = asset.csp_header {
					response = response.header("Content-Security-Policy", csp);
				}
				responder.respond(
					response
						.body(if head { vec![] } else { asset.bytes })
						.unwrap(),
				);
			} else {
				responder.respond(error_response(StatusCode::NOT_FOUND));
			}
		});
	}
}

async fn wait_response(
	cache: &MediaCache,
	hash: MediaHash,
	head: bool,
	interval: Duration,
) -> Result<Response<Vec<u8>>, String> {
	loop {
		match cache.response(&hash, head) {
			Ok(response) => return Ok(response),
			Err(error) if error.kind() == io::ErrorKind::NotFound => {}
			Err(error) => return Err(error.to_string()),
		}
		tokio::time::sleep(interval).await;
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	use std::sync::Arc;

	const SHA256: &str = "b6acae78c76442a73a94762eb91711a59c642ac3cfdaad636a061bdb7fad6975";
	const SHA1: &str = "daa728737f5b69b8f46dd7df156ee770e738759c";
	const DATA: &[u8] = b"media bytes";

	fn hash(algorithm: &str, hex: &str) -> MediaHash {
		MediaHash::from_hex(algorithm, hex).unwrap()
	}

	fn hash_url(algorithm: &str, hex: &str) -> String {
		hash(algorithm, hex).url()
	}

	struct Fixture {
		cache: Arc<MediaCache>,
		_directory: tempfile::TempDir,
	}
	impl Fixture {
		fn new() -> Self {
			let directory = tempfile::tempdir().unwrap();
			Self {
				cache: Arc::new(MediaCache::new(directory.path().to_path_buf()).unwrap()),
				_directory: directory,
			}
		}
		fn begin(&self, mime: String) -> io::Result<UploadSlot> {
			UploadSlot::new(
				HeaderValue::from_str(&mime)
					.map_err(|error| io::Error::new(io::ErrorKind::InvalidInput, error))?,
			)
		}

		fn publish(&self, mime: &str) {
			let mut upload = self.begin(mime.into()).unwrap();
			upload.write(&DATA[..3]).unwrap();
			upload.write(&DATA[3..]).unwrap();
			assert_eq!(
				upload.finish(&self.cache).unwrap(),
				hash_url("sha-256", SHA256)
			);
		}
	}

	#[test]
	fn finish_consumes_resource() {
		let fixture = Fixture::new();
		let mut resources = tauri::ResourceTable::default();
		let rid = resources.add(UploadResource {
			upload: Mutex::new(fixture.begin("image/png".into()).unwrap()),
		});
		resources
			.get::<UploadResource>(rid)
			.unwrap()
			.upload
			.lock()
			.unwrap()
			.write(DATA)
			.unwrap();
		let resource = Arc::into_inner(resources.take::<UploadResource>(rid).unwrap()).unwrap();
		let url = resource
			.upload
			.into_inner()
			.unwrap()
			.finish(&fixture.cache)
			.unwrap();
		assert_eq!(url, hash_url("sha-256", SHA256));
		assert!(resources.get::<UploadResource>(rid).is_err());
		assert!(resources.take::<UploadResource>(rid).is_err());
		assert!(!resources.has(rid));
		assert_eq!(
			fixture.cache.has(&hash("sha-1", SHA1)).unwrap(),
			Some(hash_url("sha-1", SHA1))
		);
	}

	#[test]
	fn empty_and_interleaved_uploads_have_independent_hashes() {
		let fixture = Fixture::new();
		let empty = fixture.begin("application/octet-stream".into()).unwrap();
		let mut first = fixture.begin("image/png".into()).unwrap();
		let mut second = fixture.begin("image/png".into()).unwrap();
		first.write(&DATA[..3]).unwrap();
		second.write(DATA).unwrap();
		first.write(&DATA[3..]).unwrap();
		assert_eq!(
			first.finish(&fixture.cache).unwrap(),
			second.finish(&fixture.cache).unwrap()
		);
		let empty_hex = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
		assert_eq!(
			empty.finish(&fixture.cache).unwrap(),
			hash_url("sha-256", empty_hex)
		);
		let response = fixture
			.cache
			.response(
				&hash("sha-1", "da39a3ee5e6b4b0d3255bfef95601890afd80709"),
				false,
			)
			.unwrap();
		assert!(response.body().is_empty());
		assert_eq!(
			fixture.cache.has(&hash("sha-1", SHA1)).unwrap(),
			Some(hash_url("sha-1", SHA1))
		);
	}

	#[test]
	fn validates_paths_and_publication() {
		let fixture = Fixture::new();
		for path in [
			"/etc/passwd",
			"/.well-known/ni/sha-256/../../etc/passwd",
			"/.well-known/ni/sha-1/../file",
			"/.well-known/ni/sha-1/AA",
			"/.well-known/ni/sha-512/AA",
			"/.well-known/ni/sha-256/%2e%2e",
			"/.well-known/ni/sha-1/",
		] {
			assert!(parse_path(path).is_none(), "{path}");
		}
		for (algorithm, hex, length) in [("sha-1", SHA1, 20), ("sha-256", SHA256, 32)] {
			let bytes: Vec<u8> = (0..length)
				.map(|i| u8::from_str_radix(&hex[i * 2..i * 2 + 2], 16).unwrap())
				.collect();
			assert_eq!(
				parse_path(&format!(
					"/.well-known/ni/{algorithm}/{}",
					URL_SAFE_NO_PAD.encode(bytes)
				)),
				Some(hash(algorithm, hex))
			);
		}
		assert!(fixture.begin("image/png\r\nX-Test: bad".into()).is_err());
	}

	#[test]
	fn pending_request_loads_after_publication() {
		let fixture = Fixture::new();
		tauri::async_runtime::block_on(async {
			let cache = fixture.cache.clone();
			let pending = tauri::async_runtime::spawn(async move {
				wait_response(
					&cache,
					hash("sha-1", SHA1),
					false,
					Duration::from_millis(10),
				)
				.await
			});
			tokio::time::sleep(Duration::from_millis(30)).await;
			assert!(!pending.inner().is_finished());
			fixture.publish("image/png");
			let response = tokio::time::timeout(Duration::from_secs(2), pending)
				.await
				.unwrap()
				.unwrap()
				.unwrap();
			assert_eq!(response.body(), DATA);
		});
	}
}
