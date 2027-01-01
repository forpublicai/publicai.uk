// Samplebury, drawn by hand, as there is no such town. Everything is placed on a sheet 640 wide and 420 high.

export type Spot = [x: number, y: number];
/** The part of the sheet to show: left, top, width and height */
export type Part = [x: number, y: number, width: number, height: number];

export const WHOLE: Part = [0, 0, 640, 420];

export const RIVER = "M-10 132C80 92 190 88 290 118S470 132 650 58";
export const PARK = "M300 146C360 156 440 148 522 120L532 214C450 230 372 230 306 224Z";
export const RAILWAY = "M-10 408C200 396 420 398 650 380";
export const STREETS = {
  "Mill Lane": "M-10 268C120 262 200 250 280 258S480 264 650 240",
  "High Street": "M152 -10C146 60 142 120 140 190S132 330 120 430",
  "Station Road": "M470 259C478 300 490 345 502 390",
};
export const LANES = [
  "M140 190C220 196 282 206 330 259",
  "M232 254C236 300 242 350 252 430",
  "M128 330C250 342 380 338 486 332",
  "M566 250C560 200 556 150 560 92",
  "M612 246C598 310 600 380 612 430",
  "M140 60C70 56 30 60 -10 66",
];
/** A path through the park, its pond, and its trees and others about the town: across, down and how wide */
export const PATH = "M306 206C350 176 420 214 526 150M392 180C384 168 378 160 372 153";
export const POND: Part = [456, 184, 22, 9];
export const TREES: [...Spot, number][] = [
  [316, 160, 6], [330, 168, 5], [322, 186, 6], [344, 158, 5], [338, 212, 6], [358, 216, 5], [412, 158, 6], [426, 164, 5], [440, 152, 6], [410, 214, 5], [428, 208, 6],
  [486, 138, 6], [500, 146, 5], [504, 190, 6], [514, 176, 5], [492, 206, 6], [470, 152, 5], [366, 192, 5], [30, 150, 6], [44, 160, 5], [60, 152, 6], [36, 176, 5], [200, 150, 5], [214, 158, 6],
  [240, 146, 5], [256, 158, 6], [218, 178, 5], [620, 130, 6], [610, 150, 5], [626, 190, 6], [608, 206, 5], [226, 96, 5], [250, 84, 6], [366, 110, 5], [384, 108, 6], [50, 320, 6], [34, 340, 5], [62, 346, 6], [40, 366, 5],
  [200, 378, 5], [290, 384, 6], [420, 384, 5], [560, 348, 6], [574, 360, 5], [556, 368, 5],
];
/** Open ground at the edge of the town */
export const GREENS = ["M-10 136C30 122 60 116 96 112L92 196C50 200 20 206 -10 210Z", "M-10 312C30 306 60 306 84 312L88 388C50 394 20 396 -10 398Z", "M590 92C610 84 630 76 650 68L650 220C630 226 612 226 600 222Z"];
/** The buildings people go to, which stand out from the houses */
export const LANDMARKS: Part[] = [[106, 192, 26, 18], [96, 312, 28, 20], [524, 146, 30, 22], [190, 273, 32, 17], [520, 392, 56, 9], [344, 228, 24, 16], [362, 352, 30, 20], [448, 312, 24, 18]];
/** Street names, where there is room for them */
export const NAMES: [name: string, ...Spot][] = [
  ["Mill Lane", 82, 248], ["High Street", 192, 22], ["Station Road", 528, 318], ["Station", 548, 380], ["School", 206, 300],
];
/** What makes it this town and no other. The last of each says if it waits for a map with room for it */
export const SIGHTS: [name: string, ...Spot, isWideOnly?: boolean][] = [
  ["River Dawdle", 268, 112], ["Gravy Lane", 306, 332], ["Wonky Bridge", 86, 92, true], ["Duck Parliament", 456, 203, true],
  ["The Nervous Badger", 377, 382, true], ["Giant marrows", 74, 362, true], ["Café, any day now", 436, 300, true],
];
/** The bridge's two sides. They don't quite agree */
export const BRIDGE = "M133 82L135 114M153 79L149 111";
/** Left, top, width and height of each block of houses */
export const HOUSES: Part[] = [
  [20, 228, 34, 18], [66, 272, 28, 20], [20, 282, 32, 18], [158, 222, 30, 20], [156, 268, 26, 18], [252, 222, 26, 18], [286, 270, 34, 18], [338, 272, 30, 18],
  [380, 276, 26, 18], [418, 276, 30, 18], [388, 238, 30, 14], [430, 238, 26, 14], [486, 232, 32, 16], [528, 228, 24, 16], [500, 270, 30, 18],
  [512, 296, 28, 16], [456, 346, 22, 24], [580, 262, 22, 22], [580, 300, 20, 24], [622, 262, 18, 26], [580, 160, 26, 30], [580, 110, 26, 26],
  [100, 146, 30, 22], [156, 138, 28, 24], [98, 196, 30, 22], [158, 178, 34, 12], [90, 352, 28, 22], [146, 346, 32, 22],
  [190, 348, 34, 20], [146, 300, 26, 22], [264, 352, 32, 20], [310, 352, 36, 20], [404, 350, 30, 20], [264, 306, 34, 20], [312, 306, 28, 22],
  [354, 308, 34, 20], [400, 306, 30, 22], [170, 20, 30, 22], [100, 20, 30, 24], [60, 28, 28, 20], [20, 74, 32, 18], [68, 70, 28, 14], [20, 28, 26, 20],
  [200, 46, 34, 18], [250, 60, 30, 18], [170, 60, 22, 16], [330, 60, 40, 22], [390, 72, 32, 20], [440, 60, 34, 20], [500, 42, 30, 18], [582, 20, 30, 20],
];

