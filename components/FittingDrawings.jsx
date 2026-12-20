import {
  getElbowThroatCorner,
  getStraightFlangeLabel,
  normalizeStraightFlange,
} from "../lib/hvac-geometry";

import {
  HorizontalDimension,
  SCHEMATIC_AREA_H,
  SCHEMATIC_AREA_W,
  SCHEMATIC_AREA_Y,
  SCHEMATIC_VIEW_LEFT_X,
  SCHEMATIC_VIEW_RIGHT_X,
  SchematicLabel,
  SchematicPairSvg,
  SchematicTitle,
  TrapezoidSchematicView,
  VerticalDimension,
  buildTrapezoidSchematicView,
  getTrapezoidHorizontalSpan,
  pointsToPath,
} from "./SchematicProjection";

export function StraightDrawing({
  width = "",
  height = "",
  length = "",
  title = "Straight Duct",
  className = "w-full max-w-sm",
}) {
  const parseDim = (value, fallback) => {
    const num = Number(value);
    return Number.isFinite(num) && num > 0 ? num : fallback;
  };
  const w = parseDim(width, 14);
  const h = parseDim(height, 10);
  const l = parseDim(length, 48);

  // Horizontal duct projection:
  // z (length) goes right and slopes downward, y is vertical, x (width/depth) goes up-right.
  // Visible faces: front side (x=0), top (y=h), right end opening (z=l).
  const rawProject = (x, y, z) => ({
    x: 0.92 * z + 0.55 * x,
    y: -y + 0.12 * z - 0.38 * x,
  });

  const bboxPoints = [
    rawProject(0, 0, 0),
    rawProject(w, 0, 0),
    rawProject(0, h, 0),
    rawProject(w, h, 0),
    rawProject(0, 0, l),
    rawProject(w, 0, l),
    rawProject(0, h, l),
    rawProject(w, h, l),
  ];
  const minX = Math.min(...bboxPoints.map((pt) => pt.x));
  const maxX = Math.max(...bboxPoints.map((pt) => pt.x));
  const minY = Math.min(...bboxPoints.map((pt) => pt.y));
  const maxY = Math.max(...bboxPoints.map((pt) => pt.y));

  const area = { left: 32, right: 408, top: 46, bottom: 250 };
  const areaW = area.right - area.left;
  const areaH = area.bottom - area.top;
  const scale = Math.min(
    areaW / Math.max(maxX - minX, 0.001),
    areaH / Math.max(maxY - minY, 0.001)
  );
  const offsetX = area.left + (areaW - (maxX - minX) * scale) / 2 - minX * scale;
  const offsetY = area.top + (areaH - (maxY - minY) * scale) / 2 - minY * scale;

  const pointAt = (x, y, z) => {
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

  // Visible prism corners
  const frontBottomLeft = pointAt(0, 0, 0);
  const frontTopLeft = pointAt(0, h, 0);
  const frontBottomRight = pointAt(0, 0, l);
  const frontTopRight = pointAt(0, h, l);
  const backBottomRight = pointAt(w, 0, l);
  const backTopRight = pointAt(w, h, l);
  const backTopLeft = pointAt(w, h, 0);
  const backBottomLeft = pointAt(w, 0, 0);

  const frontFacePath = pathFrom([
    frontBottomLeft,
    frontBottomRight,
    frontTopRight,
    frontTopLeft,
  ]);
  const topFacePath = pathFrom([
    frontTopLeft,
    frontTopRight,
    backTopRight,
    backTopLeft,
  ]);
  const endOpeningPath = pathFrom([
    frontBottomRight,
    backBottomRight,
    backTopRight,
    frontTopRight,
  ]);

  // Interior faces visible through the right end opening
  const innerBottomPath = pathFrom([
    frontBottomRight,
    backBottomRight,
    backBottomLeft,
    frontBottomLeft,
  ]);
  const innerBackPath = pathFrom([
    backBottomRight,
    backTopRight,
    backTopLeft,
    backBottomLeft,
  ]);
  const farOpeningPath = pathFrom([
    frontBottomLeft,
    backBottomLeft,
    backTopLeft,
    frontTopLeft,
  ]);

  const schematicScale = Math.min(
    SCHEMATIC_AREA_W / getTrapezoidHorizontalSpan(w, w, 0),
    SCHEMATIC_AREA_W / getTrapezoidHorizontalSpan(h, h, 0),
    SCHEMATIC_AREA_H / Math.max(l, 0.001)
  );
  const topView = buildTrapezoidSchematicView({
    big: w,
    small: w,
    offset: 0,
    length: l,
    cellX: SCHEMATIC_VIEW_LEFT_X,
    title: "TOP VIEW",
    bigLabel: `${width || "-"}`,
    smallLabel: `${width || "-"}`,
    lengthLabel: `${length || "-"}`,
    scale: schematicScale,
  });
  const rightView = buildTrapezoidSchematicView({
    big: h,
    small: h,
    offset: 0,
    length: l,
    cellX: SCHEMATIC_VIEW_RIGHT_X,
    title: "RIGHT VIEW",
    bigLabel: `${height || "-"}`,
    smallLabel: `${height || "-"}`,
    lengthLabel: `${length || "-"}`,
    scale: schematicScale,
  });
  const schematicMarkerId = "straight-ortho-arrow";

  return (
    <div className={className}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="w-full min-w-0 sm:flex-[1.15]">
      <svg viewBox="0 0 440 300" className="w-full h-auto">
        <defs>
          <linearGradient id="straight-front" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#e0e2e2" />
            <stop offset="50%" stopColor="#cfd2d2" />
            <stop offset="100%" stopColor="#b4b8b8" />
          </linearGradient>

          <linearGradient id="straight-top" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#85898c" />
            <stop offset="100%" stopColor="#565a5e" />
          </linearGradient>

          <linearGradient id="straight-inner" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#3c4249" />
            <stop offset="100%" stopColor="#1f2429" />
          </linearGradient>

          <linearGradient id="straight-inner-bottom" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#5a6067" />
            <stop offset="100%" stopColor="#353b42" />
          </linearGradient>

          <linearGradient id="straight-inner-back" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#464d55" />
            <stop offset="100%" stopColor="#262b31" />
          </linearGradient>

          <clipPath id="straight-opening-clip">
            <path d={endOpeningPath} />
          </clipPath>
        </defs>

        <text x="16" y="24" fontSize="13" fontWeight="700" fill="#374151">
          {title}
        </text>

        {/* Top face */}
        <path
          d={topFacePath}
          fill="url(#straight-top)"
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Front side face */}
        <path
          d={frontFacePath}
          fill="url(#straight-front)"
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* End opening with interior */}
        <path d={endOpeningPath} fill="url(#straight-inner)" stroke="none" />

        <g clipPath="url(#straight-opening-clip)">
          <path d={farOpeningPath} fill="#111827" />
          <path
            d={innerBottomPath}
            fill="url(#straight-inner-bottom)"
            stroke="#20252a"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <path
            d={innerBackPath}
            fill="url(#straight-inner-back)"
            stroke="#20252a"
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </g>

        <path
          d={endOpeningPath}
          fill="none"
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Labels */}
        <text x="18" y="286" fontSize="12" fontWeight="700" fill="#b91c1c">
          W = {width || "-"}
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
          H = {height || "-"}
        </text>
      </svg>
      </div>

      <div className="w-full min-w-0 sm:flex-1">
        <SchematicPairSvg markerId={schematicMarkerId}>
          <TrapezoidSchematicView view={topView} markerId={schematicMarkerId} />
          <TrapezoidSchematicView view={rightView} markerId={schematicMarkerId} />
        </SchematicPairSvg>
      </div>
      </div>
    </div>
  );
}

