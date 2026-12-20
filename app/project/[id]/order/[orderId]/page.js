"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { db } from "../../../../../lib/firebase";
import { collection, doc, getDoc, getDocs, updateDoc, increment,} from "firebase/firestore";
import {
  OffsetDrawing,
  ElbowDrawing,
  TransitionDrawing,
  StraightDrawing,
  EndCupDrawing,
  TakeoffDrawing,
} from "../../../../../components/FittingDrawings";
import {
  StraightFlatPattern,
  ElbowFlatPattern,
  TransitionFlatPattern,
  OffsetFlatPattern,
  EndCupFlatPattern,
  TakeoffFlatPattern,
} from "../../../../../components/FabricationDrawings";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import * as htmlToImage from "html-to-image";
import { createRoot } from "react-dom/client";
import AuthGuard, { useAuthUser } from "@/components/AuthGuard";
import {
  STRAIGHT_FLANGE_OPTIONS,
  getStraightFlangeLabel,
  getStraightFlanges,
  normalizeStraightFlange,
} from "../../../../../lib/hvac-geometry";

const TRUNK_PIECE_FEET = 4;
const SHORT_PIECE_MAX_INCHES = 48;

const TAKEOFF_TYPE_LABELS = {
  straight: "Straight Tap",
  shoe: "Shoe Tap",
  radius: "Radius Tap",
};

const TAKEOFF_CONNECTION_LABELS = {
  notched: "Notched Tabs",
  flanged: "Flanged Tap",
};

function normalizeTakeoffType(value) {
  return value === "shoe" || value === "radius" ? value : "straight";
}

function normalizeTakeoffConnection(value) {
  return value === "flanged" ? "flanged" : "notched";
}

function getTakeoffTypeLabel(value) {
  return TAKEOFF_TYPE_LABELS[normalizeTakeoffType(value)];
}

function getTakeoffConnectionLabel(value) {
  return TAKEOFF_CONNECTION_LABELS[normalizeTakeoffConnection(value)];
}

function getTodayDate() {
  return new Date().toISOString().split("T")[0];
}

function getStraightOrderMode(item) {
  return item?.straightOrderMode === "trunk" ? "trunk" : "short";
}

function getTrunkPieces(feetValue) {
  if (feetValue === "" || feetValue === undefined || feetValue === null) {
    return "";
  }
  const feet = Number(feetValue);
  if (!Number.isFinite(feet) || feet <= 0) return "";
  return Math.round((feet / TRUNK_PIECE_FEET) * 10000) / 10000;
}

function validateStraightDimensions(item) {
  if (item.type !== "straight") {
    return { isValid: true, message: "" };
  }

  const width = Number(item.width) || 0;
  const height = Number(item.height) || 0;
  if (width <= 0 || height <= 0) {
    return { isValid: false, message: "Enter straight Width and Height greater than 0." };
  }

  const mode = getStraightOrderMode(item);
  if (mode === "trunk") {
    const feet = Number(item.trunkFeet);
    if (!Number.isFinite(feet) || feet <= 0) {
      return { isValid: false, message: "Enter total trunk length in feet." };
    }
    if (Math.abs(feet % TRUNK_PIECE_FEET) > 1e-9) {
      return {
        isValid: false,
        message: "Trunk length must be a multiple of 4 feet (one piece = 4 ft).",
      };
    }
    return { isValid: true, message: "" };
  }

  const inches = Number(item.length);
  if (!Number.isFinite(inches) || inches <= 0) {
    return { isValid: false, message: "Enter short piece length in inches." };
  }
  if (inches > SHORT_PIECE_MAX_INCHES) {
    return {
      isValid: false,
      message: "Short piece length cannot exceed 4 feet (48 inches).",
    };
  }

  return { isValid: true, message: "" };
}

function getStraightDetailsText(item) {
  const mode = getStraightOrderMode(item);
  const width = item.width || "-";
  const height = item.height || "-";
  const flanges = getStraightFlanges(item);

  if (mode === "trunk") {
    const quantity = Number(item.quantity) || 1;
    const feet =
      item.trunkFeet !== undefined && item.trunkFeet !== ""
        ? Number(item.trunkFeet)
        : quantity * TRUNK_PIECE_FEET;
    return `W:${width} H:${height} Total:${feet} ft (${quantity} × 4 ft) | Flange: ${getStraightFlangeLabel(
      flanges.end
    )}`;
  }

  return `W:${width} H:${height} L:${item.length || "-"} in | Start: ${getStraightFlangeLabel(
    flanges.start
  )} | End: ${getStraightFlangeLabel(flanges.end)}`;
}

function getAutoElbowBendType(width, height) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;

  return h >= w ? "short" : "long";
}

function getStatusClasses(status) {
  if (status === "Done") {
    return "bg-green-100 text-green-700 border-green-200";
  }

  if (status === "In Progress") {
    return "bg-yellow-100 text-yellow-700 border-yellow-200";
  }

  return "bg-blue-100 text-blue-700 border-blue-200";
}

function getTransitionDetailsText(item) {
  const flangeIn = normalizeStraightFlange(item?.flangeIn);
  const flangeOut = normalizeStraightFlange(item?.flangeOut);
  return `IN:${item.width1 || "-"}x${item.height1 || "-"} OUT:${item.width2 || "-"}x${item.height2 || "-"} L:${item.length || "-"} | OUT Shift X:${item.outShiftX ?? 0} Y:${item.outShiftY ?? 0} | Flanges IN:${getStraightFlangeLabel(flangeIn)} OUT:${getStraightFlangeLabel(flangeOut)}`;
}

function getElbowDetailsText(item) {
  const flangeIn = normalizeStraightFlange(item?.flangeIn);
  const flangeOut = normalizeStraightFlange(item?.flangeOut);
  return `W:${item.width || "-"} H:${item.height || "-"} Throat:${item.radius || "-"} A:${item.angle || "-"} | Flanges IN:${getStraightFlangeLabel(flangeIn)} OUT:${getStraightFlangeLabel(flangeOut)}`;
}

function getOffsetDetailsText(item) {
  const flangeIn = normalizeStraightFlange(item?.flangeIn);
  const flangeOut = normalizeStraightFlange(item?.flangeOut);
  return `W:${item.width || "-"} H:${item.height || "-"} L:${item.length || "-"} O:${item.offset || "-"} Dir:${item.direction || "-"} | Flanges IN:${getStraightFlangeLabel(flangeIn)} OUT:${getStraightFlangeLabel(flangeOut)}`;
}

function getTakeoffDetailsText(item) {
  const flange = normalizeStraightFlange(item?.flange);
  return `W:${item.width || "-"} H:${item.height || "-"} L:${item.length || "-"} | Type:${getTakeoffTypeLabel(item.takeoffType)} | Trunk:${getTakeoffConnectionLabel(item.trunkConnection)} | Flange:${getStraightFlangeLabel(flange)}`;
}

function toExcelNumber(value) {
  if (value === "" || value === null || value === undefined) return "";
  const num = Number(value);
  return Number.isFinite(num) ? num : value;
}

function getElbowOrOffsetGauge(item) {
  const dims =
    item.type === "transition"
      ? [item.width1, item.height1, item.width2, item.height2]
      : [item.width, item.height];
  const maxDim = Math.max(
    ...dims
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 0),
    0
  );
  if (maxDim <= 0) return "";
  if (maxDim <= 12) return "26ga";
  if (maxDim <= 26) return "24ga";
  return "22ga";
}

