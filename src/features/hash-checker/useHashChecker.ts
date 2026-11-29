import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { startTransition, useEffect, useEffectEvent, useRef, useState } from "react";
import { notify } from "@/components/ui/Toast";
import { copyText } from "@/lib/clipboard";
import { generateHash } from "@/lib/tauri";
import type { AppBootstrapState, HashProgressResponse, HashResultResponse } from "@/types/app";
import type { HashCheckerMode, HashCheckerStatus } from "./hash-checker.types";
import { getBaseName, HASH_PROGRESS_EVENT } from "./hash-checker.utils";

interface HashSlotState {
  selectedFilePath?: string;
  selectedFileName?: string;
  result?: HashResultResponse;
  status: HashCheckerStatus;
  progressPercent: number;
  progressStatus: string;
  errorMessage?: string;
}

interface HashCheckerState extends HashSlotState {
  mode: HashCheckerMode;
  referenceHash: string;
  isWindowDragActive: boolean;
  fileB: HashSlotState;
}

type HashSlotKey = "A" | "B";

function createEmptySlot(statusLabel = "Waiting for file"): HashSlotState {
  return {
    status: "idle",
    progressPercent: 0,
    progressStatus: statusLabel,
  };
}

export function useHashChecker(bootstrap: AppBootstrapState) {
  const isDesktopRuntime = bootstrap.source === "rust";
  const activeFilePathRef = useRef<string | undefined>(undefined);
  const activeFilePathBRef = useRef<string | undefined>(undefined);
  const selectedFileAPathRef = useRef<string | undefined>(undefined);
  const selectedFileBPathRef = useRef<string | undefined>(undefined);
  const modeRef = useRef<HashCheckerMode>("verify");

  const [state, setState] = useState<HashCheckerState>({
    mode: "verify",
    referenceHash: "",
    isWindowDragActive: false,
    ...createEmptySlot(),
    fileB: createEmptySlot(),
  });

  modeRef.current = state.mode;
  selectedFileAPathRef.current = state.selectedFilePath;
  selectedFileBPathRef.current = state.fileB.selectedFilePath;

  const updateSlotState = (
    slot: HashSlotKey,
    updater: (prev: HashSlotState) => HashSlotState,
  ) => {
    setState((current) => {
      if (slot === "A") {
        const nextSlot = updater({
          selectedFilePath: current.selectedFilePath,
          selectedFileName: current.selectedFileName,
          result: current.result,
          status: current.status,
          progressPercent: current.progressPercent,
          progressStatus: current.progressStatus,
          errorMessage: current.errorMessage,
        });
        return { ...current, ...nextSlot };
      }
      return {
        ...current,
        fileB: updater(current.fileB),
      };
    });
  };

  const applySelectedFileForSlot = useEffectEvent(
    (slot: HashSlotKey, filePath: string, source: "picker" | "drop") => {
      if (slot === "A") {
        selectedFileAPathRef.current = filePath;
      } else {
        selectedFileBPathRef.current = filePath;
      }

      startTransition(() => {
        updateSlotState(slot, () => ({
          selectedFilePath: filePath,
          selectedFileName: getBaseName(filePath),
          result: undefined,
          status: "idle",
          progressPercent: 0,
          progressStatus: "Ready to generate hashes",
          errorMessage: undefined,
        }));
      });

      const slotPrefix = modeRef.current === "compare" ? `File ${slot}: ` : "";
      notify.success(
        source === "drop" ? "Dropped file selected" : "File selected",
        `${slotPrefix}${getBaseName(filePath)} is ready to check.`,
      );
    },
  );

  const pickFileForSlot = useEffectEvent(async (slot: HashSlotKey) => {
    if (!isDesktopRuntime) {
      notify.error("Open the desktop app", "File selection is available when Forion is opened as a desktop app.");
      return;
    }

    try {
      const selection = await open({
        title: slot === "B" ? "Choose second file to compare" : "Choose file for hashing",
        multiple: false,
        directory: false,
      });

      if (typeof selection === "string") {
        applySelectedFileForSlot(slot, selection, "picker");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not open file picker.";
      notify.error("File selection failed", message);
    }
  });

  const clearSlotSelection = useEffectEvent((slot: HashSlotKey) => {
    if (slot === "A") {
      activeFilePathRef.current = undefined;
      selectedFileAPathRef.current = undefined;
    } else {
      activeFilePathBRef.current = undefined;
      selectedFileBPathRef.current = undefined;
    }

    startTransition(() => {
      updateSlotState(slot, () => createEmptySlot());
    });
    notify.info(
      "Selection cleared",
      slot === "B" ? "File B selection and hashes cleared." : "Target file and digest results have been cleared.",
    );
  });

  const setMode = useEffectEvent((mode: HashCheckerMode) => {
    startTransition(() => {
      setState((current) => ({ ...current, mode }));
    });
  });

  const setReferenceHash = useEffectEvent((value: string) => {
    startTransition(() => {
      setState((current) => ({ ...current, referenceHash: value }));
    });
  });

  const runHashForSlot = useEffectEvent(
    async (slot: HashSlotKey, explicitPath?: string): Promise<HashResultResponse | undefined> => {
      const targetPath =
        explicitPath ?? (slot === "A" ? state.selectedFilePath : state.fileB.selectedFilePath);

      if (!targetPath) {
        notify.error(
          "No file selected",
          `Choose or drop ${slot === "B" ? "File B" : "a file"} before generating hashes.`,
        );
        return undefined;
      }

      if (!isDesktopRuntime) {
        notify.error("Open the desktop app", "Hash Checker is available when Forion is opened as a desktop app.");
        return undefined;
      }

      if (slot === "A") {
        activeFilePathRef.current = targetPath;
      } else {
        activeFilePathBRef.current = targetPath;
      }

      startTransition(() => {
        updateSlotState(slot, (prev) => ({
          ...prev,
          status: "loading",
          result: undefined,
          progressPercent: 0,
          progressStatus: "Preparing hashes",
          errorMessage: undefined,
        }));
      });

      try {
        const result = await generateHash(targetPath);
        startTransition(() => {
          updateSlotState(slot, (prev) => ({
            ...prev,
            result,
            status: "ready",
            progressPercent: 100,
            progressStatus: "Hashing finished",
            errorMessage: undefined,
          }));
        });
        return result;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Hash generation could not be processed.";
        startTransition(() => {
          updateSlotState(slot, (prev) => ({
            ...prev,
            status: "error",
            progressStatus: "Hashing failed",
            errorMessage: message,
          }));
        });
        notify.error(`File ${slot} hashing failed`, message);
        return undefined;
      }
    },
  );

  const runHash = useEffectEvent(async () => {
    const res = await runHashForSlot("A");
    if (res) {
      notify.success("Hashes generated", `${res.fileName} was processed with MD5, SHA1, and SHA256.`);
    }
  });

  const runCompareBoth = useEffectEvent(async () => {
    if (!state.selectedFilePath || !state.fileB.selectedFilePath) {
      notify.error("Select both files", "Choose File A and File B before comparing.");
      return;
    }

    const [resA, resB] = await Promise.all([
      runHashForSlot("A", state.selectedFilePath),
      runHashForSlot("B", state.fileB.selectedFilePath),
    ]);

    if (resA && resB) {
      const matched =
        resA.md5.toLowerCase() === resB.md5.toLowerCase() &&
        resA.sha1.toLowerCase() === resB.sha1.toLowerCase() &&
        resA.sha256.toLowerCase() === resB.sha256.toLowerCase();
      if (matched) {
        notify.success("Files match", "MD5, SHA1, and SHA256 digests are identical.");
      } else {
        notify.info("Files differ", "Digests between File A and File B do not match.");
      }
    }
  });

  const resetCompare = useEffectEvent(() => {
    activeFilePathRef.current = undefined;
    activeFilePathBRef.current = undefined;
    selectedFileAPathRef.current = undefined;
    selectedFileBPathRef.current = undefined;
    startTransition(() => {
      setState((current) => ({
        ...current,
        ...createEmptySlot(),
        fileB: createEmptySlot(),
      }));
    });
    notify.info("Comparison reset", "Both file slots have been cleared.");
  });

  const copyHashValue = useEffectEvent(async (label: string, value?: string) => {
    if (!value) {
      notify.error("Hash not available", "Run file hashing before copying a digest.");
      return;
    }

    try {
      await copyText(value);
      notify.success(`${label} copied`, "Digest copied to the clipboard.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Clipboard is not available.";
      notify.error("Copy failed", message);
    }
  });

  useEffect(() => {
    if (!isDesktopRuntime) {
      return;
    }

    const window = getCurrentWindow();
    let disposed = false;
    let unlistenDragDrop: (() => void) | undefined;
    let unlistenProgress: (() => void) | undefined;

    void window.onDragDropEvent((event) => {
      if (event.payload.type === "enter" || event.payload.type === "over") {
        startTransition(() => {
          setState((current) => ({ ...current, isWindowDragActive: true }));
        });
        return;
      }

      if (event.payload.type === "leave") {
        startTransition(() => {
          setState((current) => ({ ...current, isWindowDragActive: false }));
        });
        return;
      }

      if (event.payload.type === "drop") {
        startTransition(() => {
          setState((current) => ({ ...current, isWindowDragActive: false }));
        });

        const paths = event.payload.paths;
        if (modeRef.current === "compare" && paths.length >= 2) {
          applySelectedFileForSlot("A", paths[0], "drop");
          applySelectedFileForSlot("B", paths[1], "drop");
        } else if (paths[0]) {
          const targetSlot: HashSlotKey =
            modeRef.current === "compare" &&
            selectedFileAPathRef.current &&
            !selectedFileBPathRef.current
              ? "B"
              : "A";
          applySelectedFileForSlot(targetSlot, paths[0], "drop");
        }
      }
    }).then((unlisten) => {
      if (disposed) {
        unlisten();
        return;
      }

      unlistenDragDrop = unlisten;
    });

    void window.listen<HashProgressResponse>(HASH_PROGRESS_EVENT, ({ payload }) => {
      const matchA = Boolean(activeFilePathRef.current && payload.filePath === activeFilePathRef.current);
      const matchB = Boolean(activeFilePathBRef.current && payload.filePath === activeFilePathBRef.current);
      if (!matchA && !matchB) {
        return;
      }

      startTransition(() => {
        setState((current) => {
          let next = current;
          if (matchA) {
            next = {
              ...next,
              progressPercent: payload.progressPercent,
              progressStatus: payload.status,
            };
          }
          if (matchB) {
            next = {
              ...next,
              fileB: {
                ...next.fileB,
                progressPercent: payload.progressPercent,
                progressStatus: payload.status,
              },
            };
          }
          return next;
        });
      });
    }).then((unlisten) => {
      if (disposed) {
        unlisten();
        return;
      }

      unlistenProgress = unlisten;
    });

    return () => {
      disposed = true;
      unlistenDragDrop?.();
      unlistenProgress?.();
    };
  }, [isDesktopRuntime]);

  return {
    ...state,
    isDesktopRuntime,
    setMode: (mode: HashCheckerMode) => setMode(mode),
    pickFile: () => void pickFileForSlot("A"),
    pickFileB: () => void pickFileForSlot("B"),
    clearSelection: () => clearSlotSelection("A"),
    clearSelectionB: () => clearSlotSelection("B"),
    setReferenceHash: (value: string) => setReferenceHash(value),
    runHash: () => void runHash(),
    runHashB: () => void runHashForSlot("B"),
    runCompareBoth: () => void runCompareBoth(),
    resetCompare: () => resetCompare(),
    copyHashValue: (label: string, value?: string) => void copyHashValue(label, value),
  };
}
