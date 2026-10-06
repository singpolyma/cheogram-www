-- Disposable loopback-only browser test server. Never use for deployment.
modules_enabled = {
    "roster"; "saslauth"; "disco"; "private"; "vcard4"; "vcard_legacy";
    "pep"; "carbons"; "smacks"; "offline"; "mam"; "websocket"; "admin_shell";
    "sasl2"; "sasl2_bind2"; "sasl2_fast"; "sasl2_sm";
}
installer_plugin_path = "/opt/prosody-modules"
modules_disabled = { "s2s" }
c2s_ports = {}
s2s_ports = {}
https_ports = {}
http_interfaces = { "0.0.0.0" }
http_ports = { 5280 }
http_default_host = "e2e.test"
c2s_require_encryption = false
-- Test-only loopback WebSockets must be treated as secure for FAST.
consider_websocket_secure = true
allow_unencrypted_plain_auth = true
authentication = "internal_hashed"
allow_registration = false
storage = "internal"
default_archive_policy = true
pidfile = "/var/lib/prosody/prosody.pid"
log = { { levels = { min = "info" }; to = "console" } }

VirtualHost "e2e.test"

Component "channels.e2e.test" "muc"
	-- Fixture rooms are immediately usable without a configuration form.
	muc_room_locking = false
