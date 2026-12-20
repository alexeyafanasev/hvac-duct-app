/**
 * HVAC Duct 2D Flat Pattern Geometry Engine
 * Decomposes 3D duct fittings into 2D cut pieces with exact contours and bend lines.
 * All dimensions are in INCHES.
 */

/**
 * Format a number to 4 decimal places for CNC/G-code precision
 */
export function round4(n) {
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

export function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export const STRAIGHT_FLANGE_OPTIONS = [
  { value: "sd", label: "S&D" },
  { value: "flange_in", label: '1" flange in' },
  { value: "flange_out", label: '1" flange out' },
  { value: "raw", label: "Raw" },
  { value: "dm35", label: "DM35" },
];

export function normalizeStraightFlange(value) {
  return STRAIGHT_FLANGE_OPTIONS.some((option) => option.value === value)
    ? value
    : "sd";
}

export function getStraightFlangeLabel(value) {
  const normalized = normalizeStraightFlange(value);
  return (
    STRAIGHT_FLANGE_OPTIONS.find((option) => option.value === normalized)
      ?.label || "S&D"
  );
}

export function isStraightFlangeExtension(value) {
  const normalized = normalizeStraightFlange(value);
  return normalized === "flange_in" || normalized === "flange_out";
}

/**
 * Straight duct flanges.
 * start = bottom of the flat pattern, end = top of the flat pattern.
 * Legacy straight items without flange fields default to S&D on both ends.
 */
export function getStraightFlanges(item) {
  const start = normalizeStraightFlange(
    item?.flangeStart ?? item?.startFlange ?? item?.trunkFlange ?? "sd"
  );
  const end = normalizeStraightFlange(
    item?.flangeEnd ?? item?.endFlange ?? item?.trunkFlange ?? start
  );
  return { start, end };
}

/**
 * Cheek face-end flange configuration for elbows.
 * S&D cleat allowance is already included in the ordered cheek size, so it
 * uses the same 4" throat-lip geometry as Raw / DM35.
 * 1" flange in/out adds 1" on that face (45° vs straight cuts).
 */
export function getElbowFaceFlange(type) {
  const flange = normalizeStraightFlange(type);
  if (flange === "flange_out") {
    return { flange, ext: 1.0, style: "square" };
  }
  if (flange === "flange_in") {
    return { flange, ext: 1.0, style: "miter" };
  }
  if (flange === "sd") {
    return { flange, ext: 0, style: "chamfer" };
  }
  return { flange, ext: 0, style: "none" };
}

/**
 * Throat miter corner for an elbow bend.
 * For bends up to 90° the two straight throat walls are tangent to the
 * throat radius and meet at (r, r * tan(angle / 2)).
 * For bends larger than 90° that tangent point runs away from the part, so
 * the corner distance is capped at the 90° value and kept on the bend
 * bisector — the throat stays bounded instead of cutting across the cheek.
 */
export function getElbowThroatCorner(r, angleRad) {
  const radius = Number(r) || 0;
  const theta = Number(angleRad) || 0;
  if (theta <= Math.PI / 2 + 1e-9) {
    const y = radius * Math.tan(theta / 2);
    return {
      x: radius,
      y,
      wallLength: Math.abs(y),
    };
  }
  const rho = radius * Math.SQRT2;
  const x = rho * Math.cos(theta / 2);
  const y = rho * Math.sin(theta / 2);
  return {
    x,
    y,
    wallLength: Math.hypot(x - radius, y),
  };
}

/**
 * Convert an order item into an array of individual 2D cut pieces (CutPiece).
 *
 * Each CutPiece contains:
 * - id: unique string
 * - itemId: parent order item id
 * - parentName: human-readable name of parent fitting
 * - partName: name of this specific piece (e.g. "Cheek #1", "Throat", "L-Section A")
 * - type: fitting sub-type
 * - width: bounding box width in inches
 * - height: bounding box height in inches
 * - area: cut area in sq inches
 * - segments: array of contour path commands (M, L, A)
 * - bendLines: array of { x1, y1, x2, y2, label } in local coordinates
 */
export function decomposeItemToCutPieces(item, options = {}) {
  const pieces = [];
  const qty = Math.max(1, Number(item.quantity) || 1);
  const straightMode = options.straightMode || "l-shape"; // "l-shape" (2 pieces) or "full" (1 piece wrapper)
  const flangeAllowance = Number(options.flangeAllowance) || 0; // extra flange length allowance

  for (let q = 1; q <= qty; q++) {
    const qtySuffix = qty > 1 ? ` (${q}/${qty})` : "";

    switch (item.type) {
      case "straight": {
        const w = Number(item.width) || 0;
        const h = Number(item.height) || 0;
        const rawL = Number(item.length) || 0;

        if (w <= 0 || h <= 0 || rawL <= 0) break;

        const { start: flangeStart, end: flangeEnd } = getStraightFlanges(item);

        // S&D: cut length = ordered length.
        // 1" flange in/out: adds 1" on that end.
        // Raw / DM35: no length allowance.
        const cutL = round4(
          rawL +
            (isStraightFlangeExtension(flangeEnd) ? 1.0 : 0) +
            (isStraightFlangeExtension(flangeStart) ? 1.0 : 0)
        );
        if (cutL <= 0) break;

        const pocketAllowance = 1.0; // 1" for Pittsburgh pocket on one long side
        const flangeAllowance = 0.25; // 1/4" for Pittsburgh flange on second long side
        const cleatNotch = 1.0; // 1" end zone for S-cleat / Drive-cleat / end flanges

        const bodyW =
          straightMode === "full" ? round4(2 * w + 2 * h) : round4(w + h);
        const notched = createStraightFlangeSegments(
          bodyW,
          cutL,
          pocketAllowance,
          flangeAllowance,
          cleatNotch,
          flangeEnd,
          flangeStart
        );

        const verticalStart = notched.topDepth;
        const verticalEnd = round4(cutL - notched.bottomDepth);
        const bendLines = [];

        if (straightMode === "full") {
          bendLines.push(
            { x1: round4(pocketAllowance + w), y1: 0, x2: round4(pocketAllowance + w), y2: cutL, label: "Fold" },
            { x1: round4(pocketAllowance + w + h), y1: 0, x2: round4(pocketAllowance + w + h), y2: cutL, label: "Fold" },
            { x1: round4(pocketAllowance + 2 * w + h), y1: 0, x2: round4(pocketAllowance + 2 * w + h), y2: cutL, label: "Fold" }
          );
        } else {
          bendLines.push({
            x1: round4(pocketAllowance + w),
            y1: 0,
            x2: round4(pocketAllowance + w),
            y2: cutL,
            label: "Fold",
          });
        }

        bendLines.push(
          {
            x1: round4(pocketAllowance),
            y1: round4(verticalStart),
            x2: round4(pocketAllowance),
            y2: round4(verticalEnd),
            label: "Pittsburgh Lock",
          },
          {
            x1: round4(pocketAllowance + bodyW),
            y1: round4(verticalStart),
            x2: round4(pocketAllowance + bodyW),
            y2: round4(verticalEnd),
            label: 'Flange (1/4")',
          }
        );

        if (
          flangeEnd === "sd" ||
          flangeEnd === "flange_in" ||
          flangeEnd === "flange_out"
        ) {
          bendLines.push({
            x1: round4(pocketAllowance),
            y1: round4(flangeEnd === "sd" ? verticalStart : cleatNotch),
            x2: round4(pocketAllowance + bodyW),
            y2: round4(flangeEnd === "sd" ? verticalStart : cleatNotch),
            label:
              flangeEnd === "sd"
                ? "S&D Flange (End)"
                : `1" Flange ${flangeEnd === "flange_in" ? "In" : "Out"} (End)`,
            type: flangeEnd === "sd" ? "cleat" : "end-flange",
          });
        }
        if (
          flangeStart === "sd" ||
          flangeStart === "flange_in" ||
          flangeStart === "flange_out"
        ) {
          bendLines.push({
            x1: round4(pocketAllowance),
            y1: round4(flangeStart === "sd" ? verticalEnd : cutL - cleatNotch),
            x2: round4(pocketAllowance + bodyW),
            y2: round4(flangeStart === "sd" ? verticalEnd : cutL - cleatNotch),
            label:
              flangeStart === "sd"
                ? "S&D Flange (Start)"
                : `1" Flange ${flangeStart === "flange_in" ? "In" : "Out"} (Start)`,
            type: flangeStart === "sd" ? "cleat" : "end-flange",
          });
        }

        if (straightMode === "full") {
          pieces.push({
            id: `${item.id}-wrapper-${q}`,
            itemId: item.id,
            parentName: `${item.name || "Straight"} ${w}"x${h}"x${rawL}"${qtySuffix}`,
            partName: `Wrapper`,
            type: "straight",
            ductLength: cutL,
            orderedLength: rawL,
            width: notched.width,
            height: notched.height,
            area: notched.area,
            segments: notched.segments,
            bendLines,
          });
        } else {
          // 2 L-shaped sections: each body width (W + H)
          for (let s = 1; s <= 2; s++) {
            pieces.push({
              id: `${item.id}-lsec-${s}-${q}`,
              itemId: item.id,
              parentName: `${item.name || "Straight"} ${w}"x${h}"x${rawL}"${qtySuffix}`,
              partName: `L-Section ${s === 1 ? "A" : "B"}`,
              type: "straight",
              ductLength: cutL,
              orderedLength: rawL,
              width: notched.width,
              height: notched.height,
              area: notched.area,
              segments: notched.segments,
              bendLines,
            });
          }
        }
        break;
      }

      case "elbow": {
        const w = Number(item.width) || 0;
        const h = Number(item.height) || 0;
        const r = Number(item.radius) || 0;
        const angleDeg = Number(item.angle) || 90;
        const bendType = item.bendType || (h >= w ? "short" : "long");

        if (w <= 0 || h <= 0) break;

        // Turning dimension along curvature is width, duct depth/height is height
        const turningSize = w;
        const fixedSide = h;
        const angleRad = (angleDeg * Math.PI) / 180;
        const rOuter = round4(r + turningSize);
        const flangeIn = normalizeStraightFlange(
          item.flangeIn ?? item.flangeStart ?? "sd"
        );
        const flangeOut = normalizeStraightFlange(
          item.flangeOut ?? item.flangeEnd ?? "sd"
        );
        const extIn = isStraightFlangeExtension(flangeIn) ? 1.0 : 0;
        const extOut = isStraightFlangeExtension(flangeOut) ? 1.0 : 0;

        // 1. Two Cheeks - Quarter circle with square cutout, face flanges & 1/4" Pittsburgh flanges
        for (let c = 1; c <= 2; c++) {
          const cheek = createElbowCheek(
            r,
            turningSize,
            angleDeg,
            1.0,
            0.25,
            flangeIn,
            flangeOut
          );
          pieces.push({
            id: `${item.id}-cheek-${c}-${q}`,
            itemId: item.id,
            parentName: `${item.name || "Elbow"} ${w}"x${h}" R=${r}" ${angleDeg}°${qtySuffix}`,
            partName: `Cheek ${c}`,
            type: "elbow-cheek",
            width: cheek.width,
            height: cheek.height,
            area: cheek.area,
            segments: cheek.segments,
            bendLines: cheek.bendLines || [],
          });
        }

        // 2. Throat (inner side) - flat plate with 1" Pittsburgh pockets on sides
        if (r > 0) {
          const throatCorner = getElbowThroatCorner(r, angleRad);
          const throatSegLength = round4(throatCorner.wallLength);
          const throatNominalL = round4(2 * throatSegLength);
          const pocketAllowance = 1.0; // 1" Pittsburgh pocket on both lateral sides
          const cleatNotch = 1.0; // end zone / flange depth
          const totalThroatL = round4(throatNominalL + extIn + extOut);
          // For elbow throat/heel the ordered size already includes the S&D
          // drive-cleat allowance, so S&D uses the plain ordered contour length
          // (4" from the center bend to each end for a 90° elbow).
          const throatPlate = createStraightFlangeSegments(
            fixedSide,
            totalThroatL,
            pocketAllowance,
            pocketAllowance,
            cleatNotch,
            flangeIn,
            flangeOut,
            true
          );
          const sdThroatFold = Math.min(
            cleatNotch,
            Math.max(0, totalThroatL / 2 - 0.1)
          );
          const topFoldY =
            throatPlate.topDepth > 0.001
              ? throatPlate.topDepth
              : flangeIn === "sd"
              ? sdThroatFold
              : 0;
          const bottomFoldDepth =
            throatPlate.bottomDepth > 0.001
              ? throatPlate.bottomDepth
              : flangeOut === "sd"
              ? sdThroatFold
              : 0;
          const bottomFoldY = round4(totalThroatL - bottomFoldDepth);
          const centerY = round4((topFoldY + bottomFoldY) / 2);
          const throatBendLines = [
            {
              x1: round4(pocketAllowance),
              y1: centerY,
              x2: round4(pocketAllowance + fixedSide),
              y2: centerY,
              label: `Center Bend ${angleDeg}°`,
            },
            {
              x1: round4(pocketAllowance),
              y1: round4(topFoldY),
              x2: round4(pocketAllowance),
              y2: round4(bottomFoldY),
              label: "Pittsburgh Pocket (1″)",
              type: "pittsburgh-pocket",
            },
            {
              x1: round4(pocketAllowance + fixedSide),
              y1: round4(topFoldY),
              x2: round4(pocketAllowance + fixedSide),
              y2: round4(bottomFoldY),
              label: "Pittsburgh Pocket (1″)",
              type: "pittsburgh-pocket",
            },
          ];
          if (flangeIn === "sd") {
            if (topFoldY > 0.001) {
              throatBendLines.push({
                x1: round4(pocketAllowance),
                y1: round4(topFoldY),
                x2: round4(pocketAllowance + fixedSide),
                y2: round4(topFoldY),
                label: "Drive-Cleat Flange (1″)",
                type: "cleat",
              });
            }
          } else if (flangeIn === "flange_in" || flangeIn === "flange_out") {
            throatBendLines.push({
              x1: round4(pocketAllowance),
              y1: round4(topFoldY),
              x2: round4(pocketAllowance + fixedSide),
              y2: round4(topFoldY),
              label: `1" Flange ${flangeIn === "flange_in" ? "In" : "Out"} (IN)`,
              type: "end-flange",
            });
          }
          if (flangeOut === "sd") {
            if (bottomFoldY < totalThroatL - 0.001) {
              throatBendLines.push({
                x1: round4(pocketAllowance),
                y1: round4(bottomFoldY),
                x2: round4(pocketAllowance + fixedSide),
                y2: round4(bottomFoldY),
                label: "Drive-Cleat Flange (1″)",
                type: "cleat",
              });
            }
          } else if (flangeOut === "flange_in" || flangeOut === "flange_out") {
            throatBendLines.push({
              x1: round4(pocketAllowance),
              y1: round4(bottomFoldY),
              x2: round4(pocketAllowance + fixedSide),
              y2: round4(bottomFoldY),
              label: `1" Flange ${flangeOut === "flange_in" ? "In" : "Out"} (OUT)`,
              type: "end-flange",
            });
          }

          pieces.push({
            id: `${item.id}-throat-${q}`,
            itemId: item.id,
            parentName: `${item.name || "Elbow"} ${w}"x${h}" R=${r}"${qtySuffix}`,
            partName: "Throat (Inner)",
            type: "elbow-throat",
            width: throatPlate.width,
            height: throatPlate.height,
            area: throatPlate.area,
            segments: throatPlate.segments,
            bendLines: throatBendLines,
          });
        }

        // 3. Heel (outer side) - flat plate with 1" Pittsburgh pockets on sides
        const heelNominalL = round4(angleRad * rOuter);
        const heelPocketAllowance = 1.0; // 1" Pittsburgh pocket on both lateral sides
        const heelCleatNotch = 1.0; // end zone / flange depth
        const totalHeelL = round4(heelNominalL + extIn + extOut);
        const heelPlate = createStraightFlangeSegments(
          fixedSide,
          totalHeelL,
          heelPocketAllowance,
          heelPocketAllowance,
          heelCleatNotch,
          flangeIn,
          flangeOut,
          true
        );
        const sdHeelFold = Math.min(
          heelCleatNotch,
          Math.max(0, totalHeelL / 2 - 0.1)
        );
        const heelTopFoldY =
          heelPlate.topDepth > 0.001
            ? heelPlate.topDepth
            : flangeIn === "sd"
            ? sdHeelFold
            : 0;
        const heelBottomFoldDepth =
          heelPlate.bottomDepth > 0.001
            ? heelPlate.bottomDepth
            : flangeOut === "sd"
            ? sdHeelFold
            : 0;
        const heelBottomFoldY = round4(totalHeelL - heelBottomFoldDepth);
        const heelBendLines = [
          {
            x1: round4(heelPocketAllowance),
            y1: round4(heelTopFoldY),
            x2: round4(heelPocketAllowance),
            y2: round4(heelBottomFoldY),
            label: "Pittsburgh Pocket (1″)",
            type: "pittsburgh-pocket",
          },
          {
            x1: round4(heelPocketAllowance + fixedSide),
            y1: round4(heelTopFoldY),
            x2: round4(heelPocketAllowance + fixedSide),
            y2: round4(heelBottomFoldY),
            label: "Pittsburgh Pocket (1″)",
            type: "pittsburgh-pocket",
          },
        ];
        if (flangeIn === "sd") {
          if (heelTopFoldY > 0.001) {
            heelBendLines.push({
              x1: round4(heelPocketAllowance),
              y1: round4(heelTopFoldY),
              x2: round4(heelPocketAllowance + fixedSide),
              y2: round4(heelTopFoldY),
              label: "Drive-Cleat Flange (1″)",
              type: "cleat",
            });
          }
        } else if (flangeIn === "flange_in" || flangeIn === "flange_out") {
          heelBendLines.push({
            x1: round4(heelPocketAllowance),
            y1: round4(heelTopFoldY),
            x2: round4(heelPocketAllowance + fixedSide),
            y2: round4(heelTopFoldY),
            label: `1" Flange ${flangeIn === "flange_in" ? "In" : "Out"} (IN)`,
            type: "end-flange",
          });
        }
        if (flangeOut === "sd") {
          if (heelBottomFoldY < totalHeelL - 0.001) {
            heelBendLines.push({
              x1: round4(heelPocketAllowance),
              y1: round4(heelBottomFoldY),
              x2: round4(heelPocketAllowance + fixedSide),
              y2: round4(heelBottomFoldY),
              label: "Drive-Cleat Flange (1″)",
              type: "cleat",
            });
          }
        } else if (flangeOut === "flange_in" || flangeOut === "flange_out") {
          heelBendLines.push({
            x1: round4(heelPocketAllowance),
            y1: round4(heelBottomFoldY),
            x2: round4(heelPocketAllowance + fixedSide),
            y2: round4(heelBottomFoldY),
            label: `1" Flange ${flangeOut === "flange_in" ? "In" : "Out"} (OUT)`,
            type: "end-flange",
          });
        }

        pieces.push({
          id: `${item.id}-heel-${q}`,
          itemId: item.id,
          parentName: `${item.name || "Elbow"} ${w}"x${h}" R=${r}"${qtySuffix}`,
          partName: "Heel (Outer)",
          type: "elbow-heel",
          width: heelPlate.width,
          height: heelPlate.height,
          area: heelPlate.area,
          segments: heelPlate.segments,
          bendLines: heelBendLines,
        });
        break;
      }

      case "transition": {
        const w1 = Number(item.width1) || 0;
        const h1 = Number(item.height1) || 0;
        const w2 = Number(item.width2) || 0;
        const h2 = Number(item.height2) || 0;
        const rawL = Number(item.length) || 0;
        const justification = item.justification || "center";

        if (w1 <= 0 || h1 <= 0 || w2 <= 0 || h2 <= 0 || rawL <= 0) break;

        const flangeIn = normalizeStraightFlange(
          item.flangeIn ?? item.flangeStart ?? "sd"
        );
        const flangeOut = normalizeStraightFlange(
          item.flangeOut ?? item.flangeEnd ?? "sd"
        );
        const extIn = isStraightFlangeExtension(flangeIn) ? 1.0 : 0;
        const extOut = isStraightFlangeExtension(flangeOut) ? 1.0 : 0;
        const zoneIn =
          flangeIn === "raw" || flangeIn === "dm35" ? 0 : 1.0;
        const zoneOut =
          flangeOut === "raw" || flangeOut === "dm35" ? 0 : 1.0;

        // S&D: no length subtraction; 1" flange in/out: +1" on that end;
        // Raw / DM35: no allowance. The body height is reduced by end zones.
        const lBody = Math.max(1, rawL + extIn + extOut - zoneIn - zoneOut);

        const dW = w1 - w2;
        const dH = h1 - h2;
        const outShiftX = Number(item.outShiftX) || 0;
        const outShiftY = Number(item.outShiftY) || 0;
        const baseOffsets = getTransitionOffsets(justification, dW, dH);
        // Additional OUT-end shift: +X moves OUT right, +Y moves OUT up.
        const dx = baseOffsets.dx + outShiftX;
        const dy = baseOffsets.dy - outShiftY;
        const trueLength = (x, y) => Math.sqrt(lBody * lBody + x * x + y * y);

        // Slant offsets from 3D geometry
        const topEdgeOffset = dy + dH / 2;
        const bottomEdgeOffset = dy - dH / 2;
        const leftEdgeOffset = dx + dW / 2;
        const rightEdgeOffset = dx - dW / 2;

        // Allowances per user specification:
        // - Left & Right panels: 1.0" Pittsburgh pockets on BOTH lateral sides (p = 1.0, f = 1.0)
        // - Top & Bottom panels: 0.25" Pittsburgh flanges on BOTH lateral sides (p = 0.25, f = 0.25)
        // - Transverse base ends: flange type selected for IN (top base) and OUT (bottom base)
        const cleatNotch = 1.0;

        const topBottomOpts = {
          leftAllowance: 0.25,
          rightAllowance: 0.25,
          cleatNotch,
          topFlange: flangeIn,
          bottomFlange: flangeOut,
          leftType: "pittsburgh-flange",
          rightType: "pittsburgh-flange",
          leftLabel: "Pittsburgh Flange (1/4″)",
          rightLabel: "Pittsburgh Flange (1/4″)",
        };

        const leftRightOpts = {
          leftAllowance: 1.0,
          rightAllowance: 1.0,
          cleatNotch,
          topFlange: flangeIn,
          bottomFlange: flangeOut,
          leftType: "pittsburgh-pocket",
          rightType: "pittsburgh-pocket",
          leftLabel: "Pittsburgh Pocket (1″)",
          rightLabel: "Pittsburgh Pocket (1″)",
        };

        // 1. Top Panel (bases w1 to w2, side slants topLeft & topRight)
        const topLeft = trueLength(leftEdgeOffset, topEdgeOffset);
        const topRight = trueLength(rightEdgeOffset, topEdgeOffset);
        const topPanel = createTransitionNotchedPanel(w1, w2, topLeft, topRight, topBottomOpts);
        pieces.push({
          id: `${item.id}-trans-top-${q}`,
          itemId: item.id,
          parentName: `${item.name || "Transition"} ${w1}x${h1} → ${w2}x${h2}${qtySuffix}`,
          partName: "Top Panel",
          type: "transition-panel",
          orderedLength: rawL,
          width: topPanel.width,
          height: topPanel.height,
          area: topPanel.area,
          segments: topPanel.segments,
          bendLines: topPanel.bendLines,
        });

        // 2. Bottom Panel (bases w1 to w2, side slants bottomLeft & bottomRight)
        const bottomLeft = trueLength(leftEdgeOffset, bottomEdgeOffset);
        const bottomRight = trueLength(rightEdgeOffset, bottomEdgeOffset);
        const botPanel = createTransitionNotchedPanel(w1, w2, bottomLeft, bottomRight, topBottomOpts);
        pieces.push({
          id: `${item.id}-trans-bot-${q}`,
          itemId: item.id,
          parentName: `${item.name || "Transition"} ${w1}x${h1} → ${w2}x${h2}${qtySuffix}`,
          partName: "Bottom Panel",
          type: "transition-panel",
          orderedLength: rawL,
          width: botPanel.width,
          height: botPanel.height,
          area: botPanel.area,
          segments: botPanel.segments,
          bendLines: botPanel.bendLines,
        });

        // 3. Left Panel (bases h1 to h2, side slants leftTop & leftBottom)
        const leftTop = trueLength(leftEdgeOffset, topEdgeOffset);
        const leftBottom = trueLength(leftEdgeOffset, bottomEdgeOffset);
        const leftPanel = createTransitionNotchedPanel(h1, h2, leftTop, leftBottom, leftRightOpts);
        pieces.push({
          id: `${item.id}-trans-left-${q}`,
          itemId: item.id,
          parentName: `${item.name || "Transition"} ${w1}x${h1} → ${w2}x${h2}${qtySuffix}`,
          partName: "Left Panel",
          type: "transition-panel",
          orderedLength: rawL,
          width: leftPanel.width,
          height: leftPanel.height,
          area: leftPanel.area,
          segments: leftPanel.segments,
          bendLines: leftPanel.bendLines,
        });

        // 4. Right Panel (bases h1 to h2, side slants rightTop & rightBottom)
        const rightTop = trueLength(rightEdgeOffset, topEdgeOffset);
        const rightBottom = trueLength(rightEdgeOffset, bottomEdgeOffset);
        const rightPanel = createTransitionNotchedPanel(h1, h2, rightTop, rightBottom, leftRightOpts);
        pieces.push({
          id: `${item.id}-trans-right-${q}`,
          itemId: item.id,
          parentName: `${item.name || "Transition"} ${w1}x${h1} → ${w2}x${h2}${qtySuffix}`,
          partName: "Right Panel",
          type: "transition-panel",
          orderedLength: rawL,
          width: rightPanel.width,
          height: rightPanel.height,
          area: rightPanel.area,
          segments: rightPanel.segments,
          bendLines: rightPanel.bendLines,
        });
        break;
      }

      case "offset": {
        const w = Number(item.width) || 0;
        const h = Number(item.height) || 0;
        const l = Number(item.length) || 0;
        const o = Number(item.offset) || 0;
        const dir = item.direction || "right";

        if (w <= 0 || h <= 0 || l <= 0) break;

        const isHorizontal = dir === "right" || dir === "left";
        const offsetDim = isHorizontal ? w : h;
        const fixedDim = isHorizontal ? h : w;

        // Radius of tangent circular arcs: rp = (o^2 + l^2) / (4 * o)
        const s = Math.abs(o);
        const r = s > 0.001 ? (s * s + l * l) / (4 * s) : 0;
        const alpha = r > 0 ? Math.asin(Math.min(1, l / (2 * r))) : 0;
        const developedCurveLength = r > 0 ? round4(2 * r * alpha) : l;

        const flangeIn = normalizeStraightFlange(
          item.flangeIn ?? item.flangeStart ?? "sd"
        );
        const flangeOut = normalizeStraightFlange(
          item.flangeOut ?? item.flangeEnd ?? "sd"
        );
        const extIn = isStraightFlangeExtension(flangeIn) ? 1.0 : 0;
        const extOut = isStraightFlangeExtension(flangeOut) ? 1.0 : 0;

        const sCleat = 1.0; // end-zone depth / flange width
        const pittsburghPocket = 1.0; // 1" Pittsburgh pockets on Flat lateral sides
        const pittsburghFlange = 0.25; // 1/4" Pittsburgh flange on S-Curve lateral sides

        // 1. Two S-Curved Panels (Top & Bottom if horizontal, or Left & Right if vertical)
        const sPanel = createOffsetSCurvePanel(
          l,
          offsetDim,
          s,
          sCleat,
          pittsburghFlange,
          flangeIn,
          flangeOut
        );
        for (let c = 1; c <= 2; c++) {
          const name = isHorizontal
            ? (c === 1 ? "Top Panel" : "Bottom Panel")
            : (c === 1 ? "Left Panel" : "Right Panel");

          pieces.push({
            id: `${item.id}-offset-spanel-${c}-${q}`,
            itemId: item.id,
            parentName: `${item.name || "Offset"} ${w}"x${h}" L=${l}" O=${o}"${qtySuffix}`,
            partName: `${name} (S-Curve)`,
            type: "offset-panel",
            width: sPanel.width,
            height: sPanel.height,
            area: sPanel.area,
            segments: sPanel.segments,
            bendLines: sPanel.bendLines,
          });
        }

        // 2. Two Flat Rectangular Panels (Left & Right if horizontal, or Top & Bottom if vertical)
        const totalFlatW = round4(fixedDim + 2 * pittsburghPocket);
        const totalFlatL = round4(developedCurveLength + extIn + extOut);
        const flatContour = createStraightFlangeSegments(
          fixedDim,
          totalFlatL,
          pittsburghPocket,
          pittsburghPocket,
          sCleat,
          flangeIn,
          flangeOut,
          true
        );
        const sdFlatFold = Math.min(
          sCleat,
          Math.max(0, totalFlatL / 2 - 0.1)
        );
        const flatTopFoldDepth =
          flatContour.topDepth > 0.001
            ? flatContour.topDepth
            : flangeIn === "sd"
            ? sdFlatFold
            : 0;
        const flatBottomFoldDepth =
          flatContour.bottomDepth > 0.001
            ? flatContour.bottomDepth
            : flangeOut === "sd"
            ? sdFlatFold
            : 0;
        const flatTopFoldY = round4(flatTopFoldDepth);
        const flatBottomFoldY = round4(totalFlatL - flatBottomFoldDepth);
        const flatBendLines = [
          // Left Pittsburgh pocket fold line (1")
          {
            x1: round4(pittsburghPocket),
            y1: round4(flatTopFoldY),
            x2: round4(pittsburghPocket),
            y2: round4(flatBottomFoldY),
            label: "Pittsburgh Pocket (1″)",
            type: "pittsburgh-pocket",
          },
          // Right Pittsburgh pocket fold line (1")
          {
            x1: round4(pittsburghPocket + fixedDim),
            y1: round4(flatTopFoldY),
            x2: round4(pittsburghPocket + fixedDim),
            y2: round4(flatBottomFoldY),
            label: "Pittsburgh Pocket (1″)",
            type: "pittsburgh-pocket",
          },
        ];
        if (
          flangeIn === "sd" ||
          flangeIn === "flange_in" ||
          flangeIn === "flange_out"
        ) {
          flatBendLines.push({
            x1: round4(pittsburghPocket),
            y1: round4(flatTopFoldY),
            x2: round4(pittsburghPocket + fixedDim),
            y2: round4(flatTopFoldY),
            label:
              flangeIn === "sd"
                ? "S&D Flange (IN)"
                : `1" Flange ${flangeIn === "flange_in" ? "In" : "Out"} (IN)`,
            type: flangeIn === "sd" ? "cleat" : "end-flange",
          });
        }
        if (
          flangeOut === "sd" ||
          flangeOut === "flange_in" ||
          flangeOut === "flange_out"
        ) {
          flatBendLines.push({
            x1: round4(pittsburghPocket),
            y1: round4(flatBottomFoldY),
            x2: round4(pittsburghPocket + fixedDim),
            y2: round4(flatBottomFoldY),
            label:
              flangeOut === "sd"
                ? "S&D Flange (OUT)"
                : `1" Flange ${flangeOut === "flange_in" ? "In" : "Out"} (OUT)`,
            type: flangeOut === "sd" ? "cleat" : "end-flange",
          });
        }

        for (let wr = 1; wr <= 2; wr++) {
          const name = isHorizontal
            ? (wr === 1 ? "Left Panel" : "Right Panel")
            : (wr === 1 ? "Top Panel" : "Bottom Panel");

          pieces.push({
            id: `${item.id}-offset-rect-${wr}-${q}`,
            itemId: item.id,
            parentName: `${item.name || "Offset"} ${w}"x${h}" L=${l}" O=${o}"${qtySuffix}`,
            partName: `${name} (Flat)`,
            type: "offset-rect",
            width: flatContour.width,
            height: flatContour.height,
            area: flatContour.area,
            segments: flatContour.segments,
            bendLines: flatBendLines,
          });
        }
        break;
      }

      case "takeoff": {
        const w = Number(item.width) || 0;
        const h = Number(item.height) || 0;
        const rawL = Number(item.length) || 0;

        if (w <= 0 || h <= 0 || rawL <= 0) break;

        const takeoffType = ["shoe", "radius"].includes(item.takeoffType)
          ? item.takeoffType
          : "straight";
        const takeoffTypeLabel =
          takeoffType === "shoe"
            ? "Shoe Tap"
            : takeoffType === "radius"
            ? "Radius Tap"
            : "Straight Tap";
        const trunkConnection =
          item.trunkConnection === "flanged" ? "flanged" : "notched";
        const trunkConnectionLabel =
          trunkConnection === "flanged" ? "Flanged Tap" : "Notched Tabs";
        const branchFlange = normalizeStraightFlange(
          item.flange ?? item.flangeOut ?? item.flangeStart ?? "sd"
        );

        // Takeoff branch is a 4-panel fitting: IN (bottom/base) is the trunk
        // opening, OUT (top) is the branch outlet.
        // Straight Tap has the same base size; Shoe/Radius extend the trunk
        // opening by the branch length (45° shoe / radius transition).
        const w1 = round4(w + (takeoffType === "straight" ? 0 : rawL));
        const h1 = round4(h);
        const w2 = round4(w);
        const h2 = round4(h);
        const justification = takeoffType === "straight" ? "center" : "right";
        const flangeIn = trunkConnection === "flanged" ? branchFlange : "raw";
        const flangeOut = branchFlange;
        const extIn = isStraightFlangeExtension(flangeIn) ? 1.0 : 0;
        const extOut = isStraightFlangeExtension(flangeOut) ? 1.0 : 0;
        const zoneIn = flangeIn === "raw" || flangeIn === "dm35" ? 0 : 1.0;
        const zoneOut =
          flangeOut === "raw" || flangeOut === "dm35" ? 0 : 1.0;
        const lBody = Math.max(1, rawL + extIn + extOut - zoneIn - zoneOut);

        const dW = w1 - w2;
        const dH = h1 - h2;
        const baseOffsets = getTransitionOffsets(justification, dW, dH);
        const dx = baseOffsets.dx;
        const dy = baseOffsets.dy;
        const trueLength = (x, y) =>
          Math.sqrt(lBody * lBody + x * x + y * y);
        const topEdgeOffset = dy + dH / 2;
        const bottomEdgeOffset = dy - dH / 2;
        const leftEdgeOffset = dx + dW / 2;
        const rightEdgeOffset = dx - dW / 2;

        const cleatNotch = 1.0;
        const topBottomOpts = {
          leftAllowance: 0.25,
          rightAllowance: 0.25,
          cleatNotch,
          topFlange: flangeIn,
          bottomFlange: flangeOut,
          leftType: "pittsburgh-flange",
          rightType: "pittsburgh-flange",
          leftLabel: "Pittsburgh Flange (1/4″)",
          rightLabel: "Pittsburgh Flange (1/4″)",
        };
        const leftRightOpts = {
          leftAllowance: 1.0,
          rightAllowance: 1.0,
          cleatNotch,
          topFlange: flangeIn,
          bottomFlange: flangeOut,
          leftType: "pittsburgh-pocket",
          rightType: "pittsburgh-pocket",
          leftLabel: "Pittsburgh Pocket (1″)",
          rightLabel: "Pittsburgh Pocket (1″)",
        };

        const topLeft = trueLength(leftEdgeOffset, topEdgeOffset);
        const topRight = trueLength(rightEdgeOffset, topEdgeOffset);
        const bottomLeft = trueLength(leftEdgeOffset, bottomEdgeOffset);
        const bottomRight = trueLength(rightEdgeOffset, bottomEdgeOffset);
        const panelDefs = [
          {
            key: "top",
            partName: "Top Panel",
            panel: createTransitionNotchedPanel(
              w1,
              w2,
              topLeft,
              topRight,
              topBottomOpts
            ),
          },
          {
            key: "bottom",
            partName: "Bottom Panel",
            panel: createTransitionNotchedPanel(
              w1,
              w2,
              bottomLeft,
              bottomRight,
              topBottomOpts
            ),
          },
          {
            key: "left",
            partName: "Left Panel",
            panel: createTransitionNotchedPanel(
              h1,
              h2,
              topLeft,
              bottomLeft,
              leftRightOpts
            ),
          },
          {
            key: "right",
            partName: "Right Panel",
            panel: createTransitionNotchedPanel(
              h1,
              h2,
              topRight,
              bottomRight,
              leftRightOpts
            ),
          },
        ];

        for (const { key, partName, panel } of panelDefs) {
          pieces.push({
            id: `${item.id}-takeoff-${key}-${q}`,
            itemId: item.id,
            parentName: `${item.name || "Takeoff"} ${w}"x${h}"x${rawL}" ${takeoffTypeLabel} ${trunkConnectionLabel}${qtySuffix}`,
            partName,
            type: "takeoff-panel",
            orderedLength: rawL,
            takeoffType,
            trunkConnection,
            width: panel.width,
            height: panel.height,
            area: panel.area,
            segments: panel.segments,
            bendLines: panel.bendLines,
          });
        }
        break;
      }

      case "endcup": {
        const w = Number(item.width) || 0;
        const h = Number(item.height) || 0;
        const flange = item.flange !== undefined && item.flange !== "" ? Math.max(0, Number(item.flange)) : 1.0;

        if (w <= 0 || h <= 0) break;

        // Notched rectangle with 45-degree miter corner cutouts passing directly through bend line corners
        const endcup = createNotchedFlangePlate(w, h, flange);
        pieces.push({
          id: `${item.id}-endcup-${q}`,
          itemId: item.id,
          parentName: `${item.name || "End Cap"} ${w}"x${h}"${flange > 0 ? ` F=${flange}"` : ""}${qtySuffix}`,
          partName: "End Cap Plate",
          type: "endcup",
          width: endcup.width,
          height: endcup.height,
          area: endcup.area,
          segments: endcup.segments,
          bendLines: flange > 0.001 ? [
            { x1: round4(flange), y1: round4(flange), x2: round4(flange + w), y2: round4(flange), label: "Fold" },
            { x1: round4(flange + w), y1: round4(flange), x2: round4(flange + w), y2: round4(flange + h), label: "Fold" },
            { x1: round4(flange + w), y1: round4(flange + h), x2: round4(flange), y2: round4(flange + h), label: "Fold" },
            { x1: round4(flange), y1: round4(flange + h), x2: round4(flange), y2: round4(flange), label: "Fold" },
          ] : [],
        });
        break;
      }

      default:
        break;
    }
  }

  return pieces;
}

/**
 * Creates standard rectangle contour segments [M, L, L, L, Z]
 */
function createRectSegments(w, h) {
  return [
    { cmd: "M", x: 0, y: 0 },
    { cmd: "L", x: w, y: 0 },
    { cmd: "L", x: w, y: h },
    { cmd: "L", x: 0, y: h },
    { cmd: "Z", x: 0, y: 0 },
  ];
}

/**
 * Solves the intersection parameter t where ray (r + t, -t)
 * meets circle (x^2 + y^2) = (r + f)^2:
 * 2*t^2 + 2*r*t - (2*r*f + f^2) = 0
 */
function solveArcRay(radius, allowance, isInner = false) {
  const a = 2;
  const b = isInner ? -2 * radius : 2 * radius;
  const c = isInner
    ? 2 * radius * allowance - allowance * allowance
    : -(2 * radius * allowance + allowance * allowance);
  const t = isInner
    ? (-b - Math.sqrt(b * b - 4 * a * c)) / (2 * a)
    : (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  return t;
}

/**
 * Creates an elbow cheek contour with:
 * - 1" S-cleat flanges along the transverse face ends with 45° corner notches
 * - 1/4" Pittsburgh flanges along the lateral curved edges (throat and heel)
 * - Bend lines for folding
 *
 * @param {number} r - Throat radius (inches)
 * @param {number} turningSize - Nominal turning size (duct width or height)
 * @param {number} angleDeg - Angle in degrees (default 90)
 * @param {number} sCleat - S-cleat flange width (default 1.0")
 * @param {number} flange - Pittsburgh flange width (default 0.25")
 */
function cleanSelfIntersectingCheekContour(segments) {
  const vertices = [];
  for (const seg of segments) {
    if (seg.cmd === "M" || seg.cmd === "L" || seg.cmd === "A") {
      vertices.push({ ...seg });
    }
  }

  const segmentIntersection = (a, b, c, d) => {
    const rx = b.x - a.x;
    const ry = b.y - a.y;
    const sx = d.x - c.x;
    const sy = d.y - c.y;
    const den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-9) return null;
    const qx = c.x - a.x;
    const qy = c.y - a.y;
    const t = (qx * sy - qy * sx) / den;
    const u = (qx * ry - qy * rx) / den;
    if (t <= 1e-4 || t >= 1 - 1e-4 || u <= 1e-4 || u >= 1 - 1e-4) {
      return null;
    }
    return { x: a.x + t * rx, y: a.y + t * ry };
  };

  const polygonArea = (pts) => {
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      sum += a.x * b.y - b.x * a.y;
    }
    return Math.abs(sum) / 2;
  };

  let cleaned = vertices;
  let changed = false;

  for (let iteration = 0; iteration < 16; iteration++) {
    const n = cleaned.length;
    let best = null;

    for (let i = 0; i < n; i++) {
      const a = cleaned[i];
      const b = cleaned[(i + 1) % n];
      if (b.cmd === "A") continue;
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const c = cleaned[j];
        const d = cleaned[(j + 1) % n];
        if (d.cmd === "A") continue;
        const hit = segmentIntersection(a, b, c, d);
        if (!hit) continue;
        const span = j - i;
        if (!best || span > best.span) {
          best = { i, j, hit, span };
        }
      }
    }

    if (!best) break;

    const { i, j, hit } = best;
    const intersection = { x: round4(hit.x), y: round4(hit.y), cmd: "L" };
    const loopA = [intersection, ...cleaned.slice(i + 1, j + 1)].map((pt) => ({
      x: pt.x,
      y: pt.y,
    }));
    const loopB = [
      intersection,
      ...cleaned.slice(j + 1),
      ...cleaned.slice(0, i + 1),
    ].map((pt) => ({ x: pt.x, y: pt.y }));
    const areaA = polygonArea(loopA);
    const areaB = polygonArea(loopB);

    if (areaA <= areaB) {
      // Drop the small external loop between the two intersecting edges.
      cleaned = [
        ...cleaned.slice(0, i + 1),
        intersection,
        ...cleaned.slice(j + 1),
      ];
    } else {
      cleaned = [
        { ...intersection, cmd: "M" },
        ...cleaned.slice(i + 1, j + 1),
      ];
    }
    changed = true;
  }

  if (!changed) return segments;

  const rebuilt = [];
  cleaned.forEach((vertex, index) => {
    if (index === 0) {
      rebuilt.push({ cmd: "M", x: vertex.x, y: vertex.y });
    } else if (vertex.cmd === "A") {
      rebuilt.push({ ...vertex });
    } else {
      rebuilt.push({ cmd: "L", x: vertex.x, y: vertex.y });
    }
  });
  rebuilt.push({ cmd: "Z", x: cleaned[0].x, y: cleaned[0].y });
  return rebuilt;
}

