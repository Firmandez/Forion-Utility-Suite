import assert from "node:assert/strict";
import test from "node:test";
import {
  resolveRightOpeningTooltipMaxWidth,
  resolveTooltipSide,
} from "../src/features/qr-generator/tooltip-position.ts";

test("keeps the tooltip opening left when the available space is sufficient", () => {
  assert.equal(
    resolveTooltipSide({
      anchorRight: 520,
      collisionBoundaryLeft: 120,
      tooltipWidth: 320,
    }),
    "left",
  );
});

test("moves the tooltip right when the main content boundary leaves insufficient space", () => {
  assert.equal(
    resolveTooltipSide({
      anchorRight: 520,
      collisionBoundaryLeft: 240,
      tooltipWidth: 320,
    }),
    "right",
  );
});

test("shrinks a right-opening tooltip to remain inside a narrow viewport", () => {
  assert.equal(
    resolveRightOpeningTooltipMaxWidth({
      anchorLeft: 128,
      preferredTooltipWidth: 320,
      viewportPadding: 16,
      viewportWidth: 360,
    }),
    216,
  );
});
