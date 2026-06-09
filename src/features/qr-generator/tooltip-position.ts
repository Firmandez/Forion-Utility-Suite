export type TooltipSide = "left" | "right";

interface ResolveTooltipSideInput {
  anchorRight: number;
  collisionBoundaryLeft: number;
  tooltipWidth: number;
}

interface ResolveRightOpeningTooltipMaxWidthInput {
  anchorLeft: number;
  preferredTooltipWidth: number;
  viewportPadding: number;
  viewportWidth: number;
}

export function resolveTooltipSide({
  anchorRight,
  collisionBoundaryLeft,
  tooltipWidth,
}: ResolveTooltipSideInput): TooltipSide {
  const availableLeftSpace = Math.max(0, anchorRight - collisionBoundaryLeft);

  return availableLeftSpace >= tooltipWidth ? "left" : "right";
}

export function resolveRightOpeningTooltipMaxWidth({
  anchorLeft,
  preferredTooltipWidth,
  viewportPadding,
  viewportWidth,
}: ResolveRightOpeningTooltipMaxWidthInput): number {
  const availableRightSpace = Math.max(0, viewportWidth - viewportPadding - anchorLeft);

  return Math.min(preferredTooltipWidth, availableRightSpace);
}