export function createElbowCheek(
  r,
  turningSize,
  angleDeg = 90,
  sCleat = 1.0,
  flange = 0.25,
  flangeIn = "sd",
  flangeOut = "sd"
) {
  const rOuter = round4(r + turningSize);
  const f = flange; // 0.25" Pittsburgh flange on curved sides
  const cfgIn = getElbowFaceFlange(flangeIn, sCleat);
  const cfgOut = getElbowFaceFlange(flangeOut, sCleat);
  const eIn = cfgIn.ext;
  const eOut = cfgOut.ext;

  const alpha = (angleDeg * Math.PI) / 180;
  const cosA = Math.cos(alpha);
  const sinA = Math.sin(alpha);

  // Solves 45° ray intersection with arc offset by f
  const tA = solveArcRay(rOuter, f);
  // Heel arc start at Face 1 (angle 0):
  const pHeelStart = { x: round4(rOuter + tA), y: round4(tA) };
  // Heel arc end at Face 2 (angle alpha):
  const pHeelEnd = {
    x: round4((rOuter + tA) * cosA + tA * sinA),
    y: round4((rOuter + tA) * sinA - tA * cosA),
  };

  const pFace2Outer = { x: round4(rOuter * cosA), y: round4(rOuter * sinA) };
  const pFace2Inner = { x: round4(r * cosA), y: round4(r * sinA) };

  const uv = (rho, v) => ({
    x: round4(rho * cosA - v * sinA),
    y: round4(rho * sinA + v * cosA),
  });

  const chamferLeg = Math.min(1.0, Math.max(0.1, rOuter * 0.25));
  const rayCircle = (point, dir, radius) => {
    const b = point.x * dir.x + point.y * dir.y;
    const c0 = point.x * point.x + point.y * point.y - radius * radius;
    const disc = Math.max(0, b * b - c0);
    const t = -b + Math.sqrt(disc);
    return {
      x: round4(point.x + t * dir.x),
      y: round4(point.y + t * dir.y),
    };
  };

  let chamfer1Face = null;
  let chamfer1Arc = null;
  let chamfer2Face = null;
  let chamfer2Arc = null;
  if (cfgIn.style === "chamfer") {
    chamfer1Face = { x: round4(rOuter - chamferLeg), y: 0 };
    chamfer1Arc = rayCircle(
      chamfer1Face,
      { x: Math.SQRT1_2, y: Math.SQRT1_2 },
      rOuter + f
    );
  }
  if (cfgOut.style === "chamfer") {
    chamfer2Face = uv(rOuter - chamferLeg, 0);
    const cutAngle = alpha - Math.PI / 4;
    chamfer2Arc = rayCircle(
      chamfer2Face,
      { x: Math.cos(cutAngle), y: Math.sin(cutAngle) },
      rOuter + f
    );
  }

  // Face 1 (IN) end flange
  let pCleat1Start;
  let pCleat1End = null;
  if (cfgIn.style === "miter") {
    pCleat1Start = { x: round4(r + eIn), y: round4(-eIn) };
    pCleat1End = { x: round4(rOuter - eIn), y: round4(-eIn) };
  } else if (cfgIn.style === "square") {
    pCleat1Start = { x: round4(r), y: round4(-eIn) };
    pCleat1End = { x: round4(rOuter), y: round4(-eIn) };
  } else {
    pCleat1Start = { x: round4(rOuter), y: 0 };
  }

  // Face 2 (OUT) end flange
  let pCleat2Start = null;
  let pCleat2End = null;
  if (cfgOut.style === "miter") {
    pCleat2Start = uv(rOuter - eOut, eOut);
    pCleat2End = uv(r + eOut, eOut);
  } else if (cfgOut.style === "square") {
    pCleat2Start = uv(rOuter, eOut);
    pCleat2End = uv(r, eOut);
  }

  const arcEndPoint =
    cfgOut.style === "chamfer" ? chamfer2Arc : pHeelEnd;

  const faceFlangeLabel = (cfg, endLabel) => {
    if (cfg.flange === "sd") return `S-Cleat Flange (1″)`;
    return `1" Flange ${cfg.flange === "flange_in" ? "In" : "Out"} (${endLabel})`;
  };

  const makeOffsetWallLine = (pA, pB) => {
    const dx = pB.x - pA.x;
    const dy = pB.y - pA.y;
    const len = Math.hypot(dx, dy) || 1;
    let nx = -dy / len;
    let ny = dx / len;
    if (nx * (0 - pA.x) + ny * (0 - pA.y) < 0) {
      nx = -nx;
      ny = -ny;
    }
    return {
      origin: { x: pA.x + f * nx, y: pA.y + f * ny },
      dir: { x: dx / len, y: dy / len },
      normal: { x: nx, y: ny },
    };
  };

  const throatGeometry =
    r > 0
      ? (() => {
          const corner = getElbowThroatCorner(r, alpha);
          const pThroatInnerCorner = {
            x: round4(corner.x),
            y: round4(corner.y),
          };
          const startInnerPoint = { x: r, y: 0 };
          const endInnerPoint = pFace2Inner;
          const wall1OffsetLine = makeOffsetWallLine(
            startInnerPoint,
            pThroatInnerCorner
          );
          const wall2OffsetLine = makeOffsetWallLine(
            pThroatInnerCorner,
            endInnerPoint
          );
          const innerFlangeInter = lineIntersection(
            wall1OffsetLine.origin,
            wall1OffsetLine.dir,
            wall2OffsetLine.origin,
            wall2OffsetLine.dir
          );
          const pThroatInnerFlange = {
            x: round4(innerFlangeInter.x),
            y: round4(innerFlangeInter.y),
          };
          const bottomInter = lineIntersection(
            startInnerPoint,
            { x: -1, y: 1 },
            wall1OffsetLine.origin,
            wall1OffsetLine.dir
          );
          const pThroatBottom = {
            x: round4(bottomInter.x),
            y: round4(bottomInter.y),
          };
          const cornerDir2 = {
            x: sinA - cosA,
            y: -sinA - cosA,
          };
          const topInter = lineIntersection(
            endInnerPoint,
            cornerDir2,
            wall2OffsetLine.origin,
            wall2OffsetLine.dir
          );
          const pThroatTop = {
            x: round4(topInter.x),
            y: round4(topInter.y),
          };
          return {
            pThroatInnerCorner,
            pThroatBottom,
            pThroatInnerFlange,
            pThroatTop,
            wall1OffsetLine,
            wall2OffsetLine,
            wallLength: corner.wallLength,
          };
        })()
      : null;

  const innerChamferIn = cfgIn.style === "chamfer" && !!throatGeometry;
  const innerChamferOut = cfgOut.style === "chamfer" && !!throatGeometry;
  let inner1Face = null;
  let inner1Offset = null;
  let inner2Face = null;
  let inner2Offset = null;

  if (innerChamferIn) {
    inner1Face = { x: round4(r + chamferLeg), y: 0 };
    const wall1 = throatGeometry.wall1OffsetLine;
    const inner1Inter = lineIntersection(
      inner1Face,
      { x: -1, y: 1 },
      wall1.origin,
      wall1.dir
    );
    inner1Offset = {
      x: round4(inner1Inter.x),
      y: round4(inner1Inter.y),
    };
  }
  if (innerChamferOut) {
    inner2Face = {
      x: round4((r + chamferLeg) * cosA),
      y: round4((r + chamferLeg) * sinA),
    };
    const cutDir = {
      x: Math.cos(alpha - (3 * Math.PI) / 4),
      y: Math.sin(alpha - (3 * Math.PI) / 4),
    };
    const offsetLinePoint = throatGeometry.pThroatInnerFlange;
    const offsetLineDir = {
      x: throatGeometry.pThroatTop.x - offsetLinePoint.x,
      y: throatGeometry.pThroatTop.y - offsetLinePoint.y,
    };
    const inter = lineIntersection(
      inner2Face,
      cutDir,
      offsetLinePoint,
      offsetLineDir
    );
    inner2Offset = { x: round4(inter.x), y: round4(inter.y) };
  }

  const allPts = [];
  if (cfgIn.style === "chamfer") {
    allPts.push(chamfer1Face, chamfer1Arc);
  } else if (cfgIn.style !== "none") {
    allPts.push(pCleat1Start, pCleat1End, { x: rOuter, y: 0 }, pHeelStart);
  } else {
    allPts.push({ x: rOuter, y: 0 }, pHeelStart);
  }
  allPts.push(arcEndPoint);
  if (cfgOut.style === "chamfer") {
    allPts.push(chamfer2Face);
    if (innerChamferOut) allPts.push(inner2Face, inner2Offset);
  } else {
    allPts.push(pFace2Outer);
    if (cfgOut.style !== "none") {
      allPts.push(pCleat2Start, pCleat2End);
    }
  }
  allPts.push(pFace2Inner);
  if (throatGeometry) {
    allPts.push(
      throatGeometry.pThroatTop,
      throatGeometry.pThroatInnerFlange,
      throatGeometry.pThroatInnerCorner,
      throatGeometry.pThroatInnerFlange,
      throatGeometry.pThroatBottom
    );
  }
  if (innerChamferIn) allPts.push(inner1Face, inner1Offset);
  if (!innerChamferIn) allPts.push({ x: r, y: 0 });

  // For bends > 90° the outer arc passes its top point (90°), which is not
  // one of the face/corner endpoints; include it so bounding sizes stay exact.
  const outerArcStartPt =
    cfgIn.style === "chamfer" ? chamfer1Arc : pHeelStart;
  const outerArcStartAngle = Math.atan2(outerArcStartPt.y, outerArcStartPt.x);
  const outerArcEndAngle = Math.atan2(arcEndPoint.y, arcEndPoint.x);
  if (
    outerArcStartAngle < Math.PI / 2 &&
    outerArcEndAngle > Math.PI / 2
  ) {
    allPts.push({ x: 0, y: rOuter + f });
  }

  const minX = Math.min(...allPts.map((pt) => pt.x));
  const minY = Math.min(...allPts.map((pt) => pt.y));
  const maxX = Math.max(...allPts.map((pt) => pt.x));
  const maxY = Math.max(...allPts.map((pt) => pt.y));
  const shiftX = -minX;
  const shiftY = -minY;
  const nPt = (pt) => ({
    x: round4(pt.x + shiftX),
    y: round4(pt.y + shiftY),
  });

  const segments = [];
  let firstContourPoint;
  if (cfgIn.style === "chamfer") {
    firstContourPoint = chamfer1Face;
    segments.push({
      cmd: "M",
      x: nPt(chamfer1Face).x,
      y: nPt(chamfer1Face).y,
    });
    segments.push({
      cmd: "L",
      x: nPt(chamfer1Arc).x,
      y: nPt(chamfer1Arc).y,
    });
  } else if (cfgIn.style !== "none") {
    firstContourPoint = pCleat1Start;
    segments.push({ cmd: "M", x: nPt(pCleat1Start).x, y: nPt(pCleat1Start).y });
    segments.push({ cmd: "L", x: nPt(pCleat1End).x, y: nPt(pCleat1End).y });
    segments.push({
      cmd: "L",
      x: nPt({ x: rOuter, y: 0 }).x,
      y: nPt({ x: rOuter, y: 0 }).y,
    });
    segments.push({ cmd: "L", x: nPt(pHeelStart).x, y: nPt(pHeelStart).y });
  } else {
    firstContourPoint = { x: rOuter, y: 0 };
    segments.push({
      cmd: "M",
      x: nPt({ x: rOuter, y: 0 }).x,
      y: nPt({ x: rOuter, y: 0 }).y,
    });
    segments.push({ cmd: "L", x: nPt(pHeelStart).x, y: nPt(pHeelStart).y });
  }
  segments.push({
    cmd: "A",
    x: nPt(arcEndPoint).x,
    y: nPt(arcEndPoint).y,
    r: round4(rOuter + f),
    cw: false,
    largeArc: angleDeg > 180,
    cx: round4(shiftX),
    cy: round4(shiftY),
  });
  if (cfgOut.style === "chamfer") {
    segments.push({
      cmd: "L",
      x: nPt(chamfer2Face).x,
      y: nPt(chamfer2Face).y,
    });
    if (innerChamferOut) {
      segments.push({
        cmd: "L",
        x: nPt(inner2Face).x,
        y: nPt(inner2Face).y,
      });
      segments.push({
        cmd: "L",
        x: nPt(inner2Offset).x,
        y: nPt(inner2Offset).y,
      });
    }
  } else {
    segments.push({ cmd: "L", x: nPt(pFace2Outer).x, y: nPt(pFace2Outer).y });
    if (cfgOut.style !== "none") {
      segments.push({ cmd: "L", x: nPt(pCleat2Start).x, y: nPt(pCleat2Start).y });
      segments.push({ cmd: "L", x: nPt(pCleat2End).x, y: nPt(pCleat2End).y });
    }
  }
  if (!innerChamferOut) {
    segments.push({ cmd: "L", x: nPt(pFace2Inner).x, y: nPt(pFace2Inner).y });
  }
  if (throatGeometry) {
    if (!innerChamferOut) {
      segments.push({
        cmd: "L",
        x: nPt(throatGeometry.pThroatTop).x,
        y: nPt(throatGeometry.pThroatTop).y,
      });
    }
    segments.push({
      cmd: "L",
      x: nPt(throatGeometry.pThroatInnerFlange).x,
      y: nPt(throatGeometry.pThroatInnerFlange).y,
    });
    segments.push({
      cmd: "L",
      x: nPt(throatGeometry.pThroatInnerCorner).x,
      y: nPt(throatGeometry.pThroatInnerCorner).y,
    });
    segments.push({
      cmd: "L",
      x: nPt(throatGeometry.pThroatInnerFlange).x,
      y: nPt(throatGeometry.pThroatInnerFlange).y,
    });
    if (innerChamferIn) {
      segments.push({
        cmd: "L",
        x: nPt(inner1Offset).x,
        y: nPt(inner1Offset).y,
      });
      segments.push({
        cmd: "L",
        x: nPt(inner1Face).x,
        y: nPt(inner1Face).y,
      });
    } else {
      segments.push({
        cmd: "L",
        x: nPt(throatGeometry.pThroatBottom).x,
        y: nPt(throatGeometry.pThroatBottom).y,
      });
      segments.push({
        cmd: "L",
        x: nPt({ x: r, y: 0 }).x,
        y: nPt({ x: r, y: 0 }).y,
      });
    }
  } else {
    segments.push({
      cmd: "L",
      x: nPt({ x: r, y: 0 }).x,
      y: nPt({ x: r, y: 0 }).y,
    });
  }
  segments.push({
    cmd: "Z",
    x: nPt(firstContourPoint).x,
    y: nPt(firstContourPoint).y,
  });

  const bendLines = [];
  if (cfgIn.style === "miter" || cfgIn.style === "square") {
    bendLines.push({
      x1: nPt({ x: r, y: 0 }).x,
      y1: nPt({ x: r, y: 0 }).y,
      x2: nPt({ x: rOuter, y: 0 }).x,
      y2: nPt({ x: rOuter, y: 0 }).y,
      label: faceFlangeLabel(cfgIn, "IN"),
      type: cfgIn.flange === "sd" ? "cleat" : "end-flange",
    });
  }
  if (cfgOut.style === "miter" || cfgOut.style === "square") {
    bendLines.push({
      x1: nPt(pFace2Inner).x,
      y1: nPt(pFace2Inner).y,
      x2: nPt(pFace2Outer).x,
      y2: nPt(pFace2Outer).y,
      label: faceFlangeLabel(cfgOut, "OUT"),
      type: cfgOut.flange === "sd" ? "cleat" : "end-flange",
    });
  }
  if (throatGeometry) {
    let throatLipStart = { x: r, y: 0 };
    let throatLipEnd = pFace2Inner;
    if (innerChamferIn) {
      const corner = throatGeometry.pThroatInnerCorner;
      const wallDx = corner.x - r;
      const wallDy = corner.y;
      const wallLen = Math.hypot(wallDx, wallDy) || 1;
      const lipDist = Math.min(
        chamferLeg,
        Math.max(0.01, wallLen - 0.01)
      );
      throatLipStart = {
        x: round4(r + (wallDx / wallLen) * lipDist),
        y: round4((wallDy / wallLen) * lipDist),
      };
    }
    if (innerChamferOut) {
      const cutDx = inner2Offset.x - inner2Face.x;
      const cutDy = inner2Offset.y - inner2Face.y;
      const edgeDx = pFace2Inner.x - throatGeometry.pThroatInnerCorner.x;
      const edgeDy = pFace2Inner.y - throatGeometry.pThroatInnerCorner.y;
      if (
        Math.hypot(cutDx, cutDy) > 1e-9 &&
        Math.hypot(edgeDx, edgeDy) > 1e-9
      ) {
        const inter = lineIntersection(
          inner2Face,
          { x: cutDx, y: cutDy },
          throatGeometry.pThroatInnerCorner,
          { x: edgeDx, y: edgeDy }
        );
        throatLipEnd = { x: round4(inter.x), y: round4(inter.y) };
      }
    }
    bendLines.push(
      {
        x1: nPt(throatLipStart).x,
        y1: nPt(throatLipStart).y,
        x2: nPt(throatGeometry.pThroatInnerCorner).x,
        y2: nPt(throatGeometry.pThroatInnerCorner).y,
        label: "Pittsburgh Flange (1/4″)",
        type: "pittsburgh-flange",
      },
      {
        x1: nPt(throatGeometry.pThroatInnerCorner).x,
        y1: nPt(throatGeometry.pThroatInnerCorner).y,
        x2: nPt(throatLipEnd).x,
        y2: nPt(throatLipEnd).y,
        label: "Pittsburgh Flange (1/4″)",
        type: "pittsburgh-flange",
      }
    );
  }

  // 1/4" Pittsburgh flange bend line along the outer heel arc.
  const intersectCircleOnSegment = (pA, pB, radius) => {
    const dx = pB.x - pA.x;
    const dy = pB.y - pA.y;
    const qa = dx * dx + dy * dy;
    if (qa < 1e-12) return pB;
    const qb = 2 * (pA.x * dx + pA.y * dy);
    const qc = pA.x * pA.x + pA.y * pA.y - radius * radius;
    const disc = qb * qb - 4 * qa * qc;
    if (disc < 0) return pB;
    const sqrtDisc = Math.sqrt(disc);
    const candidates = [
      (-qb - sqrtDisc) / (2 * qa),
      (-qb + sqrtDisc) / (2 * qa),
    ].filter((t) => t >= -1e-6 && t <= 1 + 1e-6);
    if (!candidates.length) return pB;
    const t = candidates[0];
    return { x: pA.x + t * dx, y: pA.y + t * dy };
  };
  let heelStartAngle = 0;
  if (cfgIn.style === "chamfer" && chamfer1Face && chamfer1Arc) {
    const heelStart = intersectCircleOnSegment(
      chamfer1Face,
      chamfer1Arc,
      rOuter
    );
    heelStartAngle = Math.atan2(heelStart.y, heelStart.x);
  }
  let heelEndAngle = alpha;
  if (cfgOut.style === "chamfer" && chamfer2Face && chamfer2Arc) {
    const heelEnd = intersectCircleOnSegment(
      chamfer2Face,
      chamfer2Arc,
      rOuter
    );
    heelEndAngle = Math.atan2(heelEnd.y, heelEnd.x);
  }
  if (heelEndAngle > heelStartAngle + 1e-4) {
    const heelSteps = Math.max(8, Math.ceil((angleDeg / 90) * 16));
    for (let step = 0; step < heelSteps; step++) {
      const a0 =
        heelStartAngle +
        ((heelEndAngle - heelStartAngle) * step) / heelSteps;
      const a1 =
        heelStartAngle +
        ((heelEndAngle - heelStartAngle) * (step + 1)) / heelSteps;
      const ptA = nPt({
        x: rOuter * Math.cos(a0),
        y: rOuter * Math.sin(a0),
      });
      const ptB = nPt({
        x: rOuter * Math.cos(a1),
        y: rOuter * Math.sin(a1),
      });
      bendLines.push({
        x1: ptA.x,
        y1: ptA.y,
        x2: ptB.x,
        y2: ptB.y,
        label: "Pittsburgh Flange (1/4″)",
        type: "pittsburgh-flange",
      });
    }
  }

  let area;
  if (throatGeometry) {
    const nominalArea =
      (alpha / 2) * rOuter * rOuter -
      r * throatGeometry.pThroatInnerCorner.y;
    const throatSegL = throatGeometry.wallLength;
    const chamferCut =
      (cfgIn.style === "chamfer" ? chamferLeg * chamferLeg : 0) +
      (cfgOut.style === "chamfer" ? chamferLeg * chamferLeg : 0);
    area = round4(
      nominalArea +
        Math.max(0, turningSize - eIn) * eIn +
        Math.max(0, turningSize - eOut) * eOut +
        2 * (throatSegL - f) * f +
        alpha * rOuter * f -
        chamferCut / 2
    );
  } else {
    const nominalArea = (alpha / 2) * rOuter * rOuter;
    const chamferCut =
      (cfgIn.style === "chamfer" ? chamferLeg * chamferLeg : 0) +
      (cfgOut.style === "chamfer" ? chamferLeg * chamferLeg : 0);
    area = round4(
      nominalArea +
        turningSize * (eIn + eOut) +
        alpha * rOuter * f -
        chamferCut / 2
    );
  }

  return {
    width: round4(maxX - minX),
    height: round4(maxY - minY),
    area,
    segments: cleanSelfIntersectingCheekContour(segments),
    bendLines,
  };
}

