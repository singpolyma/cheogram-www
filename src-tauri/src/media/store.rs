use super::hash::MediaHash;
use std::{fs, io, path::PathBuf};
use tauri::http::{Response, header::HeaderValue};

pub struct MediaCache {
	root: PathBuf,
	tmp_dir: PathBuf,
}

struct ResolvedMedia {
	root: PathBuf,
	sha256: MediaHash,
}

impl ResolvedMedia {
	fn hex(&self) -> String {
		self.sha256.hex()
	}

	fn media_path(&self) -> PathBuf {
		self.root.join("files").join(format!("f{}", self.hex()))
	}

	fn mime_path(&self) -> PathBuf {
		self.root.join("mime").join(format!("{}.mime", self.hex()))
	}

	fn alias_path(&self, hash: &MediaHash) -> PathBuf {
		self.root.join("aliases").join(hash.hex())
	}

	fn read(&self) -> io::Result<Vec<u8>> {
		fs::read(self.media_path())
	}

	fn mime(&self) -> io::Result<String> {
		fs::read_to_string(self.mime_path())
	}

	fn write_mime(&self, mime: &HeaderValue) -> io::Result<()> {
		fs::write(self.mime_path(), mime.as_bytes())
	}

	fn write_alias(&self, hash: &MediaHash) -> io::Result<()> {
		fs::write(self.alias_path(hash), self.hex())
	}

	fn exists(&self) -> io::Result<bool> {
		Ok(self.media_path().try_exists()? && self.mime_path().try_exists()?)
	}

	fn remove(&self) -> io::Result<()> {
		self.remove_file(self.media_path())?;
		self.remove_file(self.mime_path())
	}

	fn remove_file(&self, path: PathBuf) -> io::Result<()> {
		match fs::remove_file(path) {
			Ok(()) => Ok(()),
			Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
			Err(error) => Err(error),
		}
	}
}

impl MediaCache {
	pub(super) fn prepare_open(&self, hash: &MediaHash, name: Option<&str>) -> io::Result<PathBuf> {
		let media = self.resolve(hash)?;
		let mime = media.mime()?;
		let mime = mime.split(';').next().unwrap().trim();
		let source = media.media_path();
		let name = name
			.map(sanitize_filename::sanitize)
			.filter(|name| !name.is_empty());
		let name = if let Some(name) = name {
			name
		} else {
			let mime_extension = mime2ext::mime2ext(mime);
			match mime_extension {
				Some("bin") | None => infer::get_from_path(&source)?
					.map(|kind| kind.extension())
					.or(mime_extension),
				known => known,
			}
			.map_or_else(
				|| "attachment".to_owned(),
				|ext| format!("attachment.{ext}"),
			)
		};
		let directory = self.tmp_dir.join(media.hex());
		fs::create_dir_all(&directory)?;
		let destination = directory.join(name);
		fs::copy(source, &destination)?;
		Ok(destination)
	}

	pub fn new(root: PathBuf) -> io::Result<Self> {
		for directory in ["files", "mime", "aliases"] {
			fs::create_dir_all(root.join(directory))?;
		}
		Ok(Self {
			root,
			tmp_dir: std::env::temp_dir().join("cheogram"),
		})
	}

	fn resolve(&self, hash: &MediaHash) -> io::Result<ResolvedMedia> {
		let sha256 = match hash {
			MediaHash::Sha256(bytes) => MediaHash::Sha256(*bytes),
			MediaHash::Sha1(_) => {
				let alias = fs::read_to_string(self.root.join("aliases").join(hash.hex()))?;
				MediaHash::from_hex("sha-256", &alias)
					.map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?
			}
		};
		Ok(ResolvedMedia {
			root: self.root.clone(),
			sha256,
		})
	}

	pub(super) fn publish(
		&self,
		temporary: tempfile::TempPath,
		mime: &HeaderValue,
		sha256: MediaHash,
		sha1: &MediaHash,
	) -> io::Result<()> {
		let media = ResolvedMedia {
			root: self.root.clone(),
			sha256,
		};
		fs::copy(&temporary, media.media_path())?;
		media.write_mime(mime)?;
		media.write_alias(sha1)?;
		Ok(())
	}

	pub(super) fn has(&self, hash: &MediaHash) -> io::Result<Option<String>> {
		match self.resolve(hash) {
			Ok(media) => media.exists().map(|found| found.then(|| hash.url())),
			Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
			Err(error) => Err(error),
		}
	}

	pub(super) fn remove(&self, hash: &MediaHash) -> io::Result<()> {
		match self.resolve(hash) {
			Ok(media) => media.remove(),
			Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
			Err(error) => Err(error),
		}
	}

