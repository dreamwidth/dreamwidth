// src/fetch/src/tests.rs
//
// dw-fetch against a server on this machine, with names answered from a table.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use std::io;
use std::net::{IpAddr, Ipv4Addr};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use rcgen::{BasicConstraints, CertificateParams, CertifiedIssuer, IsCa, KeyPair};
use rustls::pki_types::PrivateKeyDer;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio_rustls::TlsAcceptor;

use super::resolve::LookupFuture;
use super::*;

const LOCAL: IpAddr = IpAddr::V4(Ipv4Addr::LOCALHOST);
const PRIVATE: IpAddr = IpAddr::V4(Ipv4Addr::new(10, 0, 0, 1));

const LIMITS: Limits = Limits {
    timeout: Duration::from_secs(10),
    max_body_bytes: 1024,
    max_redirects: 5,
};

// The test server's address stands in for a public one. Everything else is
// judged as it is in production.
fn allow_test_server(address: IpAddr) -> bool {
    address == LOCAL || address::is_public(address)
}

#[derive(Default)]
struct Table {
    asked: Mutex<Vec<String>>,
}

impl Lookup for Table {
    fn lookup(&self, host: String) -> LookupFuture {
        self.asked.lock().unwrap().push(host.clone());
        Box::pin(async move {
            match host.as_str() {
                "styles.example" | "other.example" => Ok(vec![LOCAL]),
                "private.example" => Ok(vec![PRIVATE]),
                "mixed.example" => Ok(vec![LOCAL, PRIVATE]),
                "stalled.example" => std::future::pending().await,
                _ => Err(io::ErrorKind::NotFound.into()),
            }
        })
    }
}

fn fetcher_with(table: Arc<Table>, roots: rustls::RootCertStore) -> Fetcher {
    Fetcher::build(table, allow_test_server, roots).unwrap()
}

fn fetcher() -> Fetcher {
    fetcher_with(Arc::default(), public_roots())
}

enum Reply {
    Send(Vec<u8>),
    KeepAlive(Vec<u8>),
    // Send these bytes, then keep the connection open and say no more.
    Stall(Vec<u8>),
    After(Duration, Vec<u8>),
}

type Handler = fn(path: &str, port: u16) -> Reply;

struct Server {
    port: u16,
    connections: Arc<AtomicUsize>,
    // The head of each request, lowercased.
    requests: Arc<Mutex<Vec<String>>>,
}

impl Server {
    async fn start(handler: Handler) -> Self {
        Self::start_with(handler, None).await
    }

    async fn start_with(handler: Handler, tls: Option<TlsAcceptor>) -> Self {
        let listener = TcpListener::bind((LOCAL, 0)).await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let connections = Arc::new(AtomicUsize::new(0));
        let requests = Arc::new(Mutex::new(Vec::new()));
        let (counter, log) = (connections.clone(), requests.clone());
        tokio::spawn(async move {
            loop {
                let (stream, _) = listener.accept().await.unwrap();
                counter.fetch_add(1, Ordering::SeqCst);
                let (log, tls) = (log.clone(), tls.clone());
                tokio::spawn(async move {
                    match tls {
                        // A client which rejects the certificate ends here.
                        Some(tls) => {
                            if let Ok(stream) = tls.accept(stream).await {
                                answer(stream, port, handler, log).await;
                            }
                        }
                        None => answer(stream, port, handler, log).await,
                    }
                });
            }
        });
        Self {
            port,
            connections,
            requests,
        }
    }

    fn url(&self, host: &str, path: &str) -> String {
        format!("http://{host}:{}{path}", self.port)
    }
}