/**
 * Calculates transition alignment offsets (dx, dy) based on justification.
 */
export function getTransitionOffsets(just, dW, dH) {
  switch (just) {
    case "left":
      return { dx: -dW / 2, dy: 0 };
    case "right":
      return { dx: dW / 2, dy: 0 };
    case "top":
      return { dx: 0, dy: -dH / 2 };
    case "bottom":
      return { dx: 0, dy: dH / 2 };
    case "top-left":
      return { dx: -dW / 2, dy: -dH / 2 };
    case "top-right":
      return { dx: dW / 2, dy: -dH / 2 };
    case "bottom-left":
      return { dx: -dW / 2, dy: dH / 2 };
    case "bottom-right":
      return { dx: dW / 2, dy: dH / 2 };
    case "center":
    default:
      return { dx: 0, dy: 0 };
  }
}

/**
 * Creates a general trapezoid flat panel (symmetric, right-angled, or skewed)
 * given its top base width, bottom base width, and left & right edge slant lengths.
 *
 * @param {number} top - top base width
 * @param {number} bottom - bottom base width
 * @param {number} left - left edge true slant length
 * @param {number} right - right edge true slant length
 */
export function createTrueTrapezoidPanel(top, bottom, left, right) {
  if (top <= 0 || bottom <= 0 || left <= 0 || right <= 0) {
    return {
      width: round4(Math.max(top, bottom)),
      height: 0,
      area: 0,
      segments: [],
    };
  }

  let x, h;
  // Symmetric case: equal side lengths -> centered isosceles trapezoid
  if (Math.abs(left - right) < 0.0001) {
    const inset = (top - bottom) / 2;
    h = Math.sqrt(Math.max(left ** 2 - inset ** 2, 0));
    x = inset;
  } else {
    // General case:
    // p1 = (0, 0), p2 = (top, 0), p4 = (x, h), p3 = (x + bottom, h)
    // |p1 - p4|^2 = left^2  => x^2 + h^2 = left^2
    // |p2 - p3|^2 = right^2 => (x + bottom - top)^2 + h^2 = right^2
    // 2 * x * (top - bottom) = left^2 - right^2 + (top - bottom)^2
    const denom = 2 * (top - bottom);
    if (Math.abs(denom) < 0.0001) {
      x = (left ** 2 - right ** 2) / (4 * top || 0.0001);
    } else {
      x = (left ** 2 - right ** 2 + (top - bottom) ** 2) / denom;
    }
    h = Math.sqrt(Math.max(left ** 2 - x ** 2, 0));
  }

  const rawP1 = { x: 0, y: 0 };
  const rawP2 = { x: top, y: 0 };
  const rawP3 = { x: x + bottom, y: h };
  const rawP4 = { x: x, y: h };

  // Normalize so the bounding box starts at (0, 0)
  const minX = Math.min(rawP1.x, rawP2.x, rawP3.x, rawP4.x);
  const maxX = Math.max(rawP1.x, rawP2.x, rawP3.x, rawP4.x);
  const minY = Math.min(rawP1.y, rawP2.y, rawP3.y, rawP4.y);
  const maxY = Math.max(rawP1.y, rawP2.y, rawP3.y, rawP4.y);

  const p1 = { x: round4(rawP1.x - minX), y: round4(rawP1.y - minY) };
  const p2 = { x: round4(rawP2.x - minX), y: round4(rawP2.y - minY) };
  const p3 = { x: round4(rawP3.x - minX), y: round4(rawP3.y - minY) };
  const p4 = { x: round4(rawP4.x - minX), y: round4(rawP4.y - minY) };

  const segments = [
    { cmd: "M", x: p1.x, y: p1.y },
    { cmd: "L", x: p2.x, y: p2.y },
    { cmd: "L", x: p3.x, y: p3.y },
    { cmd: "L", x: p4.x, y: p4.y },
    { cmd: "Z", x: p1.x, y: p1.y },
  ];

  return {
    width: round4(maxX - minX),
    height: round4(maxY - minY),
    area: round4(0.5 * (top + bottom) * h),
    segments,
  };
}

