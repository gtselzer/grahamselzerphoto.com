/* =====================================================================
   SITE CONTENT — this is the only file you need to edit.
   =====================================================================

   HOW TO ADD PHOTOS
   1. Put your image files in the project's folder, e.g. photos/higher-ground/
   2. Add a line for each one in that project's "photos" list below:
        { file: "photos/higher-ground/my-photo.jpg", caption: "Zermatt, 2026" },
      (caption is optional — use { file: "..." } on its own if you like)
   3. Save and refresh the page. Photos appear in the order listed.

   HOW TO ADD A PROJECT
   Copy one of the project blocks below (from { to },), paste it into the
   list, and change the slug, title, cover and photos. The slug is the
   short name used in the web address: gallery.html?p=your-slug
   Projects are numbered 01, 02, 03… in the order they appear here.

   TIP: Export photos as JPG, about 2000–2400px on the long edge, quality ~80.
   That keeps the site fast without losing visible detail.
   ===================================================================== */

const SITE = {
  name: "Graham Selzer",
  tagline: "Photographs",
  intro:
    "Graham Selzer attends St. Mark's School of Texas, where he studies under the mentorship of Scott Hunt.",
  instagram: "graham_selzer_photo", // without the @ — leave "" to hide
  location: "Dallas",

  // Awards, shown under the About text on the home page. "link" is optional.
  // Leave awards: [] to hide the list.
  awards: [
    { name: "Young American Talent", result: "3× nominated", link: "https://yat2026.artcall.org" },
    { name: "ATPI Fall Contest", result: "1st place, 3rd place, 1st honorable mention", link: "https://www.atpi.org/fallcontest/" },
  ],

  // Wide banner across the top of the home page (and the "Higher Ground" gallery).
  // "project" is the slug of the gallery it links to. Use banner: null to hide it.
  banner: {
    file: "photos/higher-ground/panorama-color.jpg",
    project: "higher-ground",
  },

  // Photos that rotate on the home page. Leave [] to use each project's cover.
  // Wide (landscape) photos work best here.
  homeImages: [
    "photos/higher-ground/matterhorn-larches.jpg",
    "photos/characters/riders.jpg",
    "photos/structure/brutalist.jpg",
    "photos/higher-ground/peak-lenticular.jpg",
    "photos/higher-ground/snow-ridge.jpg",
  ],

  // Turns off right-click "Save image" on photos. A deterrent, not real protection.
  protectImages: true,

  // Contact form: paste your Web3Forms access key between the quotes.
  // Find it at https://web3forms.com (your dashboard → Access Key).
  // Messages from the contact page are then emailed to you; your address
  // is never shown on the site.
  web3formsKey: "753ae18e-946d-45d4-a5b4-8afe221d0c35",
};

const PROJECTS = [
  {
    slug: "higher-ground",
    title: "Higher Ground",
    year: "",
    description: "",
    cover: "photos/higher-ground/matterhorn-larches.jpg",
    photos: [
      { file: "photos/higher-ground/panorama-color.jpg", caption: "" },
      { file: "photos/higher-ground/matterhorn-reflection.jpg", caption: "" },
      { file: "photos/higher-ground/matterhorn-larches.jpg", caption: "" },
      { file: "photos/higher-ground/matterhorn-clouds.jpg", caption: "" },
      { file: "photos/higher-ground/peak-lenticular.jpg", caption: "" },
      { file: "photos/higher-ground/larch-trail.jpg", caption: "" },
      { file: "photos/higher-ground/snow-forest.jpg", caption: "" },
      { file: "photos/higher-ground/snow-ridge.jpg", caption: "" },
      { file: "photos/higher-ground/panorama-bw.jpg", caption: "" },
    ],
  },
  {
    slug: "structure",
    title: "Structure",
    year: "",
    description: "",
    cover: "photos/structure/brutalist.jpg",
    photos: [
      { file: "photos/structure/brutalist.jpg", caption: "" },
      { file: "photos/structure/sky-slot.jpg", caption: "" },
      { file: "photos/structure/balconies.jpg", caption: "" },
      { file: "photos/structure/orange-door.jpg", caption: "" },
      { file: "photos/structure/pillars.jpg", caption: "" },
      { file: "photos/structure/stair-shadows.jpg", caption: "" },
    ],
  },
  {
    slug: "studio",
    title: "Studio",
    year: "",
    description: "",
    cover: "photos/studio/mascara.jpg",
    photos: [
      { file: "photos/studio/mascara.jpg", caption: "" },
      { file: "photos/studio/watch.jpg", caption: "" },
      { file: "photos/studio/roses.jpg", caption: "" },
      { file: "photos/studio/tangerines.jpg", caption: "" },
      { file: "photos/studio/calla-lily.jpg", caption: "" },
      { file: "photos/studio/yucca.jpg", caption: "" },
      { file: "photos/studio/helmet.jpg", caption: "" },
      { file: "photos/studio/kettle.jpg", caption: "" },
    ],
  },
  {
    slug: "characters",
    title: "Characters",
    year: "",
    description: "",
    cover: "photos/characters/riders.jpg",
    photos: [
      { file: "photos/characters/riders.jpg", caption: "" },
      { file: "photos/characters/balloon-cowboy.jpg", caption: "" },
      { file: "photos/characters/factory.jpg", caption: "" },
      { file: "photos/characters/notebook.jpg", caption: "" },
    ],
  },
  {
    slug: "animals",
    title: "Animals",
    year: "",
    description: "Birds of the shore and the high forest, and one cat.",
    cover: "photos/animals/oystercatcher.jpg",
    photos: [
      { file: "photos/animals/oystercatcher.jpg", caption: "" },
      { file: "photos/animals/jay-pinecones.jpg", caption: "" },
      { file: "photos/animals/jay-lichen.jpg", caption: "" },
      { file: "photos/animals/jay-branch.jpg", caption: "" },
      { file: "photos/animals/cat.jpg", caption: "" },
    ],
  },
  {
    slug: "chromatic",
    title: "Chromatic",
    year: "",
    description: "Landscapes washed in a single color.",
    cover: "photos/chromatic/rainier.jpg",
    photos: [
      { file: "photos/chromatic/rainier.jpg", caption: "" },
      { file: "photos/chromatic/baker.jpg", caption: "" },
    ],
  },
];
