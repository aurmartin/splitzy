#!/bin/sh
# Points ios/ at a native project kept per env (ios.<env>/), so switching envs
# doesn't wipe the Pods and force Xcode to rebuild everything.
# Usage: scripts/ios-env.sh <development|preview|production> [--clean]
# Pass --clean after changing the native config (plugins, infoPlist, icons...).
set -e

ENV=$1
case "$ENV" in
  development | preview | production) ;;
  *)
    echo "Usage: $0 <development|preview|production> [--clean]" >&2
    exit 1
    ;;
esac

cd "$(dirname "$0")/.."
DIR="ios.$ENV"

[ -L ios ] && rm ios
if [ -e ios ]; then
  echo "ios/ is a real directory: move it to ios.<env>/ or delete it first" >&2
  exit 1
fi

if [ "$2" = "--clean" ] || [ ! -d "$DIR" ]; then
  rm -rf "$DIR"
  # prebuild --clean deletes ios/ even when it's a symlink, so it runs on a real
  # ios/ that is moved into place afterwards.
  EXPO_NO_DOTENV=1 APP_ENV=$ENV npx expo prebuild --platform ios --clean
  mv ios "$DIR"
fi

ln -s "$DIR" ios
