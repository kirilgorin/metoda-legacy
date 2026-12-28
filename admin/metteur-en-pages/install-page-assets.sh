#!/bin/sh
# Install reusable page assets once, in the chosen local site directory.
# Does not copy the demo, its controls, or any of the user's uploaded photos.
set -eu
source_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if [ "$#" -ne 1 ] || [ ! -d "$1" ]; then
  printf '%s\n' 'Usage: sh install-page-assets.sh <existing-site-directory>' >&2
  exit 2
fi
target=$1/styles/pages
mkdir -p "$target/backgrounds" "$target/borders"
for name in pages.css bayer-ribo.svg bayer-4.svg bayer-8.svg bayer-12.svg; do
  install -m 644 "$source_dir/$name" "$target/$name"
done
for name in binarydark.png x2-ink-mask.png x2-paper-mask.png gingham-ink-mask.png gingham-paper-mask.png shley-tree-1.png twin-peaks.svg SOURCE.md; do
  install -m 644 "$source_dir/backgrounds/$name" "$target/backgrounds/$name"
done
for file in "$source_dir"/borders/*.png; do
  case ${file##*/} in love.png|question-mark.png) continue ;; esac
  install -m 644 "$file" "$target/borders/"
done
install -m 644 "$source_dir/borders/SOURCE.md" "$source_dir/borders/Receipt-LICENSE.md" "$target/borders/"
mkdir -p "$1/scripts"
cat "$source_dir/frame-corners.js" "$source_dir/frame-tile.js" "$source_dir/page-frames.js" > "$1/scripts/page-frames.js"
install -m 644 "$source_dir/../bayer-dither/dither.js" "$1/scripts/page-dither.js"
install -m 644 "$source_dir/photo-palette.js" "$1/scripts/page-photo-palette.js"
install -m 644 "$source_dir/../bayer-dither/SOURCE.md" "$1/scripts/page-dither-SOURCE.md"
install -m 644 "$source_dir/../bayer-dither/LICENSE-SURMA.md" "$1/scripts/LICENSE-page-dither-SURMA.md"
