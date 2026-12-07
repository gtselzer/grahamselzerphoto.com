# Photography Website

A simple, fast portfolio site — plain HTML/CSS/JS, no build tools. Open `index.html` in a browser to view it.

## Pages
- `index.html` — Home (Index): your name in huge type, a rotating reel of photos, a short intro, and a numbered list of every project (hover a title to preview its cover)
- `projects.html` — All projects as a numbered grid of cover photos
- `gallery.html?p=<slug>` — One page that shows any project's gallery (photos shown large, one at a time. Click any photo for a full-screen viewer with arrow keys / swipe, plus a "Next project" link)
- `contact.html` — Instagram, location, and a message form (your email address is never shown)

## The photo editor (easiest way to change photos and galleries)
Double-click **Edit Site.command** in this folder. A Terminal window opens (leave it open) and the editor appears in your browser. In the editor you can:

- **Add photos:** drag them onto the page or click *Choose files*. Big files and iPhone HEIC photos are converted to web-sized JPGs automatically.
- **Reorder:** drag a photo, or use the ‹ › arrows. Drag galleries in the left column to reorder them.
- **Remove:** the bin icon. Deleted photos are moved to `photos/_deleted`, never erased, so you can get them back.
- **Move a photo to another gallery:** use *Move to…*, or drag it onto a gallery name.
- **Set the cover:** the ★ star.
- **Galleries:** type a name under Galleries and click *Add*. Edit the title, year and description at the top. *Delete gallery* removes one.
- **Captions:** type under each photo.

Nothing changes on the site until you click **Save** (⌘S). *Undo* (⌘Z) and *Discard* are there if you change your mind. Every save keeps a backup of the old `content.js` in `editor/backups`. When you're done, click *Stop editor*.

A gallery with no photos stays hidden on the site. The banner, home-page photos and text such as your intro are still edited in `content.js`.

## Everything you edit is in `content.js`
Your name, intro, Instagram, banner, home-page photos, and every project and photo live there.

### Add photos to a project
1. Drop the image files into the project's folder, e.g. `photos/landscapes/`.
2. In `content.js`, add a line per photo to that project's `photos` list:
   ```js
   { file: "photos/landscapes/big-sur.jpg", caption: "Big Sur, 2026" },
   ```
3. Refresh. Photos show in the order listed. Set `cover:` to choose the tile image.

### Add a new project
Copy a project block in `content.js`, give it a new `slug` (lowercase, no spaces), title, and photos, and create a matching folder in `photos/`. It appears on the home page and Projects page automatically, numbered in the order listed.

### Image tips
Export JPGs at ~2400px on the long edge, quality ~80. Avoid spaces in filenames (`big-sur.jpg`, not `Big Sur.jpg`).

## Motion & feel
- Pages fade in and out as you move between them, and titles slide up as each page loads.
- Smooth scrolling comes from the small Lenis library loaded from the web. Offline, the site falls back to normal scrolling.
- Photos wipe in as they scroll into view, but only once fully loaded, so a half-loaded image never shows.
- Full-screen viewer: arrow keys / swipe. The controls fade away after a moment so only the photo remains, and each photo has its own link (`gallery.html?p=landscapes#photo-3`).
- Everything goes still for visitors who have "reduce motion" turned on.
- `protectImages: true` in `content.js` turns off right-click saving. It only discourages casual copying.

## Viewing the site
Double-click `index.html` to open it in your web browser. The preview pane inside the Claude app can't run the site's scripts, so pages look blank there. That isn't a problem with the site.

## Changing colours or fonts
The theme colours are at the top of `assets/style.css` (`--bg`, `--fg`, `--accent`).

## Contact form
The contact form sends messages through Web3Forms, which emails them to the address on your Web3Forms account. Paste your access key into `web3formsKey` in `content.js`. Until a key is there, the form tells visitors it isn't set up yet.

## Putting it online
The site is hosted on GitHub Pages at https://grahamselzerphoto.com. To publish changes, run this in Terminal:

```bash
cd "/Users/grahamselzer/Desktop/Photography Website" && editor/stamp-versions.sh && git add -A && git commit -m "Update site" && git push
```

`stamp-versions.sh` gives the pages a new version tag whenever the style, content or script files change, so visitors' browsers load the new copies instead of mixing old and new ones. The photo editor runs it for you on every save; the command above runs it again in case you edited a file by hand.
