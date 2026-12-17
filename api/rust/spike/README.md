WP0.3 spikes (throwaway). Paths are relative to the repo root (openGym/), so run from there:
  node api/rust/spike/node/gen.mjs api . api/rust/spike/fixtures   # Node makes the fixtures
  cd api/rust/spike/wp03 && cargo test --release --test compat     # Rust reads them, writes ../out/rust.json
  cd - && node api/rust/spike/node/check.mjs api api/rust/spike/out/rust.json   # Node checks what Rust made

Needs api/node_modules (npm ci in api/) for gen.mjs and check.mjs. Build output (wp03/target/) is not kept.
Everything here is test data: the secret, VAPID and subscription keys are generated per run and are not the instance's.
Nothing under api/rust/spike is copied into the Docker image (api/Dockerfile names files explicitly).