function OffsetBendSchematicView({
  cellX,
  title,
  band,
  bandLabel,
  length,
  lengthLabel,
  offset,
  offsetLabel,
  directionSign,
  scale,
  markerId,
}) {
  const lSafe = Math.max(length, 0.001);
  const b = Math.max(band, 0.001);
  const o = Math.max(offset, 0);
  const theta = o > 1e-6 ? 2 * Math.atan(o / lSafe) : 0;
  const radius =
    theta > 1e-6 ? lSafe / (2 * Math.sin(theta)) : Number.POSITIVE_INFINITY;
  const sampleCount = 48;
  const half = b / 2;
  const edgeA = [];
  const edgeB = [];
  const centers = [];

  for (let i = 0; i <= sampleCount; i++) {
    const p = i / sampleCount;
    let z;
    let lateral;
    let tangent;
    if (theta <= 1e-6) {
      z = lSafe * p;
      lateral = 0;
      tangent = 0;
    } else if (p <= 0.5) {
      const a = theta * (2 * p);
      z = radius * Math.sin(a);
      lateral = radius * (1 - Math.cos(a));
      tangent = a;
    } else {
      const phi = theta * (2 - 2 * p);
      z = lSafe / 2 + radius * (Math.sin(theta) - Math.sin(phi));
      lateral =
        o / 2 + radius * (Math.cos(phi) - Math.cos(theta));
      tangent = phi;
    }
    lateral *= directionSign;
    const nx = Math.cos(tangent);
    const nz = -directionSign * Math.sin(tangent);
    centers.push({ u: lateral, z });
    edgeA.push({ u: lateral + half * nx, z: z + half * nz });
    edgeB.push({ u: lateral - half * nx, z: z - half * nz });
  }

  const allU = [...edgeA, ...edgeB].map((pt) => pt.u);
  const minU = Math.min(...allU);
  const maxU = Math.max(...allU);
  const spanU = Math.max(maxU - minU, 0.001);

  const areaX = cellX + 30;
  const areaW = SCHEMATIC_AREA_W;
  const shapeH = lSafe * scale;
  const topY = SCHEMATIC_AREA_Y + (SCHEMATIC_AREA_H - shapeH) / 2;
  const bottomY = topY + shapeH;
  const originX = areaX + (areaW - spanU * scale) / 2 - minU * scale;

  const map = (pt) => ({
    x: originX + pt.u * scale,
    y: bottomY - pt.z * scale,
  });

  const edgeAPt = edgeA.map(map);
  const edgeBPt = edgeB.map(map);
  const outlinePath = pointsToPath(
    [...edgeAPt, ...edgeBPt.slice().reverse()],
    true
  );

  const sortedX = (a, bVal) => [a, bVal].sort((x, y) => x - y);
  const bottomXs = sortedX(edgeAPt[0].x, edgeBPt[0].x);
  const topXs = sortedX(edgeAPt[sampleCount].x, edgeBPt[sampleCount].x);
  const bottomBandXs = sortedX(edgeAPt[1].x, edgeBPt[1].x);
  const topBandXs = sortedX(
    edgeAPt[sampleCount - 1].x,
    edgeBPt[sampleCount - 1].x
  );
  const centerLinePath = pointsToPath(centers.map(map), false);
  const inset = Math.min(5, shapeH * 0.12);
  const arrowX = cellX + 14;
  const bottomLeftX = bottomXs[0];
  const topLeftX = topXs[0];
  const offsetDelta = topLeftX - bottomLeftX;

  return (
    <g>
      <SchematicTitle x={cellX + 4}>{title}</SchematicTitle>

      <line
        x1={bottomLeftX}
        y1={topY - 29}
        x2={bottomLeftX}
        y2={bottomY + 2}
        stroke="#9ca3af"
        strokeWidth="0.7"
        strokeDasharray="3 3"
      />
      <path
        d={centerLinePath}
        fill="none"
        stroke="#9ca3af"
        strokeWidth="0.7"
        strokeDasharray="3 3"
      />

      <path
        d={outlinePath}
        fill="none"
        stroke="#111827"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />

      <line
        x1={bottomBandXs[0]}
        y1={bottomY - inset}
        x2={bottomBandXs[1]}
        y2={bottomY - inset}
        stroke="#111827"
        strokeWidth="1"
      />
      <line
        x1={topBandXs[0]}
        y1={topY + inset}
        x2={topBandXs[1]}
        y2={topY + inset}
        stroke="#111827"
        strokeWidth="1"
      />

      <HorizontalDimension
        x1={bottomXs[0]}
        x2={bottomXs[1]}
        y={bottomY + 11}
        label={bandLabel}
        markerId={markerId}
        extensionFromY={bottomY + 1}
        extensionToY={bottomY + 15}
        labelAbove={false}
      />
      <HorizontalDimension
        x1={topXs[0]}
        x2={topXs[1]}
        y={topY - 11}
        label={bandLabel}
        markerId={markerId}
        extensionFromY={topY - 1}
        extensionToY={topY - 15}
        labelAbove
      />
      <VerticalDimension
        arrowX={arrowX}
        y1={topY}
        y2={bottomY}
        label={lengthLabel}
        markerId={markerId}
        targetX1={topXs[0]}
        targetX2={bottomXs[0]}
      />

      {Math.abs(offsetDelta) > 1.5 && (
        <>
          <HorizontalDimension
            x1={bottomLeftX}
            x2={topLeftX}
            y={topY - 33}
            label={offsetLabel}
            markerId={markerId}
            extensionFromY={topY - 37}
            extensionToY={topY - 29}
            labelAbove
          />
        </>
      )}
    </g>
  );
}

const TAKEOFF_TYPE_LABELS = {
  straight: "Straight Tap",
  shoe: "Shoe Tap",
  radius: "Radius Tap",
};

const TAKEOFF_TRUNK_LABELS = {
  notched: "Notched Tabs",
  flanged: "Flanged Tap",
};

