// src/css-cleaner/src/profile.rs
//
// Named cleaning profiles: the JSON schema, its validation, the revision of each
// profile and the choices it makes. A profile holds either the rules for parsed
// CSS (stylesheets and declaration lists) or a choice of fragment check. No I/O.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use std::collections::{btree_map::Entry as Slot, BTreeMap, BTreeSet};
use std::fmt;
use std::sync::Arc;

use lightningcss::properties::custom::CustomPropertyName;
use lightningcss::properties::PropertyId;
use serde::de::{value::MapAccessDeserializer, Error, MapAccess, Visitor};
use serde::{Deserialize, Deserializer, Serialize};
use sha2::{Digest, Sha256};

use crate::fragment::{Compat, FRAGMENT_ENGINE_REVISION};

/// Identifies what this build does with a given set of rules. Change it whenever
/// the filtering code, the pinned Lightning CSS version or the patch to it (`dw.N`)
/// changes. It is part of every such profile's revision; fragment profiles have
/// FRAGMENT_ENGINE_REVISION instead.
pub const ENGINE_REVISION: &str = "css-3+lightningcss-1.0.0-alpha.72+dw.3";

const SCHEMA: u32 = 1;

/// The name which selects every custom property.
const CUSTOM_PROPERTIES: &str = "--*";

/// The at-rules a profile can keep. Anything else is always removed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AtRule {
    Media,
    Supports,
    Container,
    Layer,
    Scope,
    StartingStyle,
    Nest,
    Keyframes,
    FontFace,
    Page,
    CounterStyle,
    FontPaletteValues,
    FontFeatureValues,
    Property,
    Namespace,
}

#[derive(Debug)]
pub struct ProfileError(String);

impl fmt::Display for ProfileError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for ProfileError {}

/// Every profile from one profiles file, all of them valid.
#[derive(Debug)]
pub struct ProfileSet {
    default_stylesheet: Arc<Profile>,
    default_declarations: Option<Arc<Profile>>,
    default_fragment: Option<Arc<FragmentProfile>>,
    profiles: BTreeMap<String, Arc<Profile>>,
    fragments: BTreeMap<String, Arc<FragmentProfile>>,
}

impl ProfileSet {
    pub fn parse(json: &[u8]) -> Result<Self, ProfileError> {
        let file: File = serde_json::from_slice(json).map_err(|e| ProfileError(e.to_string()))?;
        if file.schema != SCHEMA {
            return Err(ProfileError(format!(
                "schema is {}, and only {SCHEMA} is supported",
                file.schema
            )));
        }

        let mut profiles = BTreeMap::new();
        let mut fragments = BTreeMap::new();
        for (name, entry) in file.profiles {
            if !is_profile_name(&name) {
                return Err(ProfileError(format!(
                    "profile name {name:?} is not a lowercase slug ([a-z0-9][a-z0-9-]*)"
                )));
            }
            let in_profile = |why| ProfileError(format!("profile {name:?}: {why}"));
            match entry.kind().map_err(in_profile)? {
                Kind::Parsed(rules) => {
                    let profile = Profile::new(&name, rules).map_err(in_profile)?;
                    profiles.insert(name, Arc::new(profile));
                }
                Kind::Fragment(rules) => {
                    let profile = FragmentProfile::new(&name, rules).map_err(in_profile)?;
                    fragments.insert(name, Arc::new(profile));
                }
            }
        }

        let parsed = |key, name| default_profile(key, name, &profiles, &fragments);
        let default_stylesheet = parsed("stylesheet", file.defaults.stylesheet)?;
        let default_declarations = file
            .defaults
            .declarations
            .map(|name| parsed("declarations", name))
            .transpose()?;
        let default_fragment = file
            .defaults
            .fragment
            .map(|name| default_profile("fragment", name, &fragments, &profiles))
            .transpose()?;

        Ok(ProfileSet {
            default_stylesheet,
            default_declarations,
            default_fragment,
            profiles,
            fragments,
        })
    }

    pub fn default_stylesheet(&self) -> &Arc<Profile> {
        &self.default_stylesheet
    }

