#!/bin/sh
# Replays the recording. No argument: against Node itself. With a path: against that build, e.g.
#   sh rust/tools/replay.sh --build "$PWD/rust/app/target/release/mg-api"
set -e
. rust/tools/env.sh
rust-anything app replay . "$@"
