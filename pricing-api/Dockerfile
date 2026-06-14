# bookworm variant: match the runtime's glibc (debian:bookworm-slim, glibc 2.36).
# Plain rust:1-slim tracks the newest debian (trixie/glibc 2.38) and would link
# the binary against a glibc the runtime doesn't have.
FROM rust:1-slim-bookworm AS builder
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY migrations ./migrations
COPY src ./src
RUN cargo build --release --locked

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=builder /app/target/release/pricing-api ./pricing-api
EXPOSE 4002
ENV RUST_LOG=info
ENTRYPOINT ["./pricing-api"]