export function TakeoffDrawing({
  width = "",
  height = "",
  length = "",
  takeoffType = "straight",
  trunkConnection = "notched",
  flange = "sd",
  className = "w-full max-w-sm",
}) {
  const parseDim = (value, fallback) => {
    const num = Number(value);
    return Number.isFinite(num) && num > 0 ? num : fallback;
  };
  const w = parseDim(width, 14);
  const h = parseDim(height, 10);
  const l = parseDim(length, 16);
  const type = ["shoe", "radius"].includes(takeoffType)
    ? takeoffType
    : "straight";
  const connection =
    trunkConnection === "flanged" ? "flanged" : "notched";
  const branchFlange = normalizeStraightFlange(flange);
  const flangeLabel = getStraightFlangeLabel(branchFlange);
  const hasBranchFlange =
    branchFlange === "sd" ||
    branchFlange === "flange_in" ||
    branchFlange === "flange_out";
  const typeLabel = TAKEOFF_TYPE_LABELS[type];
  const connectionLabel = TAKEOFF_TRUNK_LABELS[connection];

  // Takeoff geometry: branch rises vertically (z) from the trunk base at z=0
  // to the branch outlet at z=L. Straight Tap has equal base/outlet width.
  // Shoe/Radius extend the trunk base to one side by L (45° shoe / radius
  // transition) and taper the visible wall over the branch length.
  const shoeExt = type === "straight" ? 0 : l;
  const baseW = w + shoeExt;
  const xLeftAt = (z) => {
    if (type === "straight") return 0;
    const t = Math.min(1, Math.max(0, z / l));
    if (type === "shoe") return shoeExt * t;
    // Radius tap: wall becomes vertical near the outlet and curves out at base.
    return shoeExt * (1 - (1 - t) * (1 - t));
  };
  const rawProject = (x, y, z) => ({
    x: 0.92 * x + 0.52 * y,
    y: -0.18 * x + 0.48 * y - 1.0 * z,
  });

  const zSamples = Array.from({ length: 25 }, (_, i) => (l * i) / 24);
  const bboxModel = [];
  [-1, 1].forEach((fx) => {
    [-1, 1].forEach((fy) => {
      [0, l].forEach((z) => {
        bboxModel.push(rawProject(fx * baseW, fy * h, z));
      });
    });
  });
  zSamples.forEach((z, i) => {
    const xl = xLeftAt(z);
    bboxModel.push(rawProject(xl, 0, z));
    bboxModel.push(rawProject(xl, h, z));
    bboxModel.push(rawProject(baseW, 0, z));
    bboxModel.push(rawProject(baseW, h, z));
  });

  const minX = Math.min(...bboxModel.map((pt) => pt.x));
  const maxX = Math.max(...bboxModel.map((pt) => pt.x));
  const minY = Math.min(...bboxModel.map((pt) => pt.y));
  const maxY = Math.max(...bboxModel.map((pt) => pt.y));
  const area = { left: 68, right: 428, top: 62, bottom: 250 };
  const areaW = area.right - area.left;
  const areaH = area.bottom - area.top;
  const scale = Math.min(
    areaW / Math.max(maxX - minX, 0.001),
    areaH / Math.max(maxY - minY, 0.001)
  );
  const offsetX =
    area.left + (areaW - (maxX - minX) * scale) / 2 - minX * scale;
  const offsetY =
    area.top + (areaH - (maxY - minY) * scale) / 2 - minY * scale;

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

  // Left side wall (follows shoe/radius transition profile)
  const lowEdge = zSamples.map((z) => project(xLeftAt(z), 0, z));
  const highEdge = zSamples.map((z) => project(xLeftAt(z), h, z));
  const leftWallPath = pathFrom([
    ...lowEdge,
    ...highEdge.slice().reverse(),
  ]);

  // Front wall (y = h, facing the viewer)
  const frontWallPath = pathFrom([
    project(xLeftAt(0), h, 0),
    project(baseW, h, 0),
    project(baseW, h, l),
    ...highEdge.slice().reverse(),
  ]);

  // Top branch opening (x from shoeExt to baseW)
  const openingPath = pathFrom([
    project(shoeExt, 0, l),
    project(baseW, 0, l),
    project(baseW, h, l),
    project(shoeExt, h, l),
  ]);

  // Top branch flange rim
  const rim = Math.min(1.0, Math.max(w, h) * 0.08);
  const rimPath = pathFrom([
    project(shoeExt - rim, -rim, l),
    project(baseW + rim, -rim, l),
    project(baseW + rim, h + rim, l),
    project(shoeExt - rim, h + rim, l),
  ]);

  // Trunk connection at z = 0
  const connMargin = Math.min(1.8, Math.max(1.0, Math.min(w, h) * 0.14));
  const flangePlatePath = pathFrom([
    project(-connMargin, -connMargin, 0),
    project(baseW + connMargin, -connMargin, 0),
    project(baseW + connMargin, h + connMargin, 0),
    project(-connMargin, h + connMargin, 0),
  ]);

  const tabs = [];
  if (connection === "notched") {
    const tabDepth = connMargin;
    // Tabs along the front (y = h) side
    const frontCount = Math.max(2, Math.min(6, Math.round(baseW / 4)));
    const frontGap = baseW * 0.08;
    const frontTabW = (baseW - frontGap * (frontCount + 1)) / frontCount;
    for (let i = 0; i < frontCount; i++) {
      const x0 = frontGap + i * (frontTabW + frontGap);
      const x1 = x0 + frontTabW;
      tabs.push(
        pathFrom([
          project(x0, h, 0),
          project(x1, h, 0),
          project(x1, h + tabDepth, 0),
          project(x0, h + tabDepth, 0),
        ])
      );
    }
    // Tabs along the left/upstream side (x < 0)
    const leftCount = Math.max(2, Math.min(5, Math.round(h / 4)));
    const leftGap = h * 0.08;
    const leftTabH = (h - leftGap * (leftCount + 1)) / leftCount;
    for (let i = 0; i < leftCount; i++) {
      const y0 = leftGap + i * (leftTabH + leftGap);
      const y1 = y0 + leftTabH;
      tabs.push(
        pathFrom([
          project(0, y0, 0),
          project(-tabDepth, y0, 0),
          project(-tabDepth, y1, 0),
          project(0, y1, 0),
        ])
      );
    }
  }

  // Schematic TOP / RIGHT views
  const topSpan = getTrapezoidHorizontalSpan(baseW, w, baseW - w);
  const sharedScale = Math.min(
    SCHEMATIC_AREA_W / Math.max(topSpan, h, 0.001),
    SCHEMATIC_AREA_H / Math.max(l, 0.001)
  );
  const formatNum = (value) =>
    `${Math.round(Number(value) * 100) / 100}`;
  const topView = buildTrapezoidSchematicView({
    big: baseW,
    small: w,
    offset: baseW - w,
    length: l,
    cellX: SCHEMATIC_VIEW_LEFT_X,
    title: "TOP VIEW",
    bigLabel:
      type === "straight" ? `${width || "-"}` : formatNum(baseW),
    smallLabel: `${width || "-"}`,
    lengthLabel: `${length || "-"}`,
    scale: sharedScale,
  });
  const rightView = buildTrapezoidSchematicView({
    big: h,
    small: h,
    offset: 0,
    length: l,
    cellX: SCHEMATIC_VIEW_RIGHT_X,
    title: "RIGHT VIEW",
    bigLabel: `${height || "-"}`,
    smallLabel: `${height || "-"}`,
    lengthLabel: `${length || "-"}`,
    scale: sharedScale,
  });
  const markerId = "takeoff-schematic-arrow";

  return (
    <div className={className}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="w-full min-w-0 sm:flex-[1.15]">
      <svg viewBox="0 0 440 300" className="w-full h-auto">
        <defs>
          <linearGradient id="takeoff-left" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#8a9095" />
            <stop offset="100%" stopColor="#575d62" />
          </linearGradient>
          <linearGradient id="takeoff-front" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#e0e3e3" />
            <stop offset="50%" stopColor="#cdd1d1" />
            <stop offset="100%" stopColor="#b2b7b7" />
          </linearGradient>
          <linearGradient id="takeoff-opening" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#3c4249" />
            <stop offset="100%" stopColor="#1f2429" />
          </linearGradient>
          <linearGradient id="takeoff-flange" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#c9ced2" />
            <stop offset="100%" stopColor="#8d9397" />
          </linearGradient>
        </defs>

        <text x="16" y="24" fontSize="13" fontWeight="700" fill="#374151">
          Takeoff - {typeLabel}
        </text>
        <text x="16" y="42" fontSize="10" fontWeight="600" fill="#6b7280">
          {connectionLabel} · Flange: {flangeLabel}
        </text>

        {connection === "flanged" ? (
          <path
            d={flangePlatePath}
            fill="url(#takeoff-flange)"
            stroke="#2d3237"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        ) : (
          <g>
            <path
              d={pathFrom([
                project(0, 0, 0),
                project(baseW, 0, 0),
                project(baseW, h, 0),
                project(0, h, 0),
              ])}
              fill="none"
              stroke="#a7adb2"
              strokeWidth="1"
            />
            {tabs.map((d, i) => (
              <path
                key={i}
                d={d}
                fill="url(#takeoff-flange)"
                stroke="#2d3237"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            ))}
          </g>
        )}

        <path
          d={leftWallPath}
          fill="url(#takeoff-left)"
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d={frontWallPath}
          fill="url(#takeoff-front)"
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {hasBranchFlange && (
          <path
            d={rimPath}
            fill="url(#takeoff-flange)"
            stroke="#2d3237"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        )}
        <path
          d={openingPath}
          fill="url(#takeoff-opening)"
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        <text x="18" y="286" fontSize="12" fontWeight="700" fill="#b91c1c">
          W = {width || "-"}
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
          H = {height || "-"}
        </text>
      </svg>
      </div>

      <div className="w-full min-w-0 sm:flex-1">
        <SchematicPairSvg markerId={markerId}>
          <TrapezoidSchematicView view={topView} markerId={markerId} />
          <TrapezoidSchematicView view={rightView} markerId={markerId} />
        </SchematicPairSvg>
      </div>
      </div>
    </div>
  );
}

