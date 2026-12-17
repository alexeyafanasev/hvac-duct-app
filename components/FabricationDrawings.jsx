import {
  createElbowCheek,
  getElbowFaceFlange,
  getStraightContourPoints,
  getStraightFlangeLabel,
  getStraightFlanges,
  isStraightFlangeExtension,
  normalizeStraightFlange,
} from "../lib/hvac-geometry.js";

function toInchesFraction(value) {
  const num = Number(value);

  if (!Number.isFinite(num)) return "-";

  const sign = num < 0 ? "-" : "";
  const absValue = Math.abs(num);

  let inches = Math.floor(absValue);
  const fraction = absValue - inches;

  const denominator = 16;
  let numerator = Math.round(fraction * denominator);

  if (numerator === denominator) {
    inches += 1;
    numerator = 0;
  }

  if (numerator === 0) {
    return `${sign}${inches}"`;
  }

  function gcd(a, b) {
    a = Math.abs(Math.trunc(a));
    b = Math.abs(Math.trunc(b));

    while (b !== 0) {
      const temp = b;
      b = a % b;
      a = temp;
    }

    return a || 1;
  }

  const divisor = gcd(numerator, denominator);

  return `${sign}${inches} ${numerator / divisor}/${denominator / divisor}"`;
}

export function StraightFlatPattern({
  width = "",
  height = "",
  length = "",
  flangeStart = "sd",
  flangeEnd = "sd",
  className = "w-full max-w-4xl",
}) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  const rawL = Number(length) || 0;
  const flanges = getStraightFlanges({ flangeStart, flangeEnd });
  const startFlange = flanges.start;
  const endFlange = flanges.end;

  // S&D: cut length = ordered length.
  // 1" flange in/out: adds 1" on that end.
  // Raw / DM35: no length allowance.
  const cutL =
    rawL +
    (isStraightFlangeExtension(endFlange) ? 1.0 : 0) +
    (isStraightFlangeExtension(startFlange) ? 1.0 : 0);

  const pocketAllowance = 1.0; // 1" for Pittsburgh pocket
  const flangeAllowance = 0.25; // 1/4" for Pittsburgh flange
  const endZone = 1.0; // 1" end zone / end flange depth

  // L-Section flat blank dimensions (2 pieces make 1 complete duct)
  const bodyW = w + h;
  const realFlatWidth = pocketAllowance + bodyW + flangeAllowance; // W + H + 1.25"
  const realFlatHeight = cutL;

  const contour = getStraightContourPoints({
    bodyW,
    cutL,
    pocketAllowance,
    flangeAllowance,
    endZone,
    flangeEnd,
    flangeStart,
  });

  const maxDrawW = 580;
  const maxDrawH = 260;

  const scale = Math.min(
    maxDrawW / (realFlatWidth || 1),
    maxDrawH / (realFlatHeight || 1)
  );

  const drawTotalW = realFlatWidth * scale;
  const drawTotalH = realFlatHeight * scale;

  const originX = 150 + (maxDrawW - drawTotalW) / 2;
  const originY = 85 + (maxDrawH - drawTotalH) / 2;

  const drawP = pocketAllowance * scale;
  const drawF = flangeAllowance * scale;
  const drawW = w * scale;
  const drawH = h * scale;
  const drawBodyW = drawW + drawH;

  const xPocket = originX;
  const xBodyLeft = originX + drawP;
  const xCornerFold = originX + drawP + drawW;
  const xBodyRight = originX + drawP + drawBodyW;
  const xFlange = originX + drawTotalW;

  const yTop = originY;
  const yBottom = originY + drawTotalH;
  const yInnerTop = yTop + contour.topDepth * scale;
  const yInnerBottom = yBottom - contour.bottomDepth * scale;

  const cutPath = contour.points
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"} ${originX + point.x * scale} ${
          originY + point.y * scale
        }`
    )
    .join(" ") + " Z";

  const rightDimX = xFlange + 36;
  const rightTextX = xFlange + 54;

  return (
    <div className={className}>
      <svg
        viewBox="0 0 920 450"
        className="w-full h-auto border rounded-xl bg-white shadow-xs"
      >
        {/* Title & subtitle */}
        <text x="30" y="28" fontSize="16" fontWeight="700" fill="#0f172a">
          Straight Duct Flat Pattern — L-Section (2 pcs per duct)
        </text>
        <text x="30" y="48" fontSize="12" fill="#64748b">
          Ordered: {toInchesFraction(w)} × {toInchesFraction(h)} × {toInchesFraction(rawL)} | Cut: {toInchesFraction(realFlatWidth)} × {toInchesFraction(cutL)} | Start (bottom): {getStraightFlangeLabel(startFlange)} | End (top): {getStraightFlangeLabel(endFlange)}
        </text>

        {/* Outer cut blank with corner notches */}
        <path
          d={cutPath}
          fill="#f8fafc"
          stroke="#0f172a"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />

        {/* 90° Corner bend line between width and height panels */}
        <line
          x1={xCornerFold}
          y1={yTop}
          x2={xCornerFold}
          y2={yBottom}
          stroke="#dc2626"
          strokeWidth="2"
          strokeDasharray="6 4"
        />

        {/* Pittsburgh Lock fold line (1" pocket) */}
        <line
          x1={xBodyLeft}
          y1={yInnerTop}
          x2={xBodyLeft}
          y2={yInnerBottom}
          stroke="#2563eb"
          strokeWidth="1.5"
          strokeDasharray="5 3"
        />

        {/* Pittsburgh Flange fold line (1/4" flange) */}
        <line
          x1={xBodyRight}
          y1={yInnerTop}
          x2={xBodyRight}
          y2={yInnerBottom}
          stroke="#059669"
          strokeWidth="1.5"
          strokeDasharray="5 3"
        />

        {/* Top (end) flange line */}
        {(endFlange === "sd" ||
          endFlange === "flange_in" ||
          endFlange === "flange_out") && (
          <line
            x1={xBodyLeft}
            y1={yInnerTop}
            x2={xBodyRight}
            y2={yInnerTop}
            stroke={
              endFlange === "sd"
                ? "#94a3b8"
                : "#7c3aed"
            }
            strokeWidth={endFlange === "sd" ? 1 : 1.8}
            strokeDasharray={endFlange === "sd" ? "3 3" : "7 4"}
          />
        )}

        {/* Bottom (start) flange line */}
        {(startFlange === "sd" ||
          startFlange === "flange_in" ||
          startFlange === "flange_out") && (
          <line
            x1={xBodyLeft}
            y1={yInnerBottom}
            x2={xBodyRight}
            y2={yInnerBottom}
            stroke={
              startFlange === "sd"
                ? "#94a3b8"
                : "#7c3aed"
            }
            strokeWidth={startFlange === "sd" ? 1 : 1.8}
            strokeDasharray={startFlange === "sd" ? "3 3" : "7 4"}
          />
        )}

        {/* End zone labels */}
        {endFlange !== "raw" && endFlange !== "dm35" && (
          <text
            x={(xBodyLeft + xBodyRight) / 2}
            y={yTop + Math.max(8, (yInnerTop - yTop) / 2 + 4)}
            textAnchor="middle"
            fontSize="10"
            fontWeight="600"
            fill={endFlange === "sd" ? "#64748b" : "#6d28d9"}
          >
            {endFlange === "sd"
              ? "S&D Zone (End)"
              : `1″ Flange ${endFlange === "flange_in" ? "In" : "Out"} (End)`}
          </text>
        )}
        {startFlange !== "raw" && startFlange !== "dm35" && (
          <text
            x={(xBodyLeft + xBodyRight) / 2}
            y={yBottom - Math.max(8, (yBottom - yInnerBottom) / 2 + 4)}
            textAnchor="middle"
            fontSize="10"
            fontWeight="600"
            fill={startFlange === "sd" ? "#64748b" : "#6d28d9"}
          >
            {startFlange === "sd"
              ? "S&D Zone (Start)"
              : `1″ Flange ${startFlange === "flange_in" ? "In" : "Out"} (Start)`}
          </text>
        )}

        {/* Panel Labels (Width & Height) */}
        <text
          x={xBodyLeft + drawW / 2}
          y={(yTop + yBottom) / 2}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="18"
          fontWeight="700"
          fill="#1e293b"
        >
          {toInchesFraction(w)}
        </text>
        <text
          x={xBodyLeft + drawW / 2}
          y={(yTop + yBottom) / 2 + 18}
          textAnchor="middle"
          fontSize="11"
          fill="#64748b"
        >
          Panel W
        </text>

        <text
          x={xCornerFold + drawH / 2}
          y={(yTop + yBottom) / 2}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="18"
          fontWeight="700"
          fill="#1e293b"
        >
          {toInchesFraction(h)}
        </text>
        <text
          x={xCornerFold + drawH / 2}
          y={(yTop + yBottom) / 2 + 18}
          textAnchor="middle"
          fontSize="11"
          fill="#64748b"
        >
          Panel H
        </text>

        {/* Longitudinal Seam Annotations */}
        <text
          x={originX - 10}
          y={(yTop + yBottom) / 2}
          textAnchor="middle"
          transform={`rotate(-90 ${originX - 10} ${(yTop + yBottom) / 2})`}
          fontSize="11"
          fontWeight="600"
          fill="#2563eb"
        >
          +1″ Pittsburgh Pocket
        </text>

        <text
          x={xFlange + 12}
          y={(yTop + yBottom) / 2}
          textAnchor="middle"
          transform={`rotate(90 ${xFlange + 12} ${(yTop + yBottom) / 2})`}
          fontSize="11"
          fontWeight="600"
          fill="#059669"
        >
          +1/4″ Pittsburgh Flange
        </text>

        {/* Top dimension line for developed cut width */}
        <line
          x1={xPocket}
          y1={yTop - 14}
          x2={xFlange}
          y2={yTop - 14}
          stroke="#0f172a"
          strokeWidth="1.5"
        />
        <line
          x1={xPocket}
          y1={yTop - 20}
          x2={xPocket}
          y2={yTop - 8}
          stroke="#0f172a"
          strokeWidth="1.5"
        />
        <line
          x1={xFlange}
          y1={yTop - 20}
          x2={xFlange}
          y2={yTop - 8}
          stroke="#0f172a"
          strokeWidth="1.5"
        />
        <text
          x={(xPocket + xFlange) / 2}
          y={yTop - 19}
          textAnchor="middle"
          fontSize="12"
          fontWeight="600"
          fill="#0f172a"
        >
          {toInchesFraction(realFlatWidth)}
        </text>

        {/* Right vertical dimension for cut length */}
        <line
          x1={rightDimX}
          y1={yTop}
          x2={rightDimX}
          y2={yBottom}
          stroke="#0f172a"
          strokeWidth="1.5"
        />
        <line
          x1={rightDimX - 5}
          y1={yTop}
          x2={rightDimX + 5}
          y2={yTop}
          stroke="#0f172a"
          strokeWidth="1.5"
        />
        <line
          x1={rightDimX - 5}
          y1={yBottom}
          x2={rightDimX + 5}
          y2={yBottom}
          stroke="#0f172a"
          strokeWidth="1.5"
        />
        <text
          x={rightTextX}
          y={(yTop + yBottom) / 2}
          transform={`rotate(90 ${rightTextX} ${(yTop + yBottom) / 2})`}
          textAnchor="middle"
          fontSize="13"
          fontWeight="600"
          fill="#0f172a"
        >
          {toInchesFraction(cutL)}
        </text>

        {/* Fold line label at bottom */}
        <text
          x={xCornerFold}
          y={yBottom + 20}
          textAnchor="middle"
          fontSize="11"
          fontWeight="600"
          fill="#dc2626"
        >
          90° Corner Fold
        </text>

        {/* Legend / summary at bottom */}
        <text x="30" y="432" fontSize="11" fill="#64748b">
          Legend: Red dashed = 90° corner fold; Blue dashed = 1″ Pittsburgh pocket seam; Green dashed = 1/4″ Pittsburgh flange; Violet dashed = 1″ end flange fold; Gray dashed = S&D end zone.
        </text>
      </svg>
    </div>
  );
}

export function ElbowFlatPattern({
  width = "",
  height = "",
  radius = "",
  angle = "90",
  bendType = "short",
  flangeIn = "sd",
  flangeOut = "sd",
  className = "w-full max-w-4xl",
}) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  const r = Number(radius) || 0;
  const a = Number(angle) || 90;

  const angleRad = (a * Math.PI) / 180;

  // Turning dimension along curvature is width, duct depth/height is height
  const turningSize = w;
  const fixedSide = h;
  const rOuter = r + turningSize;
  const inFlange = normalizeStraightFlange(flangeIn);
  const outFlange = normalizeStraightFlange(flangeOut);
  const extIn = isStraightFlangeExtension(inFlange) ? 1.0 : 0;
  const extOut = isStraightFlangeExtension(outFlange) ? 1.0 : 0;

  const sCleat = 1.0; // base S&D cleat flange width on Cheek face ends
  const cheekFlange = 0.25; // 1/4" Pittsburgh flange on Cheek curved edges

  const driveCleat = 1.0; // end zone / flange depth on Throat & Heel
  const pocketAllowance = 1.0; // 1" Pittsburgh pockets on Throat & Heel lateral sides

  // Nominal arc / throat lengths
  const throatSegLength = r > 0 ? r * Math.tan(angleRad / 2) : 0;
  const innerArc = 2 * throatSegLength;
  const outerArc = angleRad * rOuter;

  // Total fabrication dimensions. Ordered throat/heel length already includes
  // the drive-cleat zone; 1" flange in/out adds 1" on its end.
  const totalThroatW = fixedSide + 2 * pocketAllowance;
  const totalThroatL = innerArc + extIn + extOut;

  const totalHeelW = fixedSide + 2 * pocketAllowance;
  const totalHeelL = outerArc + extIn + extOut;

  const cheekCfgIn = getElbowFaceFlange(inFlange, sCleat);
  const cheekCfgOut = getElbowFaceFlange(outFlange, sCleat);

  // Layout sizing
  const cheekDim =
    rOuter + cheekFlange + Math.max(cheekCfgIn.ext, cheekCfgOut.ext);
  const maxCheekBox = 260;
  const cheekScale = Math.min(maxCheekBox / Math.max(cheekDim, 1), 12);

  const drawCheekDim = cheekDim * cheekScale;

  // Cheek geometry comes from the shared geometry engine so the flat pattern
  // drawing and nesting/DXF/G-code always match.
  const cheekGeometry = createElbowCheek(
    r,
    turningSize,
    a,
    sCleat,
    cheekFlange,
    inFlange,
    outFlange
  );

  function getCheekSvgData() {
    const pathParts = cheekGeometry.segments.map((seg) => {
      if (seg.cmd === "M") {
        return `M ${(seg.x * cheekScale).toFixed(2)} ${(seg.y * cheekScale).toFixed(2)}`;
      }
      if (seg.cmd === "L") {
        return `L ${(seg.x * cheekScale).toFixed(2)} ${(seg.y * cheekScale).toFixed(2)}`;
      }
      if (seg.cmd === "A") {
        const radius = (seg.r || 0) * cheekScale;
        return `A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 ${
          seg.largeArc ? 1 : 0
        } ${seg.cw ? 0 : 1} ${(seg.x * cheekScale).toFixed(2)} ${(
          seg.y * cheekScale
        ).toFixed(2)}`;
      }
      if (seg.cmd === "Z") return "Z";
      return "";
    });

    const bendLines = (cheekGeometry.bendLines || []).map((bl) => ({
      ...bl,
      color:
        bl.type === "pittsburgh-flange"
          ? "#059669"
          : bl.type === "end-flange"
          ? "#7c3aed"
          : "#94a3b8",
    }));

    return { path: pathParts.join(" "), bendLines };
  }

  const cheekData = getCheekSvgData();

  // Helper for Throat & Heel flat panels with per-end flange shapes
  function getNotchedPlateSvg(
    plateW,
    plateL,
    pAllowance,
    cNotch,
    drawScale,
    flangeInType,
    flangeOutType
  ) {
    const inType = normalizeStraightFlange(flangeInType);
    const outType = normalizeStraightFlange(flangeOutType);
    const contour = getStraightContourPoints({
      bodyW: plateW - 2 * pAllowance,
      cutL: plateL,
      pocketAllowance: pAllowance,
      flangeAllowance: pAllowance,
      endZone: cNotch,
      flangeEnd: inType,
      flangeStart: outType,
      elbowSDChamfer: true,
    });

    const totalW = contour.width * drawScale;
    const totalH = contour.height * drawScale;
    const bW = (plateW - 2 * pAllowance) * drawScale;
    const p = pAllowance * drawScale;
    const n = cNotch * drawScale;

    const path =
      contour.points
        .map(
          (pt, index) =>
            `${index === 0 ? "M" : "L"} ${(pt.x * drawScale).toFixed(2)} ${(
              pt.y * drawScale
            ).toFixed(2)}`
        )
        .join(" ") + " Z";

    const topFoldY = contour.topDepth * drawScale;
    const bottomFoldY = (plateL - contour.bottomDepth) * drawScale;
    const bendLines = [
      // Left Pittsburgh pocket
      { x1: p, y1: topFoldY, x2: p, y2: bottomFoldY, color: "#2563eb" },
      // Right Pittsburgh pocket
      { x1: p + bW, y1: topFoldY, x2: p + bW, y2: bottomFoldY, color: "#2563eb" },
    ];
    if (contour.topDepth > 0.001) {
      bendLines.push({
        x1: p,
        y1: topFoldY,
        x2: p + bW,
        y2: topFoldY,
        color: inType === "sd" ? "#94a3b8" : "#7c3aed",
      });
    }
    if (contour.bottomDepth > 0.001) {
      bendLines.push({
        x1: p,
        y1: bottomFoldY,
        x2: p + bW,
        y2: bottomFoldY,
        color: outType === "sd" ? "#94a3b8" : "#7c3aed",
      });
    }

    return {
      path,
      bendLines,
      totalW,
      totalH,
      bW,
      p,
      n,
      topFoldY,
      bottomFoldY,
    };
  }

  // Rect plates layout scale
  const maxPlateW = 140;
  const maxPlateH = 170;
  const plateScale = Math.min(
    maxPlateW / Math.max(totalHeelW, 1),
    maxPlateH / Math.max(totalHeelL, 1),
    12
  );

  const throatData = getNotchedPlateSvg(totalThroatW, totalThroatL, pocketAllowance, driveCleat, plateScale, inFlange, outFlange);
  const heelData = getNotchedPlateSvg(totalHeelW, totalHeelL, pocketAllowance, driveCleat, plateScale, inFlange, outFlange);

  // Position offsets
  const cheek1X = 40;
  const cheek1Y = 100;
  const cheek2X = 350;
  const cheek2Y = 100;

  const throatX = 660;
  const throatY = 120;
  const heelX = 840;
  const heelY = 120;

  return (
    <div className={className}>
      <svg
        viewBox="0 0 1020 480"
        className="w-full h-auto border rounded-xl bg-white shadow-xs"
      >
        <text x="30" y="28" fontSize="18" fontWeight="600" fill="#111827">
          Elbow Flat Pattern
        </text>

        <text x="30" y="52" fontSize="12" fill="#4B5563">
          Angle = {a}°, Throat = {toInchesFraction(r)}, Width = {toInchesFraction(w)}, Height = {toInchesFraction(h)}, Bend Type ={" "}
          {bendType === "long" ? "Long Way" : "Short Way"}
        </text>

        <text x="30" y="70" fontSize="12" fill="#4B5563">
          Flanges: IN = {getStraightFlangeLabel(inFlange)}, OUT = {getStraightFlangeLabel(outFlange)} | Cheek curves: 1/4″ Pittsburgh flange; Throat &amp; Heel pockets: 1″; face-end allowances follow selected flanges
        </text>

        {/* ===== Cheek 1 ===== */}
        <g transform={`translate(${cheek1X}, ${cheek1Y})`}>
          <path d={cheekData.path} fill="#F9FAFB" stroke="#111827" strokeWidth="2" strokeLinejoin="round" />
          {cheekData.bendLines.map((bl, i) => (
            <line key={i} x1={bl.x1} y1={bl.y1} x2={bl.x2} y2={bl.y2} stroke={bl.color} strokeWidth="1.5" strokeDasharray="4 3" />
          ))}
          <text x={120} y={130} textAnchor="middle" fontSize="14" fontWeight="600" fill="#111827">
            Cheek 1
          </text>
        </g>

        {/* ===== Cheek 2 ===== */}
        <g transform={`translate(${cheek2X}, ${cheek2Y})`}>
          <path d={cheekData.path} fill="#F3F4F6" stroke="#111827" strokeWidth="2" strokeLinejoin="round" />
          {cheekData.bendLines.map((bl, i) => (
            <line key={i} x1={bl.x1} y1={bl.y1} x2={bl.x2} y2={bl.y2} stroke={bl.color} strokeWidth="1.5" strokeDasharray="4 3" />
          ))}
          <text x={120} y={130} textAnchor="middle" fontSize="14" fontWeight="600" fill="#111827">
            Cheek 2
          </text>
        </g>

        {/* ===== Throat (Inner Side) ===== */}
        {r > 0 && (
          <g transform={`translate(${throatX}, ${throatY})`}>
            <path d={throatData.path} fill="#F9FAFB" stroke="#111827" strokeWidth="2" strokeLinejoin="round" />
            {throatData.bendLines.map((bl, i) => (
              <line key={i} x1={bl.x1} y1={bl.y1} x2={bl.x2} y2={bl.y2} stroke={bl.color} strokeWidth="1.5" strokeDasharray="4 3" />
            ))}
            {/* Center bend */}
            <line
              x1={throatData.p}
              y1={(throatData.topFoldY + throatData.bottomFoldY) / 2}
              x2={throatData.p + throatData.bW}
              y2={(throatData.topFoldY + throatData.bottomFoldY) / 2}
              stroke="#dc2626"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
            <text x={throatData.totalW / 2} y={-14} textAnchor="middle" fontSize="13" fontWeight="600" fill="#111827">
              Throat (Inner)
            </text>
            <text x={throatData.totalW / 2} y={throatData.totalH + 18} textAnchor="middle" fontSize="11" fill="#4B5563">
              {toInchesFraction(totalThroatW)} × {toInchesFraction(totalThroatL)}
            </text>
          </g>
        )}

        {/* ===== Heel (Outer Side) ===== */}
        <g transform={`translate(${heelX}, ${heelY})`}>
          <path d={heelData.path} fill="#F3F4F6" stroke="#111827" strokeWidth="2" strokeLinejoin="round" />
          {heelData.bendLines.map((bl, i) => (
            <line key={i} x1={bl.x1} y1={bl.y1} x2={bl.x2} y2={bl.y2} stroke={bl.color} strokeWidth="1.5" strokeDasharray="4 3" />
          ))}
          <text x={heelData.totalW / 2} y={-14} textAnchor="middle" fontSize="13" fontWeight="600" fill="#111827">
            Heel (Outer)
          </text>
          <text x={heelData.totalW / 2} y={heelData.totalH + 18} textAnchor="middle" fontSize="11" fill="#4B5563">
            {toInchesFraction(totalHeelW)} × {toInchesFraction(totalHeelL)}
          </text>
        </g>

        {/* Dimension Summary */}
        <text x="30" y="420" fontSize="12" fill="#374151">
          Cheeks (2 pcs): Outer R = {toInchesFraction(rOuter)} (+1/4″ flange), Inner R = {toInchesFraction(r)} (+1/4″ flange), Face Ends = {toInchesFraction(turningSize)} (IN: {getStraightFlangeLabel(inFlange)}, OUT: {getStraightFlangeLabel(outFlange)})
        </text>
        <text x="30" y="440" fontSize="12" fill="#374151">
          Throat: {r > 0 ? `Cut Size = ${toInchesFraction(totalThroatW)} × ${toInchesFraction(totalThroatL)} (Body: ${toInchesFraction(fixedSide)} × ${toInchesFraction(innerArc)} with ${a}° center bend)` : "Zero-radius sharp throat (no throat piece)"}
        </text>
        <text x="30" y="460" fontSize="12" fill="#374151">
          Heel: Cut Size = {toInchesFraction(totalHeelW)} × {toInchesFraction(totalHeelL)} (Body: {toInchesFraction(fixedSide)} × {toInchesFraction(outerArc)})
        </text>
      </svg>
    </div>
  );
}

export function TransitionFlatPattern({
  justification = "center",
  width1 = "",
  height1 = "",
  width2 = "",
  height2 = "",
  length = "",
  flangeIn = "sd",
  flangeOut = "sd",
  className = "w-full max-w-4xl",
}) {
  const w1 = Number(width1) || 0;
  const h1 = Number(height1) || 0;
  const w2 = Number(width2) || 0;
  const h2 = Number(height2) || 0;
  const rawL = Number(length) || 0;
  const inFlange = normalizeStraightFlange(flangeIn);
  const outFlange = normalizeStraightFlange(flangeOut);

  if (w1 <= 0 || h1 <= 0 || w2 <= 0 || h2 <= 0 || rawL <= 0) {
    return (
      <div className={className}>
        <svg
          viewBox="0 0 1100 300"
          className="w-full h-auto border rounded-xl bg-white shadow-xs"
        >
          <text x="30" y="26" fontSize="18" fontWeight="600" fill="#111827">
            Transition Flat Pattern
          </text>
          <text x="30" y="56" fontSize="13" fill="#6b7280">
            Enter IN/OUT dimensions and length to generate the flat pattern.
          </text>
        </svg>
      </div>
    );
  }

  const extIn = isStraightFlangeExtension(inFlange) ? 1.0 : 0;
  const extOut = isStraightFlangeExtension(outFlange) ? 1.0 : 0;
  const zoneIn = inFlange === "raw" || inFlange === "dm35" ? 0 : 1.0;
  const zoneOut = outFlange === "raw" || outFlange === "dm35" ? 0 : 1.0;

  // Same rule as the geometry engine: S&D does not subtract length,
  // 1" flange in/out adds 1" on that end, Raw/DM35 adds nothing.
  const lBody = Math.max(1, rawL + extIn + extOut - zoneIn - zoneOut);

  const dW = w1 - w2;
  const dH = h1 - h2;

  function getOffsets(just) {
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

  const { dx, dy } = getOffsets(justification);

  function trueLength(x, y) {
    return Math.sqrt(lBody ** 2 + x ** 2 + y ** 2);
  }

  // Slant differences from 3D geometry
  const topEdgeOffset = dy + dH / 2;
  const bottomEdgeOffset = dy - dH / 2;
  const leftEdgeOffset = dx + dW / 2;
  const rightEdgeOffset = dx - dW / 2;

  // Top panel
  const topLeft = trueLength(leftEdgeOffset, topEdgeOffset);
  const topRight = trueLength(rightEdgeOffset, topEdgeOffset);

  // Bottom panel
  const bottomLeft = trueLength(leftEdgeOffset, bottomEdgeOffset);
  const bottomRight = trueLength(rightEdgeOffset, bottomEdgeOffset);

  // Left panel
  const leftTop = trueLength(leftEdgeOffset, topEdgeOffset);
  const leftBottom = trueLength(leftEdgeOffset, bottomEdgeOffset);

  // Right panel
  const rightTop = trueLength(rightEdgeOffset, topEdgeOffset);
  const rightBottom = trueLength(rightEdgeOffset, bottomEdgeOffset);

  function lineInter(p1, d1, p2, d2) {
    const det = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(det) < 1e-9) return { x: p1.x, y: p1.y };
    const dX = p2.x - p1.x;
    const dY = p2.y - p1.y;
    const t = (dX * d2.y - dY * d2.x) / det;
    return { x: p1.x + t * d1.x, y: p1.y + t * d1.y };
  }

  function buildNotchedPanel(
    top,
    bottom,
    left,
    right,
    leftAllowance = 1.0,
    rightAllowance = 0.25,
    topFlangeType = "sd",
    bottomFlangeType = "sd"
  ) {
    const p = leftAllowance;
    const f = rightAllowance;
    const n = 1.0; // 1" end zone / flange depth
    const topFlange = normalizeStraightFlange(topFlangeType);
    const bottomFlange = normalizeStraightFlange(bottomFlangeType);

    if (top <= 0 || bottom <= 0 || left <= 0 || right <= 0) {
      return {
        path: "",
        pts: [],
        width: Math.max(top, bottom),
        height: 0,
        bendLines: [],
        p1: { x: 0, y: 0 },
        p2: { x: top, y: 0 },
        p3: { x: bottom, y: 0 },
        p4: { x: 0, y: 0 },
        lengths: { top, right, bottom, left },
      };
    }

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

    const vLeft = { x: rawP4.x - rawP1.x, y: rawP4.y - rawP1.y };
    const lenLeft = Math.sqrt(vLeft.x ** 2 + vLeft.y ** 2) || 1;
    const dirLeft = { x: vLeft.x / lenLeft, y: vLeft.y / lenLeft };
    const normLeft = { x: -dirLeft.y, y: dirLeft.x };

    const vRight = { x: rawP3.x - rawP2.x, y: rawP3.y - rawP2.y };
    const lenRight = Math.sqrt(vRight.x ** 2 + vRight.y ** 2) || 1;
    const dirRight = { x: vRight.x / lenRight, y: vRight.y / lenRight };
    const normRight = { x: dirRight.y, y: -dirRight.x };

    const ptLeftLine = {
      x: rawP1.x + p * normLeft.x,
      y: rawP1.y + p * normLeft.y,
    };
    const ptRightLine = {
      x: rawP2.x + f * normRight.x,
      y: rawP2.y + f * normRight.y,
    };

    const rayP1 = { x: -1, y: 1 };
    const interTL = lineInter(rawP1, rayP1, ptLeftLine, dirLeft);

    const rayP2 = { x: 1, y: 1 };
    const interTR = lineInter(rawP2, rayP2, ptRightLine, dirRight);

    const rayP3 = { x: -1, y: 1 };
    const interBR = lineInter(rawP3, rayP3, ptRightLine, dirRight);

    const rayP4 = { x: -1, y: -1 };
    const interBL = lineInter(rawP4, rayP4, ptLeftLine, dirLeft);

    const lineXAtY = (point, dir, targetY) => {
      if (Math.abs(dir.y) < 1e-9) return point.x;
      return point.x + ((targetY - point.y) / dir.y) * dir.x;
    };
    const leftAtTop = { x: lineXAtY(ptLeftLine, dirLeft, 0), y: 0 };
    const leftAtBottom = { x: lineXAtY(ptLeftLine, dirLeft, h), y: h };
    const rightAtTop = { x: lineXAtY(ptRightLine, dirRight, 0), y: 0 };
    const rightAtBottom = { x: lineXAtY(ptRightLine, dirRight, h), y: h };

    const rawPts = [];
    const addRaw = (x, y) => {
      const last = rawPts[rawPts.length - 1];
      if (!last || Math.abs(last.x - x) > 1e-9 || Math.abs(last.y - y) > 1e-9) {
        rawPts.push({ x, y });
      }
    };

    // Top = IN end
    let topLeftSide;
    let topLeftClose = [];
    if (topFlange === "sd" || topFlange === "flange_in") {
      addRaw(rawP1.x + n, -n);
      addRaw(rawP2.x - n, -n);
      addRaw(rawP2.x, rawP2.y);
      addRaw(interTR.x, interTR.y);
      topLeftSide = interTL;
      topLeftClose = [rawP1];
    } else if (topFlange === "flange_out") {
      addRaw(rawP1.x, -n);
      addRaw(rawP2.x, -n);
      addRaw(rawP2.x, rawP2.y);
      addRaw(rightAtTop.x, rightAtTop.y);
      topLeftSide = leftAtTop;
      topLeftClose = [rawP1];
    } else {
      addRaw(leftAtTop.x, leftAtTop.y);
      addRaw(rightAtTop.x, rightAtTop.y);
      topLeftSide = leftAtTop;
      topLeftClose = [];
    }

    // Bottom = OUT end
    if (bottomFlange === "sd" || bottomFlange === "flange_in") {
      addRaw(interBR.x, interBR.y);
      addRaw(rawP3.x, rawP3.y);
      addRaw(rawP3.x - n, h + n);
      addRaw(rawP4.x + n, h + n);
      addRaw(rawP4.x, rawP4.y);
      addRaw(interBL.x, interBL.y);
    } else if (bottomFlange === "flange_out") {
      addRaw(rightAtBottom.x, rightAtBottom.y);
      addRaw(rawP3.x, rawP3.y);
      addRaw(rawP3.x, h + n);
      addRaw(rawP4.x, h + n);
      addRaw(rawP4.x, rawP4.y);
      addRaw(leftAtBottom.x, leftAtBottom.y);
    } else {
      addRaw(rightAtBottom.x, rightAtBottom.y);
      addRaw(leftAtBottom.x, leftAtBottom.y);
    }

    addRaw(topLeftSide.x, topLeftSide.y);
    topLeftClose.forEach((pt) => addRaw(pt.x, pt.y));

    if (
      rawPts.length > 1 &&
      Math.abs(rawPts[rawPts.length - 1].x - rawPts[0].x) < 1e-9 &&
      Math.abs(rawPts[rawPts.length - 1].y - rawPts[0].y) < 1e-9
    ) {
      rawPts.pop();
    }

    const minX = Math.min(...rawPts.map((pt) => pt.x));
    const maxX = Math.max(...rawPts.map((pt) => pt.x));
    const minY = Math.min(...rawPts.map((pt) => pt.y));
    const maxY = Math.max(...rawPts.map((pt) => pt.y));

    const pts = rawPts.map((pt) => ({
      x: pt.x - minX,
      y: pt.y - minY,
    }));

    const p1 = { x: rawP1.x - minX, y: rawP1.y - minY };
    const p2 = { x: rawP2.x - minX, y: rawP2.y - minY };
    const p3 = { x: rawP3.x - minX, y: rawP3.y - minY };
    const p4 = { x: rawP4.x - minX, y: rawP4.y - minY };

    const bendLines = [];
    if (topFlange === "sd") {
      bendLines.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, color: "#94a3b8" });
    } else if (topFlange === "flange_in" || topFlange === "flange_out") {
      bendLines.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, color: "#7c3aed" });
    }
    if (bottomFlange === "sd") {
      bendLines.push({ x1: p4.x, y1: p4.y, x2: p3.x, y2: p3.y, color: "#94a3b8" });
    } else if (bottomFlange === "flange_in" || bottomFlange === "flange_out") {
      bendLines.push({ x1: p4.x, y1: p4.y, x2: p3.x, y2: p3.y, color: "#7c3aed" });
    }
    bendLines.push(
      { x1: p1.x, y1: p1.y, x2: p4.x, y2: p4.y, color: leftAllowance > 0.5 ? "#2563eb" : "#059669" },
      { x1: p2.x, y1: p2.y, x2: p3.x, y2: p3.y, color: rightAllowance > 0.5 ? "#2563eb" : "#059669" }
    );

    return {
      pts,
      width: maxX - minX,
      height: maxY - minY,
      p1,
      p2,
      p3,
      p4,
      bendLines,
      lengths: { top, right, bottom, left },
    };
  }

  // Top & Bottom panels have 1/4" Pittsburgh flanges on BOTH sides
  const topPanelRaw = buildNotchedPanel(
    w1, w2, topLeft, topRight, 0.25, 0.25, inFlange, outFlange
  );
  const bottomPanelRaw = buildNotchedPanel(
    w1, w2, bottomLeft, bottomRight, 0.25, 0.25, inFlange, outFlange
  );

  // Left & Right panels have 1.0" Pittsburgh pockets on BOTH sides
  const leftPanelRaw = buildNotchedPanel(
    h1, h2, leftTop, leftBottom, 1.0, 1.0, inFlange, outFlange
  );
  const rightPanelRaw = buildNotchedPanel(
    h1, h2, rightTop, rightBottom, 1.0, 1.0, inFlange, outFlange
  );

  const maxPanelWidth = Math.max(
    topPanelRaw.width,
    bottomPanelRaw.width,
    leftPanelRaw.width,
    rightPanelRaw.width,
    1
  );
  const maxPanelHeight = Math.max(
    topPanelRaw.height,
    bottomPanelRaw.height,
    leftPanelRaw.height,
    rightPanelRaw.height,
    1
  );

  const targetPanelWidth = 280;
  const targetPanelHeight = 180;

  const scale = Math.min(
    targetPanelWidth / maxPanelWidth,
    targetPanelHeight / maxPanelHeight
  );

  function scaleAndPlacePanel(panel, offsetX, offsetY) {
    return {
      ...panel,
      pts: panel.pts.map((pt) => ({
        x: pt.x * scale + offsetX,
        y: pt.y * scale + offsetY,
      })),
      p1: { x: panel.p1.x * scale + offsetX, y: panel.p1.y * scale + offsetY },
      p2: { x: panel.p2.x * scale + offsetX, y: panel.p2.y * scale + offsetY },
      p3: { x: panel.p3.x * scale + offsetX, y: panel.p3.y * scale + offsetY },
      p4: { x: panel.p4.x * scale + offsetX, y: panel.p4.y * scale + offsetY },
      bendLines: panel.bendLines.map((bl) => ({
        ...bl,
        x1: bl.x1 * scale + offsetX,
        y1: bl.y1 * scale + offsetY,
        x2: bl.x2 * scale + offsetX,
        y2: bl.y2 * scale + offsetY,
      })),
    };
  }

  const startX = 40;
  const startY = 110;
  const gapX = 70;
  const gapY = 90;

  const topPanel = scaleAndPlacePanel(topPanelRaw, startX, startY);
  const bottomPanel = scaleAndPlacePanel(
    bottomPanelRaw,
    startX,
    startY + maxPanelHeight * scale + gapY
  );
  const leftPanel = scaleAndPlacePanel(
    leftPanelRaw,
    startX + maxPanelWidth * scale + gapX,
    startY
  );
  const rightPanel = scaleAndPlacePanel(
    rightPanelRaw,
    startX + maxPanelWidth * scale + gapX,
    startY + maxPanelHeight * scale + gapY
  );

  function getPanelBounds(panel) {
    const xs = panel.pts.map((pt) => pt.x);
    const ys = panel.pts.map((pt) => pt.y);
    return {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    };
  }

  function getCombinedBounds(panels) {
    const bounds = panels.map(getPanelBounds);
    return {
      minX: Math.min(...bounds.map((b) => b.minX)),
      maxX: Math.max(...bounds.map((b) => b.maxX)),
      minY: Math.min(...bounds.map((b) => b.minY)),
      maxY: Math.max(...bounds.map((b) => b.maxY)),
    };
  }

  const canvasWidth = 1100;
  const canvasHeight = 580;

  const combinedBounds = getCombinedBounds([
    topPanel,
    leftPanel,
    rightPanel,
    bottomPanel,
  ]);

  const contentWidth = combinedBounds.maxX - combinedBounds.minX;
  const contentHeight = combinedBounds.maxY - combinedBounds.minY;

  const drawingOffsetX = 400;
  const drawingOffsetY = 90;
  const rightPadding = 40;
  const bottomPadding = 40;

  const fitScale = Math.min(
    (canvasWidth - drawingOffsetX - rightPadding) / Math.max(contentWidth, 1),
    (canvasHeight - drawingOffsetY - bottomPadding) / Math.max(contentHeight, 1),
    1
  );

  function fitPanelToCanvas(panel) {
    const mapPt = (pt) => ({
      x: (pt.x - combinedBounds.minX) * fitScale + drawingOffsetX,
      y: (pt.y - combinedBounds.minY) * fitScale + drawingOffsetY,
    });
    return {
      ...panel,
      pts: panel.pts.map(mapPt),
      p1: mapPt(panel.p1),
      p2: mapPt(panel.p2),
      p3: mapPt(panel.p3),
      p4: mapPt(panel.p4),
      bendLines: panel.bendLines.map((bl) => ({
        ...bl,
        x1: (bl.x1 - combinedBounds.minX) * fitScale + drawingOffsetX,
        y1: (bl.y1 - combinedBounds.minY) * fitScale + drawingOffsetY,
        x2: (bl.x2 - combinedBounds.minX) * fitScale + drawingOffsetX,
        y2: (bl.y2 - combinedBounds.minY) * fitScale + drawingOffsetY,
      })),
    };
  }

  const fittedTopPanel = fitPanelToCanvas(topPanel);
  const fittedLeftPanel = fitPanelToCanvas(leftPanel);
  const fittedRightPanel = fitPanelToCanvas(rightPanel);
  const fittedBottomPanel = fitPanelToCanvas(bottomPanel);

  function panelPath(pts) {
    if (!pts || pts.length === 0) return "";
    return `M ${pts[0].x} ${pts[0].y} ` + pts.slice(1).map((pt) => `L ${pt.x} ${pt.y}`).join(" ") + " Z";
  }

  function renderPanel(panel, label, color = "#F9FAFB") {
    const topMidX = (panel.p1.x + panel.p2.x) / 2;
    const topMidY = (panel.p1.y + panel.p2.y) / 2;

    const bottomMidX = (panel.p3.x + panel.p4.x) / 2;
    const bottomMidY = (panel.p3.y + panel.p4.y) / 2;

    const leftMidX = (panel.p1.x + panel.p4.x) / 2;
    const leftMidY = (panel.p1.y + panel.p4.y) / 2;

    const rightMidX = (panel.p2.x + panel.p3.x) / 2;
    const rightMidY = (panel.p2.y + panel.p3.y) / 2;

    const labelX = (panel.p1.x + panel.p2.x) / 2;
    const labelY = Math.min(panel.p1.y, panel.p2.y) - 18;

    return (
      <g key={label}>
        {/* Cut Contour */}
        <path
          d={panelPath(panel.pts)}
          fill={color}
          stroke="#111827"
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* Dashed Bend Lines */}
        {panel.bendLines.map((bl, i) => (
          <line
            key={i}
            x1={bl.x1}
            y1={bl.y1}
            x2={bl.x2}
            y2={bl.y2}
            stroke={bl.color}
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
        ))}

        <text
          x={labelX}
          y={labelY}
          textAnchor="middle"
          fontSize="14"
          fontWeight="600"
          fill="#111827"
        >
          {label}
        </text>

        <text
          x={topMidX}
          y={topMidY - 4}
          textAnchor="middle"
          fontSize="11"
          fontWeight="500"
          fill="#b91c1c"
        >
          {toInchesFraction(panel.lengths.top)}
        </text>

        <text
          x={bottomMidX}
          y={bottomMidY + 14}
          textAnchor="middle"
          fontSize="11"
          fontWeight="500"
          fill="#b91c1c"
        >
          {toInchesFraction(panel.lengths.bottom)}
        </text>

        <text
          x={leftMidX - 8}
          y={leftMidY + 4}
          textAnchor="end"
          fontSize="11"
          fontWeight="500"
          fill="#1f2937"
        >
          {toInchesFraction(panel.lengths.left)}
        </text>

        <text
          x={rightMidX + 8}
          y={rightMidY + 4}
          textAnchor="start"
          fontSize="11"
          fontWeight="500"
          fill="#1f2937"
        >
          {toInchesFraction(panel.lengths.right)}
        </text>
      </g>
    );
  }

  function offsetText() {
    const horizontal =
      dx === 0
        ? "centered"
        : dx < 0
        ? `left ${Math.abs(dx).toFixed(1)}"`
        : `right ${Math.abs(dx).toFixed(1)}"`;

    const vertical =
      dy === 0
        ? "centered"
        : dy < 0
        ? `up ${Math.abs(dy).toFixed(1)}"`
        : `down ${Math.abs(dy).toFixed(1)}"`;

    return `Width offset: ${horizontal}, Height offset: ${vertical}`;
  }

  return (
    <div className={className}>
      <svg
        viewBox="0 0 1100 580"
        className="w-full h-auto border rounded-xl bg-white shadow-xs"
      >
        <text x="30" y="26" fontSize="18" fontWeight="600" fill="#111827">
          Transition Flat Pattern
        </text>

        <text x="30" y="50" fontSize="12" fill="#4b5563">
          Justification = {justification}, IN = {w1 || "-"} × {h1 || "-"}, OUT ={" "}
          {w2 || "-"} × {h2 || "-"}, Ordered L = {rawL || "-"}″ (Body Height ={" "}
          {lBody}″), Flanges IN = {getStraightFlangeLabel(inFlange)}, OUT ={" "}
          {getStraightFlangeLabel(outFlange)}
        </text>

        <text x="30" y="68" fontSize="12" fill="#4b5563">
          {offsetText()} | Allowances: 1″ Cleat flanges (transverse), 1″ Pittsburgh pockets (Left &amp; Right), 1/4″ Pittsburgh flanges (Top &amp; Bottom)
        </text>

        {renderPanel(fittedTopPanel, "Top Panel", "#F9FAFB")}
        {renderPanel(fittedLeftPanel, "Left Panel", "#F9FAFB")}
        {renderPanel(fittedRightPanel, "Right Panel", "#F9FAFB")}
        {renderPanel(fittedBottomPanel, "Bottom Panel", "#F3F4F6")}

        <text x="30" y="480" fontSize="13" fill="#374151">
          Top Panel: top {toInchesFraction(topPanelRaw.lengths.top)}, bottom{" "}
          {toInchesFraction(topPanelRaw.lengths.bottom)}, left{" "}
          {toInchesFraction(topPanelRaw.lengths.left)}, right{" "}
          {toInchesFraction(topPanelRaw.lengths.right)}
        </text>

        <text x="30" y="502" fontSize="13" fill="#374151">
          Bottom Panel: top {toInchesFraction(bottomPanelRaw.lengths.top)}, bottom{" "}
          {toInchesFraction(bottomPanelRaw.lengths.bottom)}, left{" "}
          {toInchesFraction(bottomPanelRaw.lengths.left)}, right{" "}
          {toInchesFraction(bottomPanelRaw.lengths.right)}
        </text>

        <text x="30" y="524" fontSize="13" fill="#374151">
          Left Panel: top {toInchesFraction(leftPanelRaw.lengths.top)}, bottom{" "}
          {toInchesFraction(leftPanelRaw.lengths.bottom)}, left{" "}
          {toInchesFraction(leftPanelRaw.lengths.left)}, right{" "}
          {toInchesFraction(leftPanelRaw.lengths.right)}
        </text>

        <text x="30" y="546" fontSize="13" fill="#374151">
          Right Panel: top {toInchesFraction(rightPanelRaw.lengths.top)}, bottom{" "}
          {toInchesFraction(rightPanelRaw.lengths.bottom)}, left{" "}
          {toInchesFraction(rightPanelRaw.lengths.left)}, right{" "}
          {toInchesFraction(rightPanelRaw.lengths.right)}
        </text>
      </svg>
    </div>
  );
}

