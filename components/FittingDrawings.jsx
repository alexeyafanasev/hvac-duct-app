export function StraightDrawing({
  width = "",
  height = "",
  length = "",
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

  return (
    <div className={className}>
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
          Straight Duct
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
  const drawings = {
    right: {
      title: "Offset Right",
      top: `
        M1 68
        Q30 55 90 56
        Q130 55 143 50
        L200 50
        Q185 70 115 68
        Q80 67 64 70
        Z
      `,
      leftFace: `
        M1 68
        L64 70
        L64 112
        L1 110
        Z
      `,
      centerFace: `
        M200 50
        Q185 70 115 68
        Q80 67 64 70
        L64 70
        L64 112
        Q70 104 140 103
        Q180 105 200 82
        Z
      `,
      offsetLines: `
        M35 135
        L65 111
        Z
        M145 135
        L200 83
        Z
      `,
      lengthLines: `
        M65 110
        L220 110
        Z
        M200 83
        L230 83
        Z
      `,
      wPos: { x: 25, y: 85 },
      hPos: { x: 67, y: 92 },
      lPos: { x: 200, y: 102 },
      oPos: { x: 94, y: 133 },
      dirPos: { x: 18, y: 150 },
    },

    left: {
      title: "Offset Left",
      top: `
        M70 50
        Q80 56 100 57
        Q208 56 218 70
        L155 73
        Q155 70 75 70
        Q40 68 21 50
        Z
      `,
      leftFace: `
        M218 70
        L155 73
        L155 112
        L218 109
        Z
      `,
      centerFace: `
        M155 73
        Q155 70 75 70
        Q40 68 21 50
        L21 50
        L21 80
        Q40 100 90 100
        Q150 103 155 112
        Z
      `,
      offsetLines: `
        M21 80
        L75 141
        Z
        M155 112
        L190 141
        Z
      `,
      lengthLines: `
        M0 112
        L155 112
        Z
        M0 80
        L21 80
        Z
      `,
      wPos: { x: 176, y: 86 },
      hPos: { x: 135, y: 96 },
      lPos: { x: 4, y: 102 },
      oPos: { x: 119, y: 140 },
      dirPos: { x: 18, y: 250 },
    },

    up: {
      title: "Offset Up",
      top: `
        M115 40
        Q130 36 150 87
        Q158 116 178 110
        L115 113
        Q103 110 101 90
        Q95 45 71 40
        Z
      `,
      leftFace: `
        M178 110
        L115 113
        L115 152
        L178 149
        Z
      `,
      centerFace: `
        M115 113
        Q103 110 101 90
        Q95 45 71 40
        L71 40
        L71 60
        Q76 58 80 80
        Q80 129 115 152
        Z
      `,
      offsetLines: `
        M31 20
        L71 60
        Z
        M31 70
        L115 152
        Z
      `,
      lengthLines: `
        M178 110
        L213 108
        Z
        M115 40
        L190 35
        Z
      `,
      wPos: { x: 140, y: 146 },
      hPos: { x: 180, y: 136 },
      lPos: { x: 178, y: 74 },
      oPos: { x: 32, y: 55 },
      dirPos: { x: 18, y: 150 },
    },

    down: {
      title: "Offset Down",
      centerFace: `
        M125 40
        Q90 45 68 108
        Q60 125 50 125
        L50 145
        Q70 149 100 100
        Q109 89 125 90
        Z
      `,
      leftFace: `
        M188 41
        L125 40
        L125 90
        L188 89
        Z
      `,
      top: `
        M50 145
        Q70 149 100 100
        Q109 89 125 90
        L188 89
        Q130 95 110 135
        Q105 145 95 145
        Z
      `,
      offsetLines: `
        M125 40
        L30 70
        Z
        M50 125
        L30 132
        Z
      `,
      lengthLines: `
        M188 89
        L208 89
        Z
        M100 145
        L208 145
        Z
      `,
      wPos: { x: 148, y: 36 },
      hPos: { x: 190, y: 70 },
      lPos: { x: 190, y: 124 },
      oPos: { x: 34, y: 104 },
      dirPos: { x: 18, y: 150 },
    },
  };

  const d = drawings[direction] || drawings.right;

  return (
    <div className={className}>
      <svg viewBox="0 0 220 160" className="w-full h-auto">
        <defs>
          <linearGradient id={`offset-front-${direction}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#747987" />
            <stop offset="100%" stopColor="#dadee6" />
          </linearGradient>

          <linearGradient id={`offset-side-${direction}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#8790a4" />
            <stop offset="100%" stopColor="#5e6679" />
          </linearGradient>

          <linearGradient id={`offset-top-${direction}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7e8695" />
            <stop offset="100%" stopColor="#7c8392" />
          </linearGradient>
        </defs>

        <text x="18" y="18" fontSize="12" fill="#374151">
          {d.title}
        </text>

        {/* top */}
        <path
          d={d.top}
          fill={`url(#offset-top-${direction})`}
          stroke="#374151"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* left side */}
        <path
          d={d.leftFace}
          fill={`url(#offset-side-${direction})`}
          stroke="#374151"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* center/front */}
        <path
          d={d.centerFace}
          fill={`url(#offset-front-${direction})`}
          stroke="#374151"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* right side */}
        <path
          d={d.rightFace}
          fill={`url(#offset-side-${direction})`}
          stroke="#374151"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* connector/front */}
        <path
          d={d.connectorFace}
          fill={`url(#offset-front-${direction})`}
          stroke="#374151"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* center/front */}
        <path
          d={d.offsetLines}
          fill={`url(#offset-front-${direction})`}
          stroke="#374151"
          strokeWidth="1"
          strokeLinejoin="round"
        />

        {/* center/front */}
        <path
          d={d.lengthLines}
          fill={`url(#offset-front-${direction})`}
          stroke="#374151"
          strokeWidth="1"
          strokeLinejoin="round"
        />

        {/* labels */}
        <text
          x={d.wPos.x}
          y={d.wPos.y}
          fontSize="16"
          fontWeight="700"
          fill="#b91c1c"
        >
          {width || "-"}
        </text>

        <text
          x={d.hPos.x}
          y={d.hPos.y}
          fontSize="16"
          fontWeight="700"
          fill="#b91c1c"
        >
          {height || "-"}
        </text>

        <text
          x={d.lPos.x}
          y={d.lPos.y}
          fontSize="14"
          fontWeight="600"
          fill="#374151"
        >
          {length || "-"}
        </text>

        <text
          x={d.oPos.x}
          y={d.oPos.y}
          fontSize="14"
          fontWeight="600"
          fill="#374151"
        >
          {offset || "-"}
        </text>

      </svg>
    </div>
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
  const innerCornerX = r;
  const innerCornerZ = r * Math.tan(theta / 2);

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

  return (
    <div className={className}>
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
  );
}

export { TransitionDrawing } from "./TransitionDrawing";

export function EndCupDrawing({
  width = "",
  height = "",
  className = "w-full max-w-sm",
}) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;

  return (
    <div className={className}>
      <svg
        viewBox="0 0 220 220"
        className="w-full h-auto border rounded-xl bg-white"
      >
        <rect
          x="40"
          y="40"
          width="140"
          height="140"
          fill="#F9FAFB"
          stroke="#111827"
          strokeWidth="2"
        />

        <text x="110" y="30" textAnchor="middle" fontSize="14">
          End Cup
        </text>

        <text x="110" y="200" textAnchor="middle" fontSize="12">
          {w} × {h}
        </text>
      </svg>
    </div>
  );
}