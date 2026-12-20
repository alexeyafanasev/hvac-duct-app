export const SCHEMATIC_AREA_W = 116;
export const SCHEMATIC_AREA_H = 132;
export const SCHEMATIC_AREA_Y = 78;
export const SCHEMATIC_VIEW_LEFT_X = 6;
export const SCHEMATIC_VIEW_RIGHT_X = 164;

export function SchematicPairSvg({ markerId, children }) {
  return (
    <svg viewBox="0 0 320 260" className="w-full h-auto">
      <defs>
        <marker
          id={markerId}
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 Z" fill="#111827" />
        </marker>
      </defs>
      {children}
    </svg>
  );
}

export function SchematicTitle({ x, children }) {
  return (
    <text x={x} y="16" fontSize="10" fontWeight="700" fill="#6b7280">
      {children}
    </text>
  );
}

export function SchematicLabel({ x, y, anchor = "middle", children }) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      fontSize="10"
      fontWeight="600"
      fill="#111827"
    >
      {children}
    </text>
  );
}

export function HorizontalDimension({
  x1,
  x2,
  y,
  label,
  markerId,
  extensionFromY,
  extensionToY,
  labelAbove = true,
}) {
  const arrow = `url(#${markerId})`;
  return (
    <g>
      {extensionFromY !== undefined && extensionToY !== undefined && (
        <>
          <line
            x1={x1}
            y1={extensionFromY}
            x2={x1}
            y2={extensionToY}
            stroke="#6b7280"
            strokeWidth="0.8"
          />
          <line
            x1={x2}
            y1={extensionFromY}
            x2={x2}
            y2={extensionToY}
            stroke="#6b7280"
            strokeWidth="0.8"
          />
        </>
      )}
      <line
        x1={x1}
        y1={y}
        x2={x2}
        y2={y}
        stroke="#111827"
        strokeWidth="1"
        markerStart={arrow}
        markerEnd={arrow}
      />
      <SchematicLabel
        x={(x1 + x2) / 2}
        y={labelAbove ? y - 5 : y + 13}
      >
        {label}
      </SchematicLabel>
    </g>
  );
}

export function VerticalDimension({
  arrowX,
  y1,
  y2,
  label,
  markerId,
  targetX1,
  targetX2,
  showExtensions = true,
}) {
  const arrow = `url(#${markerId})`;
  const midY = (y1 + y2) / 2;
  const textX = arrowX - 5;
  return (
    <g>
      {showExtensions && (
        <>
          <line
            x1={arrowX - 3}
            y1={y1}
            x2={targetX1}
            y2={y1}
            stroke="#6b7280"
            strokeWidth="0.8"
          />
          <line
            x1={arrowX - 3}
            y1={y2}
            x2={targetX2}
            y2={y2}
            stroke="#6b7280"
            strokeWidth="0.8"
          />
        </>
      )}
      <line
        x1={arrowX}
        y1={y1}
        x2={arrowX}
        y2={y2}
        stroke="#111827"
        strokeWidth="1"
        markerStart={arrow}
        markerEnd={arrow}
      />
      <text
        x={textX}
        y={midY}
        transform={`rotate(-90 ${textX} ${midY})`}
        textAnchor="middle"
        fontSize="10"
        fontWeight="600"
        fill="#111827"
      >
        {label}
      </text>
    </g>
  );
}

export function pointsToPath(points, close = true) {
  if (!points.length) return "";
  return (
    points
      .map(
        (pt, index) =>
          `${index === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`
      )
      .join(" ") + (close ? " Z" : "")
  );
}

export function getTrapezoidHorizontalSpan(big, small, offset) {
  const bigSafe = Math.max(big, 0.001);
  const smallSafe = Math.max(small, 0.001);
  const minU = Math.min(0, offset);
  const maxU = Math.max(bigSafe, offset + smallSafe);
  return Math.max(maxU - minU, 0.001);
}

