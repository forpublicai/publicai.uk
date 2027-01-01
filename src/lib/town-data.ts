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
/** Street names, where there is room for them */
export const NAMES: [name: string, ...Spot][] = [
  ["Mill Lane", 58, 250], ["High Street", 178, 38], ["Station Road", 528, 318], ["Station", 548, 398],
];
/** Left, top, width and height of each block of houses */
export const HOUSES: Part[] = [
  [20, 228, 34, 18], [66, 272, 28, 20], [20, 282, 32, 18], [158, 222, 30, 20], [156, 268, 26, 18], [252, 222, 26, 18], [286, 270, 34, 18], [338, 272, 30, 18],
  [380, 276, 26, 18], [418, 276, 30, 18], [388, 238, 30, 14], [430, 238, 26, 14], [486, 232, 32, 16], [528, 228, 24, 16], [500, 270, 30, 18],
  [512, 296, 28, 16], [448, 302, 24, 20], [456, 346, 22, 24], [580, 262, 22, 22], [580, 300, 20, 24], [622, 262, 18, 26], [580, 160, 26, 30], [580, 110, 26, 26],
  [526, 232, 24, 10], [100, 146, 30, 22], [156, 138, 28, 24], [98, 196, 30, 22], [158, 178, 34, 12], [200, 212, 24, 16], [90, 352, 28, 22], [146, 346, 32, 22],
  [190, 348, 34, 20], [146, 300, 26, 22], [264, 352, 32, 20], [310, 352, 36, 20], [362, 352, 30, 20], [404, 350, 30, 20], [264, 306, 34, 20], [312, 306, 28, 22],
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
}

/** The corner by the school, with everyone who reported it */
export const CORNER_MAP: StoryMap = { part: [CORNER[0] - 120, CORNER[1] - 56, 240, 112], caption: "Each dot is a report, with no name on it.", hasReports: true };

export interface Place {
  name: string;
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
  { name: "Mill Lane corner", spot: CORNER, text: "26 parents and neighbours are working to make it safe to cross.", place: "public/school-corner", link: "Have your say", project: "school-corner" },
  { name: "Riverside Park", spot: [392, 180], text: "Three new benches are coming. Where should they go?", place: "public/riverside-park", link: "Have your say", project: "riverside-park" },
  { name: "Library", spot: [140, 200], text: "Which evening should it stay open late? And the repair café is here on Saturday.", place: "public/library", link: "Have your say", project: "library" },
  { name: "Bus stop", spot: [492, 250], text: "The 4 and the 9 stop here. What should we press the operator on first?", place: "public/night-bus", link: "Have your say", project: "night-bus" },
  { name: "24 flats planned", spot: [352, 236], text: "A plan for 24 flats and 10 parking spaces. Comments close on 9 June.", place: "services/planning", link: "See the plans", service: "planning" },
  { name: "Town bridge", spot: [144, 98], text: "Still shut to cars.", place: "services/post", link: "The Samplebury Post", service: "post" },
  { name: "Community centre", spot: [128, 322], text: "Lunch club is here on Wednesday.", place: "services/whats-on", link: "What's on", service: "whats-on" },
  { name: "Riverside Surgery", spot: [558, 158], text: "Ask for appointments and repeat prescriptions.", place: "services/surgery", link: "Riverside Surgery", service: "surgery" },
];
