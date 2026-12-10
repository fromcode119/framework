//! The translator writes the prelude's place relative to the program; a guest runs its own copy of the program
//! elsewhere, so the link is made absolute. Replaced in the text, not through a parse: a program holds numbers a double
//! cannot keep exactly. A program is megabytes and this server stays small, so the file is streamed: reading it whole
//! leaves the allocator holding that memory for good.

use std::fs::{self, File};
use std::io::{self, BufReader, Read, Seek, SeekFrom, Write};
use std::path::Path;

const KEY: &[u8] = br#""link":""#;
const CHUNK: usize = 32 * 1024;

/// The first `link` of the program at `program` set to `wanted` (a JSON string, quotes included). A program with no
/// link, or with this one already, is left as it is. The new file takes the old one's place whole.
pub fn set(program: &Path, wanted: &str) -> Result<(), String> {
    let failed = |e: io::Error| format!("{}: {e}", program.display());
    let mut file = File::open(program).map_err(failed)?;
    let Some((start, end)) = find(&mut file).map_err(failed)? else { return Ok(()) };
    let replacement = format!("\"link\":{wanted}");
    if end - start == replacement.len() as u64 {
        let mut found = vec![0; replacement.len()];
        file.seek(SeekFrom::Start(start)).and_then(|_| file.read_exact(&mut found)).map_err(failed)?;
        if found == replacement.as_bytes() {
            return Ok(());
        }
    }
    // Named so that it is not one of the program's own files, which a guest is given by their prefix.
    let partial = program.with_file_name(".program-link");
    let written = (|| {
        let mut out = File::create(&partial)?;
        out.set_permissions(file.metadata()?.permissions())?;
        file.seek(SeekFrom::Start(0))?;
        io::copy(&mut (&mut file).take(start), &mut out)?;
        out.write_all(replacement.as_bytes())?;
        file.seek(SeekFrom::Start(end))?;
        io::copy(&mut file, &mut out)?;
        fs::rename(&partial, program)
    })();
    if written.is_err() {
        let _ = fs::remove_file(&partial);
    }
    written.map_err(failed)
}

/// Where the first `"link":"…"` starts and where it ends (past its closing quote).
fn find(file: &mut File) -> io::Result<Option<(u64, u64)>> {
    let mut reader = BufReader::with_capacity(CHUNK, file);
    let mut matched = 0;
    let mut at = 0u64;
    let mut bytes = (&mut reader).bytes();
    // The key repeats no prefix of itself past its first quote, so a mismatch starts over at that quote or at nothing.
    while matched < KEY.len() {
        let Some(byte) = bytes.next().transpose()? else { return Ok(None) };
        at += 1;
        matched = if byte == KEY[matched] { matched + 1 } else { usize::from(byte == KEY[0]) };
    }
    let start = at - KEY.len() as u64;
    let mut escaped = false;
    while let Some(byte) = bytes.next().transpose()? {
        at += 1;
        match byte {
            _ if escaped => escaped = false,
            b'\\' => escaped = true,
            b'"' => return Ok(Some((start, at))),
            _ => {}
        }
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rewritten(text: &str, wanted: &str) -> String {
        let dir = tempfile::tempdir().unwrap();
        let program = dir.path().join("program.json");
        fs::write(&program, text).unwrap();
        set(&program, wanted).unwrap();
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1, "nothing left beside it");
        fs::read_to_string(&program).unwrap()
    }

    #[test]
    fn only_the_first_link_is_replaced_and_every_other_byte_is_kept() {
        let long = "x".repeat(3 * CHUNK);
        let text = format!(r#"{{"n":9007199254740993,"a":"{long}","link":"../\"p\\\".json","b":{{"link":"keep"}},"z":"é"}}"#);
        let expected = format!(r#"{{"n":9007199254740993,"a":"{long}","link":"/app/prelude.json","b":{{"link":"keep"}},"z":"é"}}"#);
        assert_eq!(rewritten(&text, r#""/app/prelude.json""#), expected);
    }

    #[test]
    fn a_key_that_starts_inside_a_near_miss_is_found() {
        assert_eq!(rewritten(r#"{"lin""link":"a"}"#, r#""b""#), r#"{"lin""link":"b"}"#);
        assert_eq!(rewritten(r#"{""link":"a"}"#, r#""b""#), r#"{""link":"b"}"#);
    }

    #[test]
    fn a_program_with_no_link_or_the_wanted_one_is_left_alone() {
        for text in [r#"{"a":1}"#, r#"{"link":"b"}"#, r#"{"link":"never closed"#, ""] {
            assert_eq!(rewritten(text, r#""b""#), text);
        }
    }
}
