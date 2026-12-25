//! The document's compression, as `DocumentCompression` does it: brotli when the client accepts it (quality 5,
//! text mode, the body's length as the size hint), else gzip, else the bytes as they are. Brotli output is
//! byte-identical to the Node encoder's; gzip decodes to the same bytes but is not byte-identical (Node's zlib is a
//! different deflate implementation).

use brotli::enc::{backward_references::BrotliEncoderMode, BrotliEncoderParams};
use flate2::{write::GzEncoder, Compression};
use std::io::Write;

const BROTLI_QUALITY: i32 = 5;

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Encoding {
    Brotli,
    Gzip,
    Identity,
}

impl Encoding {
    /// `br` when the header names it as a word, else `gzip` likewise, else none (the regexes `\bbr\b`, `\bgzip\b`).
    pub fn negotiate(accept_encoding: &str) -> Encoding {
        let lower = accept_encoding.to_ascii_lowercase();
        if has_word(&lower, "br") {
            Encoding::Brotli
        } else if has_word(&lower, "gzip") {
            Encoding::Gzip
        } else {
            Encoding::Identity
        }
    }

    /// What to send the api as `Accept-Encoding` so its idea of the encoding is this one, whatever the visitor sent.
    pub fn canonical(self) -> &'static str {
        match self {
            Encoding::Brotli => "br",
            Encoding::Gzip => "gzip",
            Encoding::Identity => "identity",
        }
    }

    pub fn header_value(self) -> Option<&'static str> {
        match self {
            Encoding::Brotli => Some("br"),
            Encoding::Gzip => Some("gzip"),
            Encoding::Identity => None,
        }
    }
}

/// Whether `word` appears in `haystack` as a word (the regex `\bword\b`).
pub fn has_word(haystack: &str, word: &str) -> bool {
    let is_word = |c: char| c.is_ascii_alphanumeric() || c == '_';
    haystack.match_indices(word).any(|(i, _)| {
        let before = haystack[..i].chars().next_back().map(is_word).unwrap_or(false);
        let after = haystack[i + word.len()..].chars().next().map(is_word).unwrap_or(false);
        !before && !after
    })
}

pub fn encode(body: &[u8], encoding: Encoding) -> Vec<u8> {
    match encoding {
        Encoding::Brotli => {
            let mut out = Vec::new();
            let params = brotli_params(body.len());
            {
                let mut writer = brotli::CompressorWriter::with_params(&mut out, 4096, &params);
                writer.write_all(body).expect("writing to memory");
            }
            out
        }
        Encoding::Gzip => {
            let mut writer = GzEncoder::new(Vec::new(), Compression::default());
            writer.write_all(body).expect("writing to memory");
            writer.finish().expect("writing to memory")
        }
        Encoding::Identity => body.to_vec(),
    }
}

/// A body compressed in two parts, the first readable by the visitor before the second is there.
pub enum Parted {
    Brotli(Box<brotli::CompressorWriter<Vec<u8>>>),
    Gzip(GzEncoder<Vec<u8>>),
    Identity,
}

impl Parted {
    /// `size_hint`: about how long the whole body will be.
    pub fn new(encoding: Encoding, size_hint: usize) -> Parted {
        match encoding {
            Encoding::Brotli => Parted::Brotli(Box::new(brotli::CompressorWriter::with_params(Vec::new(), 4096, &brotli_params(size_hint)))),
            Encoding::Gzip => Parted::Gzip(GzEncoder::new(Vec::new(), Compression::default())),
            Encoding::Identity => Parted::Identity,
        }
    }

    /// The bytes that let the visitor read all of `first` now.
    pub fn first(&mut self, first: &[u8]) -> Vec<u8> {
        match self {
            Parted::Brotli(writer) => {
                writer.write_all(first).and_then(|()| writer.flush()).expect("writing to memory");
                std::mem::take(writer.get_mut())
            }
            Parted::Gzip(writer) => {
                writer.write_all(first).and_then(|()| writer.flush()).expect("writing to memory");
                std::mem::take(writer.get_mut())
            }
            Parted::Identity => first.to_vec(),
        }
    }

    /// The rest of the body, and its end.
    pub fn rest(self, rest: &[u8]) -> Vec<u8> {
        match self {
            Parted::Brotli(mut writer) => {
                writer.write_all(rest).expect("writing to memory");
                writer.into_inner()
            }
            Parted::Gzip(mut writer) => {
                writer.write_all(rest).expect("writing to memory");
                writer.finish().expect("writing to memory")
            }
            Parted::Identity => rest.to_vec(),
        }
    }
}

fn brotli_params(size_hint: usize) -> BrotliEncoderParams {
    BrotliEncoderParams { quality: BROTLI_QUALITY, mode: BrotliEncoderMode::BROTLI_MODE_TEXT, size_hint, ..Default::default() }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    #[test]
    fn negotiates_like_the_node_regexes() {
        assert_eq!(Encoding::negotiate("gzip, deflate, br"), Encoding::Brotli);
        assert_eq!(Encoding::negotiate("gzip;q=1.0, identity"), Encoding::Gzip);
        assert_eq!(Encoding::negotiate("identity"), Encoding::Identity);
        assert_eq!(Encoding::negotiate(""), Encoding::Identity);
        assert_eq!(Encoding::negotiate("BR"), Encoding::Brotli);
        assert_eq!(Encoding::negotiate("brx, xgzip"), Encoding::Identity);
    }

    #[test]
    fn the_first_part_is_read_before_the_second_is_there() {
        let (first, rest) = ("<!DOCTYPE html><link href=\"/a.css\"/>", "<html><body>".to_string() + &"a paragraph of text ".repeat(500) + "</body></html>");
        for encoding in [Encoding::Brotli, Encoding::Gzip, Encoding::Identity] {
            let read = |bytes: &[u8]| {
                let mut out = Vec::new();
                // A body cut off after its first part is an error at the end, with what could be read before it.
                let _ = match encoding {
                    Encoding::Brotli => brotli::Decompressor::new(bytes, 4096).read_to_end(&mut out),
                    Encoding::Gzip => flate2::read::GzDecoder::new(bytes).read_to_end(&mut out),
                    Encoding::Identity => { out = bytes.to_vec(); Ok(0) }
                };
                String::from_utf8(out).unwrap()
            };
            let mut parted = Parted::new(encoding, 10_000);
            let mut sent = parted.first(first.as_bytes());
            assert_eq!(read(&sent), first, "{encoding:?}");
            sent.extend(parted.rest(rest.as_bytes()));
            assert_eq!(read(&sent), format!("{first}{rest}"), "{encoding:?}");
        }
    }

    #[test]
    fn brotli_and_gzip_decode_back_to_the_body() {
        let body = "<!DOCTYPE html><html><body>".to_string() + &"a paragraph of text ".repeat(500) + "</body></html>";
        let br = encode(body.as_bytes(), Encoding::Brotli);
        let mut decoded = Vec::new();
        brotli::Decompressor::new(&br[..], 4096).read_to_end(&mut decoded).unwrap();
        assert_eq!(decoded, body.as_bytes());
        let gz = encode(body.as_bytes(), Encoding::Gzip);
        let mut plain = String::new();
        flate2::read::GzDecoder::new(&gz[..]).read_to_string(&mut plain).unwrap();
        assert_eq!(plain, body);
        assert_eq!(encode(body.as_bytes(), Encoding::Identity), body.as_bytes());
    }
}
