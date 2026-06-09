import assert from "node:assert/strict";
import test from "node:test";
import {
  getAvailableImageFormats,
  IMAGE_FORMATS,
  inferRuntimePlatform,
  isSupportedImageExtension,
} from "../src/features/image-converter/image-formats.ts";

test("registry includes every requested format except GIF", () => {
  assert.deepEqual(
    IMAGE_FORMATS.map((format) => format.value),
    ["jpg", "png", "webp", "avif", "bmp", "tiff", "ico", "tga", "qoi", "pnm", "svg", "heic", "heif"],
  );
});

test("input aliases include JPEG, TIFF, and PNM family extensions", () => {
  for (const extension of ["jpeg", "tif", "pbm", "pgm", "ppm", "pam"]) {
    assert.equal(isSupportedImageExtension(extension), true);
  }

  assert.equal(isSupportedImageExtension("gif"), false);
});

test("quality and compression controls are format-specific", () => {
  const byValue = Object.fromEntries(IMAGE_FORMATS.map((format) => [format.value, format]));

  assert.equal(byValue.jpg.usesQuality, true);
  assert.equal(byValue.avif.usesQuality, true);
  assert.equal(byValue.heic.usesQuality, true);
  assert.equal(byValue.png.usesCompression, true);
  assert.equal(byValue.webp.usesQuality, false);
});

test("HEIC and HEIF are available only on Windows", () => {
  assert.equal(getAvailableImageFormats("windows").some((format) => format.value === "heic"), true);
  assert.equal(getAvailableImageFormats("linux").some((format) => format.value === "heic"), false);
  assert.equal(getAvailableImageFormats("macos").some((format) => format.value === "heif"), false);
});

test("HEIC and HEIF are not selectable output formats on any platform", () => {
  assert.equal(getAvailableImageFormats("windows").some((format) => format.value === "heic"), true);
  const options = getAvailableImageFormats("windows")
    .filter((format) => format.isOutput !== false);
  assert.equal(options.some((format) => format.value === "heic"), false);
  assert.equal(options.some((format) => format.value === "heif"), false);
});

test("runtime platform is inferred from the bootstrap label", () => {
  assert.equal(inferRuntimePlatform("Windows 11 Pro"), "windows");
  assert.equal(inferRuntimePlatform("macOS 15"), "macos");
  assert.equal(inferRuntimePlatform("Browser mode"), "linux");
});