export function buildTrapezoidSchematicView({
  big,
  small,
  offset,
  length,
  cellX,
  title,
  bigLabel,
  smallLabel,
  lengthLabel,
  scale: forcedScale,
  bandInset,
}) {
  const lengthSafe = Math.max(length, 0.001);
  const bigSafe = Math.max(big, 0.001);
  const smallSafe = Math.max(small, 0.001);
  const minU = Math.min(0, offset);
  const maxU = Math.max(bigSafe, offset + smallSafe);
  const spanU = Math.max(maxU - minU, 0.001);

  const areaX = cellX + 30;
  const areaW = SCHEMATIC_AREA_W;
  const areaY = SCHEMATIC_AREA_Y;
  const areaH = SCHEMATIC_AREA_H;
  const scale = forcedScale || Math.min(areaW / spanU, areaH / lengthSafe);
  const shapeH = lengthSafe * scale;
  const originX = areaX + (areaW - spanU * scale) / 2 - minU * scale;
  const topY = areaY + (areaH - shapeH) / 2;
  const bottomY = topY + shapeH;

  const xAtU = (u) => originX + u * scale;
  const smallL = xAtU(offset);
  const smallR = xAtU(offset + smallSafe);
  const bigL = xAtU(0);
  const bigR = xAtU(bigSafe);

  const inset =
    bandInset !== undefined ? bandInset : Math.min(5, shapeH * 0.12);
  const frac = shapeH > 0 ? inset / shapeH : 0;
  const topBandL = smallL + (bigL - smallL) * frac;
  const topBandR = smallR + (bigR - smallR) * frac;
  const bottomBandL = bigL + (smallL - bigL) * frac;
  const bottomBandR = bigR + (smallR - bigR) * frac;

  return {
    title,
    titleX: cellX + 4,
    bigLabel,
    smallLabel,
    lengthLabel,
    topY,
    bottomY,
    smallL,
    smallR,
    bigL,
    bigR,
    topBandL,
    topBandR,
    bottomBandL,
    bottomBandR,
    inset,
    arrowX: cellX + 14,
  };
}

export function TrapezoidSchematicView({ view, markerId }) {
  const {
    title,
    titleX,
    bigLabel,
    smallLabel,
    lengthLabel,
    topY,
    bottomY,
    smallL,
    smallR,
    bigL,
    bigR,
    topBandL,
    topBandR,
    bottomBandL,
    bottomBandR,
    inset,
    arrowX,
  } = view;

  return (
    <g>
      <SchematicTitle x={titleX}>{title}</SchematicTitle>

      <path
        d={pointsToPath(
          [
            { x: smallL, y: topY },
            { x: smallR, y: topY },
            { x: bigR, y: bottomY },
            { x: bigL, y: bottomY },
          ],
          true
        )}
        fill="none"
        stroke="#111827"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />

      <line
        x1={topBandL}
        y1={topY + inset}
        x2={topBandR}
        y2={topY + inset}
        stroke="#111827"
        strokeWidth="1"
      />
      <line
        x1={bottomBandL}
        y1={bottomY - inset}
        x2={bottomBandR}
        y2={bottomY - inset}
        stroke="#111827"
        strokeWidth="1"
      />

      <HorizontalDimension
        x1={smallL}
        x2={smallR}
        y={topY - 11}
        label={smallLabel}
        markerId={markerId}
        extensionFromY={topY - 1}
        extensionToY={topY - 15}
        labelAbove
      />

      <HorizontalDimension
        x1={bigL}
        x2={bigR}
        y={bottomY + 11}
        label={bigLabel}
        markerId={markerId}
        extensionFromY={bottomY + 1}
        extensionToY={bottomY + 15}
        labelAbove={false}
      />

      <VerticalDimension
        arrowX={arrowX}
        y1={topY}
        y2={bottomY}
        label={lengthLabel}
        markerId={markerId}
        targetX1={smallL}
        targetX2={bigL}
      />
    </g>
  );
}

export function fitSchematicPoints(points, cellX, forcedScale) {
  const areaX = cellX + 30;
  const areaW = SCHEMATIC_AREA_W;
  const areaY = SCHEMATIC_AREA_Y;
  const areaH = SCHEMATIC_AREA_H;
  const xs = points.map((pt) => pt.x);
  const ys = points.map((pt) => pt.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(maxX - minX, 0.001);
  const spanY = Math.max(maxY - minY, 0.001);
  const scale =
    forcedScale || Math.min(areaW / spanX, areaH / spanY);
  const originX = areaX + (areaW - spanX * scale) / 2 - minX * scale;
  const originY = areaY + (areaH - spanY * scale) / 2 - minY * scale;

  return {
    scale,
    minX,
    maxX,
    minY,
    maxY,
    originX,
    originY,
    map: (pt) => ({
      x: originX + pt.x * scale,
      y: originY + pt.y * scale,
    }),
  };
}
