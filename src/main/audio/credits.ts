/** Who made what players hear. Required by the licences; `assets/audio/ATTRIBUTION.md` has the sources in full. The words are in the `home` catalog under `home.credits.work.<id>`. */
export interface CreditLicence {
  readonly text: string;
  readonly url?: string;
}

export interface AudioCredit {
  readonly id:
    "airplane" | "cannon" | "dragon" | "memories" | "shadows" | "thanks" | "typewriter" | "unraveling" | "whistle";
  readonly licence: CreditLicence;
  readonly url?: string;
}

export interface CreditSection {
  readonly cards: readonly AudioCredit[];
  readonly key: "effects" | "music";
}

const ccBy4 = { text: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" };
const ccBy3 = { text: "CC BY 3.0", url: "https://creativecommons.org/licenses/by/3.0/" };
const buckley = "https://www.scottbuckley.com.au";

export const credits: readonly CreditSection[] = [
  {
    cards: [
      { id: "shadows", licence: ccBy4, url: buckley },
      { id: "memories", licence: ccBy4, url: buckley },
      { id: "dragon", licence: ccBy4, url: buckley },
      { id: "unraveling", licence: ccBy4, url: buckley }
    ],
    key: "music"
  },
  {
    cards: [
      { id: "whistle", licence: ccBy4, url: "https://commons.wikimedia.org/wiki/File:WWS_SteamWhistle.ogg" },
      { id: "typewriter", licence: ccBy4, url: "https://commons.wikimedia.org/wiki/File:WWS_Typewriter.ogg" },
      { id: "airplane", licence: ccBy4, url: "https://freesound.org/people/daveincamas/sounds/43807/" },
      { id: "cannon", licence: ccBy3, url: "https://freesound.org/people/Aegersum/sounds/345844/" },
      { id: "thanks", licence: { text: "CC0 (public domain)" } }
    ],
    key: "effects"
  }
];