    pub fn default_declarations(&self) -> Option<&Arc<Profile>> {
        self.default_declarations.as_ref()
    }

    pub fn default_fragment(&self) -> Option<&Arc<FragmentProfile>> {
        self.default_fragment.as_ref()
    }

    /// A profile for stylesheets and declaration lists.
    pub fn get(&self, name: &str) -> Option<&Arc<Profile>> {
        self.profiles.get(name)
    }

    pub fn get_fragment(&self, name: &str) -> Option<&Arc<FragmentProfile>> {
        self.fragments.get(name)
    }

    /// Whether any profile, of either kind, has the name.
    pub fn contains(&self, name: &str) -> bool {
        self.profiles.contains_key(name) || self.fragments.contains_key(name)
    }

    pub fn iter(&self) -> impl Iterator<Item = &Arc<Profile>> {
        self.profiles.values()
    }

    pub fn fragments(&self) -> impl Iterator<Item = &Arc<FragmentProfile>> {
        self.fragments.values()
    }
}

/// The profile a default names, which must be of the kind its route uses.
fn default_profile<T, Other>(
    key: &str,
    name: String,
    wanted: &BTreeMap<String, Arc<T>>,
    other: &BTreeMap<String, Arc<Other>>,
) -> Result<Arc<T>, ProfileError> {
    wanted.get(&name).cloned().ok_or_else(|| {
        let why = if other.contains_key(&name) {
            "a profile of the wrong kind"
        } else {
            "no profile"
        };
        ProfileError(format!("defaults.{key} names {why}: {name:?}"))
    })
}

/// Lowercase ASCII slugs, which are also safe to send as an HTTP header value.
pub fn is_profile_name(name: &str) -> bool {
    let alphanumeric = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit();
    name.starts_with(alphanumeric) && name.chars().all(|c| alphanumeric(c) || c == '-')
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct File {
    schema: u32,
    defaults: Defaults,
    #[serde(deserialize_with = "read_profiles")]
    profiles: BTreeMap<String, Entry>,
}

fn read_profiles<'de, D: Deserializer<'de>>(input: D) -> Result<BTreeMap<String, Entry>, D::Error> {
    struct Profiles;

    impl<'de> Visitor<'de> for Profiles {
        type Value = BTreeMap<String, Entry>;

        fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
            f.write_str("an object with unique profile names")
        }

        fn visit_map<M: MapAccess<'de>>(self, mut input: M) -> Result<Self::Value, M::Error> {
            let mut profiles = BTreeMap::new();
            while let Some((name, entry)) = input.next_entry::<String, Entry>()? {
                match profiles.entry(name) {
                    Slot::Vacant(profile) => profile.insert(entry),
                    Slot::Occupied(profile) => {
                        return Err(M::Error::custom(format!(
                            "duplicate profile {:?}",
                            profile.key()
                        )));
                    }
                };
            }
            Ok(profiles)
        }
    }

    input.deserialize_map(Profiles)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Defaults {
    stylesheet: String,
    #[serde(default, deserialize_with = "read_present")]
    declarations: Option<String>,
    #[serde(default, deserialize_with = "read_present")]
    fragment: Option<String>,
}

/// An optional field may be left out, but not be `null`.
fn read_present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    input: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(input).map(Some)
}

/// One profile as written. Which fields it has says what kind it is.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Entry {
    #[serde(default, deserialize_with = "read_present")]
    at_rules: Option<BTreeSet<AtRule>>,
    #[serde(default, deserialize_with = "read_present")]
    urls: Option<Urls>,
    #[serde(default, deserialize_with = "read_present")]
    properties: Option<PropertyLists>,
    #[serde(default, deserialize_with = "read_fragment")]
    fragment: Option<FragmentRules>,
}

enum Kind {
    Parsed(Rules),
    Fragment(FragmentRules),
}