/**
 * Finds the intersection point of two lines given in point-direction form:
 * Line 1: p1 + t * d1
 * Line 2: p2 + u * d2
 */
export function lineIntersection(p1, d1, p2, d2) {
  const det = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(det) < 1e-9) {
    // Parallel lines; fallback
    return { x: p1.x, y: p1.y };
  }
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const t = (dx * d2.y - dy * d2.x) / det;
  return {
    x: p1.x + t * d1.x,
    y: p1.y + t * d1.y,
  };
}

/**
 * Creates a transition flat panel with allowances and 45° corner miter notches:
 * - Nominal trapezoid vertices: P1(0,0), P2(top,0), P3(x+bottom,h), P4(x,h)
 * - Top base: S-cleat / Drive-cleat flange (depth n = cleatNotch, default 1.0")
 * - Bottom base: S-cleat / Drive-cleat flange (depth n = cleatNotch, default 1.0")
 * - Left slant edge (P1 -> P4): Pittsburgh pocket (allowance p = pocketAllowance, default 1.0")
 * - Right slant edge (P2 -> P3): Pittsburgh flange (allowance f = flangeAllowance, default 0.25")
 * - 45° corner miter notches meeting directly at the 4 bend line corner vertices (P1, P2, P3, P4)
 */
export function createTransitionNotchedPanel(
  top,
  bottom,
  left,
  right,
  opts = {}
) {
  const leftAllowance =
    opts.leftAllowance !== undefined
      ? opts.leftAllowance
      : opts.pocketAllowance !== undefined
      ? opts.pocketAllowance
      : 1.0;
  const rightAllowance =
    opts.rightAllowance !== undefined
      ? opts.rightAllowance
      : opts.flangeAllowance !== undefined
      ? opts.flangeAllowance
      : 0.25;
  const n = opts.cleatNotch !== undefined ? opts.cleatNotch : 1.0;
  const topFlange = normalizeStraightFlange(
    opts.topFlange ?? opts.flangeIn ?? "sd"
  );
  const bottomFlange = normalizeStraightFlange(
    opts.bottomFlange ?? opts.flangeOut ?? "sd"
  );

  const leftLabel =
    opts.leftLabel ||
    (Math.abs(leftAllowance - 1.0) < 1e-4
      ? "Pittsburgh Pocket (1″)"
      : `Pittsburgh Flange (${leftAllowance}″)`);
  const rightLabel =
    opts.rightLabel ||
    (Math.abs(rightAllowance - 0.25) < 1e-4
      ? "Pittsburgh Flange (1/4″)"
      : `Pittsburgh Pocket (${rightAllowance}″)`);

  const leftType =
    opts.leftType ||
    (Math.abs(leftAllowance - 1.0) < 1e-4
      ? "pittsburgh-pocket"
      : "pittsburgh-flange");
  const rightType =
    opts.rightType ||
    (Math.abs(rightAllowance - 0.25) < 1e-4
      ? "pittsburgh-flange"
      : "pittsburgh-pocket");

  const p = leftAllowance;
  const f = rightAllowance;

  if (top <= 0 || bottom <= 0 || left <= 0 || right <= 0) {
    return {
      width: round4(Math.max(top, bottom)),
      height: 0,
      area: 0,
      segments: [],
      bendLines: [],
    };
  }

  // 1. Solve the trapezoid body corners: P1, P2, P3, P4
  let x, h;
  if (Math.abs(left - right) < 0.0001) {
    const inset = (top - bottom) / 2;
    h = Math.sqrt(Math.max(left ** 2 - inset ** 2, 0));
    x = inset;
  } else {
    const denom = 2 * (top - bottom);
    if (Math.abs(denom) < 0.0001) {
      x = (left ** 2 - right ** 2) / (4 * top || 0.0001);
    } else {
      x = (left ** 2 - right ** 2 + (top - bottom) ** 2) / denom;
    }
    h = Math.sqrt(Math.max(left ** 2 - x ** 2, 0));
  }

  const rawP1 = { x: 0, y: 0 };
  const rawP2 = { x: top, y: 0 };
  const rawP3 = { x: x + bottom, y: h };
  const rawP4 = { x: x, y: h };

  // 2. Outward unit normals for left edge (P1 -> P4) and right edge (P2 -> P3)
  // Left edge vector:
  const vLeft = { x: rawP4.x - rawP1.x, y: rawP4.y - rawP1.y };
  const lenLeft = Math.sqrt(vLeft.x ** 2 + vLeft.y ** 2) || 1;
  const dirLeft = { x: vLeft.x / lenLeft, y: vLeft.y / lenLeft };
  // Normal pointing outward (leftwards): (-dirLeft.y, dirLeft.x)
  const normLeft = { x: -dirLeft.y, y: dirLeft.x };

  // Right edge vector:
  const vRight = { x: rawP3.x - rawP2.x, y: rawP3.y - rawP2.y };
  const lenRight = Math.sqrt(vRight.x ** 2 + vRight.y ** 2) || 1;
  const dirRight = { x: vRight.x / lenRight, y: vRight.y / lenRight };
  // Normal pointing outward (rightwards): (dirRight.y, -dirRight.x)
  const normRight = { x: dirRight.y, y: -dirRight.x };

  // 3. Pittsburgh outer allowance lines:
  // Left allowance line passes through rawP1 + p * normLeft with direction dirLeft
  const ptLeftLine = {
    x: rawP1.x + p * normLeft.x,
    y: rawP1.y + p * normLeft.y,
  };
  // Right allowance line passes through rawP2 + f * normRight with direction dirRight
  const ptRightLine = {
    x: rawP2.x + f * normRight.x,
    y: rawP2.y + f * normRight.y,
  };

  // 4. Corner miter lines at 45° meeting directly at vertices P1..P4:
  // - Top-left (at P1): 45° towards (-x, -y), direction (-1, 1) in coordinate system
  const rayP1 = { x: -1, y: 1 };
  const interTL = lineIntersection(rawP1, rayP1, ptLeftLine, dirLeft);

  // Top-right (at P2): ray goes dx = 1, dy = 1
  const rayP2 = { x: 1, y: 1 };
  const interTR = lineIntersection(rawP2, rayP2, ptRightLine, dirRight);

  // Bottom-right (at P3): ray goes dx = -1, dy = 1
  const rayP3 = { x: -1, y: 1 };
  const interBR = lineIntersection(rawP3, rayP3, ptRightLine, dirRight);

  // Bottom-left (at P4): ray goes dx = -1, dy = -1
  const rayP4 = { x: -1, y: -1 };
  const interBL = lineIntersection(rawP4, rayP4, ptLeftLine, dirLeft);

  // Guard the fixed 45° corner cuts against near-parallel side edges on very
  // skewed panels: if the cut intersection flies far outside the panel band
  // or the two cuts on a side get reversed, drop the offending corner point
  // so the contour stays clean instead of producing a long spike.
  const isNestedTopFlange =
    topFlange === "sd" || topFlange === "flange_in";
  const isNestedBottomFlange =
    bottomFlange === "sd" || bottomFlange === "flange_in";
  const withinPanelBand = (pt) =>
    Number.isFinite(pt.x) &&
    Number.isFinite(pt.y) &&
    pt.y >= -n - 1e-4 &&
    pt.y <= h + n + 1e-4;
  const sideParam = (pt, origin, dir) =>
    (pt.x - origin.x) * dir.x + (pt.y - origin.y) * dir.y;
  const ptDistance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let useInterTR = isNestedTopFlange && withinPanelBand(interTR);
  let useInterTL = isNestedTopFlange && withinPanelBand(interTL);
  let useInterBR = isNestedBottomFlange && withinPanelBand(interBR);
  let useInterBL = isNestedBottomFlange && withinPanelBand(interBL);
  if (useInterTR && useInterBR) {
    if (
      sideParam(interTR, ptRightLine, dirRight) >
      sideParam(interBR, ptRightLine, dirRight) + 1e-4
    ) {
      if (ptDistance(interTR, rawP2) >= ptDistance(interBR, rawP3)) {
        useInterTR = false;
      } else {
        useInterBR = false;
      }
    }
  }
  if (useInterTL && useInterBL) {
    if (
      sideParam(interTL, ptLeftLine, dirLeft) >
      sideParam(interBL, ptLeftLine, dirLeft) + 1e-4
    ) {
      if (ptDistance(interTL, rawP1) >= ptDistance(interBL, rawP4)) {
        useInterTL = false;
      } else {
        useInterBL = false;
      }
    }
  }

  // 5. Build raw contour vertices in clockwise order, honoring per-end flange types.
  const lineXAtY = (point, dir, targetY) => {
    if (Math.abs(dir.y) < 1e-9) return point.x;
    return point.x + ((targetY - point.y) / dir.y) * dir.x;
  };
  const leftAtTop = {
    x: lineXAtY(ptLeftLine, dirLeft, 0),
    y: 0,
  };
  const leftAtBottom = {
    x: lineXAtY(ptLeftLine, dirLeft, h),
    y: h,
  };
  const rightAtTop = {
    x: lineXAtY(ptRightLine, dirRight, 0),
    y: 0,
  };
  const rightAtBottom = {
    x: lineXAtY(ptRightLine, dirRight, h),
    y: h,
  };

  const rawPoints = [];
  const addRawPoint = (x, y) => {
    const last = rawPoints[rawPoints.length - 1];
    if (!last || Math.abs(last.x - x) > 1e-9 || Math.abs(last.y - y) > 1e-9) {
      rawPoints.push({ x, y });
    }
  };

  // Top = IN end
  let topLeftSide;
  let topLeftClosePoints = [];
  if (topFlange === "sd" || topFlange === "flange_in") {
    addRawPoint(rawP1.x + n, -n);
    addRawPoint(rawP2.x - n, -n);
    addRawPoint(rawP2.x, rawP2.y);
    if (useInterTR) addRawPoint(interTR.x, interTR.y);
    topLeftSide = useInterTL ? interTL : null;
    topLeftClosePoints = [rawP1];
  } else if (topFlange === "flange_out") {
    addRawPoint(rawP1.x, -n);
    addRawPoint(rawP2.x, -n);
    addRawPoint(rawP2.x, rawP2.y);
    addRawPoint(rightAtTop.x, rightAtTop.y);
    topLeftSide = leftAtTop;
    topLeftClosePoints = [rawP1];
  } else {
    // Raw / DM35: no corner cuts and no end extension
    addRawPoint(leftAtTop.x, leftAtTop.y);
    addRawPoint(rightAtTop.x, rightAtTop.y);
    topLeftSide = leftAtTop;
    topLeftClosePoints = [];
  }

  // Bottom = OUT end
  if (bottomFlange === "sd" || bottomFlange === "flange_in") {
    if (useInterBR) addRawPoint(interBR.x, interBR.y);
    addRawPoint(rawP3.x, rawP3.y);
    addRawPoint(rawP3.x - n, h + n);
    addRawPoint(rawP4.x + n, h + n);
    addRawPoint(rawP4.x, rawP4.y);
    if (useInterBL) addRawPoint(interBL.x, interBL.y);
  } else if (bottomFlange === "flange_out") {
    addRawPoint(rightAtBottom.x, rightAtBottom.y);
    addRawPoint(rawP3.x, rawP3.y);
    addRawPoint(rawP3.x, h + n);
    addRawPoint(rawP4.x, h + n);
    addRawPoint(rawP4.x, rawP4.y);
    addRawPoint(leftAtBottom.x, leftAtBottom.y);
  } else {
    addRawPoint(rightAtBottom.x, rightAtBottom.y);
    addRawPoint(leftAtBottom.x, leftAtBottom.y);
  }

  if (topLeftSide) addRawPoint(topLeftSide.x, topLeftSide.y);
  topLeftClosePoints.forEach((pt) => addRawPoint(pt.x, pt.y));

  if (
    rawPoints.length > 1 &&
    Math.abs(rawPoints[rawPoints.length - 1].x - rawPoints[0].x) < 1e-9 &&
    Math.abs(rawPoints[rawPoints.length - 1].y - rawPoints[0].y) < 1e-9
  ) {
    rawPoints.pop();
  }

  // 6. Normalize so bounding box starts at (0, 0)
  const minX = Math.min(...rawPoints.map((pt) => pt.x));
  const maxX = Math.max(...rawPoints.map((pt) => pt.x));
  const minY = Math.min(...rawPoints.map((pt) => pt.y));
  const maxY = Math.max(...rawPoints.map((pt) => pt.y));

  const pts = rawPoints.map((pt) => ({
    x: round4(pt.x - minX),
    y: round4(pt.y - minY),
  }));

  const p1 = { x: round4(rawP1.x - minX), y: round4(rawP1.y - minY) };
  const p2 = { x: round4(rawP2.x - minX), y: round4(rawP2.y - minY) };
  const p3 = { x: round4(rawP3.x - minX), y: round4(rawP3.y - minY) };
  const p4 = { x: round4(rawP4.x - minX), y: round4(rawP4.y - minY) };

  const segments = [
    { cmd: "M", x: pts[0].x, y: pts[0].y },
    ...pts.slice(1).map((pt) => ({ cmd: "L", x: pt.x, y: pt.y })),
    { cmd: "Z", x: pts[0].x, y: pts[0].y },
  ];

  // Calculate area using Shoelace formula
  let polyArea = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    polyArea += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
  }
  polyArea = Math.abs(polyArea) / 2;

  // Bend lines for the selected end flanges and longitudinal seams.
  const bendLines = [];

  if (topFlange === "sd") {
    bendLines.push({
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
      label: "IN Cleat Flange (1″)",
      type: "cleat",
    });
  } else if (topFlange === "flange_in" || topFlange === "flange_out") {
    bendLines.push({
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
      label: `1" Flange ${topFlange === "flange_in" ? "In" : "Out"} (IN)`,
      type: "end-flange",
    });
  }

  if (bottomFlange === "sd") {
    bendLines.push({
      x1: p4.x,
      y1: p4.y,
      x2: p3.x,
      y2: p3.y,
      label: "OUT Cleat Flange (1″)",
      type: "cleat",
    });
  } else if (bottomFlange === "flange_in" || bottomFlange === "flange_out") {
    bendLines.push({
      x1: p4.x,
      y1: p4.y,
      x2: p3.x,
      y2: p3.y,
      label: `1" Flange ${bottomFlange === "flange_in" ? "In" : "Out"} (OUT)`,
      type: "end-flange",
    });
  }

  bendLines.push(
    {
      x1: p1.x,
      y1: p1.y,
      x2: p4.x,
      y2: p4.y,
      label: leftLabel,
      type: leftType,
    },
    {
      x1: p2.x,
      y1: p2.y,
      x2: p3.x,
      y2: p3.y,
      label: rightLabel,
      type: rightType,
    }
  );

  return {
    width: round4(maxX - minX),
    height: round4(maxY - minY),
    area: round4(polyArea),
    segments,
    bendLines,
    nominalCorners: { p1, p2, p3, p4 },
  };
}

