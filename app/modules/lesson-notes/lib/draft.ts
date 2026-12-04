import { MAX_NOTE_LENGTH } from "~/lib/notes";

export type NoteDraftInput = {
  /** What is in the text box now. */
  draft: string;
  /** The body last saved, or null when the Student has no note yet. */
  savedBody: string | null;
  saving: boolean;
  /** The error the last save came back with, if any. */
  error?: string;
};

export type NoteDraftStatus =
  | { kind: "saving" }
  | { kind: "error"; message: string }
  | { kind: "too-long" }
  | { kind: "unsaved" }
  | { kind: "saved" }
  | { kind: "empty" };

export type NoteDraft = {
  length: number;
  max: number;
  tooLong: boolean;
  canSave: boolean;
  status: NoteDraftStatus;
};

export function describeDraft({
  draft,
  savedBody,
  saving,
  error,
}: NoteDraftInput): NoteDraft {
  // The save action trims before it checks and stores, so judge the draft
  // the way the server will see it.
  const body = draft.trim();
  const length = body.length;
  const tooLong = length > MAX_NOTE_LENGTH;
  const empty = length === 0;
  const dirty = body !== (savedBody ?? "");

  return {
    length,
    max: MAX_NOTE_LENGTH,
    tooLong,
    canSave: !saving && !empty && !tooLong && dirty,
    status: statusOf({ saving, error, tooLong, dirty, savedBody }),
  };
}

function statusOf({
  saving,
  error,
  tooLong,
  dirty,
  savedBody,
}: {
  saving: boolean;
  error?: string;
  tooLong: boolean;
  dirty: boolean;
  savedBody: string | null;
}): NoteDraftStatus {
  if (saving) return { kind: "saving" };
  if (tooLong) return { kind: "too-long" };
  // The error belongs to text that failed to save; once the text matches the
  // saved note again, it no longer applies.
  if (error && dirty) return { kind: "error", message: error };
  if (dirty) return { kind: "unsaved" };
  if (savedBody !== null) return { kind: "saved" };
  return { kind: "empty" };
}
