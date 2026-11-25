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

        // Cut length rule:
        // If ordered length == 48" => cut length = 48" (standard sheet width, no length trim)
        // If ordered length < 48" => cut length = ordered length - 1"
        // (If ordered length > 48" and not 48", cutL = max(0, rawL - 1))
        const cutL = round4(Math.abs(rawL - 48) < 1e-4 ? 48.0 : Math.max(0, rawL - 1.0));
        if (cutL <= 0) break;

        const pocketAllowance = 1.0; // 1" for Pittsburgh pocket on one long side
        const flangeAllowance = 0.25; // 1/4" for Pittsburgh flange on second long side
        const cleatNotch = 1.0; // 1" end notch on corners for S-cleat and Drive-cleat

        if (straightMode === "full") {
          // 1 full wrapper: body width = 2W + 2H
          const bodyW = round4(2 * w + 2 * h);
          const notched = createStraightNotchedSegments(
            bodyW,
            cutL,
            pocketAllowance,
            flangeAllowance,
            cleatNotch
          );
          const bendLines = [
            { x1: round4(pocketAllowance + w), y1: 0, x2: round4(pocketAllowance + w), y2: cutL, label: "Fold" },
            { x1: round4(pocketAllowance + w + h), y1: 0, x2: round4(pocketAllowance + w + h), y2: cutL, label: "Fold" },
            { x1: round4(pocketAllowance + 2 * w + h), y1: 0, x2: round4(pocketAllowance + 2 * w + h), y2: cutL, label: "Fold" },
            { x1: round4(pocketAllowance), y1: round4(cleatNotch), x2: round4(pocketAllowance), y2: round4(cutL - cleatNotch), label: "Pittsburgh Lock" },
            { x1: round4(pocketAllowance + bodyW), y1: round4(cleatNotch), x2: round4(pocketAllowance + bodyW), y2: round4(cutL - cleatNotch), label: "Flange (1/4\")" },
          ];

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
          const bodyW = round4(w + h);
          for (let s = 1; s <= 2; s++) {
            const notched = createStraightNotchedSegments(
              bodyW,
              cutL,
              pocketAllowance,
              flangeAllowance,
              cleatNotch
            );
            const bendLines = [
              { x1: round4(pocketAllowance + w), y1: 0, x2: round4(pocketAllowance + w), y2: cutL, label: "Fold" },
              { x1: round4(pocketAllowance), y1: round4(cleatNotch), x2: round4(pocketAllowance), y2: round4(cutL - cleatNotch), label: "Pittsburgh Lock" },
              { x1: round4(pocketAllowance + bodyW), y1: round4(cleatNotch), x2: round4(pocketAllowance + bodyW), y2: round4(cutL - cleatNotch), label: "Flange (1/4\")" },
            ];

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

        // 1. Two Cheeks - Quarter circle with square cutout, 1/2" S-cleat flanges & 1/4" Pittsburgh flanges
        for (let c = 1; c <= 2; c++) {
          const cheek = createElbowCheek(r, turningSize, angleDeg, 0.5, 0.25);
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

        // 2. Throat (inner side) - flat plate with 1" Pittsburgh pockets on sides and 1/2" Drive-cleat on face ends
        if (r > 0) {
          const throatSegLength = round4(r * Math.tan(angleRad / 2));
          const throatNominalL = round4(2 * throatSegLength);
          const pocketAllowance = 1.0; // 1" Pittsburgh pocket on both lateral sides
          const cleatNotch = 0.5; // 1/2" Drive-cleat on face ends
          const totalThroatW = round4(fixedSide + 2 * pocketAllowance);
          const totalThroatL = round4(throatNominalL + 2 * cleatNotch);
          const throatNotched = createStraightNotchedSegments(
            fixedSide,
            totalThroatL,
            pocketAllowance,
            pocketAllowance,
            cleatNotch
          );

          pieces.push({
            id: `${item.id}-throat-${q}`,
            itemId: item.id,
            parentName: `${item.name || "Elbow"} ${w}"x${h}" R=${r}"${qtySuffix}`,
            partName: "Throat (Inner)",
            type: "elbow-throat",
            width: throatNotched.width,
            height: throatNotched.height,
            area: throatNotched.area,
            segments: throatNotched.segments,
            bendLines: [
              // Center bend line at throatSegLength + cleatNotch from top
              {
                x1: round4(pocketAllowance),
                y1: round4(throatSegLength + cleatNotch),
                x2: round4(pocketAllowance + fixedSide),
                y2: round4(throatSegLength + cleatNotch),
                label: `Center Bend ${angleDeg}°`,
              },
              // Left Pittsburgh pocket fold line (1")
              {
                x1: round4(pocketAllowance),
                y1: round4(cleatNotch),
                x2: round4(pocketAllowance),
                y2: round4(totalThroatL - cleatNotch),
                label: "Pittsburgh Pocket (1″)",
                type: "pittsburgh-pocket",
              },
              // Right Pittsburgh pocket fold line (1")
              {
                x1: round4(pocketAllowance + fixedSide),
                y1: round4(cleatNotch),
                x2: round4(pocketAllowance + fixedSide),
                y2: round4(totalThroatL - cleatNotch),
                label: "Pittsburgh Pocket (1″)",
                type: "pittsburgh-pocket",
              },
              // Top Drive-cleat fold line (1/2")
              {
                x1: round4(pocketAllowance),
                y1: round4(cleatNotch),
                x2: round4(pocketAllowance + fixedSide),
                y2: round4(cleatNotch),
                label: "Drive-Cleat Flange (1/2″)",
                type: "cleat",
              },
              // Bottom Drive-cleat fold line (1/2")
              {
                x1: round4(pocketAllowance),
                y1: round4(totalThroatL - cleatNotch),
                x2: round4(pocketAllowance + fixedSide),
                y2: round4(totalThroatL - cleatNotch),
                label: "Drive-Cleat Flange (1/2″)",
                type: "cleat",
              },
            ],
          });
        }

        // 3. Heel (outer side) - flat plate with 1" Pittsburgh pockets on sides and 1/2" Drive-cleat on face ends
        const heelNominalL = round4(angleRad * rOuter);
        const heelPocketAllowance = 1.0; // 1" Pittsburgh pocket on both lateral sides
        const heelCleatNotch = 0.5; // 1/2" Drive-cleat on face ends
        const totalHeelW = round4(fixedSide + 2 * heelPocketAllowance);
        const totalHeelL = round4(heelNominalL + 2 * heelCleatNotch);
        const heelNotched = createStraightNotchedSegments(
          fixedSide,
          totalHeelL,
          heelPocketAllowance,
          heelPocketAllowance,
          heelCleatNotch
        );

        pieces.push({
          id: `${item.id}-heel-${q}`,
          itemId: item.id,
          parentName: `${item.name || "Elbow"} ${w}"x${h}" R=${r}"${qtySuffix}`,
          partName: "Heel (Outer)",
          type: "elbow-heel",
          width: heelNotched.width,
          height: heelNotched.height,
          area: heelNotched.area,
          segments: heelNotched.segments,
          bendLines: [
            // Left Pittsburgh pocket fold line (1")
            {
              x1: round4(heelPocketAllowance),
              y1: round4(heelCleatNotch),
              x2: round4(heelPocketAllowance),
              y2: round4(totalHeelL - heelCleatNotch),
              label: "Pittsburgh Pocket (1″)",
              type: "pittsburgh-pocket",
            },
            // Right Pittsburgh pocket fold line (1")
            {
              x1: round4(heelPocketAllowance + fixedSide),
              y1: round4(heelCleatNotch),
              x2: round4(heelPocketAllowance + fixedSide),
              y2: round4(totalHeelL - heelCleatNotch),
              label: "Pittsburgh Pocket (1″)",
              type: "pittsburgh-pocket",
            },
            // Top Drive-cleat fold line (1/2")
            {
              x1: round4(heelPocketAllowance),
              y1: round4(heelCleatNotch),
              x2: round4(heelPocketAllowance + fixedSide),
              y2: round4(heelCleatNotch),
              label: "Drive-Cleat Flange (1/2″)",
              type: "cleat",
            },
            // Bottom Drive-cleat fold line (1/2")
            {
              x1: round4(heelPocketAllowance),
              y1: round4(totalHeelL - heelCleatNotch),
              x2: round4(heelPocketAllowance + fixedSide),
              y2: round4(totalHeelL - heelCleatNotch),
              label: "Drive-Cleat Flange (1/2″)",
              type: "cleat",
            },
          ],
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

        // Transition trapezoid body height is 1" less than ordered size:
        const lBody = Math.max(1, rawL - 1.0);

        const dW = w1 - w2;
        const dH = h1 - h2;
        const { dx, dy } = getTransitionOffsets(justification, dW, dH);
        const trueLength = (x, y) => Math.sqrt(lBody * lBody + x * x + y * y);

        // Slant offsets from 3D geometry
        const topEdgeOffset = dy + dH / 2;
        const bottomEdgeOffset = dy - dH / 2;
        const leftEdgeOffset = dx + dW / 2;
        const rightEdgeOffset = dx - dW / 2;

        // Allowances per user specification:
        // - Left & Right panels: 1.0" Pittsburgh pockets on BOTH lateral sides (p = 1.0, f = 1.0)
        // - Top & Bottom panels: 0.25" Pittsburgh flanges on BOTH lateral sides (p = 0.25, f = 0.25)
        // - Transverse base ends: 1.0" flange along bases for S-cleat and Drive-cleat (cleatNotch = 1.0)
        const cleatNotch = 1.0;

        const topBottomOpts = {
          leftAllowance: 0.25,
          rightAllowance: 0.25,
          cleatNotch,
          leftType: "pittsburgh-flange",
          rightType: "pittsburgh-flange",
          leftLabel: "Pittsburgh Flange (1/4″)",
          rightLabel: "Pittsburgh Flange (1/4″)",
        };

        const leftRightOpts = {
          leftAllowance: 1.0,
          rightAllowance: 1.0,
          cleatNotch,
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

        if (w <= 0 || h <= 0 || l <= 0 || o <= 0) break;

        const isHorizontal = dir === "right" || dir === "left";
        const offsetDim = isHorizontal ? w : h;
        const fixedDim = isHorizontal ? h : w;

        // Radius of tangent circular arcs: rp = (o^2 + l^2) / (4 * o)
        const r = (o * o + l * l) / (4 * o);
        const alpha = Math.asin(Math.min(1, l / (2 * r)));
        const developedCurveLength = round4(2 * r * alpha);

        const sCleat = 0.5; // 1/2" S-cleat on face ends
        const flangeAllowance = 0.25; // 1/4" Pittsburgh flange on S-Curve curved sides
        const pocketAllowance = 1.0; // 1" Pittsburgh pockets on Flat lateral sides

        // 1. Two S-Curved Panels (Top & Bottom if horizontal, or Left & Right if vertical)
        const sPanel = createOffsetSCurvePanel(l, offsetDim, o, sCleat, flangeAllowance);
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
            bendLines: sPanel.bendLines || [],
          });
        }

        // 2. Two Flat Rectangular Panels (Left & Right if horizontal, or Top & Bottom if vertical)
        const totalFlatW = round4(fixedDim + 2 * pocketAllowance);
        const totalFlatL = round4(developedCurveLength + 2 * sCleat);
        const flatNotched = createStraightNotchedSegments(
          fixedDim,
          totalFlatL,
          pocketAllowance,
          pocketAllowance,
          sCleat
        );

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
            width: flatNotched.width,
            height: flatNotched.height,
            area: flatNotched.area,
            segments: flatNotched.segments,
            bendLines: [
              // Left Pittsburgh pocket fold line (1")
              {
                x1: round4(pocketAllowance),
                y1: round4(sCleat),
                x2: round4(pocketAllowance),
                y2: round4(totalFlatL - sCleat),
                label: "Pittsburgh Pocket (1″)",
                type: "pittsburgh-pocket",
              },
              // Right Pittsburgh pocket fold line (1")
              {
                x1: round4(pocketAllowance + fixedDim),
                y1: round4(sCleat),
                x2: round4(pocketAllowance + fixedDim),
                y2: round4(totalFlatL - sCleat),
                label: "Pittsburgh Pocket (1″)",
                type: "pittsburgh-pocket",
              },
              // Top S-cleat fold line (1/2")
              {
                x1: round4(pocketAllowance),
                y1: round4(sCleat),
                x2: round4(pocketAllowance + fixedDim),
                y2: round4(sCleat),
                label: "S-Cleat Flange (1/2″)",
                type: "cleat",
              },
              // Bottom S-cleat fold line (1/2")
              {
                x1: round4(pocketAllowance),
                y1: round4(totalFlatL - sCleat),
                x2: round4(pocketAllowance + fixedDim),
                y2: round4(totalFlatL - sCleat),
                label: "S-Cleat Flange (1/2″)",
                type: "cleat",
              },
            ],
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
function solveArcRay(radius, allowance) {
  const a = 2;
  const b = 2 * radius;
  const c = -(2 * radius * allowance + allowance * allowance);
  const t = (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  return t;
}

/**
 * Creates an elbow cheek contour with:
 * - 1/2" S-cleat flanges along the transverse face ends with 45° corner notches
 * - 1/4" Pittsburgh flanges along the lateral curved edges (throat and heel)
 * - Bend lines for folding
 *
 * @param {number} r - Throat radius (inches)
 * @param {number} turningSize - Nominal turning size (duct width or height)
 * @param {number} angleDeg - Angle in degrees (default 90)
 * @param {number} sCleat - S-cleat flange width (default 0.5")
 * @param {number} flange - Pittsburgh flange width (default 0.25")
 */
export function createElbowCheek(
  r,
  turningSize,
  angleDeg = 90,
  sCleat = 0.5,
  flange = 0.25
) {
  const rOuter = round4(r + turningSize);
  const s = sCleat; // 0.5" S-cleat on face ends
  const f = flange; // 0.25" Pittsburgh flange on curved sides

  const alpha = (angleDeg * Math.PI) / 180;
  const cosA = Math.cos(alpha);
  const sinA = Math.sin(alpha);

  // Solves 45° ray intersection with arc offset by f
  const tA = solveArcRay(rOuter, f);
  // Heel arc start at Face 1 (angle 0):
  const pHeelStart = { x: round4(rOuter + tA), y: round4(tA) };
  // Heel arc end at Face 2 (angle alpha):
  // At Face 2 radial vector is u = (cosA, sinA), outward tangent normal is v = (-sinA, cosA).
  // 45° miter offset is tA * (u - v) = ( (rOuter + tA)*cosA + tA*sinA, (rOuter + tA)*sinA - tA*cosA )
  const pHeelEnd = {
    x: round4((rOuter + tA) * cosA + tA * sinA),
    y: round4((rOuter + tA) * sinA - tA * cosA),
  };

  const pFace2Outer = { x: round4(rOuter * cosA), y: round4(rOuter * sinA) };
  const pFace2Inner = { x: round4(r * cosA), y: round4(r * sinA) };

  // Cleat flange on Face 1: y = -s, mitered at 45° from r + s to rOuter - s
  const pCleat1Start = { x: round4(r + s), y: round4(-s) };
  const pCleat1End = { x: round4(rOuter - s), y: round4(-s) };

  // Cleat flange on Face 2: parallel to Face 2 at distance s outward (+v direction)
  // mitered at 45° from (rOuter - s)*u + s*v to (r + s)*u + s*v
  const pCleat2Start = {
    x: round4((rOuter - s) * cosA - s * sinA),
    y: round4((rOuter - s) * sinA + s * cosA),
  };
  const pCleat2End = {
    x: round4((r + s) * cosA - s * sinA),
    y: round4((r + s) * sinA + s * cosA),
  };

  let allPts = [];
  let segments = [];
  let bendLines = [];

  if (r > 0) {
    // Square throat with two straight sections meeting at P_inner = (r, r * tan(alpha / 2))
    const tanHalf = Math.tan(alpha / 2);
    const pThroatInnerCorner = { x: round4(r), y: round4(r * tanHalf) };

    // Throat flange on Face 1: along x = r - f, from y = f to y = (r - f) * tan(alpha / 2)
    const pThroatBottom = { x: round4(r - f), y: round4(f) };
    const pThroatInnerFlange = { x: round4(r - f), y: round4((r - f) * tanHalf) };

    // Throat flange on Face 2:
    // Miter from Face 2 inner corner: pThroatTop = pFace2Inner - f * u - f * v
    const pThroatTop = {
      x: round4((r - f) * cosA + f * sinA),
      y: round4((r - f) * sinA - f * cosA),
    };

    allPts = [
      pCleat1Start,
      pCleat1End,
      { x: rOuter, y: 0 },
      pHeelStart,
      pHeelEnd,
      pFace2Outer,
      pCleat2Start,
      pCleat2End,
      pFace2Inner,
      pThroatTop,
      pThroatInnerFlange,
      pThroatInnerCorner,
      pThroatBottom,
      { x: r, y: 0 },
    ];

    const minX = Math.min(...allPts.map((p) => p.x));
    const minY = Math.min(...allPts.map((p) => p.y));
    const maxX = Math.max(...allPts.map((p) => p.x));
    const maxY = Math.max(...allPts.map((p) => p.y));

    const shiftX = -minX;
    const shiftY = -minY;
    const nPt = (p) => ({ x: round4(p.x + shiftX), y: round4(p.y + shiftY) });

    segments = [
      { cmd: "M", x: nPt(pCleat1Start).x, y: nPt(pCleat1Start).y },
      { cmd: "L", x: nPt(pCleat1End).x, y: nPt(pCleat1End).y },
      { cmd: "L", x: nPt({ x: rOuter, y: 0 }).x, y: nPt({ x: rOuter, y: 0 }).y },
      { cmd: "L", x: nPt(pHeelStart).x, y: nPt(pHeelStart).y },
      {
        cmd: "A",
        x: nPt(pHeelEnd).x,
        y: nPt(pHeelEnd).y,
        r: round4(rOuter + f),
        cw: false,
        largeArc: angleDeg > 180,
        cx: round4(shiftX),
        cy: round4(shiftY),
      },
      { cmd: "L", x: nPt(pFace2Outer).x, y: nPt(pFace2Outer).y },
      { cmd: "L", x: nPt(pCleat2Start).x, y: nPt(pCleat2Start).y },
      { cmd: "L", x: nPt(pCleat2End).x, y: nPt(pCleat2End).y },
      { cmd: "L", x: nPt(pFace2Inner).x, y: nPt(pFace2Inner).y },
      { cmd: "L", x: nPt(pThroatTop).x, y: nPt(pThroatTop).y },
      { cmd: "L", x: nPt(pThroatInnerFlange).x, y: nPt(pThroatInnerFlange).y },
      { cmd: "L", x: nPt(pThroatInnerCorner).x, y: nPt(pThroatInnerCorner).y },
      { cmd: "L", x: nPt(pThroatInnerFlange).x, y: nPt(pThroatInnerFlange).y },
      { cmd: "L", x: nPt(pThroatBottom).x, y: nPt(pThroatBottom).y },
      { cmd: "L", x: nPt({ x: r, y: 0 }).x, y: nPt({ x: r, y: 0 }).y },
      { cmd: "Z", x: nPt(pCleat1Start).x, y: nPt(pCleat1Start).y },
    ];

    bendLines = [
      {
        x1: nPt({ x: r, y: 0 }).x,
        y1: nPt({ x: r, y: 0 }).y,
        x2: nPt({ x: rOuter, y: 0 }).x,
        y2: nPt({ x: rOuter, y: 0 }).y,
        label: "Drive-Cleat / S-Cleat Flange (1/2″)",
        type: "cleat",
      },
      {
        x1: nPt(pFace2Inner).x,
        y1: nPt(pFace2Inner).y,
        x2: nPt(pFace2Outer).x,
        y2: nPt(pFace2Outer).y,
        label: "Drive-Cleat / S-Cleat Flange (1/2″)",
        type: "cleat",
      },
      {
        x1: nPt({ x: r, y: 0 }).x,
        y1: nPt({ x: r, y: 0 }).y,
        x2: nPt(pThroatInnerCorner).x,
        y2: nPt(pThroatInnerCorner).y,
        label: "Pittsburgh Flange (1/4″)",
        type: "pittsburgh-flange",
      },
      {
        x1: nPt(pThroatInnerCorner).x,
        y1: nPt(pThroatInnerCorner).y,
        x2: nPt(pFace2Inner).x,
        y2: nPt(pFace2Inner).y,
        label: "Pittsburgh Flange (1/4″)",
        type: "pittsburgh-flange",
      },
    ];

    const nominalArea = (alpha / 2) * rOuter * rOuter - r * r * tanHalf;
    const throatSegL = r * tanHalf;
    const area = round4(
      nominalArea + 2 * (turningSize - s) * s + 2 * (throatSegL - f) * f + alpha * rOuter * f
    );

    return {
      width: round4(maxX - minX),
      height: round4(maxY - minY),
      area,
      segments,
      bendLines,
    };
  } else {
    // Sharp throat (r = 0)
    allPts = [
      pCleat1Start,
      pCleat1End,
      { x: rOuter, y: 0 },
      pHeelStart,
      pHeelEnd,
      pFace2Outer,
      pCleat2Start,
      pCleat2End,
      { x: 0, y: 0 },
    ];

    const minX = Math.min(...allPts.map((p) => p.x));
    const minY = Math.min(...allPts.map((p) => p.y));
    const maxX = Math.max(...allPts.map((p) => p.x));
    const maxY = Math.max(...allPts.map((p) => p.y));

    const shiftX = -minX;
    const shiftY = -minY;
    const nPt = (p) => ({ x: round4(p.x + shiftX), y: round4(p.y + shiftY) });

    segments = [
      { cmd: "M", x: nPt(pCleat1Start).x, y: nPt(pCleat1Start).y },
      { cmd: "L", x: nPt(pCleat1End).x, y: nPt(pCleat1End).y },
      { cmd: "L", x: nPt({ x: rOuter, y: 0 }).x, y: nPt({ x: rOuter, y: 0 }).y },
      { cmd: "L", x: nPt(pHeelStart).x, y: nPt(pHeelStart).y },
      {
        cmd: "A",
        x: nPt(pHeelEnd).x,
        y: nPt(pHeelEnd).y,
        r: round4(rOuter + f),
        cw: false,
        largeArc: angleDeg > 180,
        cx: round4(shiftX),
        cy: round4(shiftY),
      },
      { cmd: "L", x: nPt(pFace2Outer).x, y: nPt(pFace2Outer).y },
      { cmd: "L", x: nPt(pCleat2Start).x, y: nPt(pCleat2Start).y },
      { cmd: "L", x: nPt(pCleat2End).x, y: nPt(pCleat2End).y },
      { cmd: "L", x: nPt({ x: 0, y: 0 }).x, y: nPt({ x: 0, y: 0 }).y },
      { cmd: "Z", x: nPt(pCleat1Start).x, y: nPt(pCleat1Start).y },
    ];

    bendLines = [
      {
        x1: nPt({ x: 0, y: 0 }).x,
        y1: nPt({ x: 0, y: 0 }).y,
        x2: nPt({ x: rOuter, y: 0 }).x,
        y2: nPt({ x: rOuter, y: 0 }).y,
        label: "S-Cleat Flange (1/2″)",
        type: "cleat",
      },
      {
        x1: nPt({ x: 0, y: 0 }).x,
        y1: nPt({ x: 0, y: 0 }).y,
        x2: nPt(pFace2Outer).x,
        y2: nPt(pFace2Outer).y,
        label: "S-Cleat Flange (1/2″)",
        type: "cleat",
      },
    ];

    const nominalArea = (alpha / 2) * rOuter * rOuter;
    const area = round4(
      nominalArea + 2 * turningSize * s + alpha * rOuter * f
    );

    return {
      width: round4(maxX - minX),
      height: round4(maxY - minY),
      area,
      segments,
      bendLines,
    };
  }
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

  // 5. Build 12 raw contour vertices in clockwise order:
  const rawPoints = [
    { x: rawP1.x + n, y: -n },
    { x: rawP2.x - n, y: -n },
    { x: rawP2.x, y: rawP2.y },
    interTR,
    interBR,
    { x: rawP3.x, y: rawP3.y },
    { x: rawP3.x - n, y: h + n },
    { x: rawP4.x + n, y: h + n },
    { x: rawP4.x, y: rawP4.y },
    interBL,
    interTL,
    { x: rawP1.x, y: rawP1.y },
  ];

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

  // Bend lines:
  // - Top S/Drive cleat: P1 -> P2
  // - Bottom S/Drive cleat: P4 -> P3
  // - Left lateral edge: P1 -> P4
  // - Right lateral edge: P2 -> P3
  const bendLines = [
    {
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
      label: "Top Cleat Flange (1″)",
      type: "cleat",
    },
    {
      x1: p4.x,
      y1: p4.y,
      x2: p3.x,
      y2: p3.y,
      label: "Bottom Cleat Flange (1″)",
      type: "cleat",
    },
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
    },
  ];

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
 * of radius R = (shift^2 + length^2) / (4 * shift) on each side,
 * with 1/2" S-cleat flanges on face ends, 1/4" Pittsburgh flanges on curved sides,
 * and 45-degree miter notches meeting directly at the nominal corner vertices.
 */
export function createOffsetSCurvePanel(
  length,
  panelWidth,
  offset,
  sCleat = 0.5,
  flange = 0.25
) {
  const l = Number(length) || 0;
  const wp = Number(panelWidth) || 0;
  const s = Math.abs(Number(offset)) || 0;
  const f = flange; // 0.25" Pittsburgh flange on curved sides
  const sc = sCleat; // 0.5" S-cleat on face ends

  if (s <= 0.001) {
    const notched = createStraightNotchedSegments(wp, l + 2 * sc, f, f, sc);
    const bendLines = [
      { x1: round4(f), y1: round4(sc), x2: round4(f), y2: round4(l + sc), label: "Pittsburgh Flange (1/4″)", type: "pittsburgh-flange" },
      { x1: round4(f + wp), y1: round4(sc), x2: round4(f + wp), y2: round4(l + sc), label: "Pittsburgh Flange (1/4″)", type: "pittsburgh-flange" },
      { x1: round4(f), y1: round4(sc), x2: round4(f + wp), y2: round4(sc), label: "S-Cleat Flange (1/2″)", type: "cleat" },
      { x1: round4(f), y1: round4(l + sc), x2: round4(f + wp), y2: round4(l + sc), label: "S-Cleat Flange (1/2″)", type: "cleat" },
    ];
    return {
      width: notched.width,
      height: notched.height,
      area: notched.area,
      radiusPoint: 0,
      segments: notched.segments,
      bendLines,
    };
  }

  // Radius of the two tangent circular arcs: R = (s^2 + l^2) / (4 * s)
  const R = round4((s * s + l * l) / (4 * s));

  // Ray intersections for 45° corner miter notches
  // Outer arc offset intersection (radius R + f):
  // 2t^2 + 2Rt - (2Rf + f^2) = 0
  const solveRayOuter = (radiusVal, fVal) => {
    const aCoeff = 2;
    const bCoeff = 2 * radiusVal;
    const cCoeff = -(2 * radiusVal * fVal + fVal * fVal);
    return (-bCoeff + Math.sqrt(bCoeff * bCoeff - 4 * aCoeff * cCoeff)) / (2 * aCoeff);
  };
  // Inner arc offset intersection (radius R - f):
  // 2t^2 - 2Rt + (2Rf - f^2) = 0
  const solveRayInner = (radiusVal, fVal) => {
    const aCoeff = 2;
    const bCoeff = -2 * radiusVal;
    const cCoeff = 2 * radiusVal * fVal - fVal * fVal;
    return (-bCoeff - Math.sqrt(bCoeff * bCoeff - 4 * aCoeff * cCoeff)) / (2 * aCoeff);
  };

  const t1 = solveRayOuter(R, f);
  const t2 = solveRayInner(R, f);

  // Centers of the 4 offset arcs
  // Bottom curve (Side 1):
  const C1 = { x: 0, y: R };
  const C2 = { x: l, y: s - R };
  const P_inf = {
    x: round4(C1.x + ((R + f) / (2 * R)) * (C2.x - C1.x)),
    y: round4(C1.y + ((R + f) / (2 * R)) * (C2.y - C1.y)),
  };

  // Top curve (Side 2):
  const C3 = { x: l, y: s - R + wp };
  const C4 = { x: 0, y: R + wp };
  const P_inf_top = {
    x: round4(C4.x + ((R - f) / (2 * R)) * (C3.x - C4.x)),
    y: round4(C4.y + ((R - f) / (2 * R)) * (C3.y - C4.y)),
  };

  // 14 contour points with 45° miter notches at the 4 nominal corners:
  // Corner 1: (0, 0)
  // Corner 2: (l, s)
  // Corner 3: (l, s + wp)
  // Corner 4: (0, wp)
  const pCorner1 = { x: 0, y: 0 };
  const pBotFlangeStart = { x: round4(t1), y: round4(-t1) };
  const pBotFlangeEnd = { x: round4(l - t2), y: round4(s - t2) };
  const pCorner2 = { x: l, y: s };

  const pEndCleat2 = { x: round4(l + sc), y: round4(s + sc) };
  const pStartCleat2 = { x: round4(l + sc), y: round4(s + wp - sc) };
  const pCorner3 = { x: l, y: round4(s + wp) };

  const pTopFlangeEnd = { x: round4(l - t1), y: round4(s + wp + t1) };
  const pTopFlangeStart = { x: round4(t2), y: round4(wp + t2) };
  const pCorner4 = { x: 0, y: wp };

  const pEndCleat1 = { x: round4(-sc), y: round4(wp - sc) };
  const pStartCleat1 = { x: round4(-sc), y: round4(sc) };

  const allPts = [
    pCorner1,
    pBotFlangeStart,
    P_inf,
    pBotFlangeEnd,
    pCorner2,
    pEndCleat2,
    pStartCleat2,
    pCorner3,
    pTopFlangeEnd,
    P_inf_top,
    pTopFlangeStart,
    pCorner4,
    pEndCleat1,
    pStartCleat1,
  ];

  const minX = Math.min(...allPts.map((p) => p.x));
  const minY = Math.min(...allPts.map((p) => p.y));
  const maxX = Math.max(...allPts.map((p) => p.x));
  const maxY = Math.max(...allPts.map((p) => p.y));

  const shiftX = -minX;
  const shiftY = -minY;
  const nPt = (p) => ({ x: round4(p.x + shiftX), y: round4(p.y + shiftY) });

  const segments = [
    { cmd: "M", x: nPt(pCorner1).x, y: nPt(pCorner1).y },
    { cmd: "L", x: nPt(pBotFlangeStart).x, y: nPt(pBotFlangeStart).y },
    {
      cmd: "A",
      x: nPt(P_inf).x,
      y: nPt(P_inf).y,
      r: round4(R + f),
      cw: false,
      largeArc: false,
      cx: round4(C1.x + shiftX),
      cy: round4(C1.y + shiftY),
    },
    {
      cmd: "A",
      x: nPt(pBotFlangeEnd).x,
      y: nPt(pBotFlangeEnd).y,
      r: round4(R - f),
      cw: true,
      largeArc: false,
      cx: round4(C2.x + shiftX),
      cy: round4(C2.y + shiftY),
    },
    { cmd: "L", x: nPt(pCorner2).x, y: nPt(pCorner2).y },
    { cmd: "L", x: nPt(pEndCleat2).x, y: nPt(pEndCleat2).y },
    { cmd: "L", x: nPt(pStartCleat2).x, y: nPt(pStartCleat2).y },
    { cmd: "L", x: nPt(pCorner3).x, y: nPt(pCorner3).y },
    { cmd: "L", x: nPt(pTopFlangeEnd).x, y: nPt(pTopFlangeEnd).y },
    {
      cmd: "A",
      x: nPt(P_inf_top).x,
      y: nPt(P_inf_top).y,
      r: round4(R + f),
      cw: false,
      largeArc: false,
      cx: round4(C3.x + shiftX),
      cy: round4(C3.y + shiftY),
    },
    {
      cmd: "A",
      x: nPt(pTopFlangeStart).x,
      y: nPt(pTopFlangeStart).y,
      r: round4(R - f),
      cw: true,
      largeArc: false,
      cx: round4(C4.x + shiftX),
      cy: round4(C4.y + shiftY),
    },
    { cmd: "L", x: nPt(pCorner4).x, y: nPt(pCorner4).y },
    { cmd: "L", x: nPt(pEndCleat1).x, y: nPt(pEndCleat1).y },
    { cmd: "L", x: nPt(pStartCleat1).x, y: nPt(pStartCleat1).y },
    { cmd: "Z", x: nPt(pCorner1).x, y: nPt(pCorner1).y },
  ];

  const bendLines = [
    // Face 1 S-cleat
    {
      x1: nPt(pCorner1).x,
      y1: nPt(pCorner1).y,
      x2: nPt(pCorner4).x,
      y2: nPt(pCorner4).y,
      label: "S-Cleat Flange (1/2″)",
      type: "cleat",
    },
    // Face 2 S-cleat
    {
      x1: nPt(pCorner2).x,
      y1: nPt(pCorner2).y,
      x2: nPt(pCorner3).x,
      y2: nPt(pCorner3).y,
      label: "S-Cleat Flange (1/2″)",
      type: "cleat",
    },
  ];

  const alpha = Math.asin(Math.min(1, l / (2 * R)));
  const devCurveL = 2 * R * alpha;
  const area = round4(devCurveL * (wp + 2 * f) + 2 * (wp - 2 * sc) * sc);

  return {
    width: round4(maxX - minX),
    height: round4(maxY - minY),
    area,
    radiusPoint: R,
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
