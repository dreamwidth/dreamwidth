// src/fetch/src/lib.rs
//
// HTTP GET of third-party URLs for Dreamwidth's Rust services.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

//! Fetches a URL which somebody else chose.
//!
//! A [`Fetcher`] makes a GET over HTTP/1.1 to an `http` or `https` URL and
//! returns the body of a successful response, within the [`Limits`] its caller
//! gives. It connects only to public addresses (see `address.rs`), for the
//! first URL and for every redirect. A name with any other address among its
//! results is refused as a whole.
//!
//! The caller supplies a URL and nothing else that is sent: no headers, cookies
//! or credentials. URLs with a username or password are refused, cookies set by
//! a response are not kept, and proxy settings in the environment are ignored.
//! HTTPS certificates are verified against Mozilla's roots, compiled in from the
//! `webpki-roots` crate, so the host's certificate store is not used.
//!
//! This crate is Dreamwidth's own code. The HTTP, TLS and URL handling come from
//! `reqwest`, `rustls` and `url`, at the versions in `Cargo.lock`.
//!
//! It must be called inside a Tokio runtime with I/O and time enabled.

mod address;
mod resolve;
#[cfg(test)]
mod tests;

use std::error::Error;
use std::fmt;
use std::net::IpAddr;
use std::sync::Arc;
use std::time::Duration;

use reqwest::header::{self, HeaderMap, HeaderName, HeaderValue};
use reqwest::redirect::Policy;
use reqwest::{Response, StatusCode};
use url::Host;

pub use url::Url;

use resolve::{CheckedResolver, Lookup, Refused, SystemLookup};

const USER_AGENT: &str = concat!("dw-fetch/", env!("CARGO_PKG_VERSION"));

/// What one call to [`Fetcher::get`] may use.
#[derive(Clone, Copy, Debug)]
pub struct Limits {
    /// Time for the whole call: every lookup, connection, redirect and body.
    pub timeout: Duration,
    /// Largest body returned. A longer one is an error, never cut short.
    pub max_body_bytes: usize,
    /// Redirects which may be followed.
    pub max_redirects: usize,
}

/// A successful (2xx) response.
#[derive(Debug)]
pub struct Fetched {
    /// The final HTTP resource URL, without a fragment.
    pub url: Url,
    pub status: u16,
    /// `Content-Type` and `Pragma` as the origin sent them. Repeated headers are
    /// joined with ", ", and bytes which are not UTF-8 are replaced.
    pub content_type: Option<String>,
    pub pragma: Option<String>,
    pub body: Vec<u8>,
    /// How many redirects were followed.
    pub redirects: usize,
}

/// Why there is no response. Both display formats omit URLs and response content.
pub enum FetchError {
    /// The URL does not parse, or names no host.
    InvalidUrl,
    /// The URL is not `http` or `https`.
    UnsupportedScheme,
    /// The URL has a username or password.
    CredentialsInUrl,
    /// The URL's host is, or resolves to, an address which is not public.
    AddressNotAllowed,
    /// The host name did not resolve.
    Resolve(reqwest::Error),
    /// Connecting, TLS or the HTTP exchange failed, including a body which
    /// ended early.
    Transport(reqwest::Error),
    /// The origin answered with a status which is neither 2xx nor a redirect
    /// with a `Location`. The resource URL omits the fragment. Its body is not read.
    Status {
        status: u16,
        url: Url,
        redirects: usize,
    },
    /// A redirect's `Location` is not a URL.
    InvalidRedirect,
    TooManyRedirects,
    /// The body has a `Content-Encoding`, though none was accepted.
    UnsupportedEncoding,
    BodyTooLarge,
    Timeout,
}

impl fmt::Display for FetchError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidUrl => f.write_str("invalid URL"),
            Self::UnsupportedScheme => f.write_str("URL is not http or https"),
            Self::CredentialsInUrl => f.write_str("URL contains credentials"),
            Self::AddressNotAllowed => f.write_str("address is not public"),
            Self::Resolve(_) => f.write_str("host name did not resolve"),
            Self::Transport(_) => f.write_str("request failed"),
            Self::Status { status, .. } => write!(f, "origin answered with status {status}"),
            Self::InvalidRedirect => f.write_str("invalid redirect"),
            Self::TooManyRedirects => f.write_str("too many redirects"),
            Self::UnsupportedEncoding => f.write_str("unsupported content encoding"),
            Self::BodyTooLarge => f.write_str("response body is too large"),
            Self::Timeout => f.write_str("timed out"),
        }
    }
}

impl fmt::Debug for FetchError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "FetchError({self})")
    }
}

impl Error for FetchError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            Self::Resolve(error) | Self::Transport(error) => Some(error),
            _ => None,
        }
    }
}

/// Reusable and cheap to clone. Connections are not reused: each request looks
/// its host up and checks the answer.
#[derive(Clone, Debug)]
pub struct Fetcher {
    client: reqwest::Client,
    allowed: fn(IpAddr) -> bool,
}

impl Fetcher {
    pub fn new() -> Result<Self, reqwest::Error> {
        Self::build(Arc::new(SystemLookup), address::is_public, public_roots())
    }

