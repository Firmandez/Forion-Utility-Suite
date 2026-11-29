import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

let tempDir;
let pdfUtils;
let ytUtils;
let imageUtils;
let hashUtils;
let netUtils;

async function compileAndLoad(relativePath, outName) {
  const outfile = path.join(tempDir, outName);
  await build({
    entryPoints: [path.join(rootDir, relativePath)],
    outfile,
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node20",
    alias: {
      "@": path.join(rootDir, "src"),
    },
    logLevel: "silent",
  });
  return import(pathToFileURL(outfile).href);
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "forion-v090-tests-"));
  [pdfUtils, ytUtils, imageUtils, hashUtils, netUtils] = await Promise.all([
    compileAndLoad("src/features/pdf-tools/pdf-tools.utils.ts", "pdf-tools.utils.mjs"),
    compileAndLoad("src/features/youtube-downloader/youtube-downloader.utils.ts", "youtube-downloader.utils.mjs"),
    compileAndLoad("src/features/image-converter/image-converter.utils.ts", "image-converter.utils.mjs"),
    compileAndLoad("src/features/hash-checker/hash-checker.utils.ts", "hash-checker.utils.mjs"),
    compileAndLoad("src/features/network-toolkit/network-toolkit.utils.ts", "network-toolkit.utils.mjs"),
  ]);
});

