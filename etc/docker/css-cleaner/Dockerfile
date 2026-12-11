# Build the Dreamwidth CSS cleaner from the checked-out Cargo workspace.
FROM rust:1.100.1-bookworm AS build
WORKDIR /build
COPY src/Cargo.toml src/Cargo.lock ./
COPY src/css-cleaner/ css-cleaner/
RUN cargo test --locked -p dw-css-cleaner \
    && cargo build --locked --release -p dw-css-cleaner

FROM debian:bookworm-slim
COPY --from=build /build/target/release/dw-css-cleaner /usr/local/bin/dw-css-cleaner
ENV DW_CSS_CLEANER_BIND=0.0.0.0:8190
EXPOSE 8190/tcp
USER 65534:65534
ENTRYPOINT ["/usr/local/bin/dw-css-cleaner"]
