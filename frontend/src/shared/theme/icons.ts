import {
  addCircleOutline,
  chevronBackOutline,
  chevronDownOutline,
  chevronForwardOutline,
  bug,
  bugOutline,
  calendarOutline,
  cameraOutline,
  closeOutline,
  cloudDoneOutline,
  cloudOfflineOutline,
  createOutline,
  filterOutline,
  leaf,
  leafOutline,
  lockClosedOutline,
  logOutOutline,
  optionsOutline,
  peopleOutline,
  personOutline,
  pricetag,
  pricetagOutline,
  pulseOutline,
  removeCircleOutline,
  scanOutline,
  settingsOutline,
  checkmarkCircleOutline,
  swapVerticalOutline,
  trendingDownOutline,
  waterOutline,
} from "ionicons/icons";

/** Authored glyphs in the ionicons format (512 grid, 32px round stroke), for things ionicons has no picture of. */
const glyph = (body: string) =>
  `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512' class='ionicon'>${body}</svg>`;
const LINE =
  "stroke-linecap='round' stroke-linejoin='round' class='ionicon-fill-none ionicon-stroke-width'";

/** A pot with granules heaped over its rim. */
const POT_GRANULES =
  "<circle cx='168' cy='124' r='30'/><circle cx='256' cy='92' r='30'/><circle cx='344' cy='124' r='30'/>";
const potOutline = glyph(
  `<rect x='64' y='184' width='384' height='64' rx='16' ${LINE}/>` +
    `<path d='M112 248l22 170a24 24 0 0 0 24 22h196a24 24 0 0 0 24-22l22-170' ${LINE}/>` +
    POT_GRANULES,
);
const pot = glyph(
  "<rect x='48' y='168' width='416' height='80' rx='24'/>" +
    "<path d='M104 272h304l-20 158a32 32 0 0 1-32 26H156a32 32 0 0 1-32-26Z'/>" +
    POT_GRANULES,
);

/** Three pebbles of different size. */
const pebblesOutline = glyph(
  `<ellipse cx='176' cy='332' rx='120' ry='96' transform='rotate(-10 176 332)' ${LINE}/>` +
    `<circle cx='398' cy='360' r='58' ${LINE}/>` +
    `<circle cx='316' cy='128' r='60' ${LINE}/>`,
);
const pebbles = glyph(
  "<ellipse cx='176' cy='332' rx='136' ry='112' transform='rotate(-10 176 332)'/>" +
    "<circle cx='398' cy='360' r='74'/><circle cx='316' cy='128' r='76'/>",
);

/** One outline family for the whole app. Filled glyphs only mark a selected state. */
export const icons = {
  add: addCircleOutline,
  calendar: calendarOutline,
  camera: cameraOutline,
  plant: leafOutline,
  chevronBack: chevronBackOutline,
  chevronDown: chevronDownOutline,
  chevronForward: chevronForwardOutline,
  close: closeOutline,
  edit: createOutline,
  filter: filterOutline,
  cloudDone: cloudDoneOutline,
  cloudOffline: cloudOfflineOutline,
  water: waterOutline,
  lock: lockClosedOutline,
  logout: logOutOutline,
  profile: personOutline,
  settings: settingsOutline,
  sort: swapVerticalOutline,
  pulse: pulseOutline,
  segmentPublic: peopleOutline,
  segmentPrivate: personOutline,
  discount: trendingDownOutline,
  statusOk: checkmarkCircleOutline,
  tune: optionsOutline,
  zoomIn: addCircleOutline,
  zoomOut: removeCircleOutline,
  zoomReset: scanOutline,
} as const;

export type NavDestination = "plants" | "substrates" | "components" | "sales" | "debug";

export const navIcons: Record<NavDestination, { idle: string; selected: string }> = {
  plants: { idle: leafOutline, selected: leaf },
  substrates: { idle: potOutline, selected: pot },
  components: { idle: pebblesOutline, selected: pebbles },
  sales: { idle: pricetagOutline, selected: pricetag },
  debug: { idle: bugOutline, selected: bug },
};
