#!/bin/sh
set -eu
cd "$(dirname "$0")"
: "${KEPLER_SDK_PATH:?Source the Vega SDK env first}"
toolroot="$KEPLER_SDK_PATH/workspace/env/VodkaClangArmv7-1.2/runtime"
case "$(uname -s)" in Darwin) host=mac ;; *) host=linux ;; esac
export CC="$toolroot/$host/bin/clang --target=armv7-unknown-linux-gnueabihf --sysroot=$toolroot/sysroot-armv7"
export CXX="$toolroot/$host/bin/clang++ --target=armv7-unknown-linux-gnueabihf --sysroot=$toolroot/sysroot-armv7"
export GOOS=linux GOARCH=arm GOARM=7 CGO_ENABLED=1
case "$(go env GOVERSION)" in go1.2[0-6]*)
  echo "Go 1.27 or newer is needed: libraries from older ones crash on Vega when they are loaded" >&2; exit 1 ;;
esac
mkdir -p out
go build -trimpath -ldflags="-buildid= -extar=$toolroot/$host/bin/llvm-ar" -tags 'disable_libutp nosqlite' -buildmode=c-archive -o out/engine.a .