export function OffsetDrawing({
  direction = "right",
  width = "",
  height = "",
  length = "",
  offset = "",
  className = "w-full max-w-sm",
}) {
  const parseDim = (value, fallback) => {
    const num = Number(value);
    return Number.isFinite(num) && num > 0 ? num : fallback;
  };
  const parseOffset = (value, fallback) => {
    if (value === "" || value === undefined || value === null) return fallback;
    const num = Number(value);
    return Number.isFinite(num) && num >= 0 ? num : fallback;
  };

  const w = parseDim(width, 14);
  const h = parseDim(height, 10);
  const l = parseDim(length, 24);
  const o = parseOffset(offset, 8);
  const dir = ["right", "left", "up", "down"].includes(direction)
    ? direction
    : "right";
  const dirLabel = dir.charAt(0).toUpperCase() + dir.slice(1);

  // Same volumetric style as Straight/Elbow, but tilted clockwise so the
  // fitting sits more upright/vertical on screen.
  const tiltRad = (15 * Math.PI) / 180;
  const tiltCos = Math.cos(tiltRad);
  const tiltSin = Math.sin(tiltRad);

  // Keep the isometric bend direction consistent with the orthographic
  // schematics: right offsets lean right in the diagram, left offsets lean
  // left; up/down are handled on the vertical axis.
  const mirrorX = dir === "right";
  const mirrorY = dir === "down";

  const rawProject = (x, y, z) => {
    const baseX = 0.85 * x + 0.75 * z;
    const baseY = -y - 0.3 * x + 0.35 * z;
    const px = baseX * tiltCos - baseY * tiltSin;
    const py = baseX * tiltSin + baseY * tiltCos;
    return {
      x: mirrorX ? -px : px,
      y: mirrorY ? -py : py,
    };
  };

  const sampleCount = 56;
  const isHorizontalOffset = dir === "right" || dir === "left";
  // Reference bend signs: always right/ahead for horizontal, always up-like
  // negative slope for vertical. Left/down are produced by projection mirroring.
  const signX = isHorizontalOffset ? 1 : 0;
  const signY = isHorizontalOffset ? 0 : -1;
  // Clamp only the preview curve for extreme/invalid offsets so the two-arc
  // S-bend never folds back over itself (valid offsets stay untouched).
  const crossMax = Math.max(w, h) * 1.02;
  let maxRatio = 0.85;
  if (crossMax > l / 2) {
    const k = (2 * crossMax) / l;
    const lowerRoot = k - Math.sqrt(Math.max(0, k * k - 1));
    maxRatio = Math.min(maxRatio, Math.max(0.01, lowerRoot * 0.98));
  }
  const drawOffset = Math.min(o, l * maxRatio);
  const theta = drawOffset > 1e-6 ? 2 * Math.atan(drawOffset / l) : 0;
  const bendRadius =
    theta > 1e-6 ? l / (2 * Math.sin(theta)) : Number.POSITIVE_INFINITY;

  const rawFrames = [];
  for (let i = 0; i <= sampleCount; i++) {
    const p = i / sampleCount; // 0 = far end, 1 = fixed front opening
    let zFlow;
    let offsetCoord;
    let tangentAngle;

    if (theta <= 1e-6) {
      zFlow = l * p;
      offsetCoord = 0;
      tangentAngle = 0;
    } else if (p <= 0.5) {
      const a = theta * (2 * p);
      zFlow = bendRadius * Math.sin(a);
      offsetCoord = bendRadius * (1 - Math.cos(a));
      tangentAngle = a;
    } else {
      const phi = theta * (2 - 2 * p);
      zFlow = l / 2 + bendRadius * (Math.sin(theta) - Math.sin(phi));
      offsetCoord =
        drawOffset / 2 + bendRadius * (Math.cos(phi) - Math.cos(theta));
      tangentAngle = phi;
    }

    // World shift relative to the fixed front opening at z = l.
    const shiftX = signX * (offsetCoord - drawOffset);
    const shiftY = signY * (offsetCoord - drawOffset);

    // Rotate the cross-section with the local centerline so steep offsets
    // stay clean (no folded/self-intersecting faces).
    let widthDir;
    let heightDir;
    if (signY !== 0) {
      const slopeY = signY * Math.tan(tangentAngle);
      const norm = Math.hypot(1, slopeY);
      widthDir = { x: 1, y: 0, z: 0 };
      heightDir = { x: 0, y: 1 / norm, z: -slopeY / norm };
    } else {
      const slopeX = signX * Math.tan(tangentAngle);
      const norm = Math.hypot(1, slopeX);
      widthDir = { x: 1 / norm, y: 0, z: -slopeX / norm };
      heightDir = { x: 0, y: 1, z: 0 };
    }

    const center = { x: shiftX, y: shiftY, z: zFlow };
    const frontBottomWorld = center;
    const frontTopWorld = {
      x: center.x + h * heightDir.x,
      y: center.y + h * heightDir.y,
      z: center.z + h * heightDir.z,
    };
    const backBottomWorld = {
      x: center.x + w * widthDir.x,
      y: center.y + w * widthDir.y,
      z: center.z + w * widthDir.z,
    };
    const backTopWorld = {
      x: backBottomWorld.x + h * heightDir.x,
      y: backBottomWorld.y + h * heightDir.y,
      z: backBottomWorld.z + h * heightDir.z,
    };

    rawFrames.push({
      frontBottom: rawProject(
        frontBottomWorld.x,
        frontBottomWorld.y,
        frontBottomWorld.z
      ),
      frontTop: rawProject(
        frontTopWorld.x,
        frontTopWorld.y,
        frontTopWorld.z
      ),
      backTop: rawProject(backTopWorld.x, backTopWorld.y, backTopWorld.z),
      backBottom: rawProject(
        backBottomWorld.x,
        backBottomWorld.y,
        backBottomWorld.z
      ),
    });
  }

  // Fixed framing based on the unshifted duct plus constant reserve space.
  // Scale and projection orientation do not depend on offset or direction,
  // so the front opening remains fixed on screen while offset changes.
  const fixedCorners = [];
  [0, l].forEach((z) => {
    [0, w].forEach((x) => {
      [0, h].forEach((y) => {
        fixedCorners.push(rawProject(x, y, z));
      });
    });
  });
  const reserve = Math.max(w, h) * 0.8;
  const refMinX = Math.min(...fixedCorners.map((pt) => pt.x)) - reserve;
  const refMaxX = Math.max(...fixedCorners.map((pt) => pt.x)) + reserve;
  const refMinY = Math.min(...fixedCorners.map((pt) => pt.y)) - reserve;
  const refMaxY = Math.max(...fixedCorners.map((pt) => pt.y)) + reserve;

  const area = { left: 20, right: 420, top: 40, bottom: 258 };
  const areaW = area.right - area.left;
  const areaH = area.bottom - area.top;
  const scale = Math.min(
    areaW / Math.max(refMaxX - refMinX, 0.001),
    areaH / Math.max(refMaxY - refMinY, 0.001)
  );
  const offsetX =
    area.left + (areaW - (refMaxX - refMinX) * scale) / 2 - refMinX * scale;
  const offsetY =
    area.top + (areaH - (refMaxY - refMinY) * scale) / 2 - refMinY * scale;

  const toScreen = (raw) => ({
    x: offsetX + raw.x * scale,
    y: offsetY + raw.y * scale,
  });

  const frames = rawFrames.map((frame) => ({
    frontBottom: toScreen(frame.frontBottom),
    frontTop: toScreen(frame.frontTop),
    backTop: toScreen(frame.backTop),
    backBottom: toScreen(frame.backBottom),
  }));

  const frontTop = frames.map((f) => f.frontTop);
  const frontBottom = frames.map((f) => f.frontBottom);
  const backTop = frames.map((f) => f.backTop);
  const backBottom = frames.map((f) => f.backBottom);

  const pathFrom = (points) =>
    points
      .map(
        (pt, index) =>
          `${index === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`
      )
      .join(" ") + " Z";

  const topFacePath = pathFrom([
    ...frontTop,
    ...backTop.slice().reverse(),
  ]);
  const frontFacePath = pathFrom([
    ...frontTop,
    ...frontBottom.slice().reverse(),
  ]);
  const endOpeningPath = pathFrom([
    frames[sampleCount].frontBottom,
    frames[sampleCount].backBottom,
    frames[sampleCount].backTop,
    frames[sampleCount].frontTop,
  ]);
  const farOpeningPath = pathFrom([
    frames[0].frontBottom,
    frames[0].backBottom,
    frames[0].backTop,
    frames[0].frontTop,
  ]);
  const innerBottomPath = pathFrom([
    ...frontBottom,
    ...backBottom.slice().reverse(),
  ]);
  const innerBackPath = pathFrom([
    ...backTop,
    ...backBottom.slice().reverse(),
  ]);

  const widthLabel = `${width || "-"}`;
  const heightLabel = `${height || "-"}`;
  const lengthLabel = `${length || "-"}`;
  const offsetLabel = `${offset || "-"}`;
  const bendBand = isHorizontalOffset ? w : h;
  const otherBand = isHorizontalOffset ? h : w;
  const otherBandLabel = isHorizontalOffset ? heightLabel : widthLabel;
  const bendBandLabel = isHorizontalOffset ? widthLabel : heightLabel;
  const otherSpan = getTrapezoidHorizontalSpan(otherBand, otherBand, 0);
  const bendSpan = bendBand + drawOffset;
  const schematicScale = Math.min(
    SCHEMATIC_AREA_W / Math.max(bendSpan, otherSpan, 0.001),
    SCHEMATIC_AREA_H / Math.max(l, 0.001)
  );
  // Horizontal offsets (TOP VIEW): right leans right, left leans left.
  // Vertical offsets (RIGHT VIEW): up leans left, down leans right.
  const offsetSign =
    dir === "right" || dir === "down" ? 1 : -1;

  const bendViewProps = {
    band: bendBand,
    bandLabel: bendBandLabel,
    length: l,
    lengthLabel,
    offset: drawOffset,
    offsetLabel,
    directionSign: offsetSign,
    scale: schematicScale,
  };
  const buildStraightOffsetView = (cellX, title) =>
    buildTrapezoidSchematicView({
      big: otherBand,
      small: otherBand,
      offset: 0,
      length: l,
      cellX,
      title,
      bigLabel: otherBandLabel,
      smallLabel: otherBandLabel,
      lengthLabel,
      scale: schematicScale,
    });
  const topView = isHorizontalOffset
    ? {
        kind: "bend",
        ...bendViewProps,
        cellX: SCHEMATIC_VIEW_LEFT_X,
        title: "TOP VIEW",
      }
    : {
        kind: "straight",
        ...buildStraightOffsetView(SCHEMATIC_VIEW_LEFT_X, "TOP VIEW"),
      };
  const rightView = isHorizontalOffset
    ? {
        kind: "straight",
        ...buildStraightOffsetView(SCHEMATIC_VIEW_RIGHT_X, "RIGHT VIEW"),
      }
    : {
        kind: "bend",
        ...bendViewProps,
        cellX: SCHEMATIC_VIEW_RIGHT_X,
        title: "RIGHT VIEW",
      };
  const schematicMarkerId = "offset-ortho-arrow";

  return (
    <div className={className}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="w-full min-w-0 sm:flex-[1.15]">
      <svg viewBox="0 0 440 300" className="w-full h-auto">
        <defs>
          <linearGradient id="offset-front" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#e0e2e2" />
            <stop offset="50%" stopColor="#cfd2d2" />
            <stop offset="100%" stopColor="#b4b8b8" />
          </linearGradient>

          <linearGradient id="offset-top" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#85898c" />
            <stop offset="100%" stopColor="#565a5e" />
          </linearGradient>

          <linearGradient id="offset-inner" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#3c4249" />
            <stop offset="100%" stopColor="#1f2429" />
          </linearGradient>

          <linearGradient id="offset-inner-bottom" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#5a6067" />
            <stop offset="100%" stopColor="#353b42" />
          </linearGradient>

          <linearGradient id="offset-inner-back" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#464d55" />
            <stop offset="100%" stopColor="#262b31" />
          </linearGradient>

          <clipPath id="offset-opening-clip">
            <path d={endOpeningPath} />
          </clipPath>
        </defs>

        <text x="16" y="24" fontSize="13" fontWeight="700" fill="#374151">
          Offset {dirLabel}
        </text>

        <text
          x="424"
          y="24"
          textAnchor="end"
          fontSize="12"
          fontWeight="600"
          fill="#b91c1c"
        >
          O = {offset || "-"}
        </text>

        {/* Top face */}
        <path
          d={topFacePath}
          fill="url(#offset-top)"
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Front side face */}
        <path
          d={frontFacePath}
          fill="url(#offset-front)"
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* End opening with interior */}
        <path d={endOpeningPath} fill="url(#offset-inner)" stroke="none" />

        <g clipPath="url(#offset-opening-clip)">
          <path d={farOpeningPath} fill="#111827" />
          <path
            d={innerBottomPath}
            fill="url(#offset-inner-bottom)"
            stroke="#20252a"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <path
            d={innerBackPath}
            fill="url(#offset-inner-back)"
            stroke="#20252a"
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </g>

        <path
          d={endOpeningPath}
          fill="none"
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Labels */}
        <text x="18" y="286" fontSize="12" fontWeight="700" fill="#b91c1c">
          W = {width || "-"}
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
          H = {height || "-"}
        </text>
      </svg>
      </div>

      <div className="w-full min-w-0 sm:flex-1">
        <SchematicPairSvg markerId={schematicMarkerId}>
          {topView.kind === "bend" ? (
            <OffsetBendSchematicView
              {...topView}
              markerId={schematicMarkerId}
            />
          ) : (
            <TrapezoidSchematicView
              view={topView}
              markerId={schematicMarkerId}
            />
          )}
          {rightView.kind === "bend" ? (
            <OffsetBendSchematicView
              {...rightView}
              markerId={schematicMarkerId}
            />
          ) : (
            <TrapezoidSchematicView
              view={rightView}
              markerId={schematicMarkerId}
            />
          )}
        </SchematicPairSvg>
      </div>
      </div>
    </div>
  );
}

