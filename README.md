# Photography Website

A simple, fast portfolio site — plain HTML/CSS/JS, no build tools. Open `index.html` in a browser to view it.

## Pages
- `index.html` — Home (Index): your name in huge type, a rotating reel of photos, a short intro, and a numbered list of every project (hover a title to preview its cover)
- `projects.html` — All projects as a numbered grid of cover photos
- `gallery.html?p=<slug>` — One page that shows any project's gallery (photos shown large, one at a time. Click any photo for a full-screen viewer with arrow keys / swipe, plus a "Next project" link)
- `contact.html` — Instagram, location, and a message form (your email address is never shown)

## The site editor — grahamselzerphoto.com/edit
Go to **https://grahamselzerphoto.com/edit** on any computer or phone and sign in with your password. Nothing needs to run on your Mac.

- **Galleries:** add, rename, reorder (drag, or the arrows on a phone) and delete galleries. Each has a title, year, description and a layout: *one photo at a time* or a *two-column grid*.
- **Photos:** drag photos in or click *Choose photos* (big photos are resized on your device first). Drag or use ‹ › to reorder, ★ to set the cover, the bin to remove, *Move to…* to send a photo to another gallery. Each photo has a caption and a size (Full / Large / Medium / Small, or *Both columns* in a grid gallery).
- **Home page:** the order of the sections (banner, slideshow, index, About) and which are shown, the banner photo and where it links, the slideshow photos, your name, tagline and location.
- **About & awards:** your About text, and the awards list (name, result, optional link).
- **Contact:** Instagram username, location and the Web3Forms key.
- **Look:** the highlight colour and right-click protection.
- **Account:** change your password, replace the GitHub key, sign out.

Changes stay in the editor until you click **Publish** (⌘S); the live site updates about a minute later. *Undo* (⌘Z) and *Discard* are there until then. Removed photos are deleted from the site when you publish, but every earlier version stays in the GitHub history.

**How it works:** the editor saves straight to the GitHub repository using a GitHub access key that can only change this one repository. The key is stored in `edit/key.json`, encrypted with your password, so use a long password you don't use anywhere else. Keys expire: when GitHub emails you that yours is about to, make a new one the same way and paste it in *Account → Replace GitHub key*. If you forget your password, delete `edit/key.json` on github.com and visit /edit to set up again.

**Editing on your Mac as well:** the editor publishes to GitHub, not to this folder. Before changing files here by hand, run `git pull` in this folder to bring them up to date.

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
- Every photo on a page starts loading straight away, and other galleries load quietly in the background.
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
The site is hosted on GitHub Pages at https://grahamselzerphoto.com. Changes made in the site editor go online by themselves. If you edit files in this folder by hand, publish them with:

```bash
cd "/Users/grahamselzer/Desktop/Photography Website" && git pull && tools/stamp-versions.sh && git add -A && git commit -m "Update site" && git push
```

`stamp-versions.sh` gives the pages a new version tag whenever the style, content or script files change, so visitors' browsers load the new copies instead of mixing old and new ones. The site editor does the same on every publish.