export function OffsetFlatPattern({
  direction = "right",
  width = "",
  height = "",
  length = "",
  offset = "",
  className = "w-full max-w-4xl",
}) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  const l = Number(length) || 0;
  const o = Number(offset) || 0;
  const absO = Math.abs(o);

  // Allowances:
  // S-cleat on face ends: 1"
  // Pittsburgh pocket on Flat lateral sides: 1"
  // Pittsburgh flange on S-Curve lateral sides: 1/4" (0.25")
  const sCleat = 1.0;
  const pittsburghPocket = 1.0;
  const pittsburghFlange = 0.25;

  // Circular arc geometry
  const rpNominal = absO > 0.001 ? (absO ** 2 + l ** 2) / (4 * absO) : 0;
  const alphaNominal = rpNominal > 0.001 ? Math.asin(Math.min(1, l / (2 * rpNominal))) : 0;
  const trueLength = rpNominal > 0.001 ? 2 * rpNominal * alphaNominal : l;

  const isHorizontalOffset = direction === "right" || direction === "left";

  // Flat vs S-curve nominal dimensions
  const flatW = isHorizontalOffset ? h : w;
  const flatL = trueLength;
  const sCurveW = isHorizontalOffset ? w : h;
  const sCurveL = l;

  // Cut dimensions
  const flatCutW = flatW + 2 * pittsburghPocket;
  const flatCutL = flatL + 2 * sCleat;
  const sCurveCutW = sCurveW + 2 * pittsburghFlange;
  const sCurveCutL = sCurveL + 2 * sCleat;

  const maxPanelWidth = 220;
  const maxPanelHeight = 130;

  const scale = Math.min(
    maxPanelWidth / Math.max(flatCutW, sCurveCutW, 1),
    maxPanelHeight / Math.max(flatCutL, sCurveCutL, 1),
    8
  );

  const drawW = w * scale;
  const drawH = h * scale;
  const drawL = l * scale;
  const drawTrueL = trueLength * scale;
  const drawO = absO * scale;

  const startX = 390;
  const startY = 100;
  const gapX = 70;
  const gapY = 90;

  function notchedFlatPanel(x, y, panelW, panelL, label, realW, realL, fill) {
    const p = pittsburghPocket * scale;
    const s = sCleat * scale;
    const bw = panelW;
    const bl = panelL;
    const totW = bw + 2 * p;
    const totL = bl + 2 * s;

    // 12-vertex contour with 45° corner miter notches meeting at:
    // C1: (p, s), C2: (p + bw, s), C3: (p + bw, s + bl), C4: (p, s + bl)
    const pts = [
      { x: x + p + s, y: y },
      { x: x + p + bw - s, y: y },
      { x: x + p + bw, y: y + s },
      { x: x + totW, y: y + s + p },
      { x: x + totW, y: y + totL - s - p },
      { x: x + p + bw, y: y + s + bl },
      { x: x + p + bw - s, y: y + totL },
      { x: x + p + s, y: y + totL },
      { x: x + p, y: y + s + bl },
      { x: x, y: y + totL - s - p },
      { x: x, y: y + s + p },
      { x: x + p, y: y + s },
    ];

    const pathD = `M ${pts[0].x} ${pts[0].y} ` + pts.slice(1).map((pt) => `L ${pt.x} ${pt.y}`).join(" ") + " Z";

    const bendLines = [
      // Left Pittsburgh pocket fold line (blue)
      { x1: x + p, y1: y + s, x2: x + p, y2: y + s + bl, color: "#2563eb" },
      // Right Pittsburgh pocket fold line (blue)
      { x1: x + p + bw, y1: y + s, x2: x + p + bw, y2: y + s + bl, color: "#2563eb" },
      // Top S-Cleat fold line (slate)
      { x1: x + p, y1: y + s, x2: x + p + bw, y2: y + s, color: "#94a3b8" },
      // Bottom S-Cleat fold line (slate)
      { x1: x + p, y1: y + s + bl, x2: x + p + bw, y2: y + s + bl, color: "#94a3b8" },
    ];

    return (
      <g key={label}>
        <path d={pathD} fill={fill} stroke="#111827" strokeWidth="2" strokeLinejoin="round" />

        {bendLines.map((bl, idx) => (
          <line
            key={idx}
            x1={bl.x1}
            y1={bl.y1}
            x2={bl.x2}
            y2={bl.y2}
            stroke={bl.color}
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
        ))}

        <text
          x={x + totW / 2}
          y={y - 12}
          textAnchor="middle"
          fontSize="13"
          fontWeight="600"
          fill="#111827"
        >
          {label}
        </text>

        <text
          x={x + totW / 2}
          y={y - 28}
          textAnchor="middle"
          fontSize="11"
          fontWeight="500"
          fill="#B91C1C"
        >
          Cut: {toInchesFraction(realW + 2 * pittsburghPocket)} ({toInchesFraction(realW)})
        </text>

        <text
          x={x + totW + 8}
          y={y + totL / 2}
          fontSize="11"
          fontWeight="500"
          fill="#1F2937"
        >
          Cut: {toInchesFraction(realL + 2 * sCleat)} ({toInchesFraction(realL)})
        </text>
      </g>
    );
  }

  function drawExtensionPoint(p1, p2, distanceInInches) {
    if (!Number.isFinite(distanceInInches)) return null;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;

    const len = Math.sqrt(dx * dx + dy * dy);
    if (!len || !Number.isFinite(len)) return null;

    const ux = dx / len;
    const uy = dy / len;

    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;

    const pointX = midX + ux * distanceInInches;
    const pointY = midY + uy * distanceInInches;

    if (!Number.isFinite(pointX) || !Number.isFinite(pointY)) return null;

    return { x: pointX, y: pointY };
  }

  // Vertical S-panel (for horizontal offset):
  // length along Y, offset shift along X
  function verticalSCurvePanel(x, y, panelWidth, panelHeight, shift, label, realWidth, realHeight, fill) {
    const c1 = panelHeight * 0.4;
    const c2 = panelHeight * 0.6;
    const s = sCleat * scale;
    const f = pittsburghFlange * scale;

    const p1 = { x: x, y: y };
    const p2 = { x: x + panelWidth, y: y };
    const p3 = { x: x - shift, y: y + panelHeight };
    const p4 = { x: x - shift + panelWidth, y: y + panelHeight };

    const hasShift = Math.abs(shift) > 0.001;
    const rp = hasShift && scale > 0 ? (shift ** 2 + panelHeight ** 2) / (4 * shift) : null;

    const extensionPoint1 = rp !== null && Number.isFinite(rp) ? drawExtensionPoint(p1, p2, -rp) : null;
    const extensionPoint2 = rp !== null && Number.isFinite(rp) ? drawExtensionPoint(p3, p4, rp) : null;

    // Cut contour with 45° corner miter notches and flanges
    const cutPath = `
      M ${x + s} ${y - s}
      L ${x + panelWidth - s} ${y - s}
      L ${x + panelWidth} ${y}
      L ${x + panelWidth + f} ${y + f}
      C ${x + panelWidth + f + 0.1 * shift} ${y + c1},
        ${x + panelWidth + f - 1.1 * shift} ${y + c2},
        ${x + panelWidth - shift + f} ${y + panelHeight - f}
      L ${x + panelWidth - shift} ${y + panelHeight}
      L ${x + panelWidth - shift - s} ${y + panelHeight + s}
      L ${x - shift + s} ${y + panelHeight + s}
      L ${x - shift} ${y + panelHeight}
      L ${x - shift - f} ${y + panelHeight - f}
      C ${x - shift - f - 1.1 * shift} ${y + c2},
        ${x - f + 0.1 * shift} ${y + c1},
        ${x - f} ${y + f}
      L ${x} ${y}
      Z
    `;

    return (
      <g key={label}>
        {/* Cut Contour */}
        <path d={cutPath} fill={fill} stroke="#111827" strokeWidth="2" strokeLinejoin="round" />

        {/* Bend Line: Top S-Cleat (slate) */}
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p2.x}
          y2={p2.y}
          stroke="#94a3b8"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />

        {/* Bend Line: Bottom S-Cleat (slate) */}
        <line
          x1={p3.x}
          y1={p3.y}
          x2={p4.x}
          y2={p4.y}
          stroke="#94a3b8"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />

        {/* Bend Line: Right Pittsburgh Flange curve (green) */}
        <path
          d={`M ${p2.x} ${p2.y} C ${p2.x + 0.1 * shift} ${y + c1}, ${p4.x - 1.1 * shift} ${y + c2}, ${p4.x} ${p4.y}`}
          fill="none"
          stroke="#059669"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />

        {/* Bend Line: Left Pittsburgh Flange curve (green) */}
        <path
          d={`M ${p1.x} ${p1.y} C ${p1.x + 0.1 * shift} ${y + c1}, ${p3.x - 1.1 * shift} ${y + c2}, ${p3.x} ${p3.y}`}
          fill="none"
          stroke="#059669"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />

        {extensionPoint1 && Number.isFinite(extensionPoint1.x) && Number.isFinite(extensionPoint1.y) && (
          <circle cx={extensionPoint1.x} cy={extensionPoint1.y} r={3} fill="blue" />
        )}

        {extensionPoint2 && Number.isFinite(extensionPoint2.x) && Number.isFinite(extensionPoint2.y) && (
          <circle cx={extensionPoint2.x} cy={extensionPoint2.y} r={3} fill="blue" />
        )}

        {extensionPoint1 && extensionPoint2 && Number.isFinite(extensionPoint1.x) && Number.isFinite(extensionPoint1.y) && Number.isFinite(extensionPoint2.x) && Number.isFinite(extensionPoint2.y) && (
          <line
            x1={extensionPoint1.x}
            y1={extensionPoint1.y}
            x2={extensionPoint2.x}
            y2={extensionPoint2.y}
            stroke="red"
            strokeWidth="2"
          />
        )}

        {hasShift && rp !== null && Number.isFinite(rp) && scale > 0 && (
          <text
            x={x - 100}
            y={y + 50}
            textAnchor="middle"
            fontSize="12"
            fontWeight="400"
            fill="#111827"
          >
            <tspan x={x - 100} dy="0">Radius point {toInchesFraction(Math.abs(rp) / scale)}</tspan>
            <tspan x={x - 100} dy="1.2em">from the center line</tspan>
          </text>
        )}

        <text
          x={x + panelWidth / 2}
          y={y - 12}
          textAnchor="middle"
          fontSize="13"
          fontWeight="600"
          fill="#111827"
        >
          {label}
        </text>

        <text
          x={x + panelWidth / 2}
          y={y - 28}
          textAnchor="middle"
          fontSize="11"
          fontWeight="500"
          fill="#B91C1C"
        >
          Cut: {toInchesFraction(realWidth + 2 * pittsburghFlange)} ({toInchesFraction(realWidth)})
        </text>

        <text
          x={x + panelWidth + Math.abs(shift) + 12}
          y={y + panelHeight / 2}
          fontSize="11"
          fontWeight="500"
          fill="#1F2937"
        >
          Cut: {toInchesFraction(l + 2 * sCleat)} ({toInchesFraction(l)})
        </text>
      </g>
    );
  }

  // Horizontal S-panel (for vertical offset):
  // length along X, offset shift along Y
  function horizontalSCurvePanel(x, y, panelWidth, panelHeight, shift, label, realWidth, realHeight, fill) {
    const c1 = panelWidth * 0.4;
    const c2 = panelWidth * 0.6;
    const s = sCleat * scale;
    const f = pittsburghFlange * scale;

    const p1 = { x: x, y: y };
    const p2 = { x: x + panelWidth, y: y - shift };
    const p3 = { x: x + panelWidth, y: y + panelHeight - shift };
    const p4 = { x: x, y: y + panelHeight };

    const hasShift = Math.abs(shift) > 0.001;
    const rp = hasShift && scale > 0 ? (shift ** 2 + panelWidth ** 2) / (4 * shift) : null;

    const extensionPoint1 = rp !== null && Number.isFinite(rp)
      ? { x: x + panelWidth, y: y + panelHeight / 2 - shift + rp }
      : null;
    const extensionPoint2 = rp !== null && Number.isFinite(rp)
      ? { x: x, y: y + panelHeight / 2 - rp }
      : null;

    // Cut contour with 45° corner miter notches and flanges
    const cutPath = `
      M ${x - s} ${y + s}
      L ${x - s} ${y + panelHeight - s}
      L ${x} ${y + panelHeight}
      L ${x + f} ${y + panelHeight + f}
      C ${x + c1} ${y + panelHeight + f + 0.1 * shift},
        ${x + c2} ${y + panelHeight + f - 1.1 * shift},
        ${x + panelWidth - f} ${y + panelHeight - shift + f}
      L ${x + panelWidth} ${y + panelHeight - shift}
      L ${x + panelWidth + s} ${y + panelHeight - shift - s}
      L ${x + panelWidth + s} ${y - shift + s}
      L ${x + panelWidth} ${y - shift}
      L ${x + panelWidth - f} ${y - shift - f}
      C ${x + c2} ${y - f - 1.1 * shift},
        ${x + c1} ${y - f + 0.1 * shift},
        ${x + f} ${y - f}
      L ${x} ${y}
      Z
    `;

    return (
      <g key={label}>
        {/* Cut Contour */}
        <path d={cutPath} fill={fill} stroke="#111827" strokeWidth="2" strokeLinejoin="round" />

        {/* Bend Line: Left S-Cleat (slate) */}
        <line
          x1={p1.x}
          y1={p1.y}
          x2={p4.x}
          y2={p4.y}
          stroke="#94a3b8"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />

        {/* Bend Line: Right S-Cleat (slate) */}
        <line
          x1={p2.x}
          y1={p2.y}
          x2={p3.x}
          y2={p3.y}
          stroke="#94a3b8"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />

        {/* Bend Line: Top Pittsburgh Flange curve (green) */}
        <path
          d={`M ${p1.x} ${p1.y} C ${x + c1} ${y + 0.1 * shift}, ${x + c2} ${y - 1.1 * shift}, ${p2.x} ${p2.y}`}
          fill="none"
          stroke="#059669"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />

        {/* Bend Line: Bottom Pittsburgh Flange curve (green) */}
        <path
          d={`M ${p4.x} ${p4.y} C ${x + c1} ${y + panelHeight + 0.1 * shift}, ${x + c2} ${y + panelHeight - 1.1 * shift}, ${p3.x} ${p3.y}`}
          fill="none"
          stroke="#059669"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />

        {extensionPoint1 && Number.isFinite(extensionPoint1.x) && Number.isFinite(extensionPoint1.y) && (
          <circle cx={extensionPoint1.x} cy={extensionPoint1.y} r={3} fill="blue" />
        )}

        {extensionPoint2 && Number.isFinite(extensionPoint2.x) && Number.isFinite(extensionPoint2.y) && (
          <circle cx={extensionPoint2.x} cy={extensionPoint2.y} r={3} fill="blue" />
        )}

        {extensionPoint1 && extensionPoint2 && Number.isFinite(extensionPoint1.x) && Number.isFinite(extensionPoint1.y) && Number.isFinite(extensionPoint2.x) && Number.isFinite(extensionPoint2.y) && (
          <line
            x1={extensionPoint1.x}
            y1={extensionPoint1.y}
            x2={extensionPoint2.x}
            y2={extensionPoint2.y}
            stroke="red"
            strokeWidth="2"
          />
        )}

        {hasShift && rp !== null && Number.isFinite(rp) && scale > 0 && (
          <text
            x={x + 250}
            y={y + 50}
            textAnchor="middle"
            fontSize="12"
            fontWeight="400"
            fill="#111827"
          >
            <tspan x={x + 250} dy="0">Radius point {toInchesFraction(Math.abs(rp) / scale)}</tspan>
            <tspan x={x + 250} dy="1.2em">from the center line</tspan>
          </text>
        )}

        <text
          x={x + panelWidth / 2}
          y={y - (Number.isFinite(signedShift) ? signedShift / 3 : 0) - 35}
          textAnchor="middle"
          fontSize="13"
          fontWeight="600"
          fill="#111827"
        >
          {label}
        </text>

        <text
          x={x + panelWidth / 2}
          y={y - (Number.isFinite(signedShift) ? signedShift / 3 : 0) - 50}
          textAnchor="middle"
          fontSize="11"
          fontWeight="500"
          fill="#B91C1C"
        >
          Cut: {toInchesFraction(l + 2 * sCleat)} ({toInchesFraction(l)})
        </text>

        <text
          x={x - 30}
          y={y + panelHeight / 2}
          fontSize="11"
          fontWeight="500"
          fill="#1F2937"
        >
          Cut: {toInchesFraction(realHeight + 2 * pittsburghFlange)} ({toInchesFraction(realHeight)})
        </text>
      </g>
    );
  }

  const signedShift =
    direction === "left" || direction === "up" ? -drawO : drawO;

  const topX = startX;
  const topY = startY;

  const bottomX = startX;
  const bottomY = startY + (isHorizontalOffset ? drawL : drawTrueL) + gapY;

  const leftX = startX + (isHorizontalOffset ? drawW : drawTrueL) + gapX + Math.abs(signedShift);
  const leftY = startY;

  const rightX = leftX;
  const rightY = bottomY;

  return (
    <div className={className}>
      <svg
        viewBox="0 0 1150 560"
        className="w-full h-auto border rounded-xl bg-white shadow-xs"
      >
        <text x="30" y="28" fontSize="18" fontWeight="600" fill="#111827">
          Offset Flat Pattern
        </text>

        <text x="30" y="52" fontSize="12" fill="#4B5563">
          Direction = {direction}, W = {toInchesFraction(w)}, H = {toInchesFraction(h)}, L = {toInchesFraction(l)}, Offset = {toInchesFraction(o)}
        </text>

        <text x="30" y="72" fontSize="12" fill="#4B5563">
          True Curve Length = {toInchesFraction(trueLength)}
        </text>

        <text x="30" y="96" fontSize="12" fontWeight="600" fill="#1F2937">
          Allowances:
        </text>
        <text x="30" y="114" fontSize="11" fill="#4B5563">
          • S-Curve parts: 1″ S-Cleat (Face ends), 1/4″ Pittsburgh flange (Curved sides)
        </text>
        <text x="30" y="132" fontSize="11" fill="#4B5563">
          • Flat parts: 1″ S-Cleat (Face ends), 1″ Pittsburgh pockets (Lateral sides)
        </text>

        {isHorizontalOffset ? (
          <>
            {verticalSCurvePanel(
              topX,
              topY,
              drawW,
              drawL,
              signedShift,
              "Top Panel (S-Curve)",
              w,
              l,
              "#F9FAFB"
            )}

            {verticalSCurvePanel(
              bottomX,
              bottomY,
              drawW,
              drawL,
              signedShift,
              "Bottom Panel (S-Curve)",
              w,
              l,
              "#F3F4F6"
            )}

            {notchedFlatPanel(
              leftX,
              leftY,
              drawH,
              drawTrueL,
              "Left Panel (Flat)",
              h,
              trueLength,
              "#F9FAFB"
            )}

            {notchedFlatPanel(
              rightX,
              rightY,
              drawH,
              drawTrueL,
              "Right Panel (Flat)",
              h,
              trueLength,
              "#F3F4F6"
            )}
          </>
        ) : (
          <>
            {notchedFlatPanel(
              topX,
              topY,
              drawW,
              drawTrueL,
              "Top Panel (Flat)",
              w,
              trueLength,
              "#F9FAFB"
            )}

            {notchedFlatPanel(
              bottomX,
              bottomY,
              drawW,
              drawTrueL,
              "Bottom Panel (Flat)",
              w,
              trueLength,
              "#F3F4F6"
            )}

            {horizontalSCurvePanel(
              leftX,
              leftY + signedShift / 3,
              drawL,
              drawH,
              signedShift,
              "Left Panel (S-Curve)",
              trueLength,
              h,
              "#F9FAFB"
            )}

            {horizontalSCurvePanel(
              rightX,
              rightY,
              drawL,
              drawH,
              signedShift,
              "Right Panel (S-Curve)",
              trueLength,
              h,
              "#F3F4F6"
            )}
          </>
        )}

        <text x="30" y="440" fontSize="13" fontWeight="600" fill="#111827">
          Cut Dimensions:
        </text>
        <text x="30" y="465" fontSize="12" fill="#374151">
          {isHorizontalOffset
            ? `Top / Bottom (S-Curve) = ${toInchesFraction(w + 2 * pittsburghFlange)} × ${toInchesFraction(l + 2 * sCleat)}`
            : `Top / Bottom (Flat) = ${toInchesFraction(w + 2 * pittsburghPocket)} × ${toInchesFraction(trueLength + 2 * sCleat)}`}
        </text>
        <text x="30" y="488" fontSize="12" fill="#374151">
          {isHorizontalOffset
            ? `Left / Right (Flat) = ${toInchesFraction(h + 2 * pittsburghPocket)} × ${toInchesFraction(trueLength + 2 * sCleat)}`
            : `Left / Right (S-Curve) = ${toInchesFraction(h + 2 * pittsburghFlange)} × ${toInchesFraction(l + 2 * sCleat)}`}
        </text>

        <text x="30" y="525" fontSize="11" fill="#64748b">
          Legend: Blue dashed = 1″ Pittsburgh pocket seam; Green dashed = 1/4″ Pittsburgh flange; Slate dashed = 1″ S-Cleat fold.
        </text>
      </svg>
    </div>
  );
}

