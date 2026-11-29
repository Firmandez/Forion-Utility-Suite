import type { HashResultResponse } from "../../types/app";
import type {
  DualFileHashComparison,
  HashAlgorithm,
  HashCompareState,
} from "./hash-checker.types";

export const HASH_PROGRESS_EVENT = "hash-progress";

export function getBaseName(path: string) {
  return path.split(/[/\\]/).pop() || path;
}

export function normalizeHashInput(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, "");
}

export function compareReferenceHash(referenceHash: string, result?: HashResultResponse): HashCompareState {
  const normalizedInput = normalizeHashInput(referenceHash);

  if (!normalizedInput || !result) {
    return {
      status: "idle",
      normalizedInput,
      matches: { md5: false, sha1: false, sha256: false },
    };
  }

  const matches = {
    md5: normalizedInput === result.md5.toLowerCase(),
    sha1: normalizedInput === result.sha1.toLowerCase(),
    sha256: normalizedInput === result.sha256.toLowerCase(),
  };

  const matchedAlgorithm = (Object.entries(matches).find(([, value]) => value)?.[0] ?? undefined) as
    | HashAlgorithm
    | undefined;

  return {
    status: matchedAlgorithm ? "match" : "not-match",
    normalizedInput,
    matchedAlgorithm,
    matches,
  };
}

export function compareFileHashes(
  resultA?: HashResultResponse,
  resultB?: HashResultResponse,
): DualFileHashComparison {
  if (!resultA || !resultB) {
    return {
      status: "idle",
      matches: { md5: false, sha1: false, sha256: false },
      allMatch: false,
    };
  }

  const matches: Record<HashAlgorithm, boolean> = {
    md5: resultA.md5.toLowerCase() === resultB.md5.toLowerCase(),
    sha1: resultA.sha1.toLowerCase() === resultB.sha1.toLowerCase(),
    sha256: resultA.sha256.toLowerCase() === resultB.sha256.toLowerCase(),
  };

  const allMatch = matches.md5 && matches.sha1 && matches.sha256;
  return {
    status: allMatch ? "match" : "mismatch",
    matches,
    allMatch,
  };
}

export function describeComparison(compareState: HashCompareState) {
  if (compareState.status === "idle") {
    return "Enter a reference hash to check for a match.";
  }

  if (compareState.status === "match" && compareState.matchedAlgorithm) {
    return `Reference hash matches ${compareState.matchedAlgorithm.toUpperCase()}.`;
  }

  return "Reference hash does not match this file's MD5, SHA1, or SHA256 digest.";
}