async fn answer<S: AsyncRead + AsyncWrite + Unpin>(
    mut stream: S,
    port: u16,
    handler: Handler,
    log: Arc<Mutex<Vec<String>>>,
) {
    loop {
        let mut head = Vec::new();
        while !head.ends_with(b"\r\n\r\n") {
            match stream.read_u8().await {
                Ok(byte) => head.push(byte),
                Err(_) => return,
            }
        }
        let head = String::from_utf8(head).unwrap();
        let path = head.split(' ').nth(1).unwrap();
        log.lock().unwrap().push(head.to_ascii_lowercase());

        // The client may hang up first, so write errors are not failures.
        match handler(path, port) {
            Reply::Send(bytes) => {
                let _ = stream.write_all(&bytes).await;
            }
            Reply::KeepAlive(bytes) => {
                if stream.write_all(&bytes).await.is_err() {
                    return;
                }
                continue;
            }
            Reply::Stall(bytes) => {
                let _ = stream.write_all(&bytes).await;
                let _ = stream.flush().await;
                std::future::pending::<()>().await;
            }
            Reply::After(delay, bytes) => {
                tokio::time::sleep(delay).await;
                let _ = stream.write_all(&bytes).await;
            }
        }
        let _ = stream.shutdown().await;
        break;
    }
}

