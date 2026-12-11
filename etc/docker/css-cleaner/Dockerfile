# Build the Dreamwidth CSS cleaner from the checked-out Cargo workspace.
FROM rust:1.100.1-bookworm AS build
WORKDIR /build
COPY src/Cargo.toml src/Cargo.lock ./
COPY src/css-cleaner/ css-cleaner/
COPY src/fetch/ fetch/
COPY src/vendor/ vendor/
RUN cargo test --locked -p dw-css-cleaner -p dw-fetch \
    && cargo build --locked --release -p dw-css-cleaner

FROM debian:bookworm-slim
COPY --from=build /build/target/release/dw-css-cleaner /usr/local/bin/dw-css-cleaner
COPY src/css-cleaner/profiles.json /etc/dw-css-cleaner/profiles.json
RUN chmod 0644 /etc/dw-css-cleaner/profiles.json
ENV DW_CSS_CLEANER_BIND=0.0.0.0:8190
ENV DW_CSS_CLEANER_PROFILES=/etc/dw-css-cleaner/profiles.json
EXPOSE 8190/tcp
USER 65534:65534
ENTRYPOINT ["/usr/local/bin/dw-css-cleaner"]