function buildOrderExcelRows(items) {
  const header = [
    "QTY (ft or each)",
    "TYPE",
    "GA",
    "W (in)",
    "H (in)",
    "W2 (in)",
    "H2 (in)",
    "LENGTH (in)",
    "THROAT (in)",
    "END 1",
    "END 2",
    "INSUL",
  ];

  const rows = items.map((item) => {
    const typeLabel =
      item.type === "straight"
        ? "Straight"
        : item.type === "elbow"
        ? "Elbow"
        : item.type === "transition"
        ? "Transition"
        : item.type === "offset"
        ? "Offset"
        : item.type === "endcup"
        ? "End Cup"
        : item.type === "takeoff"
        ? "Takeoff"
        : item.type || "";
    const insulated = item.insulated ? "Y" : "N";
    const ga = getElbowOrOffsetGauge(item);

    if (item.type === "straight") {
      const mode = getStraightOrderMode(item);
      const flanges = getStraightFlanges(item);
      const isTrunk = mode === "trunk";
      const qty = isTrunk
        ? item.trunkFeet !== undefined && item.trunkFeet !== ""
          ? Number(item.trunkFeet)
          : (Number(item.quantity) || 1) * TRUNK_PIECE_FEET
        : Number(item.quantity) || 1;
      const length = isTrunk
        ? Number(item.length) || TRUNK_PIECE_FEET * 12
        : toExcelNumber(item.length);

      return [
        qty,
        typeLabel,
        ga,
        toExcelNumber(item.width),
        toExcelNumber(item.height),
        toExcelNumber(item.width),
        toExcelNumber(item.height),
        length,
        "",
        getStraightFlangeLabel(flanges.start),
        getStraightFlangeLabel(flanges.end),
        insulated,
      ];
    }

    if (item.type === "elbow") {
      const flangeIn = normalizeStraightFlange(item.flangeIn);
      const flangeOut = normalizeStraightFlange(item.flangeOut);
      return [
        Number(item.quantity) || 1,
        typeLabel,
        ga,
        toExcelNumber(item.width),
        toExcelNumber(item.height),
        toExcelNumber(item.width),
        toExcelNumber(item.height),
        "",
        toExcelNumber(item.radius),
        getStraightFlangeLabel(flangeIn),
        getStraightFlangeLabel(flangeOut),
        insulated,
      ];
    }

    if (item.type === "transition") {
      const flangeIn = normalizeStraightFlange(item.flangeIn);
      const flangeOut = normalizeStraightFlange(item.flangeOut);
      return [
        Number(item.quantity) || 1,
        typeLabel,
        ga,
        toExcelNumber(item.width1),
        toExcelNumber(item.height1),
        toExcelNumber(item.width2),
        toExcelNumber(item.height2),
        toExcelNumber(item.length),
        "",
        getStraightFlangeLabel(flangeIn),
        getStraightFlangeLabel(flangeOut),
        insulated,
      ];
    }

    if (item.type === "offset") {
      const flangeIn = normalizeStraightFlange(item.flangeIn);
      const flangeOut = normalizeStraightFlange(item.flangeOut);
      return [
        Number(item.quantity) || 1,
        typeLabel,
        ga,
        toExcelNumber(item.width),
        toExcelNumber(item.height),
        toExcelNumber(item.width),
        toExcelNumber(item.height),
        toExcelNumber(item.length),
        "",
        getStraightFlangeLabel(flangeIn),
        getStraightFlangeLabel(flangeOut),
        insulated,
      ];
    }

    if (item.type === "takeoff") {
      const flange = normalizeStraightFlange(item.flange);
      return [
        Number(item.quantity) || 1,
        typeLabel,
        ga,
        toExcelNumber(item.width),
        toExcelNumber(item.height),
        toExcelNumber(item.width),
        toExcelNumber(item.height),
        toExcelNumber(item.length),
        "",
        getStraightFlangeLabel(flange),
        getTakeoffConnectionLabel(item.trunkConnection),
        insulated,
      ];
    }

    if (item.type === "endcup") {
      return [
        Number(item.quantity) || 1,
        typeLabel,
        ga,
        toExcelNumber(item.width),
        toExcelNumber(item.height),
        "",
        "",
        "",
        "",
        "",
        "",
        insulated,
      ];
    }

    return [
      Number(item.quantity) || 1,
      typeLabel,
      ga,
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      insulated,
    ];
  });

  return [header, ...rows];
}

function createEmptyItem(type) {
  const base = {
    id: crypto.randomUUID(),
    type,
    name: "",
    quantity: 1,
    insulated: false,
    createdAt: Date.now(),
  };

  if (type === "straight") {
    return {
      ...base,
      name: "Straight",
      straightOrderMode: "trunk",
      width: "",
      height: "",
      trunkFeet: "",
      length: "",
      flangeStart: "sd",
      flangeEnd: "sd",
    };
  }

    if (type === "elbow") {
    return {
        ...base,
        name: "Elbow",
        width: "",
        height: "",
        radius: "",
        angle: "90",
        flangeIn: "sd",
        flangeOut: "sd",
    };
    }

  if (type === "transition") {
    return {
      ...base,
      name: "Transition",
      width1: "",
      height1: "",
      width2: "",
      height2: "",
      length: "16",
      justification: "center",
      outShiftX: 0,
      outShiftY: 0,
      flangeIn: "sd",
      flangeOut: "sd",
    };
  }

  if (type === "takeoff") {
    return {
      ...base,
      name: "Takeoff",
      width: "",
      height: "",
      length: "",
      takeoffType: "straight",
      trunkConnection: "notched",
      flange: "sd",
    };
  }

  if (type === "endcup") {
    return {
        ...base,
        name: "End Cup",
        width: "",
        height: "",
        flange: "1",
    };
  }

  return {
    ...base,
    name: "Offset",
    width: "",
    height: "",
    length: "",
    offset: "",
    direction: "right",
    flangeIn: "sd",
    flangeOut: "sd",
  };
}

function FittingDrawing({ item }) {
  if (item.type === "straight") {
    const straightLength =
      getStraightOrderMode(item) === "trunk"
        ? TRUNK_PIECE_FEET * 12
        : item.length;
    return (
      <StraightDrawing
        width={item.width}
        height={item.height}
        length={straightLength}
        className="w-full"
      />
    );
  }

  if (item.type === "elbow") {
    return (
      <ElbowDrawing
        bendType={getAutoElbowBendType(item.width, item.height)}
        width={item.width}
        height={item.height}
        radius={item.radius}
        angle={item.angle}
        className="w-full"
      />
    );
  }

  if (item.type === "transition") {
    return (
      <TransitionDrawing
        justification={item.justification}
        width1={item.width1}
        height1={item.height1}
        width2={item.width2}
        height2={item.height2}
        length={item.length}
        outShiftX={item.outShiftX ?? 0}
        outShiftY={item.outShiftY ?? 0}
        className="w-full"
      />
    );
  }

  if (item.type === "offset") {
    return (
      <OffsetDrawing
        direction={item.direction}
        width={item.width}
        height={item.height}
        length={item.length}
        offset={item.offset}
        className="w-full"
      />
    );
  }

  if (item.type === "takeoff") {
    return (
      <TakeoffDrawing
        width={item.width}
        height={item.height}
        length={item.length}
        takeoffType={item.takeoffType}
        trunkConnection={item.trunkConnection}
        flange={item.flange}
        className="w-full"
      />
    );
  }

  if (item.type === "endcup") {
    return (
      <EndCupDrawing
        width={item.width}
        height={item.height}
        flange={item.flange}
        className="w-full"
      />
    );
  }

  return null;
}

function FittingFlatPattern({ item }) {
  if (item.type === "straight") {
    const straightLength =
      getStraightOrderMode(item) === "trunk"
        ? TRUNK_PIECE_FEET * 12
        : item.length;
    return (
      <StraightFlatPattern
        width={item.width}
        height={item.height}
        length={straightLength}
        flangeStart={getStraightFlanges(item).start}
        flangeEnd={getStraightFlanges(item).end}
        className="w-full"
      />
    );
  }

  if (item.type === "elbow") {
    return (
      <ElbowFlatPattern
        width={item.width}
        height={item.height}
        radius={item.radius}
        angle={item.angle}
        bendType={getAutoElbowBendType(item.width, item.height)}
        flangeIn={normalizeStraightFlange(item.flangeIn)}
        flangeOut={normalizeStraightFlange(item.flangeOut)}
        className="w-full"
      />
    );
  }

  if (item.type === "transition") {
    return (
      <TransitionFlatPattern
        justification={item.justification}
        width1={item.width1}
        height1={item.height1}
        width2={item.width2}
        height2={item.height2}
        length={item.length}
        outShiftX={item.outShiftX ?? 0}
        outShiftY={item.outShiftY ?? 0}
        flangeIn={normalizeStraightFlange(item.flangeIn)}
        flangeOut={normalizeStraightFlange(item.flangeOut)}
        className="w-full"
      />
    );
  }

  if (item.type === "offset") {
    return (
      <OffsetFlatPattern
        direction={item.direction}
        width={item.width}
        height={item.height}
        length={item.length}
        offset={item.offset}
        flangeIn={normalizeStraightFlange(item.flangeIn)}
        flangeOut={normalizeStraightFlange(item.flangeOut)}
        className="w-full"
      />
    );
  }

  if (item.type === "takeoff") {
    return (
      <TakeoffFlatPattern
        width={item.width}
        height={item.height}
        length={item.length}
        takeoffType={item.takeoffType}
        trunkConnection={item.trunkConnection}
        flange={item.flange}
        className="w-full"
      />
    );
  }

  if (item.type === "endcup") {
    return (
      <EndCupFlatPattern
        width={item.width}
        height={item.height}
        flange={item.flange}
      />
    );
  }

  return null;
}

