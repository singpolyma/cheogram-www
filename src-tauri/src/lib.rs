mod media;
mod xmpp;

use tauri::Manager;
use xmpp::{XmppState, xmpp_disconnect, xmpp_open, xmpp_write};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
	xmpp_proxy::install_default_rustls_provider().expect("invalid crypto provider");
	tauri::Builder::default()
		.plugin(tauri_plugin_opener::init())
		.plugin(tauri_plugin_notification::init())
		.plugin(tauri_plugin_sql::Builder::default().build())
		.manage(XmppState::default())
		.invoke_handler(tauri::generate_handler![
			media::begin_media,
			media::write_media,
			media::finish_media,
			media::has_media,
			media::remove_media,
			xmpp_open,
			xmpp_write,
			xmpp_disconnect,
		])
		.register_asynchronous_uri_scheme_protocol("tauri", media::protocol)
		.setup(|app| {
			std::fs::create_dir_all(app.path().app_data_dir()?)?;
			app.manage(media::MediaCache::new(
				app.path().app_cache_dir()?.join("media"),
			)?);
			if cfg!(debug_assertions) {
				app.handle().plugin(
					tauri_plugin_log::Builder::default()
						.level(log::LevelFilter::Info)
						.build(),
				)?;
			}
			// Build the configured window here so native navigation hooks are installed
			// before its first page loads.
			let navigation_app = app.handle().clone();
			let window =
				tauri::WebviewWindowBuilder::from_config(app, &app.config().app.windows[0])?
					.on_navigation(move |url| !media::open_navigation(&navigation_app, url));
			window.build()?;
			Ok(())
		})
		.run(tauri::generate_context!())
		.expect("error while building tauri application");
}