/** Where someone lives, from the street in their address */
export const homeOf = (area: string): Spot | undefined => ({ "Mill Lane": [404, 261] as Spot, "Station Road": [481, 315] as Spot })[area.split(",")[0]];

export const CORNER: Spot = [233, 254];
/** Spread around the corner and up the streets that meet there, the same each time */
export const REPORTS: Spot[] = Array.from({ length: 31 }, (_, i) => {
  const far = 5 * Math.sqrt(i + 1);
  return [CORNER[0] + far * 1.25 * Math.cos(i * 2.4), CORNER[1] + far * 0.62 * Math.sin(i * 2.4)];
});

export interface StoryMap {
  part: Part;
  caption: string;
  /** A street to mark */
  street?: keyof typeof STREETS;
  /** Shows each report of the corner by the school */
  hasReports?: boolean;
  /** The project it is about, whose own pin would cover what it shows */
  project?: string;
}

/** The corner by the school, with everyone who reported it */
export const CORNER_MAP: StoryMap = { part: [CORNER[0] - 120, CORNER[1] - 56, 240, 112], caption: "Each dot is a report, with no name on it.", hasReports: true, project: "school-corner" };

/** What each pin shows, drawn on a square of 24 */
export const ICONS = {
  crossing: "M13.5 5.2a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4M8 12l1.5-4L13 7.5l2 3.5 3 1M12.5 8l-1 6 3 3 1 5M11.5 14l-1 4-3 4",
  tree: "M12 22v-9M12 17l3.5-3M12 14c-5 1.5-7.5-1-7-4 .3-1.7 1.5-2.5 2.5-2.7C7.5 4 9.5 2 12 2s4.5 2 4.5 5.3c1 .2 2.2 1 2.5 2.7.5 3-2 5.5-7 4",
  book: "M12 6.5C9.5 4.5 6 4 3 4.5v14c3-.5 6.5 0 9 2 2.5-2 6-2.5 9-2v-14c-3-.5-6.5 0-9 2zM12 6.5v14",
  bus: "M5 4h14v13H5zM5 11.5h14M7.5 17v3M16.5 17v3M8.2 14.3h.01M15.8 14.3h.01",
  flats: "M4 21V8h7M11 21V3h9v18M2 21h20M7.5 12v.01M7.5 16v.01M15.5 7.5v.01M15.5 12v.01M15.5 16.5v.01",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.5a3.3 3.3 0 0 1 0 6.2M18 14.5c2.2.8 3.5 2.7 3.5 5.5",
  cross: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",
};