function validateTakeoffDimensions(item) {
  if (item.type !== "takeoff") {
    return { isValid: true, message: "" };
  }
  const width = Number(item.width) || 0;
  const height = Number(item.height) || 0;
  const length = Number(item.length) || 0;
  if (width <= 0 || height <= 0) {
    return {
      isValid: false,
      message: "Enter Takeoff Width and Height greater than 0.",
    };
  }
  if (!Number.isFinite(length) || length <= 0) {
    return {
      isValid: false,
      message: "Enter Takeoff Length greater than 0.",
    };
  }
  return { isValid: true, message: "" };
}

function validateOffsetDimensions(item) {
  if (item.type !== "offset") {
    return { isValid: true, message: "" };
  }

  const direction = item.direction || "right";
  const width = Number(item.width) || 0;
  const height = Number(item.height) || 0;
  const length = Number(item.length) || 0;
  const offset = Number(item.offset) || 0;

  if (!Number.isFinite(offset) || offset <= 0) {
    return {
      isValid: false,
      message: "Offset must be greater than 0.",
    };
  }

  if (direction === "right" || direction === "left") {
    if (length < offset + width) {
      return {
        isValid: false,
        message:
          "For Offset Right/Left, Length must be greater than or equal to Offset + Width.",
      };
    }
  }

  if (direction === "up" || direction === "down") {
    if (length < offset + height) {
      return {
        isValid: false,
        message:
          "For Offset Up/Down, Length must be greater than or equal to Offset + Height.",
      };
    }
  }

  return { isValid: true, message: "" };
}

function FabricationDrawingForPdf({ item }) {
  if (item.type === "straight") {
    const flanges = getStraightFlanges(item);
    return (
      <StraightFlatPattern
        width={item.width}
        height={item.height}
        length={item.length}
        flangeStart={flanges.start}
        flangeEnd={flanges.end}
        className="w-[900px]"
      />
    );
  }

  if (item.type === "elbow") {
    return (
      <ElbowFlatPattern
        width={item.width}
        height={item.height}
        radius={item.radius}
        angle={item.angle}
        bendType={item.bendType}
        flangeIn={normalizeStraightFlange(item.flangeIn)}
        flangeOut={normalizeStraightFlange(item.flangeOut)}
        className="w-[900px]"
      />
    );
  }

  if (item.type === "transition") {
    return (
      <TransitionFlatPattern
        justification={item.justification}
        width1={item.width1}
        height1={item.height1}
        width2={item.width2}
        height2={item.height2}
        length={item.length}
        outShiftX={item.outShiftX ?? 0}
        outShiftY={item.outShiftY ?? 0}
        flangeIn={normalizeStraightFlange(item.flangeIn)}
        flangeOut={normalizeStraightFlange(item.flangeOut)}
        className="w-[900px]"
      />
    );
  }

  if (item.type === "offset") {
    return (
      <OffsetFlatPattern
        direction={item.direction}
        width={item.width}
        height={item.height}
        length={item.length}
        offset={item.offset}
        flangeIn={normalizeStraightFlange(item.flangeIn)}
        flangeOut={normalizeStraightFlange(item.flangeOut)}
        className="w-[900px]"
      />
    );
  }

  if (item.type === "takeoff") {
    return (
      <TakeoffFlatPattern
        width={item.width}
        height={item.height}
        length={item.length}
        takeoffType={item.takeoffType}
        trunkConnection={item.trunkConnection}
        flange={item.flange}
        className="w-[900px]"
      />
    );
  }

  if (item.type === "endcup") {
    return (
        <EndCupFlatPattern
        width={item.width}
        height={item.height}
        flange={item.flange}
        className="w-[900px]"
        />
    );
  }

  return <div>Unsupported drawing</div>;
}

async function renderDrawingToPng(item) {
  const container = document.createElement("div");
  container.style.position = "fixed";
  container.style.left = "-10000px";
  container.style.top = "0";
  container.style.width = "950px";
  container.style.background = "white";
  container.style.padding = "16px";
  container.style.zIndex = "-1";
  document.body.appendChild(container);

  const root = createRoot(container);
  root.render(<FabricationDrawingForPdf item={item} />);

  await new Promise((resolve) => setTimeout(resolve, 500));

  const svgNode = container.querySelector("svg");
  if (!svgNode) {
    root.unmount();
    document.body.removeChild(container);
    throw new Error("SVG not found in rendered drawing.");
  }

  const dataUrl = await htmlToImage.toPng(svgNode, {
    cacheBust: true,
    pixelRatio: 2,
    backgroundColor: "#ffffff",
  });

  root.unmount();
  document.body.removeChild(container);

  return dataUrl;
}