export function EndCupFlatPattern({
  width = "",
  height = "",
  flange = 1,
  className = "w-full max-w-sm",
}) {
  const w = Number(width) || 14;
  const h = Number(height) || 12;
  const f = flange !== undefined && flange !== "" ? Number(flange) : 1;

  // Visual scaling to fit nicely in 400x300 canvas
  const padding = 45;
  const availW = 400 - 2 * padding;
  const availH = 300 - 2 * padding;

  const effF = Math.min(f, (w - 0.1) / 2, (h - 0.1) / 2);
  const totalW = w + 2 * effF;
  const totalH = h + 2 * effF;

  const scale = Math.min(availW / totalW, availH / totalH);
  const drawW = w * scale;
  const drawH = h * scale;
  const drawF = effF * scale;
  const drawTotalW = totalW * scale;
  const drawTotalH = totalH * scale;

  const originX = (400 - drawTotalW) / 2;
  const originY = (300 - drawTotalH) / 2;

  // In SVG coordinates (Y down):
  // Inner rectangle corners:
  const ix = originX + drawF;
  const iy = originY + drawF;
  const iw = drawW;
  const ih = drawH;

  // Cut contour points:
  const x1 = originX;
  const x2 = originX + drawF;
  const x3 = originX + 2 * drawF;
  const x4 = originX + drawTotalW - 2 * drawF;
  const x5 = originX + drawTotalW - drawF;
  const x6 = originX + drawTotalW;

  const y1 = originY;
  const y2 = originY + drawF;
  const y3 = originY + 2 * drawF;
  const y4 = originY + drawTotalH - 2 * drawF;
  const y5 = originY + drawTotalH - drawF;
  const y6 = originY + drawTotalH;

  let cutPath = "";
  if (effF > 0.001) {
    cutPath = [
      `M ${x3} ${y1}`,
      `L ${x4} ${y1}`,
      `L ${x5} ${y2}`,
      `L ${x6} ${y3}`,
      `L ${x6} ${y4}`,
      `L ${x5} ${y5}`,
      `L ${x4} ${y6}`,
      `L ${x3} ${y6}`,
      `L ${x2} ${y5}`,
      `L ${x1} ${y4}`,
      `L ${x1} ${y3}`,
      `L ${x2} ${y2}`,
      `Z`,
    ].join(" ");
  } else {
    cutPath = `M ${originX} ${originY} L ${originX + drawW} ${originY} L ${originX + drawW} ${originY + drawH} L ${originX} ${originY + drawH} Z`;
  }

  const cx = originX + drawTotalW / 2;
  const cy = originY + drawTotalH / 2;

  return (
    <div className={className}>
      <svg
        viewBox="0 0 400 300"
        className="w-full h-auto border rounded-xl bg-white shadow-xs"
      >
        <text x="20" y="24" fontSize="13" fontWeight="600" fill="#374151">
          End Cap Flat Pattern
        </text>

        {/* Centerlines (Dash-dot) */}
        <line
          x1="20"
          y1={cy}
          x2="380"
          y2={cy}
          stroke="#cbd5e1"
          strokeWidth="1"
          strokeDasharray="16 4 3 4"
        />
        <line
          x1={cx}
          y1="25"
          x2={cx}
          y2="285"
          stroke="#cbd5e1"
          strokeWidth="1"
          strokeDasharray="16 4 3 4"
        />

        {/* Outer Cut Contour */}
        <path
          d={cutPath}
          fill="#f8fafc"
          stroke="#0f172a"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />

        {/* Bend Lines (Fold marks) */}
        {effF > 0.001 && (
          <g stroke="#dc2626" strokeWidth="1.2" strokeDasharray="5 3">
            <line x1={ix} y1={iy} x2={ix + iw} y2={iy} />
            <line x1={ix + iw} y1={iy} x2={ix + iw} y2={iy + ih} />
            <line x1={ix + iw} y1={iy + ih} x2={ix} y2={iy + ih} />
            <line x1={ix} y1={iy + ih} x2={ix} y2={iy} />
          </g>
        )}

        {/* Dimension Labels */}
        <text
          x={cx}
          y={cy}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="13"
          fontWeight="600"
          fill="#1e293b"
        >
          {w}&quot; × {h}&quot;
          {f > 0 ? ` (Flange: ${f}″)` : ""}
        </text>

        {/* Width label on top */}
        <text
          x={cx}
          y={originY - 8}
          textAnchor="middle"
          fontSize="11"
          fontWeight="500"
          fill="#475569"
        >
          W = {w}&quot; (Total: {Math.round(totalW * 100) / 100}&quot;)
        </text>

        {/* Height label on right */}
        <text
          x={originX + drawTotalW + 8}
          y={cy}
          dominantBaseline="central"
          fontSize="11"
          fontWeight="500"
          fill="#475569"
        >
          H = {h}&quot;
        </text>
      </svg>
    </div>
  );
}