use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use std::io;

#[cfg_attr(test, derive(Debug, PartialEq))]
pub(super) enum MediaHash {
	Sha1([u8; 20]),
	Sha256([u8; 32]),
}

impl MediaHash {
	pub(super) fn from_bytes(algorithm: &str, bytes: &[u8]) -> Option<Self> {
		match algorithm {
			"sha-1" => Some(Self::Sha1(bytes.try_into().ok()?)),
			"sha-256" => Some(Self::Sha256(bytes.try_into().ok()?)),
			_ => None,
		}
	}

	pub(super) fn from_hex(algorithm: &str, hex: &str) -> io::Result<Self> {
		let bytes =
			hex::decode(hex).map_err(|error| io::Error::new(io::ErrorKind::InvalidInput, error))?;
		Self::from_bytes(algorithm, &bytes)
			.ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "Invalid media hash"))
	}

	fn bytes(&self) -> &[u8] {
		match self {
			Self::Sha1(bytes) => bytes,
			Self::Sha256(bytes) => bytes,
		}
	}

	pub(super) fn hex(&self) -> String {
		hex::encode(self.bytes())
	}

	pub(super) fn url(&self) -> String {
		let algorithm = match self {
			Self::Sha1(_) => "sha-1",
			Self::Sha256(_) => "sha-256",
		};
		format!(
			"/.well-known/ni/{algorithm}/{}",
			URL_SAFE_NO_PAD.encode(self.bytes())
		)
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	#[test]
	fn validates_external_algorithms_and_hashes() {
		assert!(MediaHash::from_hex("sha-512", "00").is_err());
		for algorithm in ["sha-1", "sha-256"] {
			for hex in ["00".to_owned(), "../outside".to_owned(), "g".repeat(64)] {
				assert!(MediaHash::from_hex(algorithm, &hex).is_err());
			}
		}
	}
	#[test]
	fn hashes_round_trip_and_generate_urls() {
		for (algorithm, length, encoded) in [
			("sha-1", 20, "AAAAAAAAAAAAAAAAAAAAAAAAAAA"),
			("sha-256", 32, "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"),
		] {
			let hex = "00".repeat(length);
			let hash = MediaHash::from_hex(algorithm, &hex).unwrap();
			assert_eq!(
				hash,
				MediaHash::from_bytes(algorithm, &vec![0; length]).unwrap()
			);
			assert_eq!(hash.hex(), hex);
			assert_eq!(hash.url(), format!("/.well-known/ni/{algorithm}/{encoded}"));
			assert!(MediaHash::from_bytes(algorithm, &vec![0; length - 1]).is_none());
			assert!(MediaHash::from_bytes(algorithm, &vec![0; length + 1]).is_none());
		}
	}
}