export interface Place {
  name: string;
  /** What its pin says */
  short: string;
  icon: keyof typeof ICONS;
  spot: Spot;
  text: string;
  /** Where it leads */
  place: string;
  link: string;
  /** What it depends on, to be there at all */
  project?: string;
  service?: string;
}

export const TOWN: Place[] = [
  { name: "Mill Lane corner", short: "Crossing", icon: "crossing", spot: CORNER, text: "26 parents and neighbours are working to make it safe to cross.", place: "public/school-corner", link: "Have your say", project: "school-corner" },
  { name: "Riverside Park", short: "Park", icon: "tree", spot: [392, 180], text: "Three new benches are coming. Where should they go? The ducks have views.", place: "public/riverside-park", link: "Have your say", project: "riverside-park" },
  { name: "Library", short: "Library", icon: "book", spot: [140, 200], text: "Which evening should it stay open late? And the repair café is here on Saturday. Bring a toaster.", place: "public/library", link: "Have your say", project: "library" },
  { name: "Bus stop", short: "Buses", icon: "bus", spot: [492, 250], text: "The 4 and the 9 stop here, usually together. What should we press the operator on first?", place: "public/night-bus", link: "Have your say", project: "night-bus" },
  { name: "24 flats planned", short: "24 flats", icon: "flats", spot: [334, 236], text: "A plan for 24 flats and 10 parking spaces. Comments close on 9 June.", place: "services/planning", link: "See the plans", service: "planning" },
  { name: "Community centre", short: "Lunch club", icon: "people", spot: [128, 322], text: "Lunch club is here on Wednesday. Seconds are expected.", place: "services/whats-on", link: "What's on", service: "whats-on" },
  { name: "Riverside Surgery", short: "Surgery", icon: "cross", spot: [558, 158], text: "Ask for appointments and repeat prescriptions.", place: "services/surgery", link: "Riverside Surgery", service: "surgery" },
];

/** What someone has asked for at a spot on the map. Everyone sees it, and nobody sees who it was */
export interface Ask {
  id: string;
  spot: Spot;
  text: string;
  backers: number;
}

export const ASKS: Ask[] = [
  { id: "ducks", spot: [480, 176], text: "A duck crossing sign, before someone brakes too hard for Gerald.", backers: 41 },
  { id: "bridge", spot: [158, 90], text: "Please don't straighten the bridge. We like it.", backers: 63 },
  { id: "light", spot: [282, 334], text: "The streetlight by number 9 has been off since Easter.", backers: 17 },
  { id: "puddle", spot: [66, 288], text: "The puddle by the kerb is now old enough to vote.", backers: 52 },
];

const NEAR: [name: string, ...Spot][] = [
  ["Mill Lane", 50, 268], ["Mill Lane", 200, 254], ["Mill Lane", 290, 258], ["Mill Lane", 404, 260], ["Mill Lane", 620, 246], ["the High Street", 148, 30], ["the High Street", 126, 290], ["the High Street", 122, 390],
  ["Station Road", 480, 305], ["the station", 548, 392], ["Gravy Lane", 200, 337], ["Gravy Lane", 306, 340], ["Gravy Lane", 420, 336], ["the school", 206, 286], ["the library", 140, 196],
  ["the park", 340, 180], ["the park", 410, 190], ["the duck pond", 456, 184], ["the Wonky Bridge", 142, 98], ["the River Dawdle", 30, 118], ["the River Dawdle", 268, 112], ["the River Dawdle", 400, 128], ["the River Dawdle", 580, 88],
  ["the Nervous Badger", 377, 366], ["the giant marrows", 46, 350], ["the surgery", 558, 158], ["the community centre", 108, 322],
];
/** The nearest thing with a name */
export const near = ([x, y]: Spot) => NEAR.toSorted((a, b) => Math.hypot(a[1] - x, a[2] - y) - Math.hypot(b[1] - x, b[2] - y))[0][0];