impl Entry {
    fn kind(self) -> Result<Kind, String> {
        if let Some(fragment) = self.fragment {
            if self.at_rules.is_some() || self.urls.is_some() || self.properties.is_some() {
                return Err("a fragment profile takes no at_rules, urls or properties".into());
            }
            return Ok(Kind::Fragment(fragment));
        }
        Ok(Kind::Parsed(Rules {
            at_rules: self.at_rules.ok_or("missing field `at_rules`")?,
            urls: self.urls.ok_or("missing field `urls`")?,
            properties: self.properties.unwrap_or_default(),
        }))
    }
}

/// The rules for parsed CSS. Serializing the normalized form of this is what the
/// revision hashes, so sets are ordered and an absent filter stays distinct from
/// an empty one.
#[derive(Debug, Serialize)]
struct Rules {
    at_rules: BTreeSet<AtRule>,
    urls: Urls,
    properties: PropertyLists,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct FragmentRules {
    compat: Compat,
}

// Serde's struct deserializer also accepts positional arrays. Require an
// object here, while keeping the struct's duplicate and unknown field checks.
fn read_fragment<'de, D: Deserializer<'de>>(input: D) -> Result<Option<FragmentRules>, D::Error> {
    struct FragmentObject;

    impl<'de> Visitor<'de> for FragmentObject {
        type Value = FragmentRules;

        fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
            f.write_str("a fragment settings object")
        }

        fn visit_map<M: MapAccess<'de>>(self, map: M) -> Result<Self::Value, M::Error> {
            FragmentRules::deserialize(MapAccessDeserializer::new(map))
        }
    }

    input.deserialize_map(FragmentObject).map(Some)
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Urls {
    schemes: BTreeSet<String>,
    allow_without_scheme: bool,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct PropertyLists {
    #[serde(default, deserialize_with = "read_present")]
    include: Option<BTreeSet<String>>,
    #[serde(default, deserialize_with = "read_present")]
    exclude: Option<BTreeSet<String>>,
}

#[derive(Debug)]
pub struct Profile {
    name: String,
    revision: String,
    rules: Rules,
    include: Option<Selection>,
    exclude: Option<Selection>,
}

impl Profile {
    fn new(name: &str, mut rules: Rules) -> Result<Self, String> {
        rules.urls.schemes = rules
            .urls
            .schemes
            .iter()
            .map(|scheme| {
                if is_scheme(scheme) {
                    Ok(scheme.to_ascii_lowercase())
                } else {
                    Err(format!("{scheme:?} is not a URL scheme"))
                }
            })
            .collect::<Result<_, _>>()?;

        let include = rules.properties.include.as_ref().map(Selection::new);
        let exclude = rules.properties.exclude.as_ref().map(Selection::new);

        Ok(Profile {
            name: name.to_string(),
            revision: revision_of(ENGINE_REVISION, name, &rules)?,
            include: include.transpose()?,
            exclude: exclude.transpose()?,
            rules,
        })
    }

    pub fn name(&self) -> &str {
        &self.name
    }

    /// Changes with the engine, the profile's name or its rules, and with
    /// nothing else in the file.
    pub fn revision(&self) -> &str {
        &self.revision
    }

    pub(crate) fn allows_at_rule(&self, at_rule: AtRule) -> bool {
        self.rules.at_rules.contains(&at_rule)
    }

    pub(crate) fn allows_scheme(&self, scheme: &str) -> bool {
        self.rules
            .urls
            .schemes
            .contains(&scheme.to_ascii_lowercase())
    }

    pub(crate) fn allows_urls_without_scheme(&self) -> bool {
        self.rules.urls.allow_without_scheme
    }

    /// Whether the property filters keep a declaration. An include list keeps a
    /// declaration only if it covers everything the property sets; an exclude
    /// list removes one which sets anything it names.
    pub(crate) fn allows_property(&self, id: &PropertyId<'_>) -> bool {
        if self.include.is_none() && self.exclude.is_none() {
            return true;
        }
        match id {
            PropertyId::Custom(CustomPropertyName::Custom(_)) => {
                self.include.as_ref().is_none_or(|list| list.custom)
                    && !self.exclude.as_ref().is_some_and(|list| list.custom)
            }
            // A name the parser does not know cannot be listed.
            PropertyId::Custom(CustomPropertyName::Unknown(_)) => self.include.is_none(),
            PropertyId::All => {
                // `all` resets every property but these two and custom ones.
                self.include
                    .as_ref()
                    .is_none_or(|list| list.longhands.contains("all"))
                    && !self.exclude.as_ref().is_some_and(|list| {
                        list.longhands
                            .iter()
                            .any(|name| name != "direction" && name != "unicode-bidi")
                    })
            }
            _ => {
                let mut sets = BTreeSet::new();
                add_longhands(id, &mut sets);
                self.include
                    .as_ref()
                    .is_none_or(|list| sets.is_subset(&list.longhands))
                    && self
                        .exclude
                        .as_ref()
                        .is_none_or(|list| sets.is_disjoint(&list.longhands))
            }
        }
    }
}

/// A profile for the fragment check.
#[derive(Debug)]
pub struct FragmentProfile {
    name: String,
    revision: String,
    compat: Compat,
}

impl FragmentProfile {
    fn new(name: &str, fragment: FragmentRules) -> Result<Self, String> {
        let compat = fragment.compat;
        // Hashed in the shape it is written in.
        let rules = BTreeMap::from([("fragment", fragment)]);
        Ok(FragmentProfile {
            name: name.to_string(),
            revision: revision_of(FRAGMENT_ENGINE_REVISION, name, &rules)?,
            compat,
        })
    }

    pub fn name(&self) -> &str {
        &self.name
    }

    /// Changes with the fragment engine, the profile's name or its rules, and
    /// with nothing else in the file.
    pub fn revision(&self) -> &str {
        &self.revision
    }

    pub fn compat(&self) -> Compat {
        self.compat
    }
}

/// The engine, the profile's name and a hash of its normalized rules.
fn revision_of(engine: &str, name: &str, rules: &impl Serialize) -> Result<String, String> {
    let normalized = serde_json::to_vec(rules).map_err(|e| e.to_string())?;
    let hash: String = Sha256::digest(normalized)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    Ok(format!("{engine}+{name}+{hash}"))
}

/// A configured property list, with shorthands expanded.
#[derive(Debug)]
struct Selection {
    custom: bool,
    longhands: BTreeSet<String>,
}

impl Selection {
    fn new(names: &BTreeSet<String>) -> Result<Self, String> {
        let mut selection = Selection {
            custom: false,
            longhands: BTreeSet::new(),
        };
        for name in names {
            if name == CUSTOM_PROPERTIES {
                selection.custom = true;
            } else if !add_known_property(name, &mut selection.longhands) {
                return Err(format!(
                    "unknown property {name:?} (use unprefixed names, or \
                     {CUSTOM_PROPERTIES} for custom properties)"
                ));
            }
        }
        Ok(selection)
    }
}

/// Adds the longhands of an unprefixed property name the parser knows. Some
/// names exist only with a vendor prefix, so each prefix is tried.
fn add_known_property(name: &str, longhands: &mut BTreeSet<String>) -> bool {
    for prefix in ["", "-webkit-", "-moz-", "-ms-", "-o-"] {
        let prefixed = format!("{prefix}{name}");
        let id = PropertyId::from(prefixed.as_str());
        if !matches!(id, PropertyId::Custom(_)) && id.name() == name {
            add_longhands(&id, longhands);
            return true;
        }
    }
    false
}

/// Adds the unprefixed names a property sets: its longhands if it is a
/// shorthand, and otherwise itself.
fn add_longhands(id: &PropertyId<'_>, names: &mut BTreeSet<String>) {
    match id.longhands() {
        Some(longhands) if !longhands.is_empty() => {
            for longhand in &longhands {
                add_longhands(longhand, names);
            }
        }
        _ => {
            names.insert(id.name().to_string());
        }
    }
}

pub(crate) fn is_scheme(scheme: &str) -> bool {
    scheme.starts_with(|c: char| c.is_ascii_alphabetic())
        && scheme
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'))
}