after(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("PDF validatePageRangeInput accepts valid syntax and rejects malformed tokens", () => {
  assert.deepEqual(pdfUtils.validatePageRangeInput("1-5, 8, 12-15"), {
    validPages: [1, 2, 3, 4, 5, 8, 12, 13, 14, 15],
  });
  assert.deepEqual(pdfUtils.validatePageRangeInput("3"), { validPages: [3] });
  assert.ok(pdfUtils.validatePageRangeInput("   ").error);
  assert.ok(pdfUtils.validatePageRangeInput("0, 2").error);
  assert.ok(pdfUtils.validatePageRangeInput("8-3").error);
  assert.ok(pdfUtils.validatePageRangeInput("1-").error);
  assert.ok(pdfUtils.validatePageRangeInput("1, foo").error);
});

test("YouTube quality extractor builds descending unique choices with size hints and falls back cleanly", () => {
  const choices = ytUtils.extractAvailableVideoQualities([
    { formatId: "136", ext: "mp4", resolution: "1280x720", height: 720, filesize: 12_000_000, vcodec: "avc1" },
    { formatId: "137", ext: "mp4", resolution: "1920x1080", height: 1080, filesize: 31_457_280, vcodec: "avc1" },
    { formatId: "140", ext: "m4a", resolution: "audio only", filesize: 3_000_000, vcodec: "none" },
    { formatId: "401", ext: "mp4", resolution: "3840x2160", vcodec: "av01" },
  ]);

  assert.equal(choices[0].value, "best");
  assert.deepEqual(
    choices.slice(1).map((c) => c.value),
    ["2160", "1080", "720"],
  );
  assert.ok(choices[2].label.includes("1080p"));
  assert.ok(choices[2].label.includes("30.0 MB"));
  assert.equal(ytUtils.getMaxVideoResolutionLabel(null), null);
  assert.equal(ytUtils.extractAvailableVideoQualities([]).length, 7);
});

test("YouTube batch URL parser deduplicates, validates protocols, and caps at 100 entries", () => {
  const lines = [
    "https://www.youtube.com/watch?v=1",
    "https://www.youtube.com/watch?v=1",
    "ftp://invalid.example.com/file",
    "not a url",
    ...Array.from({ length: 105 }, (_, i) => `https://www.youtube.com/watch?v=x${i}`),
  ];

  const parsed = ytUtils.parseBatchUrls(lines.join("\n"));
  assert.equal(parsed.validUrls.length, 100);
  assert.equal(parsed.invalidLines.length, 2);
  assert.equal(parsed.cappedCount, 6);
});

test("YouTube subtitle language validator accepts safe codes and rejects flag injection", () => {
  assert.equal(ytUtils.validateSubtitleLanguage("en"), null);
  assert.equal(ytUtils.validateSubtitleLanguage("en,id,zh-Hans"), null);
  assert.equal(ytUtils.validateSubtitleLanguage("all"), null);
  assert.ok(ytUtils.validateSubtitleLanguage(""));
  assert.ok(ytUtils.validateSubtitleLanguage("--exec"));
  assert.ok(ytUtils.validateSubtitleLanguage("-en"));
  assert.ok(ytUtils.validateSubtitleLanguage("en,-exec"));
  assert.ok(ytUtils.validateSubtitleLanguage("en.*"));
  assert.ok(ytUtils.validateSubtitleLanguage("en;rm -rf /"));
  assert.ok(ytUtils.validateSubtitleLanguage("../secret"));
  assert.ok(ytUtils.validateSubtitleLanguage("a".repeat(33)));
});

test("Image Converter presets configure options and stripOnly skips size/quality errors", () => {
  const cleanPreset = imageUtils.IMAGE_EXPORT_PRESETS.find((p) => p.id === "privacy-clean-only");
  assert.ok(cleanPreset);

  const applied = imageUtils.applyImageExportPreset("avif", cleanPreset);
  assert.equal(applied.outputFormat, "avif");
  assert.equal(applied.stripOnly, true);
  assert.equal(applied.stripMetadata, true);

  const validation = imageUtils.validateImageConversion({
    files: [{ path: "C:/pic.jpg", fileName: "pic.jpg", extension: "jpg" }],
    outputFolderPath: "C:/out",
    outputFormat: "avif",
    qualityInput: "not-a-number",
    resizeEnabled: true,
    resizeWidth: "",
    resizeHeight: "",
    compress: false,
    stripMetadata: true,
    stripOnly: true,
  });
  assert.equal(validation.valid, true);
});

test("Hash Checker compareFileHashes evaluates idle, match, and per-algorithm mismatch", () => {
  const fileA = {
    fileName: "a.bin",
    fileSize: 128,
    md5: "d41d8cd98f00b204e9800998ecf8427e",
    sha1: "da39a3ee5e6b4b0d3255bfef95601890afd80709",
    sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  };
  const fileBMatch = {
    ...fileA,
    fileName: "b.bin",
    md5: fileA.md5.toUpperCase(),
  };
  const fileBMismatch = {
    ...fileA,
    fileName: "c.bin",
    sha256: "0000000000000000000000000000000000000000000000000000000000000000",
  };

  assert.equal(hashUtils.compareFileHashes(fileA, undefined).status, "idle");

  const matched = hashUtils.compareFileHashes(fileA, fileBMatch);
  assert.equal(matched.status, "match");
  assert.equal(matched.allMatch, true);

  const mismatched = hashUtils.compareFileHashes(fileA, fileBMismatch);
  assert.equal(mismatched.status, "mismatch");
  assert.equal(mismatched.allMatch, false);
  assert.equal(mismatched.matches.md5, true);
  assert.equal(mismatched.matches.sha1, true);
  assert.equal(mismatched.matches.sha256, false);
});

test("Network Toolkit prependNetworkHistory caps session history at 25 entries and formats summary", () => {
  let history = [];
  for (let i = 0; i < 30; i++) {
    history = netUtils.prependNetworkHistory(history, {
      id: `id-${i}`,
      tool: "dns",
      target: `host-${i}.example.com`,
      paramsLabel: "System Resolver",
      status: "success",
      summary: "1 address resolved",
      timestamp: "2026-11-28T12:00:00.000Z",
      payloadSnapshot: { dnsDomain: `host-${i}.example.com` },
    });
  }

  assert.equal(history.length, 25);
  assert.equal(history[0].id, "id-29");
  assert.equal(history[24].id, "id-5");

  const copied = netUtils.formatHistorySummaryCopy(history[0]);
  assert.ok(copied.includes("Tool: DNS"));
  assert.ok(copied.includes("Target: host-29.example.com"));
});
