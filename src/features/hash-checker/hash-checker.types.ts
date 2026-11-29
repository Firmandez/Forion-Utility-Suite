export type HashAlgorithm = "md5" | "sha1" | "sha256";
export type HashCheckerStatus = "idle" | "loading" | "ready" | "error";
export type HashCheckerMode = "verify" | "compare";

export interface HashCompareState {
  status: "idle" | "match" | "not-match";
  normalizedInput: string;
  matchedAlgorithm?: HashAlgorithm;
  matches: Record<HashAlgorithm, boolean>;
}

export interface DualFileHashComparison {
  status: "idle" | "match" | "mismatch";
  matches: Record<HashAlgorithm, boolean>;
  allMatch: boolean;
}