/**
 * Creates a symmetric trapezoid flat panel
 */
function createTrapezoid(b1, b2, height) {
  const maxB = Math.max(b1, b2);
  const x0 = round4((maxB - b1) / 2);
  const x1 = round4(x0 + b1);
  const x2 = round4((maxB - b2) / 2 + b2);
  const x3 = round4((maxB - b2) / 2);

  const segments = [
    { cmd: "M", x: x0, y: 0 },
    { cmd: "L", x: x1, y: 0 },
    { cmd: "L", x: x2, y: height },
    { cmd: "L", x: x3, y: height },
    { cmd: "Z", x: x0, y: 0 },
  ];

  return {
    width: round4(maxB),
    height: round4(height),
    area: round4(0.5 * (b1 + b2) * height),
    segments,
  };
}

/**
 * Creates an offset S-shaped panel constructed from two tangent circular arcs
 * of radius R = (shift^2 + length^2) / (4 * shift) on each side, with:
 * - 1.0" S-cleat flanges along the transverse face ends with 45° corner notches
 * - 1/4" Pittsburgh flanges along the lateral curved edges
 * - Bend lines for folding
 *
 * @param {number} length - Nominal duct length
 * @param {number} panelWidth - Nominal duct width or height
 * @param {number} offset - Offset shift distance
 * @param {number} sCleat - S-cleat flange width (default 1.0")
 * @param {number} flange - Pittsburgh flange width (default 0.25")
 */
