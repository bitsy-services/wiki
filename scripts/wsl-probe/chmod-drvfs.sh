#!/usr/bin/env bash
# What chmod does to a file on a Windows drive under WSL. Windows drives are
# mounted without the `metadata` option by default, so Linux shows permission
# bits computed from the Windows user's access, and chmod has nothing to store
# them in.
#
#   bash scripts/wsl-probe/chmod-drvfs.sh
#
# Run it inside a WSL distribution. It makes a scratch folder in the Windows
# user's %TEMP%, reached under /mnt/c, writes a file there, changes the file's
# mode several ways, prints after each change the mode Linux shows and the
# attributes Windows reports, and deletes the folder.
set -u

if [ -z "${WSL_DISTRO_NAME:-}" ]; then
  echo 'Run this inside a WSL distribution.' >&2
  exit 2
fi

powershell() {
  powershell.exe -NoProfile -NonInteractive -Command "$1" | tr -d '\r'
}

dir="$(wslpath -u "$(powershell '$env:TEMP')")/wsl-chmod-drvfs-$$"
mkdir "$dir" || exit 1
# A read-only file is made writable again before the folder is removed.
trap 'chmod -R u+w "$dir" 2>/dev/null; rm -rf "$dir"' EXIT

file="$dir/test.txt"
echo 'written from Linux' > "$file"
winfile=$(wslpath -w "$file")

show() {
  printf '%-16s Linux mode %s   Windows attributes %s\n' "$1" "$(stat -c %A "$file")" \
    "$(powershell "(Get-Item -LiteralPath '$winfile').Attributes")"
}

show 'new file'
for mode in 600 700 a-w u+w a-w 777; do
  chmod "$mode" "$file"
  show "chmod $mode"
done