function OrderPageContent() {
  const params = useParams();
  const router = useRouter();
  const { user, profile } = useAuthUser();

  const projectId = Array.isArray(params.id) ? params.id[0] : params.id;
  const orderId = Array.isArray(params.orderId) ? params.orderId[0] : params.orderId;
  const isAdmin = profile?.role === "admin";

  const [order, setOrder] = useState(null);
  const [isLoadingOrder, setIsLoadingOrder] = useState(true);
  const [orderNotFound, setOrderNotFound] = useState(false);
  const [orderAccessDenied, setOrderAccessDenied] = useState(false);
  const [notesValue, setNotesValue] = useState("");
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [isSavingNotes, setIsSavingNotes] = useState(false);

  const [showItemModal, setShowItemModal] = useState(false);
  const [itemType, setItemType] = useState("straight");
  const [newItem, setNewItem] = useState(createEmptyItem("straight"));
  const [isSavingItem, setIsSavingItem] = useState(false);
  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const [expandedDrawingId, setExpandedDrawingId] = useState(null);
  const [expandedFlatPatternId, setExpandedFlatPatternId] = useState(null);
  const [showItemModalFlatPattern, setShowItemModalFlatPattern] = useState(false);
  const [editingItemId, setEditingItemId] = useState(null);
  const [foremanNameValue, setForemanNameValue] = useState("");

useEffect(() => {
  if (!projectId || !orderId) {
    console.log("Missing params", { projectId, orderId });
    setIsLoadingOrder(false);
    setOrderNotFound(true);
    return;
  }
  if (!user?.uid) return;

  let isMounted = true;

  const run = async () => {
    try {
      setIsLoadingOrder(true);
      setOrderNotFound(false);
      setOrderAccessDenied(false);

      console.log("Looking for order:", {
        projectId,
        orderId,
        path: `projects/${projectId}/orders/${orderId}`,
      });

      const projectSnap = await getDoc(doc(db, "projects", projectId));
      if (!isAdmin) {
        if (!projectSnap.exists() || projectSnap.data().ownerId !== user.uid) {
          if (!isMounted) return;
          setOrder(null);
          setOrderAccessDenied(true);
          setOrderNotFound(false);
          setIsLoadingOrder(false);
          return;
        }
      }

      const orderRef = doc(db, "projects", projectId, "orders", orderId);
      const docSnap = await getDoc(orderRef);

      console.log("Direct getDoc exists:", docSnap.exists());
      console.log("Direct getDoc data:", docSnap.exists() ? docSnap.data() : null);

      const ordersRef = collection(db, "projects", projectId, "orders");
      const listSnap = await getDocs(ordersRef);

      console.log(
        "Orders in collection:",
        listSnap.docs.map((d) => ({ id: d.id, data: d.data() }))
      );

      const found = listSnap.docs.find((d) => d.id === orderId);

      if (!isMounted) return;

      if (!found) {
        console.log("Order NOT found by id in collection", orderId);
        setOrder(null);
        setOrderNotFound(true);
        setIsLoadingOrder(false);
        return;
      }

      const data = {
        id: found.id,
        ...found.data(),
      };

      console.log("Order FOUND:", data);

      setOrder(data);
      setNotesValue(data.notes || "");
      setForemanNameValue(data.foremanName || "");
      setOrderNotFound(false);
      setIsLoadingOrder(false);
    } catch (error) {
      console.error("Error loading order:", error);

      if (!isMounted) return;

      setOrder(null);
      if (error?.code === "permission-denied") {
        setOrderAccessDenied(true);
        setOrderNotFound(false);
      } else {
        setOrderNotFound(true);
      }
      setIsLoadingOrder(false);
    }
  };

  run();

  return () => {
    isMounted = false;
  };
}, [projectId, orderId, user?.uid, isAdmin]);


  const items = useMemo(() => {
    if (!order?.items || !Array.isArray(order.items)) return [];
    return order.items;
  }, [order]);

  const totalQuantity = useMemo(() => {
    return items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  }, [items]);

  const handleUpdateOrderStatus = async (newStatus) => {
    if (!order) return;

    try {
      await updateDoc(doc(db, "projects", projectId, "orders", orderId), {
        status: newStatus,
      });

      setOrder((prev) => ({
        ...prev,
        status: newStatus,
      }));
    } catch (error) {
      console.error("Error updating order status:", error);
      alert("Failed to update order status");
    }
  };

  const handleSaveNotes = async () => {
    if (!order) return;

    setIsSavingNotes(true);

    try {
      await updateDoc(doc(db, "projects", projectId, "orders", orderId), {
        notes: notesValue.trim(),
        foremanName: foremanNameValue.trim(),
      });

      setOrder((prev) => ({
        ...prev,
        notes: notesValue.trim(),
        foremanName: foremanNameValue.trim(),
      }));

      setIsEditingNotes(false);
    } catch (error) {
      console.error("Error saving notes:", error);
      alert("Failed to save notes");
    } finally {
      setIsSavingNotes(false);
    }
  };

 const handleSaveItem = async () => {
  if (!order) return;

    const preparedItem = {
    ...newItem,
    quantity: Number(newItem.quantity) || 1,
    ...(newItem.type === "elbow"
        ? {
            bendType: getAutoElbowBendType(newItem.width, newItem.height),
        }
        : {}),
    };

    if (preparedItem.type === "straight") {
      const mode = getStraightOrderMode(preparedItem);
      const straightValidation = validateStraightDimensions(preparedItem);
      if (!straightValidation.isValid) {
        alert(straightValidation.message);
        return;
      }

      if (mode === "trunk") {
        const feet = Number(preparedItem.trunkFeet);
        const trunkFlange = normalizeStraightFlange(preparedItem.flangeStart);
        preparedItem.straightOrderMode = "trunk";
        preparedItem.trunkFeet = feet;
        preparedItem.length = TRUNK_PIECE_FEET * 12;
        preparedItem.quantity = feet / TRUNK_PIECE_FEET;
        preparedItem.flangeStart = trunkFlange;
        preparedItem.flangeEnd = trunkFlange;
      } else {
        preparedItem.straightOrderMode = "short";
        preparedItem.trunkFeet = "";
        preparedItem.length = Number(preparedItem.length);
        preparedItem.quantity = Number(preparedItem.quantity) || 1;
        preparedItem.flangeStart = normalizeStraightFlange(
          preparedItem.flangeStart
        );
        preparedItem.flangeEnd = normalizeStraightFlange(preparedItem.flangeEnd);
      }
    }

    if (preparedItem.type === "transition") {
      preparedItem.flangeIn = normalizeStraightFlange(preparedItem.flangeIn);
      preparedItem.flangeOut = normalizeStraightFlange(preparedItem.flangeOut);
      preparedItem.outShiftX = Number(preparedItem.outShiftX) || 0;
      preparedItem.outShiftY = Number(preparedItem.outShiftY) || 0;
    }

    if (preparedItem.type === "elbow") {
      preparedItem.flangeIn = normalizeStraightFlange(preparedItem.flangeIn);
      preparedItem.flangeOut = normalizeStraightFlange(preparedItem.flangeOut);
    }

    if (preparedItem.type === "offset") {
      preparedItem.flangeIn = normalizeStraightFlange(preparedItem.flangeIn);
      preparedItem.flangeOut = normalizeStraightFlange(preparedItem.flangeOut);
    }

    if (preparedItem.type === "takeoff") {
      preparedItem.takeoffType = normalizeTakeoffType(preparedItem.takeoffType);
      preparedItem.trunkConnection = normalizeTakeoffConnection(
        preparedItem.trunkConnection
      );
      preparedItem.flange = normalizeStraightFlange(preparedItem.flange);
    }

  const takeoffValidation = validateTakeoffDimensions(preparedItem);
  if (!takeoffValidation.isValid) {
    alert(takeoffValidation.message);
    return;
  }

  const offsetValidation = validateOffsetDimensions(preparedItem);

  if (!offsetValidation.isValid) {
    alert(offsetValidation.message);
    return;
  }

  setIsSavingItem(true);

  try {
    let nextItems = [];
    const previousItem = editingItemId
      ? items.find((item) => item.id === editingItemId)
      : null;

    if (editingItemId) {
      nextItems = items.map((item) =>
        item.id === editingItemId ? { ...preparedItem, id: editingItemId } : item
      );
    } else {
      nextItems = [...items, preparedItem];
    }

    await updateDoc(doc(db, "projects", projectId, "orders", orderId), {
      items: nextItems,
    });

    const quantityDelta =
      preparedItem.quantity - (Number(previousItem?.quantity) || 0);
    if (!editingItemId) {
        await updateDoc(doc(db, "projects", projectId), {
            itemsCount: increment(preparedItem.quantity),
        });
    } else if (quantityDelta !== 0) {
        await updateDoc(doc(db, "projects", projectId), {
            itemsCount: increment(quantityDelta),
        });
    }

    setOrder((prev) => ({
      ...prev,
      items: nextItems,
    }));

    setShowItemModal(false);
    setShowItemModalFlatPattern(false);
    setEditingItemId(null);
    setItemType("straight");
    setNewItem(createEmptyItem("straight"));
  } catch (error) {
    console.error("Error saving item:", error);
    alert("Failed to save item");
  } finally {
    setIsSavingItem(false);
  }
};

  const handleDeleteItem = async (itemId) => {
    if (!order) return;

    try {
      const targetItem = items.find((item) => item.id === itemId);
      const nextItems = items.filter((item) => item.id !== itemId);

      await updateDoc(doc(db, "projects", projectId, "orders", orderId), {
        items: nextItems,
      });

      await updateDoc(doc(db, "projects", projectId), {
        itemsCount: increment(-(Number(targetItem?.quantity) || 1)),
      });

      setOrder((prev) => ({
        ...prev,
        items: nextItems,
      }));
    } catch (error) {
      console.error("Error deleting item:", error);
      alert("Failed to delete item");
    }
  };

    const handleEditItem = (item) => {
        setEditingItemId(item.id);
        setItemType(item.type);
        const straightFlanges =
          item.type === "straight"
            ? getStraightFlanges(item)
            : { start: "sd", end: "sd" };
        setNewItem({
            ...item,
            quantity: item.quantity || 1,
            insulated: !!item.insulated,
            ...(item.type === "straight"
                ? {
                    straightOrderMode: getStraightOrderMode(item),
                    trunkFeet:
                      item.trunkFeet !== undefined && item.trunkFeet !== ""
                        ? item.trunkFeet
                        : getStraightOrderMode(item) === "trunk"
                        ? (Number(item.quantity) || 1) * TRUNK_PIECE_FEET
                        : "",
                    flangeStart: straightFlanges.start,
                    flangeEnd: straightFlanges.end,
                }
                : {}),
            ...(item.type === "transition"
                ? {
                    outShiftX: item.outShiftX ?? 0,
                    outShiftY: item.outShiftY ?? 0,
                }
                : {}),
            ...(item.type === "takeoff"
                ? {
                    takeoffType: normalizeTakeoffType(item.takeoffType),
                    trunkConnection: normalizeTakeoffConnection(item.trunkConnection),
                    flange: normalizeStraightFlange(item.flange),
                }
                : {}),
            ...(item.type === "transition" ||
            item.type === "elbow" ||
            item.type === "offset"
                ? {
                    flangeIn: normalizeStraightFlange(item.flangeIn),
                    flangeOut: normalizeStraightFlange(item.flangeOut),
                }
                : {}),
        });
        setShowItemModalFlatPattern(false);
        setShowItemModal(true);
    };

  const updateNewItemField = (field, value) => {
    setNewItem((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleStraightModeChange = (mode) => {
    setNewItem((prev) => {
      if (getStraightOrderMode(prev) === mode) return prev;
      const flange = normalizeStraightFlange(prev.flangeStart);
      if (mode === "trunk") {
        return {
          ...prev,
          straightOrderMode: "trunk",
          trunkFeet: "",
          length: TRUNK_PIECE_FEET * 12,
          quantity: "",
          flangeStart: flange,
          flangeEnd: flange,
        };
      }
      return {
        ...prev,
        straightOrderMode: "short",
        trunkFeet: "",
        length: "",
        quantity: 1,
        flangeStart: flange,
        flangeEnd: normalizeStraightFlange(prev.flangeEnd ?? flange),
      };
    });
  };

if (isLoadingOrder) {
  return (
    <main className="w-full max-w-screen-sm mx-auto px-4 py-4 bg-white text-gray-900 min-h-screen">
      <button
        onClick={() => router.push(`/project/${projectId}`)}
        className="mb-4 text-blue-700 font-medium hover:underline"
      >
        ← Back to Project
      </button>

      <p className="text-gray-900">Loading order...</p>
    </main>
  );
}

if (orderAccessDenied) {
  return (
    <main className="w-full max-w-screen-sm mx-auto px-4 py-4 bg-white text-gray-900 min-h-screen">
      <button
        onClick={() => router.push("/")}
        className="mb-4 text-blue-700 font-medium hover:underline"
      >
        ← Back to Projects
      </button>

      <p className="text-red-700 font-medium">
        Access denied. You can only view orders from your own projects.
      </p>
    </main>
  );
}

if (orderNotFound) {
  return (
    <main className="w-full max-w-screen-sm mx-auto px-4 py-4 bg-white text-gray-900 min-h-screen">
      <button
        onClick={() => router.push(`/project/${projectId}`)}
        className="mb-4 text-blue-700 font-medium hover:underline"
      >
        ← Back to Project
      </button>

      <p className="text-red-700">Order not found.</p>
    </main>
  );
}

const handleSaveOrderPdf = async () => {
  if (!order) return;

  const pdf = new jsPDF("p", "mm", "a4");
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 14;

  pdf.setFontSize(18);
  pdf.text(order.name || "Order", margin, 18);

  pdf.setFontSize(11);
  pdf.text(`Date: ${order.date || "-"}`, margin, 28);
  pdf.text(`Customer: ${order.foremanName || "-"}`, margin, 35);
  pdf.text(`Status: ${order.status || "Active"}`, margin, 42);

  const notesText = pdf.splitTextToSize(`Notes: ${order.notes || "-"}`, 180);
  pdf.text(notesText, margin, 52);

  let currentY = 52 + notesText.length * 6 + 6;

  autoTable(pdf, {
    startY: currentY,
    head: [["Item", "Type", "Qty", "Insulated", "Details"]],
    body: items.map((item, index) => [
      `${index + 1}. ${item.name || item.type || "-"}`,
      item.type || "-",
      String(item.quantity || 1),
      item.insulated ? "Yes" : "No",
      item.type === "straight"
        ? getStraightDetailsText(item)
        : item.type === "elbow"
        ? getElbowDetailsText(item)
        : item.type === "transition"
        ? getTransitionDetailsText(item)
        : item.type === "offset"
        ? getOffsetDetailsText(item)
        : item.type === "endcup"
        ? `W:${item.width || "-"} H:${item.height || "-"}`
        : item.type === "takeoff"
        ? getTakeoffDetailsText(item)
        : "-",
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [37, 99, 235] },
  });

  currentY = (pdf.lastAutoTable?.finalY || currentY) + 8;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];

    if (currentY > pageHeight - 90) {
      pdf.addPage();
      currentY = 20;
    }

    pdf.setFontSize(12);
    pdf.text(
      `${i + 1}. ${item.name || item.type || "Item"} Drawing`,
      margin,
      currentY
    );
    currentY += 4;

    try {
      const dataUrl = await renderDrawingToPng(item);

      const img = new Image();
      img.src = dataUrl;

      await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      });

    const imgWidth = pageWidth - margin * 2;
    const ratio = img.height / img.width;
    const imgHeight = imgWidth * ratio;

      if (currentY + imgHeight > pageHeight - 10) {
        pdf.addPage();
        currentY = 20;
      }

      pdf.addImage(dataUrl, "PNG", margin, currentY, imgWidth, imgHeight);
      currentY += imgHeight + 10;
    } catch (error) {
      console.error("Failed to render drawing for PDF:", error);
      pdf.setFontSize(10);
      pdf.text("Drawing could not be rendered.", margin, currentY + 8);
      currentY += 16;
    }
  }

  pdf.save(`${(order.name || "order").replace(/\s+/g, "_")}.pdf`);
};

const handleSendOrderEmail = () => {
  if (!order) return;

  const subject = encodeURIComponent(`Order: ${order.name || "Order"}`);

  const body = encodeURIComponent(
    [
      `Order: ${order.name || "-"}`,
      `Date: ${order.date || "-"}`,
      `Customer: ${order.foremanName || "-"}`,
      `Status: ${order.status || "Active"}`,
      "",
      `Notes:`,
      `${order.notes || "-"}`,
      "",
      `Items:`,
      ...items.map((item, index) => {
        const details =
          item.type === "straight"
            ? getStraightDetailsText(item)
            : item.type === "elbow"
            ? getElbowDetailsText(item)
            : item.type === "transition"
            ? getTransitionDetailsText(item)
            : item.type === "offset"
            ? getOffsetDetailsText(item)
            : item.type === "takeoff"
            ? getTakeoffDetailsText(item)
            : "-";

        return `${index + 1}. ${item.name || item.type || "-"} | Qty: ${
          item.quantity || 1
        } | ${item.insulated ? "Insulated" : "Not insulated"} | ${details}`;
      }),
    ].join("\n")
  );

  window.location.href = `mailto:?subject=${subject}&body=${body}`;
};

const handleDownloadOrderExcel = () => {
  if (!order) return;

  const rows = buildOrderExcelRows(items);
  const worksheet = XLSX.utils.aoa_to_sheet(rows);
  worksheet["!cols"] = [
    { wch: 18 },
    { wch: 14 },
    { wch: 8 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 12 },
    { wch: 12 },
    { wch: 18 },
    { wch: 18 },
    { wch: 10 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Order");
  const safeName = (order.name || "order").replace(/[^a-zA-Z0-9_-]+/g, "_");
  XLSX.writeFile(workbook, `${safeName}.xlsx`);
};

  const currentStraightMode = getStraightOrderMode(newItem);
  const isTrunkStraight =
    itemType === "straight" && currentStraightMode === "trunk";
  const trunkPieces = getTrunkPieces(newItem.trunkFeet) || "";
  const trunkFeetNumber = Number(newItem.trunkFeet);
  const isTrunkFeetInvalid =
    isTrunkStraight &&
    newItem.trunkFeet !== "" &&
    newItem.trunkFeet !== undefined &&
    (!Number.isFinite(trunkFeetNumber) ||
      trunkFeetNumber <= 0 ||
      Math.abs(trunkFeetNumber % TRUNK_PIECE_FEET) > 1e-9);

  return (
        <main className="w-full max-w-screen-sm mx-auto px-4 py-4 bg-white text-gray-900 min-h-screen">      <button
        onClick={() => router.push(`/project/${projectId}`)}
        className="mb-4 text-blue-700 font-medium hover:underline"
      >
        ← Back to Project
      </button>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">{order.name}</h1>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between mb-6">
        <div className="flex gap-2 flex-wrap">
            <button
            onClick={handleSaveOrderPdf}
            className="text-sm border border-gray-300 bg-white text-gray-900 px-3 py-2 rounded-lg whitespace-nowrap"
            >
            Save PDF
            </button>

            <button
            onClick={handleSendOrderEmail}
            className="text-sm border border-gray-300 bg-white text-gray-900 px-3 py-2 rounded-lg whitespace-nowrap"
            >
            Send by Email
            </button>

            <button
            onClick={handleDownloadOrderExcel}
            className="text-sm border border-green-600 bg-green-50 text-green-800 hover:bg-green-100 font-medium px-3 py-2 rounded-lg whitespace-nowrap"
            >
            Download Excel
            </button>

            <Link
              href={`/project/${projectId}/order/${orderId}/nesting`}
              className="text-sm border border-blue-600 bg-blue-50 text-blue-800 hover:bg-blue-100 font-medium px-3 py-2 rounded-lg whitespace-nowrap flex items-center gap-1.5 transition"
            >
              ⚡ Sheet Nesting & CNC (G-Code / DXF)
            </Link>
        </div>
        </div>

      <div className="mb-6 rounded-xl border border-gray-300 bg-white p-4 space-y-4">
        <div className="relative">
  <div className="flex items-center gap-3 flex-wrap">
    <span className="text-sm font-semibold text-gray-900">Status:</span>

    <button
      onClick={() => setShowStatusMenu((prev) => !prev)}
      className={`text-sm px-3 py-2 rounded-lg border font-medium min-w-[140px] text-left ${getStatusClasses(
        order?.status || "Active"
      )}`}
    >
      {order?.status || "Active"}
    </button>
  </div>

  {showStatusMenu && (
    <div className="mt-2 w-[180px] rounded-xl border border-gray-300 bg-white shadow-lg overflow-hidden">
      <button
        onClick={() => {
          handleUpdateOrderStatus("Active");
          setShowStatusMenu(false);
        }}
        className="w-full text-left px-4 py-3 text-sm text-gray-900 hover:bg-gray-100"
      >
        Active
      </button>

      <button
        onClick={() => {
          handleUpdateOrderStatus("In Progress");
          setShowStatusMenu(false);
        }}
        className="w-full text-left px-4 py-3 text-sm text-gray-900 hover:bg-gray-100"
      >
        In Progress
      </button>

      <button
        onClick={() => {
          handleUpdateOrderStatus("Done");
          setShowStatusMenu(false);
        }}
        className="w-full text-left px-4 py-3 text-sm text-gray-900 hover:bg-gray-100"
      >
        Done
      </button>
    </div>
  )}
</div>

        <div className="space-y-1 text-sm text-gray-900">
            <p>
                <span className="font-semibold">Order Date:</span> {order.date || "-"}
            </p>

            <p>
                <span className="font-semibold">Customer:</span>{" "}
                {order.foremanName || "-"}
            </p>    

            <p>
                <span className="font-semibold">Items:</span> {items.length}
            </p>

            <p>
                <span className="font-semibold">Total Qty:</span> {totalQuantity}
            </p>
        </div>

        <div>
          
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-gray-900">Notes for shop</span>

            {!isEditingNotes ? (
              <button
                onClick={() => setIsEditingNotes(true)}
                className="text-sm text-blue-700 font-medium"
              >
                Edit
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                    onClick={handleSaveNotes}
                    disabled={isSavingNotes}
                    className="text-sm text-green-600 font-medium disabled:opacity-50"
                >
                    {isSavingNotes ? "Saving..." : "Save"}
                </button>

                <button
                    onClick={() => {
                    setIsEditingNotes(false);
                    setNotesValue(order?.notes || "");
                    setForemanNameValue(order?.foremanName || "");
                    }}
                    className="text-sm text-gray-700 font-medium"
                >
                    Cancel
                </button>
                </div>
            )}
          </div>

          {!isEditingNotes ? (
            <p className="text-sm text-gray-900 whitespace-pre-line">
              {order.notes || "-"}
            </p>
          ) : (
            <textarea
              value={notesValue}
              onChange={(e) => setNotesValue(e.target.value)}
              className="w-full border border-gray-300 bg-white text-gray-900 placeholder-gray-500 rounded-lg p-3 text-sm min-h-[110px]"
              placeholder="Notes for shop"
            />
          )}
        </div>
      </div>

        <button
        onClick={() => {
            setEditingItemId(null);
            setItemType("straight");
            setNewItem(createEmptyItem("straight"));
            setShowItemModalFlatPattern(false);
            setShowItemModal(true);
        }}
        className="w-full sm:w-auto bg-blue-700 text-white px-5 py-3 rounded-xl mb-6 text-base font-medium"
        >
        + Add Fitting
        </button>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-gray-700">
          No items yet
        </div>
      ) : (
        <div className="space-y-6">
          {items.map((item, index) => (
            <div
                key={item.id}
                className="w-full rounded-xl border border-gray-300 bg-white p-4 shadow-sm"
            >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                    <h2 className="text-lg font-semibold text-gray-900">
                    {index + 1}. {item.name || item.type}
                    </h2>

                    <p className="text-sm text-gray-700 mt-1">
                        {item.insulated ? "Insulated" : "Not insulated"}
                    </p>

                    <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm text-gray-800">
                    {item.type === "straight" && (
                        <>
                        <div>W: {item.width || "-"}</div>
                        <div>H: {item.height || "-"}</div>
                        {getStraightOrderMode(item) === "trunk" ? (
                            <>
                                <div>
                                    Total:{" "}
                                    {item.trunkFeet !== undefined && item.trunkFeet !== ""
                                        ? item.trunkFeet
                                        : (Number(item.quantity) || 1) * TRUNK_PIECE_FEET}{" "}
                                    ft
                                </div>
                                <div>Piece: 4 ft</div>
                            </>
                        ) : (
                            <div>L: {item.length || "-"} in</div>
                        )}
                        <div>Qty: {item.quantity || 1}</div>
                        <div className="col-span-full">
                            {getStraightOrderMode(item) === "trunk"
                                ? `Flange: ${getStraightFlangeLabel(getStraightFlanges(item).end)}`
                                : `Flanges — Start: ${getStraightFlangeLabel(getStraightFlanges(item).start)} | End: ${getStraightFlangeLabel(getStraightFlanges(item).end)}`}
                        </div>
                        </>
                    )}

                    {item.type === "elbow" && (
                        <>
                        <div>W: {item.width || "-"}</div>
                        <div>H: {item.height || "-"}</div>
                        <div>Throat: {item.radius || "-"}</div>
                        <div>Angle: {item.angle || "-"}</div>
                        <div>Qty: {item.quantity || 1}</div>
                        <div className="col-span-full">
                            Flanges — IN: {getStraightFlangeLabel(normalizeStraightFlange(item.flangeIn))} | OUT: {getStraightFlangeLabel(normalizeStraightFlange(item.flangeOut))}
                        </div>
                        </>
                    )}

                    {item.type === "transition" && (
                        <>
                        <div>IN W: {item.width1 || "-"}</div>
                        <div>IN H: {item.height1 || "-"}</div>
                        <div>OUT W: {item.width2 || "-"}</div>
                        <div>OUT H: {item.height2 || "-"}</div>
                        <div>L: {item.length || "-"}</div>
                        <div>Just: {item.justification || "-"}</div>
                        <div>Shift X: {item.outShiftX ?? 0}</div>
                        <div>Shift Y: {item.outShiftY ?? 0}</div>
                        <div>Qty: {item.quantity || 1}</div>
                        <div className="col-span-full">
                            Flanges — IN: {getStraightFlangeLabel(normalizeStraightFlange(item.flangeIn))} | OUT: {getStraightFlangeLabel(normalizeStraightFlange(item.flangeOut))}
                        </div>
                        </>
                    )}

                    {item.type === "offset" && (
                        <>
                        <div>W: {item.width || "-"}</div>
                        <div>H: {item.height || "-"}</div>
                        <div>L: {item.length || "-"}</div>
                        <div>Offset: {item.offset || "-"}</div>
                        <div>Dir: {item.direction || "-"}</div>
                        <div>Qty: {item.quantity || 1}</div>
                        <div className="col-span-full">
                            Flanges — IN: {getStraightFlangeLabel(normalizeStraightFlange(item.flangeIn))} | OUT: {getStraightFlangeLabel(normalizeStraightFlange(item.flangeOut))}
                        </div>
                        </>
                    )}

                    {item.type === "takeoff" && (
                        <>
                        <div>W: {item.width || "-"}</div>
                        <div>H: {item.height || "-"}</div>
                        <div>L: {item.length || "-"}</div>
                        <div>Type: {getTakeoffTypeLabel(item.takeoffType)}</div>
                        <div>Trunk: {getTakeoffConnectionLabel(item.trunkConnection)}</div>
                        <div>Qty: {item.quantity || 1}</div>
                        <div className="col-span-full">
                            Flange: {getStraightFlangeLabel(normalizeStraightFlange(item.flange))}
                        </div>
                        </>
                    )}

                    {item.type === "endcup" && (
                        <>
                            <div>W: {item.width || "-"}</div>
                            <div>H: {item.height || "-"}</div>
                            <div>Flange: {item.flange !== undefined && item.flange !== "" ? item.flange : 1}&quot;</div>
                            <div>Qty: {item.quantity || 1}</div>
                        </>
                    )}

                    </div>
                </div>

                <div className="flex gap-2 sm:justify-end flex-nowrap">
                    <button
                    onClick={() => handleEditItem(item)}
                    className="text-sm border border-gray-300 bg-white text-gray-900 px-3 py-2 rounded-lg"
                    >
                    Edit
                    </button>

                    <button
                    onClick={() => {
                        if (expandedDrawingId === item.id) {
                            setExpandedDrawingId(null);
                            setExpandedFlatPatternId(null);
                        } else {
                            setExpandedDrawingId(item.id);
                            setExpandedFlatPatternId(null);
                        }
                    }}
                    className="text-sm border border-gray-300 bg-white text-gray-900 px-3 py-2 rounded-lg"
                    >
                    Drawing
                    </button>

                    <button
                    onClick={() => handleDeleteItem(item.id)}
                    className="text-sm border border-red-300 text-red-700 px-3 py-2 rounded-lg"
                    >
                    Delete
                    </button>
                </div>
                </div>

                {expandedDrawingId === item.id && (
                <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50 p-3 overflow-hidden">
                    <div className="space-y-3">
                        <FittingDrawing item={item} />
                        <div className="flex justify-start">
                            <button
                            onClick={() =>
                                setExpandedFlatPatternId((prev) =>
                                    prev === item.id ? null : item.id
                                )
                            }
                            className="text-sm border border-gray-300 bg-white text-gray-900 hover:bg-gray-100 px-3 py-2 rounded-lg"
                            >
                            {expandedFlatPatternId === item.id
                                ? "Hide flat pattern"
                                : "Show flat pattern"}
                            </button>
                        </div>
                        {expandedFlatPatternId === item.id && (
                            <FittingFlatPattern item={item} />
                        )}
                    </div>
                </div>
                )}
            </div>
            ))}
        </div>
      )}

      {showItemModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white w-full max-w-2xl rounded-2xl p-5 max-h-[90vh] overflow-y-auto">
            <h2 className="text-2xl font-semibold text-gray-900 mb-4">
                {editingItemId ? "Edit Fitting" : "Add Fitting"}
            </h2>

            <div className="grid sm:grid-cols-2 gap-3 mb-4">
              <div>
                <label className="block text-sm font-semibold mb-1 text-gray-900">
                  Type
                </label>

                <select
                    value={itemType}
                    onChange={(e) => {
                        const nextType = e.target.value;
                        setItemType(nextType);
                        setNewItem(createEmptyItem(nextType));
                        setShowItemModalFlatPattern(false);
                    }}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                >
                  <option value="straight">Straight</option>
                  <option value="elbow">Elbow</option>
                  <option value="transition">Transition</option>
                  <option value="offset">Offset</option>
                  <option value="endcup">End Cup</option>
                  <option value="takeoff">Takeoff</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1 text-gray-900">
                  Quantity
                </label>

                <input
                  type="number"
                  min="1"
                  value={isTrunkStraight ? trunkPieces : newItem.quantity}
                  onChange={(e) => updateNewItemField("quantity", e.target.value)}
                  disabled={isTrunkStraight}
                  className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg disabled:bg-gray-100 disabled:text-gray-500"
                />
                {isTrunkStraight && (
                  <p className="text-xs text-gray-500 mt-1">
                    Calculated automatically: feet ÷ 4
                  </p>
                )}
              </div>
            </div>

            <div className="mb-4">
                <label className="flex items-center gap-3 text-sm font-semibold text-gray-900">
                    <input
                    type="checkbox"
                    checked={!!newItem.insulated}
                    onChange={(e) => updateNewItemField("insulated", e.target.checked)}
                    className="h-4 w-4 rounded border-gray-300"
                    />
                    Insulated
                </label>
            </div>

            {itemType === "straight" && (
              <div className="space-y-3 mb-4">
                <div>
                  <span className="block text-sm font-semibold mb-1 text-gray-900">
                    Straight Order Type
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleStraightModeChange("trunk")}
                      className={`text-left px-3 py-2 rounded-lg border text-sm font-medium ${
                        currentStraightMode === "trunk"
                          ? "bg-blue-700 text-white border-blue-700"
                          : "bg-white text-gray-900 border-gray-300"
                      }`}
                    >
                      Long Trunk (4 ft sections)
                      <span className="block text-xs font-normal opacity-80 mt-0.5">
                        Enter total feet, pieces calculated automatically
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStraightModeChange("short")}
                      className={`text-left px-3 py-2 rounded-lg border text-sm font-medium ${
                        currentStraightMode === "short"
                          ? "bg-blue-700 text-white border-blue-700"
                          : "bg-white text-gray-900 border-gray-300"
                      }`}
                    >
                      Short Piece (up to 4 ft)
                      <span className="block text-xs font-normal opacity-80 mt-0.5">
                        Enter length in inches and quantity
                      </span>
                    </button>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-semibold mb-1 text-gray-900">
                      Width
                    </label>
                    <input
                      type="number"
                      value={newItem.width}
                      onChange={(e) => updateNewItemField("width", e.target.value)}
                      className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold mb-1 text-gray-900">
                      Height
                    </label>
                    <input
                      type="number"
                      value={newItem.height}
                      onChange={(e) => updateNewItemField("height", e.target.value)}
                      className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold mb-1 text-gray-900">
                      Total Length (feet)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="4"
                      value={currentStraightMode === "trunk" ? newItem.trunkFeet ?? "" : ""}
                      disabled={currentStraightMode !== "trunk"}
                      onChange={(e) => updateNewItemField("trunkFeet", e.target.value)}
                      placeholder={currentStraightMode === "trunk" ? "e.g. 12" : ""}
                      className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg disabled:bg-gray-100 disabled:text-gray-500"
                    />
                    {isTrunkFeetInvalid ? (
                      <p className="text-xs text-red-600 mt-1">
                        Feet must be a positive multiple of 4.
                      </p>
                    ) : (
                      <p className="text-xs text-gray-500 mt-1">
                        1 piece = 4 ft
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-semibold mb-1 text-gray-900">
                      Piece Length (inches)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="48"
                      step="0.125"
                      value={
                        currentStraightMode === "trunk"
                          ? TRUNK_PIECE_FEET * 12
                          : newItem.length ?? ""
                      }
                      disabled={currentStraightMode === "trunk"}
                      onChange={(e) => updateNewItemField("length", e.target.value)}
                      placeholder={currentStraightMode === "short" ? "up to 48" : ""}
                      className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg disabled:bg-gray-100 disabled:text-gray-500"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      {currentStraightMode === "trunk"
                        ? "Fixed at 4 ft (48 in) per piece"
                        : "Max 4 ft (48 in)"}
                    </p>
                  </div>
                </div>

                {isTrunkStraight && (
                  <div className="rounded-lg bg-blue-50 border border-blue-200 px-3 py-2 text-sm text-blue-900">
                    Total: {newItem.trunkFeet || 0} ft →{" "}
                    {trunkPieces === ""
                      ? "—"
                      : `${trunkPieces} ${Number(trunkPieces) === 1 ? "piece" : "pieces"} × 4 ft`}
                  </div>
                )}

                {currentStraightMode === "trunk" ? (
                  <div>
                    <label className="block text-sm font-semibold mb-1 text-gray-900">
                      Flange (all ends)
                    </label>
                    <select
                      value={normalizeStraightFlange(newItem.flangeStart)}
                      onChange={(e) =>
                        setNewItem((prev) => ({
                          ...prev,
                          flangeStart: e.target.value,
                          flangeEnd: e.target.value,
                        }))
                      }
                      className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                    >
                      {STRAIGHT_FLANGE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-semibold mb-1 text-gray-900">
                        IN Flange
                      </label>
                      <select
                        value={normalizeStraightFlange(newItem.flangeStart)}
                        onChange={(e) =>
                          updateNewItemField("flangeStart", e.target.value)
                        }
                        className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                      >
                        {STRAIGHT_FLANGE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-semibold mb-1 text-gray-900">
                        OUT Flange
                      </label>
                      <select
                        value={normalizeStraightFlange(newItem.flangeEnd)}
                        onChange={(e) =>
                          updateNewItemField("flangeEnd", e.target.value)
                        }
                        className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                      >
                        {STRAIGHT_FLANGE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>
            )}

            {itemType === "elbow" && (
              <div className="grid sm:grid-cols-3 gap-3 mb-4">
                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Width
                  </label>
                  <input
                    type="number"
                    value={newItem.width}
                    onChange={(e) => updateNewItemField("width", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Height
                  </label>
                  <input
                    type="number"
                    value={newItem.height}
                    onChange={(e) => updateNewItemField("height", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Throat
                  </label>
                  <input
                    type="number"
                    value={newItem.radius}
                    onChange={(e) => updateNewItemField("radius", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Angle
                  </label>
                  <input
                    type="number"
                    value={newItem.angle}
                    onChange={(e) => updateNewItemField("angle", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    IN Flange
                  </label>
                  <select
                    value={normalizeStraightFlange(newItem.flangeIn)}
                    onChange={(e) =>
                      updateNewItemField("flangeIn", e.target.value)
                    }
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  >
                    {STRAIGHT_FLANGE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    OUT Flange
                  </label>
                  <select
                    value={normalizeStraightFlange(newItem.flangeOut)}
                    onChange={(e) =>
                      updateNewItemField("flangeOut", e.target.value)
                    }
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  >
                    {STRAIGHT_FLANGE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {itemType === "transition" && (
              <div className="grid sm:grid-cols-3 gap-3 mb-4">
                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    IN Width
                  </label>
                  <input
                    type="number"
                    value={newItem.width1}
                    onChange={(e) => updateNewItemField("width1", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    IN Height
                  </label>
                  <input
                    type="number"
                    value={newItem.height1}
                    onChange={(e) => updateNewItemField("height1", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    IN Flange
                  </label>
                  <select
                    value={normalizeStraightFlange(newItem.flangeIn)}
                    onChange={(e) =>
                      updateNewItemField("flangeIn", e.target.value)
                    }
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  >
                    {STRAIGHT_FLANGE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    OUT Width
                  </label>
                  <input
                    type="number"
                    value={newItem.width2}
                    onChange={(e) => updateNewItemField("width2", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    OUT Height
                  </label>
                  <input
                    type="number"
                    value={newItem.height2}
                    onChange={(e) => updateNewItemField("height2", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    OUT Flange
                  </label>
                  <select
                    value={normalizeStraightFlange(newItem.flangeOut)}
                    onChange={(e) =>
                      updateNewItemField("flangeOut", e.target.value)
                    }
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  >
                    {STRAIGHT_FLANGE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Length
                  </label>
                  <input
                    type="number"
                    value={newItem.length}
                    onChange={(e) => updateNewItemField("length", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Justification
                  </label>
                  <select
                    value={newItem.justification}
                    onChange={(e) => updateNewItemField("justification", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  >
                    <option value="center">Center</option>
                    <option value="left">Left</option>
                    <option value="top-left">Top Left</option>
                    <option value="top">Top</option>
                    <option value="top-right">Top Right</option>
                    <option value="right">Right</option>
                    <option value="bottom-right">Bottom Right</option>
                    <option value="bottom">Bottom</option>
                    <option value="bottom-left">Bottom Left</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    OUT Shift X
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="0"
                    value={newItem.outShiftX ?? 0}
                    onChange={(e) =>
                      updateNewItemField("outShiftX", e.target.value)
                    }
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    OUT Shift Y
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="0"
                    value={newItem.outShiftY ?? 0}
                    onChange={(e) =>
                      updateNewItemField("outShiftY", e.target.value)
                    }
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>
              </div>
            )}

            {itemType === "offset" && (
              <div className="grid sm:grid-cols-3 gap-3 mb-4">
                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Width
                  </label>
                  <input
                    type="number"
                    value={newItem.width}
                    onChange={(e) => updateNewItemField("width", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Height
                  </label>
                  <input
                    type="number"
                    value={newItem.height}
                    onChange={(e) => updateNewItemField("height", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Length
                  </label>
                  <input
                    type="number"
                    value={newItem.length}
                    onChange={(e) => updateNewItemField("length", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Offset
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={newItem.offset}
                    onChange={(e) => updateNewItemField("offset", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Direction
                  </label>
                  <select
                    value={newItem.direction}
                    onChange={(e) => updateNewItemField("direction", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  >
                    <option value="right">Right</option>
                    <option value="left">Left</option>
                    <option value="up">Up</option>
                    <option value="down">Down</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    IN Flange
                  </label>
                  <select
                    value={normalizeStraightFlange(newItem.flangeIn)}
                    onChange={(e) =>
                      updateNewItemField("flangeIn", e.target.value)
                    }
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  >
                    {STRAIGHT_FLANGE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    OUT Flange
                  </label>
                  <select
                    value={normalizeStraightFlange(newItem.flangeOut)}
                    onChange={(e) =>
                      updateNewItemField("flangeOut", e.target.value)
                    }
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  >
                    {STRAIGHT_FLANGE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                    <p className="text-sm text-amber-700">
                        {newItem.direction === "right" || newItem.direction === "left"
                        ? "Rule: Length must be ≥ Offset + Width"
                        : "Rule: Length must be ≥ Offset + Height"}
                    </p>
                </div>
              </div>
            )}

            {itemType === "takeoff" && (
              <div className="grid sm:grid-cols-3 gap-3 mb-4">
                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Width
                  </label>
                  <input
                    type="number"
                    value={newItem.width}
                    onChange={(e) => updateNewItemField("width", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Height
                  </label>
                  <input
                    type="number"
                    value={newItem.height}
                    onChange={(e) => updateNewItemField("height", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Length
                  </label>
                  <input
                    type="number"
                    value={newItem.length}
                    onChange={(e) => updateNewItemField("length", e.target.value)}
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Type
                  </label>
                  <select
                    value={normalizeTakeoffType(newItem.takeoffType)}
                    onChange={(e) =>
                      updateNewItemField("takeoffType", e.target.value)
                    }
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  >
                    <option value="straight">Straight Tap</option>
                    <option value="shoe">Shoe Tap</option>
                    <option value="radius">Radius Tap</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Trunk Connection
                  </label>
                  <select
                    value={normalizeTakeoffConnection(newItem.trunkConnection)}
                    onChange={(e) =>
                      updateNewItemField("trunkConnection", e.target.value)
                    }
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  >
                    <option value="notched">Notched Tabs</option>
                    <option value="flanged">Flanged Tap</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Flange
                  </label>
                  <select
                    value={normalizeStraightFlange(newItem.flange)}
                    onChange={(e) =>
                      updateNewItemField("flange", e.target.value)
                    }
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  >
                    {STRAIGHT_FLANGE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {itemType === "endcup" && (
              <div className="grid sm:grid-cols-3 gap-3 mb-4">
                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Width (in)
                  </label>
                  <input
                    type="number"
                    value={newItem.width || ""}
                    onChange={(e) =>
                      setNewItem({ ...newItem, width: e.target.value })
                    }
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Height (in)
                  </label>
                  <input
                    type="number"
                    value={newItem.height || ""}
                    onChange={(e) =>
                      setNewItem({ ...newItem, height: e.target.value })
                    }
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1 text-gray-900">
                    Flange (in)
                  </label>
                  <input
                    type="number"
                    step="0.125"
                    min="0"
                    placeholder="1.0"
                    value={newItem.flange !== undefined ? newItem.flange : "1"}
                    onChange={(e) =>
                      setNewItem({ ...newItem, flange: e.target.value })
                    }
                    className="w-full border border-gray-300 bg-white text-gray-900 p-3 rounded-lg"
                  />
                </div>
              </div>
            )}

            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 mb-4">
              <div className="text-sm font-semibold text-gray-900 mb-3 overflow-hidden">Preview</div>
              <div className="space-y-3">
                <FittingDrawing item={newItem} />
                <div className="flex justify-start">
                  <button
                    type="button"
                    onClick={() =>
                      setShowItemModalFlatPattern((prev) => !prev)
                    }
                    className="text-sm border border-gray-300 bg-white text-gray-900 hover:bg-gray-100 px-3 py-2 rounded-lg"
                  >
                    {showItemModalFlatPattern
                      ? "Hide flat pattern"
                      : "Show flat pattern"}
                  </button>
                </div>
                {showItemModalFlatPattern && (
                  <FittingFlatPattern item={newItem} />
                )}
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={handleSaveItem}
                disabled={isSavingItem}
                className="flex-1 bg-blue-700 text-white px-4 py-3 rounded-lg disabled:opacity-50"
                >
                {isSavingItem ? "Saving..." : editingItemId ? "Save Changes" : "Add Item"}
              </button>

              <button
                onClick={() => {
                    setShowItemModal(false);
                    setShowItemModalFlatPattern(false);
                }}
                className="flex-1 border border-gray-300 bg-white text-gray-900 px-4 py-3 rounded-lg disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default function OrderPage() {
  return (
    <AuthGuard>
      <OrderPageContent />
    </AuthGuard>
  );
}