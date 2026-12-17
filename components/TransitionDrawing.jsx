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
  className = "w-full max-w-sm",
}) {
  const just = TRANSITION_TITLES[justification] ? justification : "center";
  const title = TRANSITION_TITLES[just];

  // Fallback dimensions keep the preview readable while the user is still typing.
  const w1 = toPositiveDimension(width1, 20);
  const h1 = toPositiveDimension(height1, 14);
  const w2 = toPositiveDimension(width2, 12);
  const h2 = toPositiveDimension(height2, 8);
  const l = toPositiveDimension(length, 16);

  // Justification controls the alignment of the smaller OUT end inside the larger IN end.
  const hAlign = just.includes("left") ? 0 : just.includes("right") ? 1 : 0.5;
  const vAlign = just.includes("top") ? 1 : just.includes("bottom") ? 0 : 0.5;
  const x2 = (w1 - w2) * hAlign;
  const y2 = (h1 - h2) * vAlign;

  const maxW = Math.max(w1, w2);
  const maxH = Math.max(h1, h2);

  // Perspective like the reference frustum drawing:
  // - large IN end is the bottom/front rectangle at z = 0 (width along right-up axis,
  //   depth along back-left/up axis);
  // - small OUT end is the top/back rectangle at z = l (height axis goes up);
  // - visible faces: left side (dark), front side (light), top OUT opening (interior).
  const rawProject = (x, y, z) => ({
    x: 0.92 * x - 0.52 * y,
    y: -0.18 * x - 0.48 * y - 1.0 * z,
  });

  // Fixed framing: use the full prism footprint, independent of justification.
  const bboxPoints = [
    rawProject(0, 0, 0),
    rawProject(maxW, 0, 0),
    rawProject(0, maxH, 0),
    rawProject(maxW, maxH, 0),
    rawProject(0, 0, l),
    rawProject(maxW, 0, l),
    rawProject(0, maxH, l),
    rawProject(maxW, maxH, l),
  ];
  const minX = Math.min(...bboxPoints.map((pt) => pt.x));
  const maxX = Math.max(...bboxPoints.map((pt) => pt.x));
  const minY = Math.min(...bboxPoints.map((pt) => pt.y));
  const maxY = Math.max(...bboxPoints.map((pt) => pt.y));

  const area = { left: 34, right: 406, top: 44, bottom: 254 };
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

  // Large IN end (top plane, z = l)
  const largeFrontLeft = pointAt(0, 0, l);
  const largeFrontRight = pointAt(w1, 0, l);
  const largeBackLeft = pointAt(0, h1, l);
  const largeBackRight = pointAt(w1, h1, l);

  // Small OUT end (bottom plane, z = 0)
  const smallFrontLeft = pointAt(x2, y2, 0);
  const smallFrontRight = pointAt(x2 + w2, y2, 0);
  const smallBackRight = pointAt(x2 + w2, y2 + h2, 0);
  const smallBackLeft = pointAt(x2, y2 + h2, 0);

  const leftFacePath = pathFrom([
    largeFrontLeft,
    largeBackLeft,
    smallBackLeft,
    smallFrontLeft,
  ]);
  const frontFacePath = pathFrom([
    largeFrontLeft,
    largeFrontRight,
    smallFrontRight,
    smallFrontLeft,
  ]);
  const topOpeningPath = pathFrom([
    largeFrontLeft,
    largeFrontRight,
    largeBackRight,
    largeBackLeft,
  ]);
  const smallOpeningPath = pathFrom([
    smallFrontLeft,
    smallFrontRight,
    smallBackRight,
    smallBackLeft,
  ]);

  // Interior faces visible through the top IN opening.
  const innerBackPath = pathFrom([
    largeBackLeft,
    largeBackRight,
    smallBackRight,
    smallBackLeft,
  ]);
  const innerRightPath = pathFrom([
    largeFrontRight,
    largeBackRight,
    smallBackRight,
    smallFrontRight,
  ]);

  const gradientId = `tr-${just}`;

  return (
    <div className={className}>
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

          <linearGradient id={`${gradientId}-inner-back`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#5a6067" />
            <stop offset="100%" stopColor="#353b42" />
          </linearGradient>

          <linearGradient id={`${gradientId}-inner-right`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#464d55" />
            <stop offset="100%" stopColor="#262b31" />
          </linearGradient>

          <clipPath id={`${gradientId}-opening-clip`}>
            <path d={topOpeningPath} />
          </clipPath>
        </defs>

        <text x="16" y="24" fontSize="13" fontWeight="700" fill="#374151">
          {title}
        </text>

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

        {/* Top IN opening (dark interior visible from above) */}
        <path d={topOpeningPath} fill={`url(#${gradientId}-inner)`} stroke="none" />

        <g clipPath={`url(#${gradientId}-opening-clip)`}>
          <path d={smallOpeningPath} fill="#111827" />
          <path
            d={innerBackPath}
            fill={`url(#${gradientId}-inner-back)`}
            stroke="#20252a"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <path
            d={innerRightPath}
            fill={`url(#${gradientId}-inner-right)`}
            stroke="#20252a"
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </g>

        <path
          d={topOpeningPath}
          fill="none"
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Labels */}
        <text
          x="18"
          y="286"
          fontSize="12"
          fontWeight="700"
          fill="#b91c1c"
        >
          IN {width1 || "-"} × {height1 || "-"}
        </text>

        <text
          x="220"
          y="286"
          textAnchor="middle"
          fontSize="12"
          fontWeight="600"
          fill="#374151"
        >
          L = {length || "-"}
        </text>

        <text
          x="422"
          y="286"
          textAnchor="end"
          fontSize="12"
          fontWeight="700"
          fill="#b91c1c"
        >
          OUT {width2 || "-"} × {height2 || "-"}
        </text>
      </svg>
    </div>
  );
}