	pub(super) fn response(&self, hash: &MediaHash, head: bool) -> io::Result<Response<Vec<u8>>> {
		let media = self.resolve(hash)?;
		let mime = media.mime()?;
		let bytes = media.read()?;
		Response::builder()
			.header("Content-Type", mime)
			.header("Content-Length", bytes.len())
			.body(if head { vec![] } else { bytes })
			.map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))
	}
}

#[cfg(test)]
mod tests {
	use std::fs;

	use super::*;
	use crate::media::upload_slot::UploadSlot;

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
		cache: MediaCache,
		_directory: tempfile::TempDir,
	}
	impl Fixture {
		fn new() -> Self {
			let directory = tempfile::tempdir().unwrap();
			let mut cache = MediaCache::new(directory.path().join("cache")).unwrap();
			assert_eq!(cache.tmp_dir, std::env::temp_dir().join("cheogram"));
			cache.tmp_dir = directory.path().join("open");
			Self {
				cache,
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
	fn invalid_mime_sidecars_return_io_errors() {
		let fixture = Fixture::new();
		fixture.publish("image/png");
		let media = fixture.cache.resolve(&hash("sha-256", SHA256)).unwrap();
		for bytes in [b"image/png\r\nX-Test: bad".as_slice(), &[0xff]] {
			fs::write(media.mime_path(), bytes).unwrap();
			let error = fixture
				.cache
				.response(&hash("sha-1", SHA1), false)
				.unwrap_err();
			assert_eq!(error.kind(), io::ErrorKind::InvalidData);
		}
	}

	#[test]
	fn opening_copies_aliases_with_mime_extensions() {
		let fixture = Fixture::new();
		fixture.publish("image/png");
		let path = fixture
			.cache
			.prepare_open(&hash("sha-1", SHA1), None)
			.unwrap();
		assert_eq!(path.extension().unwrap(), "png");
		assert!(path.starts_with(fixture.cache.tmp_dir.clone()));
		assert_eq!(fs::read(&path).unwrap(), DATA);
		fs::write(&path, b"edited").unwrap();
		assert_eq!(
			fs::read(fixture.cache.root.join("files").join(format!("f{SHA256}"))).unwrap(),
			DATA
		);
	}

	#[test]
	fn reopening_reuses_the_path_and_restores_cached_contents() {
		let fixture = Fixture::new();
		fixture.publish("image/png");
		let first = fixture
			.cache
			.prepare_open(&hash("sha-1", SHA1), Some("photo.png"))
			.unwrap();
		fs::write(&first, b"edited").unwrap();
		let second = fixture
			.cache
			.prepare_open(&hash("sha-256", SHA256), Some("photo.png"))
			.unwrap();
		assert_eq!(first, second);
		assert_eq!(fs::read(second).unwrap(), DATA);
	}

	#[test]
	fn opening_uses_the_original_filename_or_falls_back_to_mime() {
		let fixture = Fixture::new();
		fixture.publish("image/png");
		let hash = hash("sha-256", SHA256);
		for name in ["photo.jpg", "résumé + notes & stuff #1.pdf", "notes"] {
			let path = fixture.cache.prepare_open(&hash, Some(name)).unwrap();
			assert_eq!(path.file_name().unwrap(), name);
			assert_eq!(
				path.parent().unwrap().parent().unwrap(),
				fixture.cache.tmp_dir.clone()
			);
			assert_eq!(fs::read(&path).unwrap(), DATA);
		}
		for (name, expected) in [
			("", "attachment.png"),
			(".", "attachment.png"),
			("..", "attachment.png"),
			("/", "attachment.png"),
			("../outside.png", "..outside.png"),
			("/outside.png", "outside.png"),
			("..\\outside.png", "..outside.png"),
			("bad\0.png", "bad.png"),
			("C:photo.png", "Cphoto.png"),
		] {
			let path = fixture.cache.prepare_open(&hash, Some(name)).unwrap();
			assert_eq!(path.file_name().unwrap(), expected);
			assert_eq!(
				path.parent().unwrap().parent().unwrap(),
				fixture.cache.tmp_dir.clone()
			);
			assert_eq!(fs::read(&path).unwrap(), DATA);
		}
	}

	#[test]
	fn opening_generic_binary_detects_content_or_uses_bin() {
		let fixture = Fixture::new();
		fixture.publish("application/octet-stream");
		let path = fixture
			.cache
			.prepare_open(&hash("sha-256", SHA256), None)
			.unwrap();
		assert_eq!(path.extension().unwrap(), "bin");

		let mut upload = fixture.begin("application/octet-stream".into()).unwrap();
		upload.write(b"%PDF-1.7\n").unwrap();
		let url = upload.finish(&fixture.cache).unwrap();
		let hash = crate::media::parse_path(&url).unwrap();
		let path = fixture.cache.prepare_open(&hash, None).unwrap();
		assert_eq!(path.extension().unwrap(), "pdf");
	}

	#[test]
	fn opening_prefers_mime_and_detects_content_for_unknown_mime() {
		let fixture = Fixture::new();
		for (mime, extension) in [("image/png", "png"), ("application/x-unknown", "pdf")] {
			let mut upload = fixture.begin(mime.into()).unwrap();
			upload.write(b"%PDF-1.7\n").unwrap();
			let url = upload.finish(&fixture.cache).unwrap();
			let hash = crate::media::parse_path(&url).unwrap();
			let path = fixture.cache.prepare_open(&hash, None).unwrap();
			assert_eq!(path.extension().unwrap(), extension);
		}
	}

	#[test]
	fn opening_jpeg_uses_jpg_instead_of_jfif() {
		let fixture = Fixture::new();
		fixture.publish("image/jpeg; charset=binary");
		let path = fixture
			.cache
			.prepare_open(&hash("sha-256", SHA256), None)
			.unwrap();
		assert_eq!(path.file_name().unwrap(), "attachment.jpg");
		assert_eq!(fs::read(path).unwrap(), DATA);
	}

	#[test]
	fn serves_aliases_and_mime_after_restart() {
		let fixture = Fixture::new();
		fixture.publish("image/svg+xml");
		let reopened = MediaCache::new(fixture.cache.root.clone()).unwrap();
		for (algorithm, hex) in [("sha-1", SHA1), ("sha-256", SHA256)] {
			assert_eq!(
				reopened.has(&hash(algorithm, hex)).unwrap(),
				Some(hash_url(algorithm, hex))
			);
			let response = reopened.response(&hash(algorithm, hex), false).unwrap();
			assert_eq!(response.body(), DATA);
			assert_eq!(response.headers()["content-type"], "image/svg+xml");
			assert_eq!(response.headers()["content-length"], DATA.len().to_string());
		}
		let head = reopened.response(&hash("sha-1", SHA1), true).unwrap();
		assert!(head.body().is_empty());
		assert_eq!(head.headers()["content-length"], DATA.len().to_string());
	}

	#[test]
	fn duplicates_and_deletion_work_for_both_algorithms() {
		for algorithm in ["sha-1", "sha-256"] {
			let fixture = Fixture::new();
			fixture.publish("image/png");
			fixture.publish("application/octet-stream");
			let response = fixture.cache.response(&hash("sha-1", SHA1), false).unwrap();
			assert_eq!(response.body(), DATA);
			assert_eq!(
				response.headers()["content-type"],
				"application/octet-stream"
			);
			let hex = if algorithm == "sha-1" { SHA1 } else { SHA256 };
			fixture.cache.remove(&hash(algorithm, hex)).unwrap();
			fixture.cache.remove(&hash(algorithm, hex)).unwrap();
			assert_eq!(fixture.cache.has(&hash("sha-1", SHA1)).unwrap(), None);
			assert_eq!(fixture.cache.has(&hash("sha-256", SHA256)).unwrap(), None);
			assert!(
				!fixture
					.cache
					.root
					.join("mime")
					.join(format!("{SHA256}.mime"))
					.exists()
			);
		}
	}

	#[test]
	fn missing_or_evicted_files_and_old_files_without_mime_are_misses() {
		let fixture = Fixture::new();
		assert!(
			fixture
				.cache
				.response(&hash("sha-1", SHA1), false)
				.is_err_and(|error| error.kind() == io::ErrorKind::NotFound)
		);
		let path = fixture.cache.root.join("files").join(format!("f{SHA256}"));
		fs::write(&path, DATA).unwrap();
		// Old JSON sidecars are ignored; the next download writes a MIME sidecar.
		fs::create_dir(fixture.cache.root.join("metadata")).unwrap();
		fs::write(
			fixture
				.cache
				.root
				.join("metadata")
				.join(format!("{SHA256}.json")),
			br#"{"contentType":"image/png"}"#,
		)
		.unwrap();
		assert_eq!(fixture.cache.has(&hash("sha-256", SHA256)).unwrap(), None);
		fixture.publish("image/png");
		fs::remove_file(path).unwrap();
		assert_eq!(fixture.cache.has(&hash("sha-1", SHA1)).unwrap(), None);
		assert!(
			fixture
				.cache
				.response(&hash("sha-256", SHA256), false)
				.is_err_and(|error| error.kind() == io::ErrorKind::NotFound)
		);
	}

	#[test]
	fn validates_disk_aliases() {
		let fixture = Fixture::new();
		fs::write(
			fixture.cache.root.join("aliases").join(SHA1),
			"../../outside",
		)
		.unwrap();
		assert!(fixture.cache.has(&hash("sha-1", SHA1)).is_err());
	}
}