// `headers` is zero or more complete header lines.
fn response(status: &str, headers: &str, body: &str) -> Vec<u8> {
    format!(
        "HTTP/1.1 {status}\r\n{headers}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )
    .into_bytes()
}

fn redirect(location: &str) -> Reply {
    Reply::Send(response(
        "302 Found",
        &format!("Location: {location}\r\nSet-Cookie: session=1\r\n"),
        "",
    ))
}

#[test]
fn only_public_unicast_addresses_are_allowed() {
    let allowed = [
        "1.1.1.1",
        "93.184.216.34",
        "100.63.255.255",
        "100.128.0.0",
        "172.15.255.255",
        "172.32.0.0",
        "192.0.1.0",
        "198.17.255.255",
        "198.20.0.0",
        "223.255.255.255",
        "2001:200::1",
        "2001:4860:4860::8888",
        "2606:4700:4700::1111",
        "2a00:1450::1",
    ];
    let refused = [
        "0.0.0.0",
        "10.0.0.1",
        "100.64.0.1",
        "127.0.0.1",
        "169.254.1.1",
        "172.16.0.1",
        "172.31.255.255",
        "192.0.0.9",
        "192.0.2.1",
        "192.31.196.1",
        "192.52.193.1",
        "192.88.99.1",
        "192.168.1.1",
        "192.175.48.1",
        "198.19.255.255",
        "198.51.100.1",
        "203.0.113.1",
        "224.0.0.1",
        "255.255.255.255",
        "::",
        "::1",
        "::8.8.8.8",
        "::ffff:8.8.8.8",
        "64:ff9b::808:808",
        "64:ff9b:1::1",
        "100::1",
        "2001::1",
        "2001:1ff:ffff::1",
        "2001:db8::1",
        "2002:808:808::1",
        "2620:4f:8000::1",
        "3fff::1",
        "4000::1",
        "5f00::1",
        "fd00::1",
        "fe80::1",
        "ff02::1",
    ];
    for text in allowed {
        assert!(address::is_public(text.parse().unwrap()), "{text}");
    }
    for text in refused {
        assert!(!address::is_public(text.parse().unwrap()), "{text}");
    }
}

#[tokio::test]
async fn returns_a_successful_response_and_sends_nothing_of_the_callers() {
    let server = Server::start(|_, _| {
        Reply::Send(response(
            "200 OK",
            "Content-Type: text/css\r\nPragma: no-cache\r\n",
            "p {}",
        ))
    })
    .await;
    let table = Arc::new(Table::default());
    let fetcher = fetcher_with(table.clone(), public_roots());

    let url = server.url("styles.example", "/a.css?v=1");
    let fetched = fetcher.get(&format!("{url}#local"), &LIMITS).await.unwrap();

    assert_eq!(fetched.url.as_str(), url);
    assert_eq!(fetched.status, 200);
    assert_eq!(fetched.content_type.as_deref(), Some("text/css"));
    assert_eq!(fetched.pragma.as_deref(), Some("no-cache"));
    assert_eq!(fetched.body, b"p {}");
    assert_eq!(fetched.redirects, 0);
    // One lookup: nothing resolves the name again after the check.
    assert_eq!(*table.asked.lock().unwrap(), ["styles.example"]);

    let request = server.requests.lock().unwrap()[0].clone();
    assert!(request.starts_with("get /a.css?v=1 http/1.1\r\n"));
    assert!(request.contains("accept-encoding: identity\r\n"));
    assert!(request.contains("user-agent: dw-fetch/"));
    for header in ["authorization:", "cookie:", "proxy-", "referer:"] {
        assert!(!request.contains(header), "{header}");
    }
}

#[tokio::test]
async fn each_fetch_checks_the_host_even_if_the_origin_keeps_connections_open() {
    let server = Server::start(|_, _| {
        Reply::KeepAlive(b"HTTP/1.1 200 OK\r\nContent-Length: 4\r\n\r\np {}".to_vec())
    })
    .await;
    let table = Arc::new(Table::default());
    let fetcher = fetcher_with(table.clone(), public_roots());
    let url = server.url("styles.example", "/a.css");

    for _ in 0..2 {
        assert_eq!(fetcher.get(&url, &LIMITS).await.unwrap().body, b"p {}");
    }
    assert_eq!(
        *table.asked.lock().unwrap(),
        ["styles.example", "styles.example"]
    );
    assert_eq!(server.connections.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn status_error_formats_do_not_include_the_origin_query() {
    let server = Server::start(|_, _| Reply::Send(response("404 Not Found", "", ""))).await;
    let url = server.url("styles.example", "/missing.css?token=fixture-token");
    let error = fetcher()
        .get(&format!("{url}#local"), &LIMITS)
        .await
        .unwrap_err();

    for message in [error.to_string(), format!("{error:?}")] {
        assert!(message.contains("404"), "{message}");
        assert!(!message.contains("fixture-token"));
    }
    let FetchError::Status { url: requested, .. } = error else {
        panic!("expected an origin status error");
    };
    assert_eq!(requested.as_str(), url);
}

#[tokio::test]
async fn follows_redirects_up_to_the_limit_without_keeping_cookies() {
    let server = Server::start(|path, port| match path {
        "/start" => redirect("/next#local"),
        "/next" => redirect(&format!("http://other.example:{port}/end#local")),
        _ => Reply::Send(response("200 OK", "", "p {}")),
    })
    .await;
    let table = Arc::new(Table::default());
    let fetcher = fetcher_with(table.clone(), public_roots());
    let start = server.url("styles.example", "/start");

    let limits = Limits {
        max_redirects: 2,
        ..LIMITS
    };
    let fetched = fetcher.get(&start, &limits).await.unwrap();
    assert_eq!(fetched.url.as_str(), server.url("other.example", "/end"));
    assert_eq!(fetched.redirects, 2);
    assert_eq!(
        *table.asked.lock().unwrap(),
        ["styles.example", "styles.example", "other.example"]
    );
    for request in server.requests.lock().unwrap().iter() {
        assert!(!request.contains("cookie:"));
        assert!(!request.contains("referer:"));
    }

    let limits = Limits {
        max_redirects: 1,
        ..LIMITS
    };
    let error = fetcher.get(&start, &limits).await.unwrap_err();
    assert!(matches!(error, FetchError::TooManyRedirects), "{error:?}");
}

#[tokio::test]
async fn checks_every_redirect_like_the_first_url() {
    let server = Server::start(|path, port| match path {
        "/name" => redirect(&format!("http://private.example:{port}/")),
        "/literal" => redirect("http://10.0.0.1/"),
        "/credentials" => redirect(&format!("http://user:secret@styles.example:{port}/")),
        "/scheme" => redirect("ftp://styles.example/"),
        "/malformed" => redirect("http://["),
        _ => Reply::Send(response("200 OK", "", "")),
    })
    .await;
    let get = |path: &str| {
        let url = server.url("styles.example", path);
        async move { fetcher().get(&url, &LIMITS).await.unwrap_err() }
    };

    assert!(matches!(get("/name").await, FetchError::AddressNotAllowed));
    assert!(matches!(
        get("/literal").await,
        FetchError::AddressNotAllowed
    ));
    assert!(matches!(
        get("/credentials").await,
        FetchError::CredentialsInUrl
    ));
    assert!(matches!(
        get("/scheme").await,
        FetchError::UnsupportedScheme
    ));
    assert!(matches!(
        get("/malformed").await,
        FetchError::InvalidRedirect
    ));
    // Only the first request of each was made.
    assert_eq!(server.connections.load(Ordering::SeqCst), 5);
}

#[tokio::test]
async fn refuses_addresses_which_are_not_public_before_connecting() {
    let server = Server::start(|_, _| Reply::Send(response("200 OK", "", ""))).await;
    // The production fetcher, with the system's lookup.
    let production = Fetcher::new().unwrap();
    for host in ["127.0.0.1", "[::1]", "localhost"] {
        let error = production
            .get(&server.url(host, "/"), &LIMITS)
            .await
            .unwrap_err();
        assert!(
            matches!(error, FetchError::AddressNotAllowed),
            "{host}: {error:?}"
        );
    }
    // One of this name's addresses would be accepted alone.
    let error = fetcher()
        .get(&server.url("mixed.example", "/"), &LIMITS)
        .await
        .unwrap_err();
    assert!(matches!(error, FetchError::AddressNotAllowed), "{error:?}");

    assert_eq!(server.connections.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn refuses_urls_it_cannot_fetch() {
    let get = |url: &'static str| async move { fetcher().get(url, &LIMITS).await.unwrap_err() };

    assert!(matches!(get("style.css").await, FetchError::InvalidUrl));
    assert!(matches!(
        get("ftp://styles.example/").await,
        FetchError::UnsupportedScheme
    ));
    assert!(matches!(
        get("http://user@styles.example/").await,
        FetchError::CredentialsInUrl
    ));
    assert!(matches!(
        get("http://:secret@styles.example/").await,
        FetchError::CredentialsInUrl
    ));
    assert!(matches!(
        get("http://missing.example/").await,
        FetchError::Resolve(_)
    ));
}

#[tokio::test]
async fn an_unsuccessful_status_is_an_error() {
    let server = Server::start(|path, _| {
        let status = match path {
            "/missing" => "404 Not Found",
            "/unchanged" => "304 Not Modified",
            // A redirect status with nowhere to go.
            _ => "302 Found",
        };
        Reply::Send(response(status, "", "not css"))
    })
    .await;

    for (path, expected) in [("/missing", 404), ("/unchanged", 304), ("/nowhere", 302)] {
        let error = fetcher()
            .get(&server.url("styles.example", path), &LIMITS)
            .await
            .unwrap_err();
        assert!(
            matches!(error, FetchError::Status { status, redirects: 0, .. } if status == expected),
            "{path}: {error:?}"
        );
    }
}

#[tokio::test]
async fn a_body_over_the_limit_or_cut_off_is_an_error() {
    let server = Server::start(|path, _| {
        Reply::Send(match path {
            "/sized" => response("200 OK", "", "12345678"),
            // No length up front, so only counting the bytes can tell.
            "/chunked" => b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\
                            Connection: close\r\n\r\n4\r\n1234\r\n4\r\n5678\r\n0\r\n\r\n"
                .to_vec(),
            _ => b"HTTP/1.1 200 OK\r\nContent-Length: 20\r\nConnection: close\r\n\r\n12345678"
                .to_vec(),
        })
    })
    .await;
    let get = |path: &str, max_body_bytes| {
        let url = server.url("styles.example", path);
        let limits = Limits {
            max_body_bytes,
            ..LIMITS
        };
        async move { fetcher().get(&url, &limits).await }
    };

    for path in ["/sized", "/chunked"] {
        assert_eq!(get(path, 8).await.unwrap().body, b"12345678", "{path}");
        let error = get(path, 7).await.unwrap_err();
        assert!(
            matches!(error, FetchError::BodyTooLarge),
            "{path}: {error:?}"
        );
    }
    let error = get("/truncated", 1024).await.unwrap_err();
    assert!(matches!(error, FetchError::Transport(_)), "{error:?}");
}

#[tokio::test]
async fn an_encoded_body_is_not_passed_off_as_content() {
    let server = Server::start(|_, _| {
        Reply::Send(response("200 OK", "Content-Encoding: gzip\r\n", "packed"))
    })
    .await;
    let error = fetcher()
        .get(&server.url("styles.example", "/"), &LIMITS)
        .await
        .unwrap_err();
    assert!(
        matches!(error, FetchError::UnsupportedEncoding),
        "{error:?}"
    );
}

#[tokio::test]
async fn one_timeout_covers_lookup_response_body_and_redirects() {
    let server = Server::start(|path, _| {
        let delay = Duration::from_millis(600);
        match path {
            "/silent" => Reply::Stall(Vec::new()),
            "/half" => Reply::Stall(b"HTTP/1.1 200 OK\r\nContent-Length: 8\r\n\r\n1234".to_vec()),
            "/slow" => Reply::After(delay, response("302 Found", "Location: /slower\r\n", "")),
            _ => Reply::After(delay, response("200 OK", "", "")),
        }
    })
    .await;
    // Longer than either slow reply alone, shorter than both together.
    let limits = Limits {
        timeout: Duration::from_millis(1000),
        ..LIMITS
    };

    for url in [
        server.url("stalled.example", "/"),
        server.url("styles.example", "/silent"),
        server.url("styles.example", "/half"),
        server.url("styles.example", "/slow"),
    ] {
        let error = fetcher().get(&url, &limits).await.unwrap_err();
        assert!(matches!(error, FetchError::Timeout), "{url}: {error:?}");
    }
}

#[tokio::test]
async fn https_certificates_are_verified_against_the_url_host() {
    let mut authority = CertificateParams::new(Vec::new()).unwrap();
    authority.is_ca = IsCa::Ca(BasicConstraints::Unconstrained);
    let authority = CertifiedIssuer::self_signed(authority, KeyPair::generate().unwrap()).unwrap();
    let key = KeyPair::generate().unwrap();
    let certificate = CertificateParams::new(vec!["styles.example".to_owned()])
        .unwrap()
        .signed_by(&key, &authority)
        .unwrap();

    let provider = Arc::new(rustls::crypto::aws_lc_rs::default_provider());
    let config = rustls::ServerConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_no_client_auth()
        .with_single_cert(
            vec![certificate.der().clone()],
            PrivateKeyDer::Pkcs8(key.serialize_der().into()),
        )
        .unwrap();
    let server = Server::start_with(
        |_, _| Reply::Send(response("200 OK", "", "p {}")),
        Some(TlsAcceptor::from(Arc::new(config))),
    )
    .await;

    let mut roots = rustls::RootCertStore::empty();
    roots.add(authority.der().clone()).unwrap();
    let trusting = fetcher_with(Arc::default(), roots);
    let url = |host: &str| format!("https://{host}:{}/", server.port);

    let fetched = trusting.get(&url("styles.example"), &LIMITS).await.unwrap();
    assert_eq!(fetched.body, b"p {}");

    // The same address under a name the certificate does not cover.
    let error = trusting
        .get(&url("other.example"), &LIMITS)
        .await
        .unwrap_err();
    assert!(matches!(error, FetchError::Transport(_)), "{error:?}");

    // An authority which is not among the production roots.
    let error = fetcher()
        .get(&url("styles.example"), &LIMITS)
        .await
        .unwrap_err();
    assert!(matches!(error, FetchError::Transport(_)), "{error:?}");

    assert_eq!(server.requests.lock().unwrap().len(), 1);
}
