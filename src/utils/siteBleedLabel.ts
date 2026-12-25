// src/utils/siteBleedLabel.ts
import type { SiteBleed } from "../types/shot";

/** The question's name wherever it appears: the log sheet, See this shot and
 *  the History filter. Named for the shot site every time, so it can't be read
 *  as the opt-in "Bleeding" question, which is about periods and spotting. */
export const SITE_BLEED_NAME = "Bleeding at the shot site";

const ANSWERS: Record<SiteBleed, string> = {
  none: "None",
  drop: "A drop",
  more: "More than a drop",
};

/** An answer under the question's name, which says what it is about. */
export function siteBleedLabel(answer: SiteBleed): string {
  return ANSWERS[answer];
}

const SENTENCES: Record<SiteBleed, string> = {
  none: "No bleeding at the shot site",
  drop: "Bled a drop at the shot site",
  more: "Bled more than a drop at the shot site",
};

/** The answer on its own, as a line on a shot in History. */
export function siteBleedSentence(answer: SiteBleed): string {
  return SENTENCES[answer];
}