    // Tests substitute these to reach a server on this machine.
    fn build(
        lookup: Arc<dyn Lookup>,
        allowed: fn(IpAddr) -> bool,
        roots: rustls::RootCertStore,
    ) -> Result<Self, reqwest::Error> {
        let provider = Arc::new(rustls::crypto::aws_lc_rs::default_provider());
        let mut tls = rustls::ClientConfig::builder_with_provider(provider)
            .with_safe_default_protocol_versions()
            .expect("the provider supports the default TLS versions")
            .with_root_certificates(roots)
            .with_no_client_auth();
        tls.alpn_protocols = vec![b"http/1.1".to_vec()];

        let mut headers = HeaderMap::new();
        // The size limit is on the bytes as sent, and nothing here decompresses.
        headers.insert(
            header::ACCEPT_ENCODING,
            HeaderValue::from_static("identity"),
        );

        let client = reqwest::Client::builder()
            .tls_backend_preconfigured(tls)
            .http1_only()
            .no_proxy()
            // Redirects are followed here, so each URL is checked first.
            .redirect(Policy::none())
            .pool_max_idle_per_host(0)
            .dns_resolver(CheckedResolver { lookup, allowed })
            .default_headers(headers)
            .user_agent(USER_AGENT)
            .build()?;
        Ok(Self { client, allowed })
    }

    /// GETs `url`, following redirects.
    ///
    /// The timeout stops the caller waiting. A system name lookup already
    /// running on Tokio's blocking pool finishes there on its own.
    pub async fn get(&self, url: &str, limits: &Limits) -> Result<Fetched, FetchError> {
        tokio::time::timeout(limits.timeout, self.follow(url, limits))
            .await
            .unwrap_or(Err(FetchError::Timeout))
    }

    async fn follow(&self, url: &str, limits: &Limits) -> Result<Fetched, FetchError> {
        let mut url = Url::parse(url).map_err(|_| FetchError::InvalidUrl)?;
        let mut redirects = 0;
        loop {
            url.set_fragment(None);
            self.check(&url)?;
            let response = self
                .client
                .get(url.clone())
                .send()
                .await
                .map_err(send_error)?;
            let status = response.status();

            if let Some(location) = redirect_location(&response) {
                if redirects == limits.max_redirects {
                    return Err(FetchError::TooManyRedirects);
                }
                url = std::str::from_utf8(location.as_bytes())
                    .ok()
                    .and_then(|location| url.join(location).ok())
                    .ok_or(FetchError::InvalidRedirect)?;
                redirects += 1;
                continue;
            }

            if !status.is_success() {
                return Err(FetchError::Status {
                    status: status.as_u16(),
                    url,
                    redirects,
                });
            }

            let headers = response.headers();
            if headers
                .get_all(header::CONTENT_ENCODING)
                .iter()
                .any(|value| !value.as_bytes().eq_ignore_ascii_case(b"identity"))
            {
                return Err(FetchError::UnsupportedEncoding);
            }
            let content_type = header_text(headers, header::CONTENT_TYPE);
            let pragma = header_text(headers, header::PRAGMA);
            let body = read_body(response, limits.max_body_bytes).await?;

            return Ok(Fetched {
                url,
                status: status.as_u16(),
                content_type,
                pragma,
                body,
                redirects,
            });
        }
    }

    // Checks what can be judged from the URL itself. Names are checked by the
    // resolver, but the connector dials an address written in a URL without
    // asking it.
    fn check(&self, url: &Url) -> Result<(), FetchError> {
        if !matches!(url.scheme(), "http" | "https") {
            return Err(FetchError::UnsupportedScheme);
        }
        if !url.username().is_empty() || url.password().is_some() {
            return Err(FetchError::CredentialsInUrl);
        }
        let address = match url.host() {
            Some(Host::Domain(_)) => return Ok(()),
            Some(Host::Ipv4(address)) => IpAddr::V4(address),
            Some(Host::Ipv6(address)) => IpAddr::V6(address),
            None => return Err(FetchError::InvalidUrl),
        };
        if (self.allowed)(address) {
            Ok(())
        } else {
            Err(FetchError::AddressNotAllowed)
        }
    }
}

fn public_roots() -> rustls::RootCertStore {
    rustls::RootCertStore {
        roots: webpki_roots::TLS_SERVER_ROOTS.to_vec(),
    }
}

fn redirect_location(response: &Response) -> Option<&HeaderValue> {
    match response.status() {
        StatusCode::MOVED_PERMANENTLY
        | StatusCode::FOUND
        | StatusCode::SEE_OTHER
        | StatusCode::TEMPORARY_REDIRECT
        | StatusCode::PERMANENT_REDIRECT => response.headers().get(header::LOCATION),
        _ => None,
    }
}

fn send_error(error: reqwest::Error) -> FetchError {
    let mut cause = error.source();
    while let Some(inner) = cause {
        if inner.is::<Refused>() {
            return FetchError::AddressNotAllowed;
        }
        cause = inner.source();
    }
    if error.is_dns() {
        FetchError::Resolve(error.without_url())
    } else {
        FetchError::Transport(error.without_url())
    }
}

fn header_text(headers: &HeaderMap, name: HeaderName) -> Option<String> {
    let values: Vec<_> = headers
        .get_all(name)
        .iter()
        .map(|value| String::from_utf8_lossy(value.as_bytes()))
        .collect();
    (!values.is_empty()).then(|| values.join(", "))
}

async fn read_body(mut response: Response, limit: usize) -> Result<Vec<u8>, FetchError> {
    let mut body = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|error| FetchError::Transport(error.without_url()))?
    {
        if chunk.len() > limit - body.len() {
            return Err(FetchError::BodyTooLarge);
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}