function ElbowPlanSchematicView({
  cellX,
  title,
  w,
  r,
  angleDeg,
  angleLabel,
  widthLabel,
  radiusLabel,
  markerId,
}) {
  const theta = (angleDeg * Math.PI) / 180;
  const outerR = r + w;
  const segments = Math.max(20, Math.ceil((angleDeg / 90) * 28));
  const outerArc = Array.from({ length: segments + 1 }, (_, i) => {
    const phi = (theta * i) / segments;
    return {
      X: outerR * Math.cos(phi),
      Z: outerR * Math.sin(phi),
    };
  });
  const throatCorner = getElbowThroatCorner(r, theta);
  const startInner = { X: r, Z: 0 };
  const startOuter = { X: outerR, Z: 0 };
  const endInner = { X: r * Math.cos(theta), Z: r * Math.sin(theta) };
  const corner = { X: throatCorner.x, Z: throatCorner.y };
  const origin = { X: 0, Z: 0 };

  const allPoints = [
    ...outerArc,
    endInner,
    corner,
    startInner,
    startOuter,
    origin,
  ];
  const minX = Math.min(...allPoints.map((pt) => pt.X));
  const maxX = Math.max(...allPoints.map((pt) => pt.X));
  const minZ = Math.min(...allPoints.map((pt) => pt.Z));
  const maxZ = Math.max(...allPoints.map((pt) => pt.Z));

  const areaX = cellX + 30;
  const areaW = SCHEMATIC_AREA_W;
  const areaH = SCHEMATIC_AREA_H;
  const scale = Math.min(
    areaW / Math.max(maxX - minX, 0.001),
    areaH / Math.max(maxZ - minZ, 0.001)
  );
  const shapeW = (maxX - minX) * scale;
  const shapeH = (maxZ - minZ) * scale;
  const originX = areaX + (areaW - shapeW) / 2 - minX * scale;
  const topY = SCHEMATIC_AREA_Y + (areaH - shapeH) / 2;
  const bottomY = topY + shapeH;
  const map = (pt) => ({
    x: originX + pt.X * scale,
    y: bottomY - (pt.Z - minZ) * scale,
  });

  const outlinePath = pointsToPath(
    [...outerArc, endInner, corner, startInner].map(map),
    true
  );
  const inset = Math.min(5, shapeH * 0.12);
  const eps = inset / scale;

  // Double lines at both openings, parallel to the end faces.
  const startOuterBandX = Math.sqrt(Math.max(outerR * outerR - eps * eps, 0));
  const startBandA = map({ X: r, Z: eps });
  const startBandB = map({ X: startOuterBandX, Z: eps });
  const endOffsetInner = {
    X: r * Math.cos(theta) + eps * Math.sin(theta),
    Z: r * Math.sin(theta) - eps * Math.cos(theta),
  };
  const endOffsetOuter = {
    X: outerR * Math.cos(theta) + eps * Math.sin(theta),
    Z: outerR * Math.sin(theta) - eps * Math.cos(theta),
  };
  const endBandA = map(endOffsetInner);
  const endBandB = map(endOffsetOuter);

  const startInnerPt = map(startInner);
  const startOuterPt = map(startOuter);
  const originPt = map(origin);

  const arcRadius = Math.max(
    8,
    Math.min(Math.max(r * scale * 0.32, 8), 24)
  );
  const arcPoints = Array.from({ length: 17 }, (_, i) => {
    const phi = (theta * i) / 16;
    return {
      x: originPt.x + arcRadius * Math.cos(phi),
      y: originPt.y - arcRadius * Math.sin(phi),
    };
  });
  const labelRadius = arcRadius + 9;
  const angleLabelPt = {
    x: originPt.x + labelRadius * Math.cos(theta / 2),
    y: originPt.y - labelRadius * Math.sin(theta / 2),
  };

  return (
    <g>
      <SchematicTitle x={cellX + 4}>{title}</SchematicTitle>

      <path
        d={outlinePath}
        fill="none"
        stroke="#111827"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />

      <line
        x1={startBandA.x}
        y1={startBandA.y}
        x2={startBandB.x}
        y2={startBandB.y}
        stroke="#111827"
        strokeWidth="1"
      />
      <line
        x1={endBandA.x}
        y1={endBandA.y}
        x2={endBandB.x}
        y2={endBandB.y}
        stroke="#111827"
        strokeWidth="1"
      />

      {/* Angle arc at bend center */}
      <path
        d={pointsToPath(arcPoints, false)}
        fill="none"
        stroke="#6b7280"
        strokeWidth="0.8"
      />
      <SchematicLabel x={angleLabelPt.x} y={angleLabelPt.y + 3}>
        {angleLabel}
      </SchematicLabel>

      {/* Opening width (W) */}
      <HorizontalDimension
        x1={startInnerPt.x}
        x2={startOuterPt.x}
        y={bottomY + 11}
        label={widthLabel}
        markerId={markerId}
        extensionFromY={bottomY + 1}
        extensionToY={bottomY + 15}
        labelAbove={false}
      />

      {/* Throat radius from bend center to inner throat */}
      {Math.abs(startInnerPt.x - originPt.x) > 2 && (
        <HorizontalDimension
          x1={originPt.x}
          x2={startInnerPt.x}
          y={bottomY + 27}
          label={radiusLabel}
          markerId={markerId}
          extensionFromY={bottomY + 1}
          extensionToY={bottomY + 31}
          labelAbove={false}
        />
      )}
    </g>
  );
}

