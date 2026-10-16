use super::{hash::MediaHash, store::MediaCache};
use sha1::Sha1;
use sha2::{Digest, Sha256};
use std::io::{self, Write};
use tauri::http::header::HeaderValue;
use tempfile::NamedTempFile;

pub(super) struct UploadSlot {
	temporary: NamedTempFile,
	mime: HeaderValue,
	sha256: Sha256,
	sha1: Sha1,
}

impl UploadSlot {
	pub(super) fn new(mime: HeaderValue) -> io::Result<Self> {
		let temporary = NamedTempFile::new()?;
		Ok(Self {
			temporary,
			mime,
			sha256: Sha256::new(),
			sha1: Sha1::new(),
		})
	}

	pub(super) fn write(&mut self, data: &[u8]) -> io::Result<()> {
		self.temporary.write_all(data)?;
		self.sha256.update(data);
		self.sha1.update(data);
		Ok(())
	}

	pub(super) fn finish(self, cache: &MediaCache) -> io::Result<String> {
		let sha256 = MediaHash::Sha256(self.sha256.finalize().into());
		let sha1 = MediaHash::Sha1(self.sha1.finalize().into());
		let url = sha256.url();
		cache.publish(self.temporary.into_temp_path(), &self.mime, sha256, &sha1)?;
		Ok(url)
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	use std::fs;

	const SHA256: &str = "b6acae78c76442a73a94762eb91711a59c642ac3cfdaad636a061bdb7fad6975";
	const SHA1: &str = "daa728737f5b69b8f46dd7df156ee770e738759c";
	const DATA: &[u8] = b"media bytes";

	fn hash(algorithm: &str, hex: &str) -> MediaHash {
		MediaHash::from_hex(algorithm, hex).unwrap()
	}

	fn hash_url(algorithm: &str, hex: &str) -> String {
		hash(algorithm, hex).url()
	}

	#[test]
	fn upload_stores_plain_text_mime_and_returns_a_url() {
		let directory = tempfile::tempdir().unwrap();
		let cache = MediaCache::new(directory.path().to_path_buf()).unwrap();
		let mime = "text/plain; charset=utf-8";
		let mut upload = UploadSlot::new(HeaderValue::from_static(mime)).unwrap();
		upload.write(&DATA[..3]).unwrap();
		upload.write(&DATA[3..]).unwrap();
		let temporary = upload.temporary.path().to_path_buf();
		let url = upload.finish(&cache).unwrap();
		assert!(!temporary.exists());
		assert_eq!(url, hash_url("sha-256", SHA256));
		let response = cache.response(&hash("sha-256", SHA256), false).unwrap();
		assert_eq!(response.headers()["content-type"], mime);
		assert_eq!(response.body(), DATA);
		assert_eq!(
			fs::read_to_string(directory.path().join("aliases").join(SHA1)).unwrap(),
			SHA256
		);
	}

	#[test]
	fn write_failure_cleans_up_temporary_file_on_drop() {
		let mut upload = UploadSlot::new(HeaderValue::from_static("image/png")).unwrap();
		let temporary = upload.temporary.path().to_path_buf();
		// Replace the writable handle with a read-only one to force a disk write error.
		let read_only = fs::File::open(upload.temporary.path()).unwrap();
		*upload.temporary.as_file_mut() = read_only;
		assert!(upload.write(DATA).is_err());
		drop(upload);
		assert!(!temporary.exists());
	}
	#[test]
	fn publication_failures_clean_up_temporary_files() {
		for stage in ["files", "mime", "aliases"] {
			let directory = tempfile::tempdir().unwrap();
			let cache = MediaCache::new(directory.path().to_path_buf()).unwrap();
			let mut upload = UploadSlot::new(HeaderValue::from_static("image/png")).unwrap();
			upload.write(DATA).unwrap();
			let temporary = upload.temporary.path().to_path_buf();
			match stage {
				// A missing parent prevents content persistence; directories at
				// the sidecar destinations prevent writing them.
				"files" => fs::remove_dir(directory.path().join("files")).unwrap(),
				"mime" => {
					fs::create_dir(directory.path().join("mime").join(format!("{SHA256}.mime")))
						.unwrap()
				}
				_ => fs::create_dir(directory.path().join("aliases").join(SHA1)).unwrap(),
			}
			assert!(upload.finish(&cache).is_err(), "{stage}");
			assert!(!temporary.exists(), "{stage}");
		}
	}

	#[test]
	fn close_and_resource_drop_remove_partial_uploads() {
		for close in [true, false] {
			let mut upload = UploadSlot::new(HeaderValue::from_static("image/png")).unwrap();
			upload.write(DATA).unwrap();
			let temporary = upload.temporary.path().to_path_buf();
			let mut resources = tauri::ResourceTable::default();
			let rid = resources.add(crate::media::UploadResource {
				upload: std::sync::Mutex::new(upload),
			});
			if close {
				resources.close(rid).unwrap();
				assert!(!resources.has(rid));
			}
			drop(resources);
			assert!(!temporary.exists());
		}
	}
}
