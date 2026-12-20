import {
  SCHEMATIC_AREA_H,
  SCHEMATIC_AREA_W,
  SchematicPairSvg,
  TrapezoidSchematicView,
  buildTrapezoidSchematicView,
  getTrapezoidHorizontalSpan,
} from "./SchematicProjection";

const TRANSITION_TITLES = {
  center: "Transition - Center",
  left: "Transition - Left",
  "top-left": "Transition - Top Left",
  top: "Transition - Top",
  "top-right": "Transition - Top Right",
  right: "Transition - Right",
  "bottom-right": "Transition - Bottom Right",
  bottom: "Transition - Bottom",
  "bottom-left": "Transition - Bottom Left",
};

function toPositiveDimension(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

export function TransitionDrawing({
  justification = "center",
  width1 = "",
  height1 = "",
  width2 = "",
  height2 = "",
  length = "",
  outShiftX = 0,
  outShiftY = 0,
  className = "w-full max-w-sm",
}) {
  const just = TRANSITION_TITLES[justification] ? justification : "center";

  // Fallback dimensions keep the preview readable while the user is still typing.
  const w1 = toPositiveDimension(width1, 20);
  const h1 = toPositiveDimension(height1, 14);
  const w2 = toPositiveDimension(width2, 12);
  const h2 = toPositiveDimension(height2, 8);
  const l = toPositiveDimension(length, 16);
  const shiftXNum = Number(outShiftX) || 0;
  const shiftYNum = Number(outShiftY) || 0;

  // Justification controls the alignment of the smaller OUT end inside the larger IN end.
  const hAlign = just.includes("left") ? 0 : just.includes("right") ? 1 : 0.5;
  const vAlign = just.includes("top") ? 1 : just.includes("bottom") ? 0 : 0.5;
  const x2 = (w1 - w2) * hAlign + shiftXNum;
  const y2 = (h1 - h2) * vAlign + shiftYNum;

  const maxW = Math.max(w1, w2);
  const maxH = Math.max(h1, h2);

  // Perspective like the reference frustum drawing:
  // - large IN end is the bottom/front rectangle at z = 0 (width along right-up axis,
  //   depth along back-left/up axis);
  // - small OUT end is the top/back rectangle at z = l (height axis goes up);
  // - visible faces: left side (dark), front side (light), top OUT opening (interior).
  // Height (y) is the depth axis in this standing isometric view:
  // increasing y moves toward the viewer (down-right), decreasing y moves
  // away from the viewer (up-left). This makes Top justification bring the
  // OUT end closer and Bottom justification push it farther away.
  const rawProject = (x, y, z) => ({
    x: 0.92 * x + 0.52 * y,
    y: -0.18 * x + 0.48 * y - 1.0 * z,
  });

  // Fixed framing: use the full prism footprint, independent of justification.
  // Pad symmetrically by any additional OUT shift so a shifted OUT end never
  // gets clipped, while changing justification alone still keeps IN fixed.
  const padX = Math.abs(shiftXNum);
  const padY = Math.abs(shiftYNum);
  const modelMinX = -padX;
  const modelMaxX = maxW + padX;
  const modelMinY = -padY;
  const modelMaxY = maxH + padY;
  const bboxPoints = [];
  [modelMinX, modelMaxX].forEach((x) =>
    [modelMinY, modelMaxY].forEach((y) =>
      [0, l].forEach((z) => bboxPoints.push(rawProject(x, y, z)))
    )
  );
  const minX = Math.min(...bboxPoints.map((pt) => pt.x));
  const maxX = Math.max(...bboxPoints.map((pt) => pt.x));
  const minY = Math.min(...bboxPoints.map((pt) => pt.y));
  const maxY = Math.max(...bboxPoints.map((pt) => pt.y));

  const area = { left: 82, right: 424, top: 48, bottom: 252 };
  const areaW = area.right - area.left;
  const areaH = area.bottom - area.top;
  const scale = Math.min(
    areaW / Math.max(maxX - minX, 0.001),
    areaH / Math.max(maxY - minY, 0.001)
  );
  const offsetX = area.left + (areaW - (maxX - minX) * scale) / 2 - minX * scale;
  const offsetY = area.top + (areaH - (maxY - minY) * scale) / 2 - minY * scale;

  const project = (x, y, z) => {
    const pt = rawProject(x, y, z);
    return {
      x: offsetX + pt.x * scale,
      y: offsetY + pt.y * scale,
    };
  };

  const pathFrom = (points) =>
    points
      .map(
        (pt, index) =>
          `${index === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`
      )
      .join(" ") + " Z";

  const pointAt = (x, y, z) => project(x, y, z);

  // Large IN end (bottom plane, z = 0) — stays fixed when justification changes.
  const largeFrontLeft = pointAt(0, 0, 0);
  const largeFrontRight = pointAt(w1, 0, 0);
  const largeBackLeft = pointAt(0, h1, 0);
  const largeBackRight = pointAt(w1, h1, 0);

  // Small OUT end (top plane, z = l) — shifts with justification.
  const smallFrontLeft = pointAt(x2, y2, l);
  const smallFrontRight = pointAt(x2 + w2, y2, l);
  const smallBackRight = pointAt(x2 + w2, y2 + h2, l);
  const smallBackLeft = pointAt(x2, y2 + h2, l);

  const leftFacePath = pathFrom([
    largeFrontLeft,
    largeBackLeft,
    smallBackLeft,
    smallFrontLeft,
  ]);
  // Front wall is now the y = h side (the side facing the viewer).
  const frontFacePath = pathFrom([
    largeBackLeft,
    largeBackRight,
    smallBackRight,
    smallBackLeft,
  ]);
  const outOpeningPath = pathFrom([
    smallFrontLeft,
    smallFrontRight,
    smallBackRight,
    smallBackLeft,
  ]);

  const gradientId = `tr-${just}`;

  // Schematic flat orthographic projections:
  // - TOP: width projection (W1 -> W2), length vertical.
  // - RIGHT: height projection (H1 -> H2), length vertical.
  // Both views share one scale so the part length (vertical size / L)
  // is exactly the same height in the top and right projections.
  const sharedScale = Math.min(
    SCHEMATIC_AREA_W / getTrapezoidHorizontalSpan(w1, w2, x2),
    SCHEMATIC_AREA_W / getTrapezoidHorizontalSpan(h1, h2, y2),
    SCHEMATIC_AREA_H / Math.max(l, 0.001)
  );
  const widthView = buildTrapezoidSchematicView({
    big: w1,
    small: w2,
    offset: x2,
    length: l,
    cellX: 6,
    title: "TOP VIEW",
    bigLabel: `${width1 || "-"}`, 
    smallLabel: `${width2 || "-"}`, 
    lengthLabel: `${length || "-"}`, 
    scale: sharedScale,
  });
  const heightView = buildTrapezoidSchematicView({
    big: h1,
    small: h2,
    offset: y2,
    length: l,
    cellX: 164,
    title: "RIGHT VIEW",
    bigLabel: `${height1 || "-"}`, 
    smallLabel: `${height2 || "-"}`, 
    lengthLabel: `${length || "-"}`, 
    scale: sharedScale,
  });
  const markerId = `${gradientId}-arrow`;

  return (
    <div className={className}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="w-full min-w-0 sm:flex-[1.15]">
      <svg viewBox="0 0 440 300" className="w-full h-auto">
        <defs>
          <linearGradient id={`${gradientId}-front`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#e0e2e2" />
            <stop offset="50%" stopColor="#cfd2d2" />
            <stop offset="100%" stopColor="#b4b8b8" />
          </linearGradient>

          <linearGradient id={`${gradientId}-left`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#85898c" />
            <stop offset="100%" stopColor="#565a5e" />
          </linearGradient>

          <linearGradient id={`${gradientId}-inner`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#3c4249" />
            <stop offset="100%" stopColor="#1f2429" />
          </linearGradient>

        </defs>

        {/* Left side wall (darker) */}
        <path
          d={leftFacePath}
          fill={`url(#${gradientId}-left)`}
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Front wall (lighter) */}
        <path
          d={frontFacePath}
          fill={`url(#${gradientId}-front)`}
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Top OUT opening (dark interior visible from above) */}
        <path
          d={outOpeningPath}
          fill={`url(#${gradientId}-inner)`}
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Labels: OUT above, IN below, L to the left */}
        <text
          x="253"
          y="26"
          textAnchor="middle"
          fontSize="12"
          fontWeight="700"
          fill="#b91c1c"
        >
          OUT {width2 || "-"} × {height2 || "-"}
        </text>

        <text
          x="253"
          y="284"
          textAnchor="middle"
          fontSize="12"
          fontWeight="700"
          fill="#b91c1c"
        >
          IN {width1 || "-"} × {height1 || "-"}
        </text>

        <text
          x="40"
          y="155"
          textAnchor="middle"
          fontSize="12"
          fontWeight="600"
          fill="#374151"
        >
          L = {length || "-"}
        </text>
      </svg>
      </div>

      <div className="w-full min-w-0 sm:flex-1">
        <SchematicPairSvg markerId={markerId}>
          <TrapezoidSchematicView view={widthView} markerId={markerId} />
          <TrapezoidSchematicView view={heightView} markerId={markerId} />
        </SchematicPairSvg>
      </div>
      </div>
    </div>
  );
}
