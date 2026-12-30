.pragma library

// The command behind "Clear cached data", and what its exit code means.

var REDIRECTED = 3

// A fixed script; the paths are only ever passed as arguments. It enters the
// cache directory first, checks where it ended up, and then removes by
// relative name, so a symlink above the cache can't point the removal at
// someone else's files, not even one put there in between. `rm -r` removes a
// symlink itself, never what it points to. $HOME may itself be a symlink.
var SCRIPT = [
  '[ -e "$1/$2" ] || exit 0',
  'home=$(cd -- "$1" && pwd -P) && cd -- "$1/$2" || exit 1',
  '[ "$(pwd -P)" = "${home%/}/$2" ] || exit ' + REDIRECTED,
  'exec rm -rf -- index.json types.json pokemon evolution'
].join("\n")

function command(home, relativeCacheDir) {
  return ["sh", "-c", SCRIPT, "sh", home, relativeCacheDir]
}

function errorMessage(exitCode) {
  if (exitCode === 0) return ""
  if (exitCode === REDIRECTED) {
    return "Not cleared: the cache folder is reached through a symlink, "
      + "so its files may not belong to Quickdex."
  }
  return "The cached data could not be cleared."
}
