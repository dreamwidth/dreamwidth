// src/css-cleaner/src/store.rs
//
// Loads the profiles file and keeps the profiles being served up to date with it.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use std::path::PathBuf;
use std::sync::{Arc, PoisonError, RwLock};
use std::time::Duration;

use dw_css_cleaner::ProfileSet;

const POLL_INTERVAL: Duration = Duration::from_secs(1);

/// The profiles being served: one immutable set, replaced whole.
pub struct Store(RwLock<Arc<ProfileSet>>);

impl Store {
    pub fn snapshot(&self) -> Arc<ProfileSet> {
        self.0
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    fn replace(&self, profiles: ProfileSet) {
        *self.0.write().unwrap_or_else(PoisonError::into_inner) = Arc::new(profiles);
    }
}

/// Rereads the file and compares its contents, so that a replacement is seen
/// however it was made and whatever its timestamps say.
pub struct Watcher {
    path: PathBuf,
    store: Arc<Store>,
    /// What the last read found: the contents, or why there were none.
    seen: Result<Vec<u8>, String>,
}

/// Loads the file for the first time. There is nothing to fall back on, so a
/// missing or invalid file is an error.
pub fn open(path: PathBuf) -> Result<(Arc<Store>, Watcher), String> {
    let contents =
        std::fs::read(&path).map_err(|e| format!("cannot read {}: {e}", path.display()))?;
    let profiles = ProfileSet::parse(&contents)
        .map_err(|e| format!("invalid profiles in {}: {e}", path.display()))?;
    let store = Arc::new(Store(RwLock::new(Arc::new(profiles))));
    let watcher = Watcher {
        path,
        store: store.clone(),
        seen: Ok(contents),
    };
    Ok((store, watcher))
}

/// Names each profile with its revision, for the log.
pub fn describe(profiles: &ProfileSet) -> String {
    let parsed = profiles
        .iter()
        .map(|profile| (profile.name(), profile.revision()));
    let fragments = profiles
        .fragments()
        .map(|profile| (profile.name(), profile.revision()));
    let list: Vec<String> = parsed
        .chain(fragments)
        .map(|(name, revision)| format!("{name} ({revision})"))
        .collect();
    format!(
        "default stylesheet {}, declarations {}, fragment {}; {}",
        profiles.default_stylesheet().name(),
        profiles
            .default_declarations()
            .map_or("(none)", |profile| profile.name()),
        profiles
            .default_fragment()
            .map_or("(none)", |profile| profile.name()),
        list.join(", ")
    )
}

impl Watcher {
    /// Reads the file once. If what is there has changed since the last read,
    /// acts on it and returns a line to log.
    pub fn poll(&mut self) -> Option<String> {
        let found = std::fs::read(&self.path).map_err(|e| e.to_string());
        if found == self.seen {
            return None;
        }

        let path = self.path.display();
        let message = match &found {
            Err(error) => format!("cannot read {path}, keeping the last good profiles: {error}"),
            Ok(contents) => match ProfileSet::parse(contents) {
                Err(error) => {
                    format!("invalid profiles in {path}, keeping the last good ones: {error}")
                }
                Ok(profiles) => {
                    let message = format!("loaded {path}: {}", describe(&profiles));
                    self.store.replace(profiles);
                    message
                }
            },
        };
        self.seen = found;
        Some(message)
    }

    /// Polls on a thread of its own, one read at a time, so that a slow file
    /// system never delays a request.
    pub fn spawn(mut self) -> std::io::Result<()> {
        std::thread::Builder::new()
            .name("profiles".to_string())
            .spawn(move || loop {
                std::thread::sleep(POLL_INTERVAL);
                if let Some(message) = self.poll() {
                    eprintln!("{message}");
                }
            })?;
        Ok(())
    }
}