export function ElbowDrawing({
  bendType = "short",
  width = "",
  height = "",
  radius = "",
  angle = "90",
  className = "w-full max-w-sm",
}) {
  const isShort = bendType === "short";
  const parseDim = (value, fallback) => {
    const num = Number(value);
    return Number.isFinite(num) && num > 0 ? num : fallback;
  };

  const w = parseDim(width, 14); // turning size (radial duct width)
  const h = parseDim(height, 10); // vertical duct height
  const r = parseDim(radius, 8); // throat offset from heel center
  const angleRaw = Number(angle);
  const angleDeg =
    Number.isFinite(angleRaw) && angleRaw > 0 && angleRaw <= 180
      ? angleRaw
      : 90;
  const theta = (angleDeg * Math.PI) / 180;
  const outerR = r + w;

  // Visibility of the far (end) opening from the fixed camera.
  // At small bend angles its normal faces away from the viewer, so it must be
  // hidden behind the opaque top face / throat walls instead of drawn on top.
  const endOpeningFacing =
    Math.sin(theta) - 1.77 * Math.cos(theta) > 0.02;

  // Horizontal duct projection, same camera/style as straight and transition:
  // X (ground axis 1) goes right-up, Z (ground axis 2) goes back-left/up,
  // Y is vertical height. Elbow lies horizontally and curves in the ground plane.
  const rawProject = (X, Y, Z) => ({
    x: 0.92 * X - 0.52 * Z,
    y: -0.18 * X - 0.48 * Z - 1.0 * Y,
  });

  const rawPolar = (rho, phi, Y) => {
    const X = rho * Math.cos(phi);
    const Z = rho * Math.sin(phi);
    return rawProject(X, Y, Z);
  };
  const rawWorld = (X, Y, Z) => rawProject(X, Y, Z);

  const segments = Math.max(20, Math.ceil((angleDeg / 90) * 28));
  const angles = Array.from(
    { length: segments + 1 },
    (_, i) => (theta * i) / segments
  );

  // Inner throat is made of two straight walls meeting at a miter corner.
  const throatCorner = getElbowThroatCorner(r, theta);
  const innerCornerX = throatCorner.x;
  const innerCornerZ = throatCorner.y;

  const outerTopRaw = angles.map((phi) => rawPolar(outerR, phi, h));
  const outerBottomRaw = angles.map((phi) => rawPolar(outerR, phi, 0));
  const startInnerTopRaw = rawWorld(r, h, 0);
  const startInnerBottomRaw = rawWorld(r, 0, 0);
  const cornerTopRaw = rawWorld(innerCornerX, h, innerCornerZ);
  const cornerBottomRaw = rawWorld(innerCornerX, 0, innerCornerZ);
  const endInnerTopRaw = rawPolar(r, theta, h);
  const endInnerBottomRaw = rawPolar(r, theta, 0);

  const allRaw = [
    ...outerTopRaw,
    ...outerBottomRaw,
    startInnerTopRaw,
    startInnerBottomRaw,
    cornerTopRaw,
    cornerBottomRaw,
    endInnerTopRaw,
    endInnerBottomRaw,
  ];
  const minX = Math.min(...allRaw.map((pt) => pt.x));
  const maxX = Math.max(...allRaw.map((pt) => pt.x));
  const minY = Math.min(...allRaw.map((pt) => pt.y));
  const maxY = Math.max(...allRaw.map((pt) => pt.y));

  const area = { left: 34, right: 406, top: 44, bottom: 252 };
  const areaW = area.right - area.left;
  const areaH = area.bottom - area.top;
  const scale = Math.min(
    areaW / Math.max(maxX - minX, 0.001),
    areaH / Math.max(maxY - minY, 0.001)
  );
  const offsetX = area.left + (areaW - (maxX - minX) * scale) / 2 - minX * scale;
  const offsetY = area.top + (areaH - (maxY - minY) * scale) / 2 - minY * scale;

  const toScreen = (raw) => ({
    x: offsetX + raw.x * scale,
    y: offsetY + raw.y * scale,
  });

  const projectPolar = (rho, phi, Y) => toScreen(rawPolar(rho, phi, Y));
  const projectWorld = (X, Y, Z) => toScreen(rawWorld(X, Y, Z));

  const pathFrom = (points) =>
    points
      .map(
        (pt, index) =>
          `${index === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`
      )
      .join(" ") + " Z";

  const outerTop = angles.map((phi) => projectPolar(outerR, phi, h));
  const startInnerTop = projectWorld(r, h, 0);
  const startInnerBottom = projectWorld(r, 0, 0);
  const cornerTop = projectWorld(innerCornerX, h, innerCornerZ);
  const cornerBottom = projectWorld(innerCornerX, 0, innerCornerZ);
  const endInnerTop = projectPolar(r, theta, h);
  const endInnerBottom = projectPolar(r, theta, 0);

  const topFacePath = pathFrom([
    ...outerTop,
    endInnerTop,
    cornerTop,
    startInnerTop,
  ]);
  const throatWallStartPath = pathFrom([
    startInnerTop,
    cornerTop,
    cornerBottom,
    startInnerBottom,
  ]);
  const throatWallEndPath = pathFrom([
    cornerTop,
    endInnerTop,
    endInnerBottom,
    cornerBottom,
  ]);

  // Both exposed cross-section openings of the elbow
  const startOpeningPath = pathFrom([
    projectPolar(r, 0, 0),
    projectPolar(outerR, 0, 0),
    projectPolar(outerR, 0, h),
    projectPolar(r, 0, h),
  ]);
  const endOpeningPath = pathFrom([
    projectPolar(r, theta, 0),
    projectPolar(outerR, theta, 0),
    projectPolar(outerR, theta, h),
    projectPolar(r, theta, h),
  ]);

  const widthLabel = `${width || "-"}`;
  const heightLabel = `${height || "-"}`;
  const radiusLabel = `${radius || "-"}`;
  const angleLabel = `${angle || "90"}°`;
  const topSchematicView = {
    cellX: SCHEMATIC_VIEW_LEFT_X,
    title: "TOP VIEW",
  };
  const rightView = buildTrapezoidSchematicView({
    big: w,
    small: w,
    offset: 0,
    length: h,
    cellX: SCHEMATIC_VIEW_RIGHT_X,
    title: "RIGHT VIEW",
    bigLabel: widthLabel,
    smallLabel: widthLabel,
    lengthLabel: heightLabel,
  });
  const schematicMarkerId = "elbow-ortho-arrow";

  return (
    <div className={className}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="w-full min-w-0 sm:flex-[1.15]">
      <svg viewBox="0 0 440 300" className="w-full h-auto">
        <defs>
          <linearGradient id="elbow-top" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#c6cbd0" />
            <stop offset="50%" stopColor="#a9b0b6" />
            <stop offset="100%" stopColor="#858c92" />
          </linearGradient>

          <linearGradient id="elbow-inner" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#85898c" />
            <stop offset="100%" stopColor="#565a5e" />
          </linearGradient>

          <linearGradient id="elbow-opening" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#3c4249" />
            <stop offset="100%" stopColor="#1f2429" />
          </linearGradient>
        </defs>

        <text x="16" y="24" fontSize="13" fontWeight="700" fill="#374151">
          {isShort ? "Elbow - Short Way" : "Elbow - Long Way"}
        </text>

        <text
          x="424"
          y="24"
          textAnchor="end"
          fontSize="12"
          fontWeight="600"
          fill="#374151"
        >
          {angle || "90"}°
        </text>

        {/* Curved outer top wall with straight throat */}
        <path
          d={topFacePath}
          fill="url(#elbow-top)"
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Straight throat walls meeting at miter corner */}
        <path
          d={throatWallStartPath}
          fill="url(#elbow-inner)"
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d={throatWallEndPath}
          fill="url(#elbow-inner)"
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Start and end openings */}
        <path
          d={startOpeningPath}
          fill="url(#elbow-opening)"
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {endOpeningFacing && (
          <path
            d={endOpeningPath}
            fill="url(#elbow-opening)"
            stroke="#2d3237"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        )}

        {/* Labels */}
        <text x="18" y="286" fontSize="12" fontWeight="700" fill="#b91c1c">
          W = {width || "-"}
        </text>

        <text
          x="220"
          y="286"
          textAnchor="middle"
          fontSize="12"
          fontWeight="600"
          fill="#374151"
        >
          Throat = {radius || "-"}
        </text>

        <text
          x="422"
          y="286"
          textAnchor="end"
          fontSize="12"
          fontWeight="700"
          fill="#b91c1c"
        >
          H = {height || "-"}
        </text>
      </svg>
      </div>

      <div className="w-full min-w-0 sm:flex-1">
        <SchematicPairSvg markerId={schematicMarkerId}>
          <ElbowPlanSchematicView
            {...topSchematicView}
            w={w}
            r={r}
            angleDeg={angleDeg}
            angleLabel={angleLabel}
            widthLabel={widthLabel}
            radiusLabel={radiusLabel}
            markerId={schematicMarkerId}
          />
          <TrapezoidSchematicView
            view={rightView}
            markerId={schematicMarkerId}
          />
        </SchematicPairSvg>
      </div>
      </div>
    </div>
  );
}