export function createOffsetSCurvePanel(
  length,
  panelWidth,
  offset,
  sCleat = 1.0,
  flange = 0.25,
  flangeIn = "sd",
  flangeOut = "sd"
) {
  const l = Number(length) || 0;
  const wp = Number(panelWidth) || 0;
  const s = Math.abs(Number(offset)) || 0;
  const f = flange;

  const inCfg = getElbowFaceFlange(flangeIn);
  const outCfg = getElbowFaceFlange(flangeOut);
  const styleIn =
    inCfg.style === "miter"
      ? "miter"
      : inCfg.style === "square"
      ? "square"
      : "none";
  const styleOut =
    outCfg.style === "miter"
      ? "miter"
      : outCfg.style === "square"
      ? "square"
      : "none";
  const cIn = styleIn === "none" ? 0 : inCfg.ext || 1.0;
  const cOut = styleOut === "none" ? 0 : outCfg.ext || 1.0;

  const endFlangePoints = (style, c, isLeft) => {
    if (style === "miter") {
      return isLeft
        ? [
            { x: -c, y: c },
            { x: -c, y: wp - c },
          ]
        : [
            { x: l + c, y: s + wp - c },
            { x: l + c, y: s + c },
          ];
    }
    if (style === "square") {
      return isLeft
        ? [
            { x: -c, y: 0 },
            { x: -c, y: wp },
          ]
        : [
            { x: l + c, y: s + wp },
            { x: l + c, y: s },
          ];
    }
    return [];
  };

  const endFlangeLabel = (flangeType, endLabel) => {
    if (flangeType === "flange_in") return `1" Flange In (${endLabel})`;
    if (flangeType === "flange_out") return `1" Flange Out (${endLabel})`;
    return `S-Cleat Flange (1″)`;
  };

  const polygonArea = (pts) => {
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      sum += a.x * b.y - b.x * a.y;
    }
    return Math.abs(sum) / 2;
  };

  if (s <= 0.001) {
    // Flat rectangular panel with side flanges and optional end flanges.
    const rawPts = [
      { x: 0, y: wp },
      { x: f, y: wp + f },
      { x: l - f, y: wp + f },
      { x: l, y: wp },
      ...endFlangePoints(styleOut, cOut, false),
      { x: l, y: 0 },
      { x: l - f, y: -f },
      { x: f, y: -f },
      { x: 0, y: 0 },
      ...endFlangePoints(styleIn, cIn, true),
    ];

    const minX = Math.min(...rawPts.map((pt) => pt.x));
    const maxX = Math.max(...rawPts.map((pt) => pt.x));
    const minY = Math.min(...rawPts.map((pt) => pt.y));
    const maxY = Math.max(...rawPts.map((pt) => pt.y));
    const nPt = (pt) => ({ x: round4(pt.x - minX), y: round4(pt.y - minY) });

    const segments = rawPts.map((pt, index) =>
      index === 0
        ? { cmd: "M", x: nPt(pt).x, y: nPt(pt).y }
        : { cmd: "L", x: nPt(pt).x, y: nPt(pt).y }
    );
    segments.push({ cmd: "Z", x: nPt(rawPts[0]).x, y: nPt(rawPts[0]).y });

    const bendLines = [
      {
        x1: nPt({ x: 0, y: 0 }).x,
        y1: nPt({ x: 0, y: 0 }).y,
        x2: nPt({ x: l, y: 0 }).x,
        y2: nPt({ x: l, y: 0 }).y,
        label: "Pittsburgh Flange (1/4″)",
        type: "pittsburgh-flange",
      },
      {
        x1: nPt({ x: 0, y: wp }).x,
        y1: nPt({ x: 0, y: wp }).y,
        x2: nPt({ x: l, y: wp }).x,
        y2: nPt({ x: l, y: wp }).y,
        label: "Pittsburgh Flange (1/4″)",
        type: "pittsburgh-flange",
      },
    ];
    const flatSdFold = Math.min(sCleat, Math.max(0, l / 2 - 0.1));
    if (flangeIn === "sd" && flatSdFold > 0.001) {
      const a = nPt({ x: flatSdFold, y: 0 });
      const b = nPt({ x: flatSdFold, y: wp });
      bendLines.push({
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        label: "S-Cleat Flange (IN)",
        type: "cleat",
      });
    }
    if (flangeOut === "sd" && flatSdFold > 0.001) {
      const a = nPt({ x: l - flatSdFold, y: 0 });
      const b = nPt({ x: l - flatSdFold, y: wp });
      bendLines.push({
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        label: "S-Cleat Flange (OUT)",
        type: "cleat",
      });
    }
    if (styleIn !== "none") {
      bendLines.push({
        x1: nPt({ x: 0, y: 0 }).x,
        y1: nPt({ x: 0, y: 0 }).y,
        x2: nPt({ x: 0, y: wp }).x,
        y2: nPt({ x: 0, y: wp }).y,
        label: endFlangeLabel(flangeIn, "IN"),
        type: "end-flange",
      });
    }
    if (styleOut !== "none") {
      bendLines.push({
        x1: nPt({ x: l, y: 0 }).x,
        y1: nPt({ x: l, y: 0 }).y,
        x2: nPt({ x: l, y: wp }).x,
        y2: nPt({ x: l, y: wp }).y,
        label: endFlangeLabel(flangeOut, "OUT"),
        type: "end-flange",
      });
    }

    return {
      width: round4(maxX - minX),
      height: round4(maxY - minY),
      area: round4(polygonArea(rawPts)),
      segments,
      bendLines,
    };
  }

  // Radius of the two tangent arcs: r = (s^2 + l^2) / (4 * s)
  const r = (s * s + l * l) / (4 * s);
  const tOuter = solveArcRay(r, f, false);
  const tInner = solveArcRay(r, f, true);

  const c1 = { x: 0, y: r };
  const c2 = { x: l, y: s - r };
  const dx = (c2.x - c1.x) / (2 * r);
  const dy = (c2.y - c1.y) / (2 * r);

  const pBotInflection = {
    x: c1.x + (r + f) * dx,
    y: c1.y + (r + f) * dy,
  };
  const pTopInflection = {
    x: pBotInflection.x,
    y: pBotInflection.y + wp,
  };

  const pCorner1 = { x: 0, y: 0 };
  const pCorner2 = { x: 0, y: wp };
  const pCorner3 = { x: l, y: s + wp };
  const pCorner4 = { x: l, y: s };
  const pTopStart = { x: tInner, y: wp + tInner };
  const pTopEnd = { x: l - tOuter, y: s + wp + tOuter };
  const pBotStart = { x: l - tInner, y: s - tInner };
  const pBotEnd = { x: tOuter, y: -tOuter };

  const rightFlangePts = endFlangePoints(styleOut, cOut, false);
  const leftFlangePts = endFlangePoints(styleIn, cIn, true);

  const rawPts = [
    pCorner2,
    pTopStart,
    pTopInflection,
    pTopEnd,
    pCorner3,
    ...rightFlangePts,
    pCorner4,
    pBotStart,
    pBotInflection,
    pBotEnd,
    pCorner1,
    ...leftFlangePts,
  ];

  const minX = Math.min(...rawPts.map((pt) => pt.x));
  const maxX = Math.max(...rawPts.map((pt) => pt.x));
  const minY = Math.min(...rawPts.map((pt) => pt.y));
  const maxY = Math.max(...rawPts.map((pt) => pt.y));
  const nPt = (pt) => ({ x: round4(pt.x - minX), y: round4(pt.y - minY) });

  const segments = [
    { cmd: "M", x: nPt(pCorner2).x, y: nPt(pCorner2).y },
    { cmd: "L", x: nPt(pTopStart).x, y: nPt(pTopStart).y },
    {
      cmd: "A",
      x: nPt(pTopInflection).x,
      y: nPt(pTopInflection).y,
      r: round4(r - f),
      cw: false,
      largeArc: false,
      cx: round4(0 - minX),
      cy: round4(r + wp - minY),
    },
    {
      cmd: "A",
      x: nPt(pTopEnd).x,
      y: nPt(pTopEnd).y,
      r: round4(r + f),
      cw: true,
      largeArc: false,
      cx: round4(l - minX),
      cy: round4(s - r + wp - minY),
    },
    { cmd: "L", x: nPt(pCorner3).x, y: nPt(pCorner3).y },
    ...rightFlangePts.map((pt) => ({
      cmd: "L",
      x: nPt(pt).x,
      y: nPt(pt).y,
    })),
    { cmd: "L", x: nPt(pCorner4).x, y: nPt(pCorner4).y },
    { cmd: "L", x: nPt(pBotStart).x, y: nPt(pBotStart).y },
    {
      cmd: "A",
      x: nPt(pBotInflection).x,
      y: nPt(pBotInflection).y,
      r: round4(r - f),
      cw: false,
      largeArc: false,
      cx: round4(l - minX),
      cy: round4(s - r - minY),
    },
    {
      cmd: "A",
      x: nPt(pBotEnd).x,
      y: nPt(pBotEnd).y,
      r: round4(r + f),
      cw: true,
      largeArc: false,
      cx: round4(0 - minX),
      cy: round4(r - minY),
    },
    { cmd: "L", x: nPt(pCorner1).x, y: nPt(pCorner1).y },
    ...leftFlangePts.map((pt) => ({
      cmd: "L",
      x: nPt(pt).x,
      y: nPt(pt).y,
    })),
    { cmd: "Z", x: nPt(pCorner2).x, y: nPt(pCorner2).y },
  ];

  // Curved side-flange bend lines follow the S-shaped body edges instead
  // of cutting straight across the panel.
  const thetaD = Math.atan2(dy, dx);
  const sampleArcPoints = (cx, cy, radius, a0, a1, steps = 16) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const angle = a0 + ((a1 - a0) * i) / steps;
      return {
        x: cx + radius * Math.cos(angle),
        y: cy + radius * Math.sin(angle),
      };
    });
  const bottomCurvePoints = [
    ...sampleArcPoints(c1.x, c1.y, r, -Math.PI / 2, thetaD),
    ...sampleArcPoints(
      c2.x,
      c2.y,
      r,
      thetaD + Math.PI,
      Math.PI / 2
    ).slice(1),
  ];
  bottomCurvePoints[0] = pCorner1;
  bottomCurvePoints[bottomCurvePoints.length - 1] = pCorner4;
  const topCurvePoints = bottomCurvePoints.map((pt) => ({
    x: pt.x,
    y: pt.y + wp,
  }));
  topCurvePoints[0] = pCorner2;
  topCurvePoints[topCurvePoints.length - 1] = pCorner3;

  const curvedBendLines = (points) =>
    points.slice(1).map((pt, index) => {
      const a = nPt(points[index]);
      const b = nPt(pt);
      return {
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        label: "Pittsburgh Flange (1/4″)",
        type: "pittsburgh-flange",
      };
    });

  const bendLines = [
    ...curvedBendLines(bottomCurvePoints),
    ...curvedBendLines(topCurvePoints),
  ];
  const curvedSdFold = Math.min(sCleat, Math.max(0, l / 2 - 0.1));
  if (flangeIn === "sd" && curvedSdFold > 0.001) {
    const yBottom =
      r - Math.sqrt(Math.max(r * r - curvedSdFold * curvedSdFold, 0));
    const a = nPt({ x: curvedSdFold, y: yBottom });
    const b = nPt({ x: curvedSdFold, y: yBottom + wp });
    bendLines.push({
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      label: "S-Cleat Flange (IN)",
      type: "cleat",
    });
  }
  if (flangeOut === "sd" && curvedSdFold > 0.001) {
    const xRight = l - curvedSdFold;
    const yBottom =
      s -
      r +
      Math.sqrt(Math.max(r * r - curvedSdFold * curvedSdFold, 0));
    const a = nPt({ x: xRight, y: yBottom });
    const b = nPt({ x: xRight, y: yBottom + wp });
    bendLines.push({
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      label: "S-Cleat Flange (OUT)",
      type: "cleat",
    });
  }
  if (styleIn !== "none") {
    bendLines.push({
      x1: nPt(pCorner1).x,
      y1: nPt(pCorner1).y,
      x2: nPt(pCorner2).x,
      y2: nPt(pCorner2).y,
      label: endFlangeLabel(flangeIn, "IN"),
      type: "end-flange",
    });
  }
  if (styleOut !== "none") {
    bendLines.push({
      x1: nPt(pCorner4).x,
      y1: nPt(pCorner4).y,
      x2: nPt(pCorner3).x,
      y2: nPt(pCorner3).y,
      label: endFlangeLabel(flangeOut, "OUT"),
      type: "end-flange",
    });
  }

  const alpha = Math.asin(Math.min(1, l / (2 * r)));
  const developedCurveLength = 2 * r * alpha;
  const nominalArea = developedCurveLength * wp;
  const area = round4(
    nominalArea +
      (wp - cIn) * cIn +
      (wp - cOut) * cOut +
      2 * (developedCurveLength - f) * f
  );

  return {
    width: round4(maxX - minX),
    height: round4(maxY - minY),
    area,
    radiusPoint: round4(r),
    segments,
    bendLines,
  };
}

