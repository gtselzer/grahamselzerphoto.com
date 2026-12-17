#!/bin/bash
# Tags the site's shared files (style, content, script) with a version code in
# every page, e.g. content.js?v=3f9a1c2b. When any of them changes, the code
# changes too, so visitors' browsers fetch the new copies instead of mixing
# old and new files. The web editor does the same on every publish; run this
# yourself before pushing if you edited content.js or the assets by hand.
cd "$(dirname "$0")/.." || exit 1
V=$(cat assets/style.css content.js assets/site.js | shasum | cut -c1-8)
for f in index.html projects.html gallery.html contact.html; do
  sed -i '' -E \
    -e "s#href=\"assets/style\.css(\?v=[a-z0-9]+)?\"#href=\"assets/style.css?v=$V\"#" \
    -e "s#src=\"content\.js(\?v=[a-z0-9]+)?\"#src=\"content.js?v=$V\"#" \
    -e "s#src=\"assets/site\.js(\?v=[a-z0-9]+)?\"#src=\"assets/site.js?v=$V\"#" "$f"
done
echo "$V"
