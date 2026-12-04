import {
  describeDraft,
  type NoteDraft,
  type NoteDraftInput,
} from "./lib/draft";

export type { NoteDraft, NoteDraftInput, NoteDraftStatus } from "./lib/draft";

/**
 * Everything the lesson note editor shows about the text being typed: the
 * character count against the limit, whether Save is allowed, and one status
 * (saving, unsaved, saved, …) for the line under the box.
 */
export function noteDraft(input: NoteDraftInput): NoteDraft {
  return describeDraft(input);
}