/**
 * Creates an end cap flat plate with 45-degree corner miter notches for folding flanges.
 * The notch line enters directly into each bend line corner:
 * (effF, effF), (effF + w, effF), (effF + w, effF + h), (effF, effF + h)
 */
function createNotchedFlangePlate(w, h, f) {
  if (f <= 0.001) {
    return {
      width: round4(w),
      height: round4(h),
      area: round4(w * h),
      segments: createRectSegments(w, h),
    };
  }

  const effF = Math.min(f, (w - 0.1) / 2, (h - 0.1) / 2);
  const totalW = round4(w + 2 * effF);
  const totalH = round4(h + 2 * effF);

  // Mitered corner cuts meeting directly at the 4 bend line corners
  const segments = [
    { cmd: "M", x: round4(2 * effF), y: 0 },
    { cmd: "L", x: round4(w), y: 0 },
    { cmd: "L", x: round4(effF + w), y: round4(effF) },
    { cmd: "L", x: totalW, y: round4(2 * effF) },
    { cmd: "L", x: totalW, y: round4(h) },
    { cmd: "L", x: round4(effF + w), y: round4(effF + h) },
    { cmd: "L", x: round4(w), y: totalH },
    { cmd: "L", x: round4(2 * effF), y: totalH },
    { cmd: "L", x: round4(effF), y: round4(effF + h) },
    { cmd: "L", x: 0, y: round4(h) },
    { cmd: "L", x: 0, y: round4(2 * effF) },
    { cmd: "L", x: round4(effF), y: round4(effF) },
    { cmd: "Z", x: round4(2 * effF), y: 0 },
  ];

  const area = round4(totalW * totalH - 8 * effF * effF);

  return {
    width: totalW,
    height: totalH,
    area,
    segments,
  };
}