export { TransitionDrawing } from "./TransitionDrawing";

export function EndCupDrawing({
  width = "",
  height = "",
  flange = "1",
  className = "w-full max-w-sm",
}) {
  const parseDim = (value, fallback) => {
    const num = Number(value);
    return Number.isFinite(num) && num > 0 ? num : fallback;
  };
  const w = parseDim(width, 14);
  const h = parseDim(height, 10);
  const flangeRaw = Number(flange);
  const f =
    flange === "" || flange === undefined || flange === null
      ? 1
      : Number.isFinite(flangeRaw) && flangeRaw >= 0
      ? flangeRaw
      : 1;

  // Isometric tray view like the reference: the cap is a shallow pan with the
  // open side facing up, showing the inner panel and folded flange walls.
  const rawProject = (x, y, z) => ({
    x: 0.88 * x + 0.62 * z,
    y: 0.28 * x - y - 0.42 * z,
  });

  const corners = [];
  [0, w].forEach((x) => {
    [0, h].forEach((z) => {
      [0, f].forEach((y) => {
        corners.push(rawProject(x, y, z));
      });
    });
  });
  const minX = Math.min(...corners.map((pt) => pt.x));
  const maxX = Math.max(...corners.map((pt) => pt.x));
  const minY = Math.min(...corners.map((pt) => pt.y));
  const maxY = Math.max(...corners.map((pt) => pt.y));

  const area = { left: 30, right: 410, top: 44, bottom: 252 };
  const areaW = area.right - area.left;
  const areaH = area.bottom - area.top;
  const scale = Math.min(
    areaW / Math.max(maxX - minX, 0.001),
    areaH / Math.max(maxY - minY, 0.001)
  );
  const offsetX = area.left + (areaW - (maxX - minX) * scale) / 2 - minX * scale;
  const offsetY = area.top + (areaH - (maxY - minY) * scale) / 2 - minY * scale;

  const pointAt = (x, y, z) => {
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

  // Base corners on the ground (y = 0)
  const baseLeft = pointAt(0, 0, 0);
  const baseFront = pointAt(w, 0, 0);
  const baseBack = pointAt(0, 0, h);
  const baseRight = pointAt(w, 0, h);

  // Top edges of the folded flange walls (y = f)
  const topLeft = pointAt(0, f, 0);
  const topFront = pointAt(w, f, 0);
  const topBack = pointAt(0, f, h);
  const topRight = pointAt(w, f, h);

  const bottomPanelPath = pathFrom([baseLeft, baseFront, baseRight, baseBack]);
  const farLeftWallPath = pathFrom([baseLeft, baseBack, topBack, topLeft]);
  const farRightWallPath = pathFrom([baseBack, baseRight, topRight, topBack]);
  const nearLeftWallPath = pathFrom([baseLeft, baseFront, topFront, topLeft]);
  const nearRightWallPath = pathFrom([baseFront, baseRight, topRight, topFront]);

  const widthLabel = `${width || "-"}`;
  const heightLabel = `${height || "-"}`;
  const flangeLabel = `${
    flange === "" || flange === undefined ? "1" : flange
  }`;
  const topView = buildTrapezoidSchematicView({
    big: w,
    small: w,
    offset: 0,
    length: h,
    cellX: SCHEMATIC_VIEW_LEFT_X,
    title: "TOP VIEW",
    bigLabel: widthLabel,
    smallLabel: widthLabel,
    lengthLabel: heightLabel,
  });
  const rightView = buildTrapezoidSchematicView({
    big: h,
    small: h,
    offset: 0,
    length: Math.max(f, 0.5),
    cellX: SCHEMATIC_VIEW_RIGHT_X,
    title: "RIGHT VIEW",
    bigLabel: heightLabel,
    smallLabel: heightLabel,
    lengthLabel: flangeLabel,
  });
  const schematicMarkerId = "endcup-ortho-arrow";

  return (
    <div className={className}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="w-full min-w-0 sm:flex-[1.15]">
      <svg viewBox="0 0 440 300" className="w-full h-auto">
        <defs>
          <linearGradient id="endcup-bottom" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#e4e6e6" />
            <stop offset="55%" stopColor="#cbcfd0" />
            <stop offset="100%" stopColor="#b0b5b6" />
          </linearGradient>
          <linearGradient id="endcup-far-left" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#757b7f" />
            <stop offset="100%" stopColor="#4d5357" />
          </linearGradient>
          <linearGradient id="endcup-far-right" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#898f93" />
            <stop offset="100%" stopColor="#5d6367" />
          </linearGradient>
          <linearGradient id="endcup-near-left" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#b7bcbf" />
            <stop offset="100%" stopColor="#8d9397" />
          </linearGradient>
          <linearGradient id="endcup-near-right" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7c8286" />
            <stop offset="100%" stopColor="#555b5f" />
          </linearGradient>
        </defs>

        <text x="16" y="24" fontSize="13" fontWeight="700" fill="#374151">
          End Cup
        </text>

        {/* Inner bottom panel */}
        <path
          d={bottomPanelPath}
          fill="url(#endcup-bottom)"
          stroke="#2d3237"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {f > 0.001 && (
          <>
            {/* Far inner flange walls */}
            <path
              d={farLeftWallPath}
              fill="url(#endcup-far-left)"
              stroke="#2d3237"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path
              d={farRightWallPath}
              fill="url(#endcup-far-right)"
              stroke="#2d3237"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />

            {/* Near outer flange walls */}
            <path
              d={nearLeftWallPath}
              fill="url(#endcup-near-left)"
              stroke="#2d3237"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path
              d={nearRightWallPath}
              fill="url(#endcup-near-right)"
              stroke="#2d3237"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </>
        )}

        {/* Labels */}
        <text x="18" y="286" fontSize="12" fontWeight="700" fill="#b91c1c">
          W = {width || "-"}
        </text>

        <text
          x="220"
          y="286"
          textAnchor="middle"
          fontSize="12"
          fontWeight="600"
          fill="#374151"
        >
          Flange = {flange === "" || flange === undefined ? "1" : flange}
        </text>

        <text
          x="422"
          y="286"
          textAnchor="end"
          fontSize="12"
          fontWeight="700"
          fill="#b91c1c"
        >
          H = {height || "-"}
        </text>
      </svg>
      </div>

      <div className="w-full min-w-0 sm:flex-1">
        <SchematicPairSvg markerId={schematicMarkerId}>
          <TrapezoidSchematicView view={topView} markerId={schematicMarkerId} />
          <TrapezoidSchematicView view={rightView} markerId={schematicMarkerId} />
        </SchematicPairSvg>
      </div>
      </div>
    </div>
  );
}