/**
 * Builds the straight duct flat-pattern outline for independent start/end flanges.
 * start = bottom of the flat pattern, end = top of the flat pattern.
 *
 * - S&D: 1" end zone with 45° corner cuts, no length allowance
 * - 1" flange in: +1" extension with 45° corner cuts and fold line
 * - 1" flange out: +1" extension, straight cuts from flange edge to body, fold line
 * - Raw / DM35: plain square corners, no end allowance, no end fold line
 */
export function getStraightContourPoints({
  bodyW,
  cutL,
  pocketAllowance = 1.0,
  flangeAllowance = 0.25,
  endZone = 1.0,
  flangeEnd = "sd",
  flangeStart = "sd",
  elbowSDChamfer = false,
} = {}) {
  const bodyWidth = Number(bodyW) || 0;
  const length = Number(cutL) || 0;
  const p = Number(pocketAllowance) || 0;
  const f = Number(flangeAllowance) || 0;
  const totalW = round4(p + bodyWidth + f);
  const n = Math.max(0, Math.min(Number(endZone) || 0, length / 2 - 0.1));
  const top = normalizeStraightFlange(flangeEnd);
  const bottom = normalizeStraightFlange(flangeStart);
  const topChamfer = elbowSDChamfer && top === "sd";
  const bottomChamfer = elbowSDChamfer && bottom === "sd";
  const topRawLike = top === "raw" || top === "dm35" || topChamfer;
  const bottomRawLike = bottom === "raw" || bottom === "dm35" || bottomChamfer;

  const topDepth = topChamfer ? 0 : topRawLike ? 0 : n;
  const bottomDepth = bottomChamfer ? 0 : bottomRawLike ? 0 : n;

  if (
    bodyWidth <= 0 ||
    length <= 0 ||
    length <= 2 * (n + Math.max(p, f)) ||
    n <= 0.001
  ) {
    return {
      points: [
        { x: 0, y: 0 },
        { x: totalW, y: 0 },
        { x: totalW, y: round4(length) },
        { x: 0, y: round4(length) },
      ],
      width: totalW,
      height: round4(length),
      area: round4(totalW * length),
      topDepth: 0,
      bottomDepth: 0,
    };
  }

  const points = [];
  const add = (x, y) => {
    const point = { x: round4(x), y: round4(y) };
    const last = points[points.length - 1];
    if (
      !last ||
      Math.abs(last.x - point.x) > 1e-6 ||
      Math.abs(last.y - point.y) > 1e-6
    ) {
      points.push(point);
    }
  };

  // TOP = end flange (clockwise traversal)
  let topLeftSideY = 0;
  if (topChamfer) {
    // S&D elbow: simple 45° corner chamfers without changing ordered length
    add(0, n);
    add(n, 0);
    add(totalW - n, 0);
    add(totalW, n);
    topLeftSideY = n;
  } else if (top === "raw" || top === "dm35") {
    add(0, 0);
    add(totalW, 0);
  } else if (top === "flange_out") {
    add(p, 0);
    add(p + bodyWidth, 0);
    add(p + bodyWidth, n);
    add(totalW, n);
    topLeftSideY = n;
  } else {
    // S&D and 1" flange in: 45° corner cuts
    add(p + n, 0);
    add(p + bodyWidth - n, 0);
    add(p + bodyWidth, n);
    add(totalW, n + f);
    topLeftSideY = n + p;
  }

  // BOTTOM = start flange (right to left)
  if (bottomChamfer) {
    add(totalW, length - n);
    add(totalW - n, length);
    add(n, length);
    add(0, length - n);
  } else if (bottom === "raw" || bottom === "dm35") {
    add(totalW, length);
    add(0, length);
  } else if (bottom === "flange_out") {
    add(totalW, length - n);
    add(p + bodyWidth, length - n);
    add(p + bodyWidth, length);
    add(p, length);
    add(p, length - n);
    add(0, length - n);
  } else {
    add(totalW, length - (n + f));
    add(p + bodyWidth, length - n);
    add(p + bodyWidth - n, length);
    add(p + n, length);
    add(p, length - n);
    add(0, length - (n + p));
  }

  // LEFT SIDE going up, then top-left corner path back to first point
  add(0, topLeftSideY);
  if (top === "flange_out" || top === "sd" || top === "flange_in") {
    if (!topChamfer) add(p, n);
  }

  // Close polygon: remove explicit duplicate of the first point (Z closes it)
  if (
    points.length > 1 &&
    Math.abs(points[points.length - 1].x - points[0].x) < 1e-6 &&
    Math.abs(points[points.length - 1].y - points[0].y) < 1e-6
  ) {
    points.pop();
  }

  let area2 = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area2 += a.x * b.y - b.x * a.y;
  }

  return {
    points,
    width: totalW,
    height: round4(length),
    area: round4(Math.abs(area2) / 2),
    topDepth: round4(topDepth),
    bottomDepth: round4(bottomDepth),
  };
}

export function createStraightFlangeSegments(
  bodyW,
  cutL,
  pocketAllowance = 1.0,
  flangeAllowance = 0.25,
  endZone = 1.0,
  flangeEnd = "sd",
  flangeStart = "sd",
  elbowSDChamfer = false
) {
  const contour = getStraightContourPoints({
    bodyW,
    cutL,
    pocketAllowance,
    flangeAllowance,
    endZone,
    flangeEnd,
    flangeStart,
    elbowSDChamfer,
  });

  const segments = contour.points.map((point, index) =>
    index === 0
      ? { cmd: "M", x: point.x, y: point.y }
      : { cmd: "L", x: point.x, y: point.y }
  );
  if (contour.points.length > 0) {
    segments.push({
      cmd: "Z",
      x: contour.points[0].x,
      y: contour.points[0].y,
    });
  }

  return {
    ...contour,
    segments,
  };
}

/**
 * Creates straight duct perimeter segments with 45-degree corner miter notches
 * meeting directly at the bend line / cleat corners:
 * (p, n), (p + bodyW, n), (p + bodyW, cutL - n), (p, cutL - n)
 *
 * Allowances:
 * - Pocket (Pittsburgh female lock): 1.0" along left edge (x: 0 to 1.0)
 * - Flange (Pittsburgh male edge): 0.25" along right edge (x: 1.0 + bodyW to 1.0 + bodyW + 0.25)
 * - Cleat clearance notch: 1.0" deep from top and bottom ends (y: 0 to 1.0 and y: cutL - 1.0 to cutL)
 *
 * @param {number} bodyW - Nominal unfolded width of duct body (W + H for L-shape, or 2W + 2H for wrapper)
 * @param {number} cutL - Fabrication cut length (48" if ordered 48", or L - 1" if ordered < 48")
 * @param {number} pocketAllowance - Pittsburgh pocket allowance (default 1.0")
 * @param {number} flangeAllowance - Pittsburgh flange allowance (default 0.25")
 * @param {number} cleatNotch - S-cleat / Drive-cleat clearance notch depth (default 1.0")
 */
export function createStraightNotchedSegments(
  bodyW,
  cutL,
  pocketAllowance = 1.0,
  flangeAllowance = 0.25,
  cleatNotch = 1.0
) {
  const p = pocketAllowance;
  const f = flangeAllowance;
  const n = Math.min(cleatNotch, cutL / 2 - 0.1);
  const totalW = round4(p + bodyW + f);

  if (n <= 0.001 || cutL <= 2 * (n + Math.max(p, f))) {
    return {
      width: totalW,
      height: round4(cutL),
      area: round4(totalW * cutL),
      segments: createRectSegments(totalW, cutL),
    };
  }

  // 12-vertex contour with 45° miter notches meeting directly at the 4 bend line corners:
  // Top-left: (p, n)
  // Top-right: (p + bodyW, n)
  // Bottom-right: (p + bodyW, cutL - n)
  // Bottom-left: (p, cutL - n)
  const segments = [
    { cmd: "M", x: round4(p + n), y: 0 },
    { cmd: "L", x: round4(p + bodyW - n), y: 0 },
    { cmd: "L", x: round4(p + bodyW), y: round4(n) },
    { cmd: "L", x: totalW, y: round4(n + f) },
    { cmd: "L", x: totalW, y: round4(cutL - n - f) },
    { cmd: "L", x: round4(p + bodyW), y: round4(cutL - n) },
    { cmd: "L", x: round4(p + bodyW - n), y: round4(cutL) },
    { cmd: "L", x: round4(p + n), y: round4(cutL) },
    { cmd: "L", x: round4(p), y: round4(cutL - n) },
    { cmd: "L", x: 0, y: round4(cutL - n - p) },
    { cmd: "L", x: 0, y: round4(n + p) },
    { cmd: "L", x: round4(p), y: round4(n) },
    { cmd: "Z", x: round4(p + n), y: 0 },
  ];

  // Cutout areas at 4 corners:
  // Left corners: 2 * (0.5 * (p + n)^2) = (p + n)^2
  // Right corners: 2 * (0.5 * (n + f)^2) = (n + f)^2
  const cutoutArea = Math.pow(p + n, 2) + Math.pow(n + f, 2);
  const area = round4(totalW * cutL - cutoutArea);

  return {
    width: totalW,
    height: round4(cutL),
    area,
    segments,
  };
}
