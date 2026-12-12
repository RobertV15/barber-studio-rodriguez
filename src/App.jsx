import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";

const STORAGE_KEY = "barber_studio_rodriguez_v13";
const FACEID_STORAGE_KEY = "barber_studio_faceid_v1";
const DEFAULT_PIN = "1234";
const SESSION_DURATION_MS = 15 * 60 * 1000;
const CUT_TTL_MS = 24 * 60 * 60 * 1000;
const TARGET_RIGHT_TURNS_DEG = 3 * 360;

const SUPABASE_URL =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_SUPABASE_URL) ||
  "";
const SUPABASE_ANON_KEY =
  (typeof import.meta !== "undefined" &&
    (import.meta.env?.VITE_SUPABASE_ANON_KEY ||
      import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY)) ||
  "";

const cloudEnabled = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

async function sbRequest(path, { method = "GET", body } = {}) {
  if (!cloudEnabled) return null;
  const base = SUPABASE_URL.trim().replace(/\/+$/, "");
  const apiKey = SUPABASE_ANON_KEY.trim();

  const headers = {
    apikey: apiKey,
    "Content-Type": "application/json",
    Prefer: "resolution=merge-duplicates,return=representation",
  };
  if (apiKey.startsWith("eyJ")) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const res = await fetch(`${base}/rest/v1/${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${text || res.statusText}`);
  }
  return text ? JSON.parse(text) : null;
}

const normalizeCedula = (val = "") =>
  String(val || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");

function bufferToBase64Url(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBuffer(base64Url) {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function isWebAuthnSupported() {
  return (
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined" &&
    typeof navigator !== "undefined" &&
    typeof navigator.credentials !== "undefined" &&
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  );
}

function readFaceIdRegistry() {
  try {
    const raw = localStorage.getItem(FACEID_STORAGE_KEY);
    if (!raw) return { admin: null, clients: {} };
    const parsed = JSON.parse(raw);
    return {
      admin: parsed?.admin || null,
      clients:
        parsed?.clients && typeof parsed.clients === "object"
          ? parsed.clients
          : {},
    };
  } catch {
    return { admin: null, clients: {} };
  }
}

function writeFaceIdRegistry(nextRegistry) {
  try {
    localStorage.setItem(FACEID_STORAGE_KEY, JSON.stringify(nextRegistry));
  } catch {}
}

const mapClientToDb = (c) => {
  const cleanCedula = normalizeCedula(c.cedula || "");
  const cleanName = String(c.name || "").trim();
  const slugSource =
    cleanCedula || cleanName || String(c.phone || "").trim() || "anon";
  const id =
    c.id ||
    `cli_${slugSource.toLowerCase().replace(/[^a-z0-9]+/g, "_") || "anon"}`;
  return {
    id,
    cedula: cleanCedula,
    name: cleanName,
    phone: String(c.phone || "").trim(),
    email: String(c.email || "").trim(),
    total_spent_usd: Number(c.totalSpentUSD || 0),
    visits: Array.isArray(c.visits) ? c.visits : [],
    updated_at: new Date().toISOString(),
  };
};

const mapClientFromDb = (row) => ({
  id: row.id,
  cedula: normalizeCedula(row.cedula || ""),
  name: row.name || "",
  phone: row.phone || "",
  email: row.email || "",
  totalSpentUSD: Number(row.total_spent_usd || 0),
  visits: Array.isArray(row.visits) ? row.visits : [],
});

const mapApptToDb = (a) => ({
  id: a.id,
  client_name: a.clientName || "",
  phone: a.phone || "",
  email: a.email || "",
  service_id: a.serviceId || "",
  service_name: a.serviceName || "",
  model_style: a.modelStyle || "",
  price_usd: Number(a.priceUSD || 0),
  date: a.date || "",
  time: a.time || "",
  note: a.note || "",
  payment_channel: a.paymentChannel || "",
  reference: a.reference || "",
  cedula: normalizeCedula(a.cedula || ""),
  has_receipt: Boolean(a.hasReceipt),
  status: a.status || "por_confirmar",
});

const mapApptFromDb = (row) => ({
  id: row.id,
  clientName: row.client_name || "",
  phone: row.phone || "",
  email: row.email || "",
  serviceId: row.service_id || "",
  serviceName: row.service_name || "",
  modelStyle: row.model_style || "",
  priceUSD: Number(row.price_usd || 0),
  date: row.date || "",
  time: row.time || "",
  note: row.note || "",
  paymentChannel: row.payment_channel || "",
  reference: row.reference || "",
  cedula: normalizeCedula(row.cedula || ""),
  hasReceipt: Boolean(row.has_receipt),
  status: row.status || "por_confirmar",
});

const mapFiadoToDb = (f) => ({
  id: f.id,
  client_name: f.clientName || "",
  cedula: normalizeCedula(f.cedula || ""),
  total_usd: Number(f.totalUSD ?? f.amountUSD ?? 0),
  remaining_usd: Number(f.remainingUSD ?? f.amountUSD ?? f.totalUSD ?? 0),
  note: f.note || "",
  date: f.date || "",
  paid: Boolean(f.paid),
  paid_at: f.paidAt || "",
  status: f.status || "pendiente",
  movements: Array.isArray(f.movements) ? f.movements : [],
});

const mapFiadoFromDb = (row) => ({
  id: row.id,
  clientName: row.client_name || "",
  cedula: normalizeCedula(row.cedula || ""),
  totalUSD: Number(row.total_usd || 0),
  remainingUSD: Number(row.remaining_usd || 0),
  note: row.note || "",
  date: row.date || "",
  paid: Boolean(row.paid),
  paidAt: row.paid_at || "",
  status: row.status || "pendiente",
  movements: Array.isArray(row.movements) ? row.movements : [],
});

const INITIAL_SERVICES = [
  {
    id: "s1",
    name: "Corte de cabello",
    priceUSD: 8,
    durationMin: 30,
    desc: "Degradado limpio, tijera o máquina y acabado profesional.",
    img: "https://images.unsplash.com/photo-1622286342621-4bd786c2447c?auto=format&fit=crop&w=600&q=80",
  },
  {
    id: "s2",
    name: "Corte de barba",
    priceUSD: 5,
    durationMin: 30,
    desc: "Diseño de barba, contornos definidos a navaja y aceite hidratante.",
    img: "https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=600&q=80",
  },
  {
    id: "s3",
    name: "Cejas",
    priceUSD: 3,
    durationMin: 15,
    desc: "Perfilado, limpieza y simetría natural a navaja o pinza.",
    img: "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=600&q=80",
  },
  {
    id: "s4",
    name: "Corte y Barba",
    priceUSD: 12,
    durationMin: 60,
    desc: "Corte completo, perfilado a navaja, toalla caliente e hidratación.",
    img: "https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=600&q=80",
  },
  {
    id: "s5",
    name: "Mascarillas faciales",
    priceUSD: 6,
    durationMin: 30,
    desc: "Limpieza profunda de poros, exfoliación e hidratación revitalizante.",
    img: "",
  },
  {
    id: "s6",
    name: "Promociones (corte, barba, cejas, y mascarilla)",
    priceUSD: 18,
    durationMin: 60,
    desc: "Combo navideño completo: corte, arreglo de barba, cejas y mascarilla facial.",
    img: "",
  },
];

const INITIAL_FEATURED_CUTS = [
  {
    id: "fc1",
    name: "Low Fade + Textura",
    serviceId: "s1",
    img: "https://images.unsplash.com/photo-1622286342621-4bd786c2447c?auto=format&fit=crop&w=600&q=80",
  },
  {
    id: "fc2",
    name: "Mid Fade + Navaja",
    serviceId: "s1",
    img: "https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=600&q=80",
  },
  {
    id: "fc3",
    name: "Clásico Tijera & Barba",
    serviceId: "s4",
    img: "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=600&q=80",
  },
  {
    id: "fc4",
    name: "Crop Francés + Perfilado",
    serviceId: "s1",
    img: "https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=600&q=80",
  },
];

const INITIAL_PRODUCTS = [
  {
    id: "p1",
    name: "Cera Mate Barbería",
    priceUSD: 7,
    stock: 8,
    img: "https://images.unsplash.com/photo-1626285861696-9f035f7632d9?auto=format&fit=crop&w=600&q=80",
    desc: "Fijación media-alta sin brillo grasoso.",
  },
  {
    id: "p2",
    name: "Aceite para Barba",
    priceUSD: 9,
    stock: 5,
    img: "https://images.unsplash.com/photo-1608248597279-f99d160bfcbc?auto=format&fit=crop&w=600&q=80",
    desc: "Suaviza el vello y refresca la piel.",
  },
  {
    id: "p3",
    name: "Aftershave Tónico",
    priceUSD: 6,
    stock: 10,
    img: "https://images.unsplash.com/photo-1590156221122-c82b15993fe6?auto=format&fit=crop&w=600&q=80",
    desc: "Calma la irritación después de la navaja.",
  },
];

const DEFAULT_BG =
  "https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=1400&q=80";

const COLOR_PALETTES = {
  navidad: {
    id: "navidad",
    label: "Navidad Liquid Glass (Rojo, Verde & Dorado)",
    bgBase: "#070D0A",
    borderClass: "border-emerald-300/25",
    accentText: "text-amber-300",
    mutedAccentText: "text-rose-300",
    primaryBtn:
      "bg-gradient-to-r from-rose-500/90 via-amber-300/95 to-emerald-400/90 text-zinc-950 border border-white/40 shadow-[inset_0_1px_1px_rgba(255,255,255,0.8),0_10px_25px_rgba(225,29,72,0.28)] backdrop-blur-md",
    secondaryPillBtn:
      "bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border border-white/20 backdrop-blur-xl",
    activePill:
      "bg-gradient-to-r from-rose-500/30 to-emerald-500/25 text-amber-200 border border-amber-300/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] backdrop-blur-md",
    badgeSoft: "bg-emerald-500/15 text-emerald-200 border-emerald-300/30",
    glowClass: "shadow-[0_18px_45px_rgba(6,78,59,0.35)]",
  },
  fintech_oceano: {
    id: "fintech_oceano",
    label: "Océano Fintech (Estilo Krece • Color Propio)",
    bgBase: "#050B0E",
    borderClass: "border-sky-400/30",
    accentText: "text-sky-300",
    mutedAccentText: "text-emerald-300",
    primaryBtn:
      "bg-gradient-to-r from-sky-400 via-teal-300 to-emerald-300 hover:brightness-105 text-slate-950 shadow-[inset_0_1px_1px_rgba(255,255,255,0.85),0_10px_24px_rgba(14,165,233,0.32)]",
    secondaryPillBtn:
      "bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border border-white/20 backdrop-blur-xl",
    activePill:
      "bg-sky-400/20 text-sky-200 border border-sky-300/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] backdrop-blur-md",
    badgeSoft: "bg-sky-400/15 text-sky-200 border-sky-300/35",
    glowClass: "shadow-[0_18px_45px_rgba(2,132,199,0.2)]",
  },
  carbon_plata: {
    id: "carbon_plata",
    label: "Carbón & Plata (Liquid Glass)",
    bgBase: "#07080B",
    borderClass: "border-white/20",
    accentText: "text-zinc-100",
    mutedAccentText: "text-zinc-300",
    primaryBtn:
      "bg-white/95 hover:bg-white text-zinc-950 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9),0_8px_20px_rgba(0,0,0,0.4)] backdrop-blur-md",
    secondaryPillBtn:
      "bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border border-white/20 backdrop-blur-xl",
    activePill:
      "bg-white/20 text-white border border-white/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] backdrop-blur-md",
    badgeSoft: "bg-white/10 text-zinc-200 border-white/20",
    glowClass: "shadow-[0_16px_40px_rgba(0,0,0,0.45)]",
  },
  oro_barberia: {
    id: "oro_barberia",
    label: "Carbón & Oro (Liquid Glass)",
    bgBase: "#08080A",
    borderClass: "border-amber-300/30",
    accentText: "text-amber-300",
    mutedAccentText: "text-amber-200/85",
    primaryBtn:
      "bg-gradient-to-b from-amber-200 to-amber-400 text-zinc-950 shadow-[inset_0_1px_1px_rgba(255,255,255,0.85),0_8px_20px_rgba(245,158,11,0.3)]",
    secondaryPillBtn:
      "bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border border-white/20 backdrop-blur-xl",
    activePill:
      "bg-amber-300/20 text-amber-200 border border-amber-300/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] backdrop-blur-md",
    badgeSoft: "bg-amber-300/15 text-amber-300 border-amber-300/35",
    glowClass: "shadow-[0_16px_40px_rgba(120,53,15,0.25)]",
  },
};

const HOME_CARDS = [
  {
    id: "citas",
    title: "Citas",
    subtitle: "Agenda tu turno",
    icon: "📅",
    targetTab: "citas",
  },
  {
    id: "servicio",
    title: "Servicio",
    subtitle: "Cortes y combos",
    icon: "✂️",
    targetTab: "servicios_promo",
  },
  {
    id: "cortes",
    title: "Cortes",
    subtitle: "Estilos y fades",
    icon: "💈",
    targetTab: "servicios_promo",
  },
  {
    id: "productos",
    title: "Productos",
    subtitle: "Ceras y aceites",
    icon: "🧴",
    targetTab: "productos",
  },
];

const SNOWFLAKES = [
  { id: 0, left: "6%", size: "16px", duration: "9.5s", delay: "0s", drift: "14px" },
  { id: 1, left: "15%", size: "18px", duration: "12s", delay: "-3s", drift: "-18px" },
  { id: 2, left: "24%", size: "15px", duration: "8.5s", delay: "-5s", drift: "12px" },
  { id: 3, left: "34%", size: "18px", duration: "11s", delay: "-2s", drift: "-12px" },
  { id: 4, left: "44%", size: "16px", duration: "10s", delay: "-6s", drift: "16px" },
  { id: 5, left: "54%", size: "19px", duration: "13s", delay: "-4s", drift: "-15px" },
  { id: 6, left: "64%", size: "15px", duration: "9s", delay: "-1s", drift: "10px" },
  { id: 7, left: "74%", size: "18px", duration: "11.5s", delay: "-7s", drift: "-14px" },
  { id: 8, left: "84%", size: "16px", duration: "9.8s", delay: "-2.5s", drift: "15px" },
  { id: 9, left: "92%", size: "17px", duration: "12.5s", delay: "-5.5s", drift: "-16px" },
];

const TOUR_STEPS = [
  {
    id: "tour_servicios",
    icon: "✂️",
    title: "Servicios y precios",
    desc: "Revisa cada servicio y promoción. Toca cualquiera para pasar directo a reservar tu turno.",
  },
  {
    id: "tour_estilos",
    icon: "💈",
    title: "Estilos y promociones",
    desc: "Desliza horizontalmente para ver cortes, modelos y promociones vigentes.",
  },
  {
    id: "tour_citas",
    icon: "📅",
    title: "Reserva tu cita en 3 pasos",
    desc: "Elige servicio y fecha, selecciona tu bloque de 30 minutos y envía tu autopago con referencia y cédula.",
  },
  {
    id: "tour_barra",
    icon: "🧭",
    title: "Navegación rápida",
    desc: "Usa la barra inferior para ir a Inicio, Servicios, Citas, Productos o tu Perfil en cualquier momento.",
  },
];

const getDayKey = (ts = Date.now()) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
};

const normalizePhoneDigits = (phone = "") => String(phone).replace(/\D/g, "");
const isValidEmail = (email = "") =>
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email).trim());

const appendLog = (prev, moduleName, actionText) => {
  const entry = {
    id: "log_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    timestamp: new Date().toLocaleString("es-VE"),
    module: moduleName,
    action: actionText,
  };
  return [entry, ...(prev.activityHistory || [])];
};

const defaultState = {
  bcvRate: 50,
  bcvLastSync: "",
  bgImage: DEFAULT_BG,
  companyLogo: "",
  paletteId: "navidad",
  snowEnabled: true,
  adminPin: DEFAULT_PIN,
  commissionRatePercent: 1,
  settledCommissionDays: {},
  barberWhatsapp: "584120000000",
  storeBank: {
    bankName: "Banco de Venezuela",
    accountOrPhone: "04120000000",
    idNumber: "V-00000000",
    holderName: "Barber Studio Rodriguez",
    paymentMethods: "Pago Móvil / Transferencia",
  },
  devBank: {
    holderName: "Robert Villasmil (Swuit_Web)",
    idNumber: "31921447",
    bankName: "Banco Venezuela",
    phoneOrAccount: "04120716032",
  },
  services: INITIAL_SERVICES,
  featuredCuts: INITIAL_FEATURED_CUTS,
  products: INITIAL_PRODUCTS,
  scheduleConfig: {
    openHour: "09:00",
    closeHour: "19:00",
    lunchStart: "12:30",
    lunchEnd: "13:30",
    customDayLimits: {},
  },
  dailyCuts: [],
  reviews: [
    {
      id: "r1",
      author: "Carlos Mendoza",
      rating: 5,
      comment: "Excelente atención, el fade quedó nítido y sin esperar.",
      img: "",
    },
  ],
  clients: [],
  appointments: [],
  fiados: [],
  clientSession: null,
  activityHistory: [
    {
      id: "log_init",
      timestamp: new Date().toLocaleString("es-VE"),
      module: "Sistema",
      action: "Plataforma Barber Studio Rodriguez inicializada",
    },
  ],
};

function toMinutes(hhmm) {
  const [h, m] = String(hhmm || "09:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function toHHMM(totalMin) {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function buildHalfHourSlots(config, dateStr) {
  const start = toMinutes(config.openHour || "09:00");
  const customEnd = config.customDayLimits?.[dateStr];
  const end = toMinutes(customEnd || config.closeHour || "19:00");
  const lunchS = toMinutes(config.lunchStart || "12:30");
  const lunchE = toMinutes(config.lunchEnd || "13:30");

  const slots = [];
  for (let t = start; t + 30 <= end; t += 30) {
    if (!(t >= lunchS && t < lunchE)) {
      slots.push(toHHMM(t));
    }
  }
  return slots;
}

function readImageFileAsDataUrl(file, maxWidth = 900, quality = 0.72) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error("Sin archivo"));
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => resolve(String(reader.result || ""));
      img.src = String(reader.result || "");
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function SantaHat({ className = "w-5 h-4" }) {
  return (
    <svg
      viewBox="0 0 48 34"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M8 25C11 11 23 5 35 10C39 12 41 16 42 20L36 22C34 17 30 14 25 14C19 14 15 18 14 25H8Z"
        fill="#EF4444"
      />
      <rect x="6" y="23" width="32" height="6" rx="3" fill="#FFFFFF" />
      <circle cx="42" cy="21" r="4" fill="#FFFFFF" />
    </svg>
  );
}

function SantaModal({ onClose }) {
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl border border-amber-300/50 bg-gradient-to-b from-[#1E1116]/95 via-[#121C17]/95 to-[#0B0E11]/95 backdrop-blur-2xl p-6 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_25px_50px_rgba(0,0,0,0.75)] space-y-4"
      >
        <div className="mx-auto w-32 h-32 rounded-full bg-rose-500/15 border border-amber-300/40 flex items-center justify-center">
          <svg
            viewBox="0 0 120 120"
            className="w-28 h-28"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M24 52C28 22 58 12 84 24C92 28 96 35 98 43L84 47C80 37 72 31 60 31C46 31 38 39 36 52H24Z"
              fill="#EF4444"
            />
            <circle cx="99" cy="44" r="8" fill="#FFFFFF" />
            <rect x="22" y="48" width="68" height="13" rx="6.5" fill="#FFFFFF" />
            <circle cx="56" cy="70" r="18" fill="#FDBA74" />
            <circle cx="50" cy="67" r="2.3" fill="#18181B" />
            <circle cx="62" cy="67" r="2.3" fill="#18181B" />
            <circle cx="56" cy="72" r="4" fill="#FB7185" />
            <path
              d="M36 72C36 90 45 101 56 101C67 101 76 90 76 72C71 77 64 79 56 79C48 79 41 77 36 72Z"
              fill="#FFFFFF"
            />
          </svg>
        </div>

        <div className="space-y-1.5">
          <span className="inline-block text-[10px] uppercase tracking-[0.2em] px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 font-semibold">
            3 CÍRCULOS A LA DERECHA ❄
          </span>
          <h2 className="text-3xl font-serif text-amber-300">
            ¡Feliz Navidad! 🎄🎅
          </h2>
          <p className="text-base font-bold text-white">
            De parte de Studio Barbers
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-3.5 rounded-full font-extrabold text-xs bg-gradient-to-r from-rose-500 via-amber-300 to-emerald-400 text-zinc-950"
        >
          Cerrar
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const [state, setState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return defaultState;
      const parsed = JSON.parse(saved);
      return {
        ...defaultState,
        ...parsed,
        paletteId: parsed.paletteId || "navidad",
        services:
          Array.isArray(parsed.services) && parsed.services.length > 0
            ? parsed.services
            : INITIAL_SERVICES,
        featuredCuts:
          Array.isArray(parsed.featuredCuts) && parsed.featuredCuts.length > 0
            ? parsed.featuredCuts
            : INITIAL_FEATURED_CUTS,
        storeBank: { ...defaultState.storeBank, ...(parsed.storeBank || {}) },
        devBank: { ...defaultState.devBank, ...(parsed.devBank || {}) },
        scheduleConfig: {
          ...defaultState.scheduleConfig,
          ...(parsed.scheduleConfig || {}),
        },
      };
    } catch {
      return defaultState;
    }
  });

  const [cloudStatus, setCloudStatus] = useState(
    cloudEnabled ? "Nube lista" : "Solo local (sin Supabase)"
  );
  const expiredSessionRef = useRef(null);

  const [faceRegistry, setFaceRegistry] = useState(() => readFaceIdRegistry());
  const [faceScanning, setFaceScanning] = useState(false);
  const [faceStatusMsg, setFaceStatusMsg] = useState("");

  useEffect(() => {
    writeFaceIdRegistry(faceRegistry);
  }, [faceRegistry]);

  const syncConfigToCloud = useCallback(async (nextPaletteId, nextSnow) => {
    if (!cloudEnabled) return;
    try {
      await sbRequest("barber_config", {
        method: "POST",
        body: [
          {
            id: "main",
            palette_id: nextPaletteId || "navidad",
            snow_enabled: Boolean(nextSnow),
            updated_at: new Date().toISOString(),
          },
        ],
      });
      setCloudStatus("Sincronizado con nube");
    } catch {}
  }, []);

  const syncClientToCloud = useCallback(async (clientObj) => {
    if (!cloudEnabled || (!clientObj?.name && !clientObj?.cedula)) return;
    try {
      await sbRequest("barber_clients", {
        method: "POST",
        body: [mapClientToDb(clientObj)],
      });
      setCloudStatus("Sincronizado con nube");
    } catch (err) {
      setCloudStatus(`Local (${err.message})`);
    }
  }, []);

  const syncApptToCloud = useCallback(async (apptObj) => {
    if (!cloudEnabled || !apptObj?.id) return;
    try {
      await sbRequest("barber_appointments", {
        method: "POST",
        body: [mapApptToDb(apptObj)],
      });
      setCloudStatus("Sincronizado con nube");
    } catch (err) {
      setCloudStatus(`Local (${err.message})`);
    }
  }, []);

  const syncFiadoToCloud = useCallback(async (fiadoObj) => {
    if (!cloudEnabled || !fiadoObj?.id) return;
    try {
      await sbRequest("barber_fiados", {
        method: "POST",
        body: [mapFiadoToDb(fiadoObj)],
      });
      setCloudStatus("Sincronizado con nube");
    } catch (err) {
      setCloudStatus(`Local (${err.message})`);
    }
  }, []);

  const pullCloudData = useCallback(async () => {
    if (!cloudEnabled) return;
    try {
      const [dbClients, dbAppts, dbFiados] = await Promise.all([
        sbRequest("barber_clients?select=*"),
        sbRequest("barber_appointments?select=*"),
        sbRequest("barber_fiados?select=*"),
      ]);

      let remotePalette = null;
      let remoteSnow = null;
      try {
        const cfgRows = await sbRequest("barber_config?id=eq.main&select=*");
        if (Array.isArray(cfgRows) && cfgRows[0]) {
          if (cfgRows[0].palette_id && COLOR_PALETTES[cfgRows[0].palette_id]) {
            remotePalette = cfgRows[0].palette_id;
          }
          if (typeof cfgRows[0].snow_enabled === "boolean") {
            remoteSnow = cfgRows[0].snow_enabled;
          }
        }
      } catch {}

      setState((prev) => ({
        ...prev,
        paletteId: remotePalette || prev.paletteId || "navidad",
        snowEnabled:
          typeof remoteSnow === "boolean" ? remoteSnow : prev.snowEnabled,
        clients: Array.isArray(dbClients)
          ? dbClients.map(mapClientFromDb)
          : prev.clients,
        appointments: Array.isArray(dbAppts)
          ? dbAppts.map(mapApptFromDb)
          : prev.appointments,
        fiados: Array.isArray(dbFiados)
          ? dbFiados.map(mapFiadoFromDb)
          : prev.fiados,
      }));
      setCloudStatus("Nube actualizada");
    } catch (err) {
      setCloudStatus(`Local (${err.message})`);
    }
  }, []);

  useEffect(() => {
    pullCloudData();
  }, [pullCloudData]);

  const [now, setNow] = useState(Date.now());
  const [mode, setMode] = useState("cliente");
  const [navTab, setNavTab] = useState("entrada");

  const [tutorialIndex, setTutorialIndex] = useState(0);
  const [tutorialSkipped, setTutorialSkipped] = useState(false);

  const [bursts, setBursts] = useState([]);
  const [dragState, setDragState] = useState(null);
  const [showSanta, setShowSanta] = useState(false);
  const dragInfoRef = useRef(null);

  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [adminTab, setAdminTab] = useState("resumen");

  const [selectedClientKey, setSelectedClientKey] = useState("");
  const [clientSearch, setClientSearch] = useState("");
  const [newClientForm, setNewClientForm] = useState({
    cedula: "",
    name: "",
    phone: "",
    email: "",
  });

  const [authForm, setAuthForm] = useState({
    cedula: "",
    name: "",
    phone: "",
    email: "",
    needsRegistration: false,
    foundExisting: false,
  });
  const [generatedCode, setGeneratedCode] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const todayObj = new Date(now);
  const [calYear, setCalYear] = useState(todayObj.getFullYear());
  const [calMonth, setCalMonth] = useState(todayObj.getMonth());
  const [selectedDay, setSelectedDay] = useState(todayObj.getDate());

  const daysInSelectedMonth = useMemo(
    () => new Date(calYear, calMonth + 1, 0).getDate(),
    [calYear, calMonth]
  );

  useEffect(() => {
    if (selectedDay > daysInSelectedMonth) {
      setSelectedDay(daysInSelectedMonth);
    }
  }, [daysInSelectedMonth, selectedDay]);

  const selectedDateStr = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(
    selectedDay
  ).padStart(2, "0")}`;

  const [bookingStep, setBookingStep] = useState(1);
  const [autopayStage, setAutopayStage] = useState("choose_method");
  const [selectedPayMethod, setSelectedPayMethod] = useState("Pago Móvil");
  const [selectedAccountIdx, setSelectedAccountIdx] = useState(0);
  const [copiedKey, setCopiedKey] = useState("");

  const [booking, setBooking] = useState({
    serviceId: INITIAL_SERVICES[0].id,
    selectedModelCut: "",
    time: "09:00",
    note: "",
    paymentChannel: "Pago Móvil",
    reference: "",
    cedula: "",
    receiptImg: "",
    receiptName: "",
  });
  const [bookingMsg, setBookingMsg] = useState("");
  const [lastWhatsappUrl, setLastWhatsappUrl] = useState("");

  const [cart, setCart] = useState({});
  const [orderMsg, setOrderMsg] = useState("");

  const [newReview, setNewReview] = useState({
    author: "",
    rating: 5,
    comment: "",
    img: "",
  });

  const [bcvInput, setBcvInput] = useState(String(state.bcvRate));
  const [bcvSyncMsg, setBcvSyncMsg] = useState("");
  const [schedForm, setSchedForm] = useState(state.scheduleConfig);
  const [specialDate, setSpecialDate] = useState(selectedDateStr);
  const [specialEndTime, setSpecialEndTime] = useState("15:00");
  const [cutForm, setCutForm] = useState({
    title: "",
    badge: "¡HASTA EL MOMENTO! 🎄✨",
    modelStyle: "Low Fade + Textura",
    serviceId: INITIAL_SERVICES[0].id,
    img: "",
  });
  const [newProduct, setNewProduct] = useState({
    name: "",
    priceUSD: "",
    stock: "5",
    img: "",
    desc: "",
  });
  const [fiadoForm, setFiadoForm] = useState({
    clientName: "",
    cedula: "",
    amountUSD: "",
    note: "",
  });
  const [selectedFiadoKey, setSelectedFiadoKey] = useState("");
  const [abonoAmount, setAbonoAmount] = useState("");
  const [abonoNote, setAbonoNote] = useState("");
  const [fiadosView, setFiadosView] = useState("pendientes");

  const [storeBankForm, setStoreBankForm] = useState(state.storeBank);
  const [ratePercentInput, setRatePercentInput] = useState(
    String(state.commissionRatePercent ?? 1)
  );
  const [whatsappInput, setWhatsappInput] = useState(state.barberWhatsapp);
  const [newPinInput, setNewPinInput] = useState("");
  const [configMsg, setConfigMsg] = useState("");
  const [importStatus, setImportStatus] = useState("");
  const [historyFilter, setHistoryFilter] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      setCloudStatus(
        cloudEnabled
          ? "Nube activa • Almacenamiento local lleno"
          : "Almacenamiento local lleno"
      );
    }
  }, [state]);

  useEffect(() => {
    let active = true;
    const fetchBcv = async () => {
      try {
        const res = await fetch("https://ve.dolarapi.com/v1/dolares/oficial");
        if (!res.ok) return;
        const data = await res.json();
        const rate = Number(data?.promedio || data?.venta || data?.compra);
        if (active && rate > 0) {
          setBcvInput(String(rate));
          setState((prev) => {
            if (Number(prev.bcvRate) === rate && prev.bcvLastSync) return prev;
            return {
              ...prev,
              bcvRate: rate,
              bcvLastSync: new Date().toLocaleString("es-VE"),
              activityHistory: appendLog(
                prev,
                "BCV",
                `Tasa BCV sincronizada automáticamente: Bs. ${rate.toFixed(2)}`
              ),
            };
          });
        }
      } catch {}
    };
    fetchBcv();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);

      setState((prev) => {
        let changed = false;
        let nextState = prev;

        if (prev.clientSession && current >= prev.clientSession.expiresAt) {
          expiredSessionRef.current = prev.clientSession;
          nextState = {
            ...nextState,
            clientSession: null,
            activityHistory: appendLog(
              nextState,
              "Sesión",
              `Sesión expirada tras 15 min (${prev.clientSession.name})`
            ),
          };
          changed = true;
        }

        const activeCuts = (nextState.dailyCuts || []).filter(
          (c) => current - Number(c.createdAt || 0) < CUT_TTL_MS
        );
        const expiredCount = (nextState.dailyCuts || []).length - activeCuts.length;
        if (expiredCount > 0) {
          nextState = {
            ...nextState,
            dailyCuts: activeCuts,
            activityHistory: appendLog(
              nextState,
              "Cortes 24h",
              `Se restablecieron ${expiredCount} foto(s) de corte al cumplirse 24 horas`
            ),
          };
          changed = true;
        }

        return changed ? nextState : prev;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (state.clientSession) return;
    if (!expiredSessionRef.current) return;

    const expired = expiredSessionRef.current;
    expiredSessionRef.current = null;
    setAuthForm({
      cedula: expired.cedula || "",
      name: expired.name || "",
      phone: expired.phone || "",
      email: expired.email || "",
      needsRegistration: false,
      foundExisting: Boolean(expired.cedula),
    });
    setCodeInput("");
    setGeneratedCode("");
    setAuthNotice(
      "Tu sesión de 15 minutos expiró. Ingresa de nuevo con tu cédula o Face ID."
    );
  }, [state.clientSession]);

  const triggerExplosion = (x, y) => {
    const key = "exp_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
    setBursts((prev) => [...prev, { key, x, y }]);
    setTimeout(() => {
      setBursts((prev) => prev.filter((item) => item.key !== key));
    }, 650);
  };

  useEffect(() => {
    const onMove = (e) => {
      const info = dragInfoRef.current;
      if (!info) return;

      const x = e.clientX;
      const y = e.clientY;
      const distFromStart = Math.hypot(x - info.startX, y - info.startY);
      if (distFromStart > 8) {
        info.moved = true;
      }

      info.pivotX = info.pivotX + (x - info.pivotX) * 0.12;
      info.pivotY = info.pivotY + (y - info.pivotY) * 0.12;

      const dx = x - info.pivotX;
      const dy = y - info.pivotY;
      if (Math.hypot(dx, dy) > 8) {
        const angle = Math.atan2(dy, dx);
        if (info.prevAngle !== null) {
          let diff = angle - info.prevAngle;
          if (diff > Math.PI) diff -= Math.PI * 2;
          if (diff < -Math.PI) diff += Math.PI * 2;
          if (diff > 0) {
            info.rightDeg += (diff * 180) / Math.PI;
          }
        }
        info.prevAngle = angle;
      }

      const turnsPct = Math.min(
        100,
        Math.round((info.rightDeg / TARGET_RIGHT_TURNS_DEG) * 100)
      );

      setDragState({
        id: info.id,
        x,
        y,
        deg: info.rightDeg,
        turnsPct,
      });

      if (info.rightDeg >= TARGET_RIGHT_TURNS_DEG) {
        dragInfoRef.current = null;
        setDragState(null);
        triggerExplosion(x, y);
        setShowSanta(true);
      }
    };

    const onUp = (e) => {
      const info = dragInfoRef.current;
      if (!info) return;
      dragInfoRef.current = null;
      setDragState(null);

      if (!info.moved) {
        triggerExplosion(e.clientX || info.startX, e.clientY || info.startY);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, []);

  const onFlakePointerDown = (e, flake) => {
    e.stopPropagation();
    const x = e.clientX;
    const y = e.clientY;
    dragInfoRef.current = {
      id: flake.id,
      startX: x,
      startY: y,
      pivotX: x + 28,
      pivotY: y,
      prevAngle: Math.atan2(y - y, x - (x + 28)),
      rightDeg: 0,
      moved: false,
    };
    setDragState({
      id: flake.id,
      x,
      y,
      deg: 0,
      turnsPct: 0,
    });
  };

  const palette = COLOR_PALETTES[state.paletteId] || COLOR_PALETTES.navidad;
  const isChristmas = palette.id === "navidad";
  const showSnow = isChristmas && Boolean(state.snowEnabled);

  const activeSession =
    state.clientSession && now < state.clientSession.expiresAt
      ? state.clientSession
      : null;

  useEffect(() => {
    if (activeSession?.cedula) {
      setBooking((prev) => ({
        ...prev,
        cedula: normalizeCedula(activeSession.cedula),
      }));
    }
  }, [activeSession]);

  const remainingSec = activeSession
    ? Math.max(0, Math.floor((activeSession.expiresAt - now) / 1000))
    : 0;
  const sessionClock = `${String(Math.floor(remainingSec / 60)).padStart(
    2,
    "0"
  )}:${String(remainingSec % 60).padStart(2, "0")}`;

  const activeDailyCuts = useMemo(
    () =>
      (state.dailyCuts || []).filter(
        (c) => now - Number(c.createdAt || 0) < CUT_TTL_MS
      ),
    [state.dailyCuts, now]
  );

  const sortedClientsAZ = useMemo(() => {
    const raw = Array.isArray(state.clients) ? state.clients : [];
    const byKey = new Map();

    for (const c of raw) {
      const name = String(c.name || "").trim();
      const cedula = normalizeCedula(c.cedula || "");
      if (!name && !cedula) continue;
      const key = cedula || `name:${name.toLowerCase()}`;
      const prev = byKey.get(key) || {
        id: c.id,
        key,
        cedula,
        name: name || `Cliente ${cedula}`,
        phone: c.phone || "",
        email: c.email || "",
        totalSpentUSD: 0,
        visits: [],
      };
      prev.id = c.id || prev.id;
      prev.cedula = cedula || prev.cedula;
      prev.name = name || prev.name;
      prev.phone = c.phone || prev.phone;
      prev.email = c.email || prev.email;
      prev.totalSpentUSD = Math.max(
        Number(prev.totalSpentUSD || 0),
        Number(c.totalSpentUSD || 0)
      );
      if (Array.isArray(c.visits) && c.visits.length > 0) {
        prev.visits = [...c.visits, ...prev.visits];
      }
      byKey.set(key, prev);
    }

    for (const apt of state.appointments || []) {
      const name = String(apt.clientName || "").trim();
      const cedula = normalizeCedula(apt.cedula || "");
      if (!name && !cedula) continue;
      const key = cedula || `name:${name.toLowerCase()}`;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, {
          key,
          cedula,
          name: name || `Cliente ${cedula}`,
          phone: apt.phone || "",
          email: apt.email || "",
          totalSpentUSD: apt.status === "completada" ? Number(apt.priceUSD || 0) : 0,
          visits:
            apt.status === "completada"
              ? [
                  {
                    date: apt.date,
                    service: apt.serviceName,
                    amountUSD: apt.priceUSD,
                    type: `Confirmado (${apt.time})`,
                  },
                ]
              : [],
        });
      } else if (!existing.cedula && cedula) {
        existing.cedula = cedula;
      }
    }

    return Array.from(byKey.values()).sort((a, b) =>
      a.name.localeCompare(b.name, "es", { sensitivity: "base" })
    );
  }, [state.clients, state.appointments]);

  const filteredClientsAZ = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return sortedClientsAZ;
    return sortedClientsAZ.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        normalizeCedula(c.cedula || "").toLowerCase().includes(q) ||
        String(c.phone || "").toLowerCase().includes(q) ||
        String(c.email || "").toLowerCase().includes(q)
    );
  }, [sortedClientsAZ, clientSearch]);

  const clientsWithHistoryCount = useMemo(
    () =>
      sortedClientsAZ.filter(
        (c) => Array.isArray(c.visits) && c.visits.length > 0
      ).length,
    [sortedClientsAZ]
  );

  const activeClientRecord = useMemo(() => {
    if (!selectedClientKey) return null;
    return (
      sortedClientsAZ.find((c) => c.key === selectedClientKey) || null
    );
  }, [sortedClientsAZ, selectedClientKey]);

  const myAppointments = useMemo(() => {
    if (!activeSession) return [];
    const sessCed = normalizeCedula(activeSession.cedula || "");
    const sessName = String(activeSession.name || "").trim().toLowerCase();
    return (state.appointments || []).filter((a) => {
      const aCed = normalizeCedula(a.cedula || "");
      const aName = String(a.clientName || "").trim().toLowerCase();
      return (sessCed && aCed === sessCed) || (sessName && aName === sessName);
    });
  }, [activeSession, state.appointments]);

  const toBs = (usd) =>
    (Number(usd || 0) * Number(state.bcvRate || 1)).toFixed(2);

  const copyTextValue = async (key, text) => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(String(text || ""));
      }
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 1600);
    } catch {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 1600);
    }
  };

  const handleUpdateServicePrice = (serviceId, nextPriceRaw) => {
    if (!(mode === "admin" && adminUnlocked)) return;
    const parsed = parseFloat(nextPriceRaw);
    if (isNaN(parsed) || parsed < 0) return;
    setState((prev) => {
      const updated = prev.services.map((s) =>
        s.id === serviceId ? { ...s, priceUSD: parsed } : s
      );
      const target = prev.services.find((s) => s.id === serviceId);
      return {
        ...prev,
        services: updated,
        activityHistory: appendLog(
          prev,
          "Servicios",
          `Precio actualizado: ${target?.name || serviceId} a $${parsed.toFixed(2)}`
        ),
      };
    });
  };

  const handleUpdateServicePhoto = async (serviceId, file) => {
    if (!(mode === "admin" && adminUnlocked) || !file) return;
    const dataUrl = await readImageFileAsDataUrl(file, 750, 0.72);
    setState((prev) => {
      const updated = prev.services.map((s) =>
        s.id === serviceId ? { ...s, img: dataUrl } : s
      );
      const target = prev.services.find((s) => s.id === serviceId);
      return {
        ...prev,
        services: updated,
        activityHistory: appendLog(
          prev,
          "Servicios",
          `Foto actualizada desde galería para ${target?.name || serviceId}`
        ),
      };
    });
  };

  const handleUpdateFeaturedCutPhoto = async (cutId, file) => {
    if (!(mode === "admin" && adminUnlocked) || !file) return;
    const dataUrl = await readImageFileAsDataUrl(file, 750, 0.72);
    setState((prev) => ({
      ...prev,
      featuredCuts: (prev.featuredCuts || INITIAL_FEATURED_CUTS).map((fc) =>
        fc.id === cutId ? { ...fc, img: dataUrl } : fc
      ),
      activityHistory: appendLog(
        prev,
        "Cortes",
        `Foto actualizada desde galería en tarjeta vertical (${cutId})`
      ),
    }));
  };

  const handleUpdateFeaturedCutName = (cutId, nextName) => {
    if (!(mode === "admin" && adminUnlocked)) return;
    const clean = String(nextName || "").trim();
    if (!clean) return;
    setState((prev) => ({
      ...prev,
      featuredCuts: (prev.featuredCuts || INITIAL_FEATURED_CUTS).map((fc) =>
        fc.id === cutId ? { ...fc, name: clean } : fc
      ),
    }));
  };

  const upsertClientRecord = (list, { cedula, name, phone, email }) => {
    const cleanCedula = normalizeCedula(cedula || "");
    const cleanName = String(name || "").trim();
    const cleanPhone = String(phone || "").trim();
    const cleanEmail = String(email || "").trim();
    const phoneDigits = normalizePhoneDigits(cleanPhone);

    if (!cleanCedula && !cleanName && !phoneDigits) return list;

    const idx = list.findIndex(
      (c) =>
        (cleanCedula && normalizeCedula(c.cedula || "") === cleanCedula) ||
        (cleanName &&
          String(c.name || "").trim().toLowerCase() === cleanName.toLowerCase()) ||
        (phoneDigits && normalizePhoneDigits(c.phone) === phoneDigits)
    );

    if (idx >= 0) {
      const updated = [...list];
      updated[idx] = {
        ...updated[idx],
        cedula: cleanCedula || normalizeCedula(updated[idx].cedula || ""),
        name: cleanName || updated[idx].name,
        phone: cleanPhone || updated[idx].phone,
        email: cleanEmail || updated[idx].email,
      };
      return updated;
    }

    return [
      ...list,
      {
        id: `cli_${cleanCedula || Date.now()}_${Math.random()
          .toString(36)
          .slice(2, 6)}`,
        cedula: cleanCedula,
        name: cleanName || `Cliente ${cleanCedula || cleanPhone}`,
        phone: cleanPhone,
        email: cleanEmail,
        totalSpentUSD: 0,
        visits: [],
      },
    ];
  };

  const resolveFiadoIdentity = useCallback(
    (rawCedula, rawName) => {
      const cleanName = String(rawName || "").trim();
      const explicitCed = normalizeCedula(rawCedula || "");
      let cedula = explicitCed;
      let resolvedName = cleanName;

      if (!cedula && cleanName) {
        const clientMatch = (state.clients || []).find(
          (c) =>
            String(c.name || "").trim().toLowerCase() ===
            cleanName.toLowerCase()
        );
        if (clientMatch?.cedula) {
          cedula = normalizeCedula(clientMatch.cedula);
        }
        if (clientMatch?.name) {
          resolvedName = clientMatch.name;
        }
      }

      if (!cedula && cleanName) {
        const apptMatch = (state.appointments || []).find(
          (a) =>
            String(a.clientName || "").trim().toLowerCase() ===
              cleanName.toLowerCase() && a.cedula
        );
        if (apptMatch?.cedula) {
          cedula = normalizeCedula(apptMatch.cedula);
        }
      }

      const key = cedula || `name:${(resolvedName || "cliente").toLowerCase()}`;
      return {
        key,
        cedula,
        displayName: resolvedName || `Cliente ${cedula}`,
      };
    },
    [state.clients, state.appointments]
  );

  const findClientByCedula = useCallback(
    async (rawCedula) => {
      const cleanCedula = normalizeCedula(rawCedula || "");
      if (!cleanCedula) return null;

      if (cloudEnabled) {
        try {
          const rows = await sbRequest(
            `barber_clients?cedula=eq.${encodeURIComponent(cleanCedula)}&select=*`
          );
          if (Array.isArray(rows) && rows.length > 0) {
            return mapClientFromDb(rows[0]);
          }
        } catch {}
      }

      const localClient = (state.clients || []).find(
        (c) => normalizeCedula(c.cedula || "") === cleanCedula
      );
      if (localClient) {
        return { ...localClient, cedula: cleanCedula };
      }

      const apptMatch = (state.appointments || []).find(
        (a) => normalizeCedula(a.cedula || "") === cleanCedula
      );
      if (apptMatch) {
        return {
          id: `cli_${cleanCedula.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
          cedula: cleanCedula,
          name: apptMatch.clientName || `Cliente ${cleanCedula}`,
          phone: apptMatch.phone || "",
          email: apptMatch.email || "",
          totalSpentUSD: 0,
          visits: [],
        };
      }

      return null;
    },
    [state.clients, state.appointments]
  );

  const openClientSession = useCallback(
    (clientData, logActionText) => {
      const cleanCedula = normalizeCedula(clientData.cedula || "");
      const cleanName = String(clientData.name || "").trim();
      const cleanPhone = String(clientData.phone || "").trim();
      const cleanEmail = String(clientData.email || "").trim();

      const session = {
        id: clientData.id,
        cedula: cleanCedula,
        name: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
        expiresAt: Date.now() + SESSION_DURATION_MS,
      };

      const nextClients = upsertClientRecord(state.clients || [], session);
      const savedClient = nextClients.find(
        (c) =>
          (cleanCedula && normalizeCedula(c.cedula || "") === cleanCedula) ||
          c.name.toLowerCase() === cleanName.toLowerCase()
      );

      setState((prev) => ({
        ...prev,
        clients: nextClients,
        clientSession: session,
        activityHistory: appendLog(
          prev,
          "Clientes",
          logActionText ||
            `Acceso cliente (${session.name} • Cédula ${session.cedula}) — Sesión 15m`
        ),
      }));

      if (savedClient) {
        syncClientToCloud(savedClient);
      }

      setBooking((prev) => ({
        ...prev,
        cedula: cleanCedula || prev.cedula,
      }));
      setAuthForm({
        cedula: cleanCedula,
        name: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
        needsRegistration: false,
        foundExisting: true,
      });
      setAuthNotice("");
      setFaceStatusMsg("");
      setTutorialSkipped(false);
      setTutorialIndex(0);
      setNavTab("inicio");
    },
    [state.clients, syncClientToCloud]
  );

  // --- FACE ID (WebAuthn + Respaldo Local) ---
  const enrollFaceIdCredential = useCallback(
    async ({ label, rpName, userIdBytes, userName, displayName }) => {
      const supportsWebAuthn = isWebAuthnSupported();
      const hostname =
        typeof window !== "undefined" ? window.location.hostname : "localhost";

      if (supportsWebAuthn && hostname) {
        try {
          const challenge = crypto.getRandomValues(new Uint8Array(32));
          const credential = await navigator.credentials.create({
            publicKey: {
              challenge,
              rp: {
                name: rpName || "Barber Studio Rodriguez",
                id: hostname,
              },
              user: {
                id: userIdBytes || crypto.getRandomValues(new Uint8Array(16)),
                name: userName || "usuario@barberstudio.local",
                displayName: displayName || label || "Usuario Barber Studio",
              },
              pubKeyCredParams: [
                { alg: -7, type: "public-key" },
                { alg: -257, type: "public-key" },
              ],
              authenticatorSelection: {
                authenticatorAttachment: "platform",
                userVerification: "required",
                residentKey: "preferred",
              },
              timeout: 60000,
              attestation: "none",
            },
          });

          if (credential?.rawId) {
            return {
              credentialIdB64Url: bufferToBase64Url(credential.rawId),
              simulated: false,
              enrolledAt: new Date().toLocaleString("es-VE"),
            };
          }
        } catch (err) {
          if (err?.name === "NotAllowedError") {
            throw new Error("Verificación de Face ID cancelada o no autorizada.");
          }
        }
      }

      await new Promise((resolve) => setTimeout(resolve, 650));
      return {
        credentialIdB64Url: `local_faceid_${Date.now()}_${Math.random()
          .toString(36)
          .slice(2, 7)}`,
        simulated: true,
        enrolledAt: new Date().toLocaleString("es-VE"),
      };
    },
    []
  );

  const verifyFaceIdCredential = useCallback(async (record) => {
    if (!record) {
      throw new Error("No hay Face ID registrado para este perfil.");
    }

    const supportsWebAuthn = isWebAuthnSupported();
    const hostname =
      typeof window !== "undefined" ? window.location.hostname : "localhost";
    const isLocalSim =
      !record.credentialIdB64Url ||
      String(record.credentialIdB64Url).startsWith("local_faceid_");

    if (supportsWebAuthn && hostname && !isLocalSim) {
      try {
        const challenge = crypto.getRandomValues(new Uint8Array(32));
        const assertion = await navigator.credentials.get({
          publicKey: {
            challenge,
            rpId: hostname,
            allowCredentials: [
              {
                id: base64UrlToBuffer(record.credentialIdB64Url),
                type: "public-key",
              },
            ],
            userVerification: "required",
            timeout: 60000,
          },
        });
        if (!assertion) {
          throw new Error("No se pudo confirmar el rostro con Face ID.");
        }
        return { simulated: false };
      } catch (err) {
        if (err?.name === "NotAllowedError") {
          throw new Error("Face ID cancelado o rostro no reconocido.");
        }
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 650));
    return { simulated: true };
  }, []);

  const handleEnrollClientFaceId = async (targetClientData = null) => {
    const cleanCed = normalizeCedula(
      targetClientData?.cedula || activeSession?.cedula || authForm.cedula || ""
    );
    if (cleanCed.length < 4) {
      setFaceStatusMsg(
        "Ingresa o ten activa una cédula válida para vincular Face ID."
      );
      return;
    }

    setFaceScanning(true);
    setFaceStatusMsg("Escaneando rostro para vincular Face ID...");
    try {
      const existingClient = await findClientByCedula(cleanCed);
      const resolvedName =
        targetClientData?.name ||
        activeSession?.name ||
        authForm.name ||
        existingClient?.name ||
        `Cliente ${cleanCed}`;
      const resolvedPhone =
        targetClientData?.phone ||
        activeSession?.phone ||
        authForm.phone ||
        existingClient?.phone ||
        "";
      const resolvedEmail =
        targetClientData?.email ||
        activeSession?.email ||
        authForm.email ||
        existingClient?.email ||
        "";

      const cred = await enrollFaceIdCredential({
        label: resolvedName,
        rpName: "Barber Studio Rodriguez",
        userName: resolvedEmail || `${cleanCed}@barberstudio.local`,
        displayName: `${resolvedName} (${cleanCed})`,
      });

      const entry = {
        ...cred,
        cedula: cleanCed,
        name: resolvedName,
        phone: resolvedPhone,
        email: resolvedEmail,
      };

      setFaceRegistry((prev) => ({
        ...prev,
        clients: {
          ...prev.clients,
          [cleanCed]: entry,
        },
      }));

      setState((prev) => ({
        ...prev,
        activityHistory: appendLog(
          prev,
          "Face ID",
          `Face ID vinculado a ${resolvedName} (CI ${cleanCed})${
            cred.simulated ? " [modo local]" : ""
          }`
        ),
      }));

      setFaceStatusMsg(
        `Face ID activado para CI ${cleanCed}${
          cred.simulated ? " (modo de prueba local)" : ""
        }.`
      );
    } catch (err) {
      setFaceStatusMsg(err.message || "No se pudo activar Face ID.");
    } finally {
      setFaceScanning(false);
    }
  };

  const handleLoginWithFaceId = async () => {
    const cleanCed = normalizeCedula(authForm.cedula || "");
    const registeredMap = faceRegistry.clients || {};
    const targetRecord = cleanCed
      ? registeredMap[cleanCed]
      : Object.values(registeredMap)[0];

    if (!targetRecord) {
      setAuthNotice(
        cleanCed
          ? `La cédula ${cleanCed} aún no tiene Face ID activado. Entra con tu cédula o regístrate y activa Face ID.`
          : "Aún no hay ningún Face ID de cliente activado en este dispositivo."
      );
      return;
    }

    setFaceScanning(true);
    setAuthNotice("Verificando rostro con Face ID...");
    try {
      await verifyFaceIdCredential(targetRecord);
      const latestClient = await findClientByCedula(targetRecord.cedula);
      openClientSession(
        {
          id: latestClient?.id,
          cedula: targetRecord.cedula,
          name: latestClient?.name || targetRecord.name,
          phone: latestClient?.phone || targetRecord.phone || "",
          email: latestClient?.email || targetRecord.email || "",
        },
        `Ingreso con Face ID (${latestClient?.name || targetRecord.name} • CI ${
          targetRecord.cedula
        })${targetRecord.simulated ? " [modo local]" : ""} — Sesión 15m`
      );
    } catch (err) {
      setAuthNotice(err.message || "Error al autenticar con Face ID.");
    } finally {
      setFaceScanning(false);
    }
  };

  const handleRemoveClientFaceId = (rawCed) => {
    const cleanCed = normalizeCedula(rawCed || "");
    if (!cleanCed) return;
    setFaceRegistry((prev) => {
      const nextClients = { ...(prev.clients || {}) };
      delete nextClients[cleanCed];
      return { ...prev, clients: nextClients };
    });
    setFaceStatusMsg(`Face ID eliminado para la cédula ${cleanCed}.`);
  };

  const handleEnrollAdminFaceId = async () => {
    setFaceScanning(true);
    setConfigMsg("");
    try {
      const cred = await enrollFaceIdCredential({
        label: "Administrador Barber Studio",
        rpName: "Barber Studio Rodriguez Admin",
        userName: "admin@barberstudio.local",
        displayName: "Administrador Barber Studio Rodriguez",
      });
      setFaceRegistry((prev) => ({
        ...prev,
        admin: { ...cred, role: "admin" },
      }));
      setState((prev) => ({
        ...prev,
        activityHistory: appendLog(
          prev,
          "Face ID",
          `Face ID activado para el Panel de Administrador${
            cred.simulated ? " [modo local]" : ""
          }`
        ),
      }));
      setConfigMsg(
        `Face ID de administrador activado${
          cred.simulated ? " (modo de prueba local)" : ""
        }.`
      );
    } catch (err) {
      setConfigMsg(err.message || "No se pudo activar Face ID de administrador.");
    } finally {
      setFaceScanning(false);
    }
  };

  const handleUnlockAdminWithFaceId = async () => {
    if (!faceRegistry.admin) {
      setPinError(
        "Primero desbloquea con PIN y activa Face ID en Configuración."
      );
      return;
    }
    setFaceScanning(true);
    setPinError("");
    try {
      await verifyFaceIdCredential(faceRegistry.admin);
      setAdminUnlocked(true);
      setPinInput("");
      pullCloudData();
      setState((prev) => ({
        ...prev,
        activityHistory: appendLog(
          prev,
          "Admin",
          `Panel del barbero desbloqueado con Face ID${
            faceRegistry.admin?.simulated ? " [modo local]" : ""
          }`
        ),
      }));
    } catch (err) {
      setPinError(err.message || "Face ID no verificado.");
    } finally {
      setFaceScanning(false);
    }
  };

  const handleOpenNewRegistration = useCallback(() => {
    const cleanCedula = normalizeCedula(authForm.cedula || "");
    setAuthForm((prev) => ({
      ...prev,
      cedula: cleanCedula,
      needsRegistration: true,
      foundExisting: false,
    }));
    setAuthNotice(
      "Completa tus 4 datos (cédula, nombre y apellido, teléfono y correo) para guardar tu cuenta desde el primer ingreso."
    );
  }, [authForm.cedula]);

  const handleCheckCedulaOrLogin = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    const cleanCedula = normalizeCedula(authForm.cedula || "");
    if (cleanCedula.length < 4) {
      setAuthNotice("Ingresa tu número de cédula para entrar directo.");
      return;
    }

    setAuthLoading(true);
    setAuthNotice("Buscando tu cédula en Barber Studio Rodriguez...");

    try {
      const existing = await findClientByCedula(cleanCedula);
      if (existing && existing.name) {
        openClientSession(
          { ...existing, cedula: cleanCedula },
          `Ingreso directo por cédula (${existing.name} • ${cleanCedula}) — Sesión 15m`
        );
        return;
      }

      setAuthForm((prev) => ({
        ...prev,
        cedula: cleanCedula,
        needsRegistration: true,
        foundExisting: false,
      }));
      setAuthNotice(
        `La cédula ${cleanCedula} aún no está registrada. Completa cédula, nombre, teléfono y correo para registrarte de una vez.`
      );
    } catch (err) {
      setAuthNotice(`Error al consultar la cédula: ${err.message}`);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSendCode = (e) => {
    if (e?.preventDefault) e.preventDefault();
    const cleanCedula = normalizeCedula(authForm.cedula || "");
    const cleanName = authForm.name.trim();
    const cleanPhone = authForm.phone.trim();
    const cleanEmail = authForm.email.trim();
    const phoneDigits = normalizePhoneDigits(cleanPhone);

    if (
      cleanCedula.length < 4 ||
      !cleanName ||
      phoneDigits.length < 7 ||
      !isValidEmail(cleanEmail)
    ) {
      setAuthNotice(
        "Completa los 4 campos obligatorios: cédula, nombre y apellido, teléfono y correo electrónico válido."
      );
      return;
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    setGeneratedCode(code);
    setCodeInput(code);
    setAuthNotice(
      `Código de verificación ${code} generado para ${cleanEmail}. Toca "Registrar y Entrar".`
    );
  };

  const handleRegisterAndLogin = (e) => {
    if (e?.preventDefault) e.preventDefault();
    const cleanCedula = normalizeCedula(authForm.cedula || "");
    const cleanName = authForm.name.trim();
    const cleanPhone = authForm.phone.trim();
    const cleanEmail = authForm.email.trim();
    const phoneDigits = normalizePhoneDigits(cleanPhone);

    if (cleanCedula.length < 4) {
      setAuthNotice("La cédula es obligatoria para registrarte y entrar luego con ella.");
      return;
    }
    if (!cleanName || phoneDigits.length < 7 || !isValidEmail(cleanEmail)) {
      setAuthNotice(
        "Completa cédula, nombre y apellido, número de teléfono y correo electrónico válido para continuar."
      );
      return;
    }

    openClientSession(
      {
        cedula: cleanCedula,
        name: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
      },
      `Nuevo cliente registrado con cédula ${cleanCedula} (${cleanName} • ${cleanPhone} • ${cleanEmail}) — Sesión 15m`
    );
  };

  const daySlots = useMemo(
    () => buildHalfHourSlots(state.scheduleConfig, selectedDateStr),
    [state.scheduleConfig, selectedDateStr]
  );

  useEffect(() => {
    if (daySlots.length > 0 && !daySlots.includes(booking.time)) {
      setBooking((prev) => ({ ...prev, time: daySlots[0] }));
    }
  }, [daySlots, booking.time]);

  const takenSlots = useMemo(() => {
    return new Set(
      state.appointments
        .filter((a) => a.date === selectedDateStr && a.status !== "cancelada")
        .map((a) => a.time)
    );
  }, [state.appointments, selectedDateStr]);

  const confirmedUSD = useMemo(
    () =>
      state.appointments
        .filter((a) => a.status === "completada")
        .reduce((sum, a) => sum + Number(a.priceUSD || 0), 0),
    [state.appointments]
  );

  const pendingConfirmUSD = useMemo(
    () =>
      state.appointments
        .filter((a) => a.status === "por_confirmar")
        .reduce((sum, a) => sum + Number(a.priceUSD || 0), 0),
    [state.appointments]
  );

  const completedUSD = confirmedUSD;

  const pendingConfirmCount = useMemo(
    () =>
      state.appointments.filter((a) => a.status === "por_confirmar").length,
    [state.appointments]
  );

  const commRate = Number(state.commissionRatePercent ?? 1);
  const commissionDueUSD = confirmedUSD * (commRate / 100);
  const todayKey = getDayKey(now);
  const isTodayCommissionSettled =
    commissionDueUSD <= 0.0001 || Boolean(state.settledCommissionDays?.[todayKey]);
  const isConfirmBlocked = !isTodayCommissionSettled;

  const selectedServiceObj =
    state.services.find((s) => s.id === booking.serviceId) || state.services[0];

  const paymentAccounts = useMemo(
    () => [
      {
        id: "main_store",
        tag: state.storeBank.bankName || "Banco Principal",
        detail: state.storeBank.accountOrPhone || "04120000000",
        bank: state.storeBank.bankName || "Banco de Venezuela",
        idNumber: state.storeBank.idNumber || "V-00000000",
        phoneOrAccount: state.storeBank.accountOrPhone || "04120000000",
        holder: state.storeBank.holderName || "Barber Studio Rodriguez",
      },
      {
        id: "studio_alt",
        tag: "Titular Directo",
        detail: state.storeBank.holderName || "Barber Studio Rodriguez",
        bank: state.storeBank.bankName || "Banco de Venezuela",
        idNumber: state.storeBank.idNumber || "V-00000000",
        phoneOrAccount: state.storeBank.accountOrPhone || "04120000000",
        holder: state.storeBank.holderName || "Barber Studio Rodriguez",
      },
    ],
    [state.storeBank]
  );

  const currentPayAccount =
    paymentAccounts[selectedAccountIdx] || paymentAccounts[0];

  const handleConfirmBookingWithAutopay = (e) => {
    e.preventDefault();
    if (!activeSession || !isValidEmail(activeSession.email)) {
      setBookingMsg(
        "Regístrate o inicia sesión en Perfil con tu cédula, nombre, teléfono y correo electrónico para continuar."
      );
      setNavTab("perfil");
      return;
    }
    if (!daySlots.includes(booking.time) || takenSlots.has(booking.time)) {
      setBookingMsg("Ese turno de 30 min ya no está disponible.");
      return;
    }
    const cleanPayCedula = normalizeCedula(
      booking.cedula || activeSession.cedula || ""
    );
    const cleanRef = booking.reference.trim();
    if (!cleanRef || !cleanPayCedula) {
      setBookingMsg("Ingresa el número de referencia y la cédula del autopago.");
      return;
    }

    const srv = selectedServiceObj;
    const channelLabel = `${selectedPayMethod} • Autopago`;
    const newAppt = {
      id: "apt_" + Date.now(),
      clientName: activeSession.name,
      phone: activeSession.phone,
      email: activeSession.email,
      serviceId: srv.id,
      serviceName: srv.name,
      modelStyle: booking.selectedModelCut || "",
      priceUSD: srv.priceUSD,
      date: selectedDateStr,
      time: booking.time,
      note: booking.note.trim(),
      paymentChannel: channelLabel,
      reference: cleanRef,
      cedula: cleanPayCedula,
      hasReceipt: Boolean(booking.receiptImg),
      status: "por_confirmar",
    };

    const effectiveCedula = activeSession.cedula || cleanPayCedula;
    const nextClients = upsertClientRecord(state.clients || [], {
      cedula: effectiveCedula,
      name: activeSession.name,
      phone: activeSession.phone || "",
      email: activeSession.email || "",
    });
    const savedClient = nextClients.find(
      (c) =>
        (effectiveCedula &&
          normalizeCedula(c.cedula || "") === effectiveCedula) ||
        c.name.toLowerCase() === activeSession.name.toLowerCase()
    );

    const updatedSession =
      !activeSession.cedula && effectiveCedula
        ? { ...activeSession, cedula: effectiveCedula }
        : activeSession;

    const cleanPhone = String(state.barberWhatsapp || "584120000000").replace(
      /\D/g,
      ""
    );
    const waText = [
      "Hola barbero, el pago de la cita ya está listo.",
      `Cliente: ${activeSession.name}`,
      effectiveCedula ? `Cédula cliente: ${effectiveCedula}` : "",
      activeSession.phone ? `Teléfono: ${activeSession.phone}` : "",
      activeSession.email ? `Correo: ${activeSession.email}` : "",
      `Servicio: ${srv.name} ($${srv.priceUSD} / Bs. ${toBs(srv.priceUSD)})`,
      booking.selectedModelCut ? `Modelo elegido: ${booking.selectedModelCut}` : "",
      `Fecha y hora: ${selectedDateStr} a las ${booking.time}`,
      `Método: ${channelLabel}`,
      `Referencia: ${cleanRef}`,
      `Cédula pagador: ${cleanPayCedula}`,
      `Captura: ${
        booking.receiptImg
          ? "Adjunta en app (" + (booking.receiptName || "comprobante") + ")"
          : "Pendiente por enviar/revisar"
      }`,
      booking.note.trim() ? `Nota: ${booking.note.trim()}` : "",
      "Por favor verifica referencia, cédula y captura para confirmar la cita en la página.",
    ]
      .filter(Boolean)
      .join("\n");

    const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(waText)}`;

    setState((prev) => ({
      ...prev,
      clients: nextClients,
      clientSession: updatedSession,
      appointments: [newAppt, ...prev.appointments],
      activityHistory: appendLog(
        prev,
        "Autopago",
        `Autopago (${selectedPayMethod}) enviado por ${activeSession.name} • Ref ${cleanRef} • ${selectedDateStr} ${booking.time}`
      ),
    }));

    if (savedClient) syncClientToCloud(savedClient);
    syncApptToCloud(newAppt);

    setLastWhatsappUrl(waUrl);
    setBookingMsg(
      "Pago registrado como 'Por confirmar'. Envía el aviso por WhatsApp al barbero para que valide referencia, cédula y captura."
    );
    setBooking((prev) => ({
      ...prev,
      note: "",
      reference: "",
      cedula: effectiveCedula || "",
      receiptImg: "",
      receiptName: "",
    }));
    setAutopayStage("choose_method");
    setBookingStep(1);
  };

  const addToCart = (productId) => {
    setCart((prev) => ({ ...prev, [productId]: (prev[productId] || 0) + 1 }));
    setOrderMsg("");
  };

  const cartItems = useMemo(() => {
    return Object.entries(cart)
      .map(([id, qty]) => {
        const prod = state.products.find((p) => p.id === id);
        return prod && qty > 0 ? { ...prod, qty } : null;
      })
      .filter(Boolean);
  }, [cart, state.products]);

  const cartTotalUSD = cartItems.reduce(
    (acc, item) => acc + item.priceUSD * item.qty,
    0
  );

  const updateAppointmentStatus = (id, nextStatus) => {
    if (nextStatus === "completada" && isConfirmBlocked) {
      setAdminTab("comisiones");
      setConfigMsg(
        `Debes liquidar/liberar la comisión del ${commRate}% (${commissionDueUSD.toFixed(2)}) del día ${todayKey} antes de confirmar citas.`
      );
      return;
    }

    const target = state.appointments.find((a) => a.id === id);
    if (!target) return;

    const updatedAppt = { ...target, status: nextStatus };
    const updatedAppointments = state.appointments.map((a) =>
      a.id === id ? updatedAppt : a
    );

    let updatedClients = upsertClientRecord([...(state.clients || [])], {
      cedula: target.cedula || "",
      name: target.clientName,
      phone: target.phone || "",
      email: target.email || "",
    });
    let updatedFiados = [...state.fiados];
    let touchedClient = null;
    let createdFiado = null;

    const ensureClient = (cedula, name, phone, email) => {
      const cleanCed = normalizeCedula(cedula || "");
      updatedClients = upsertClientRecord(updatedClients, {
        cedula: cleanCed,
        name,
        phone,
        email,
      });
      return updatedClients.findIndex(
        (c) =>
          (cleanCed && normalizeCedula(c.cedula || "") === cleanCed) ||
          (email && c.email && c.email.toLowerCase() === email.toLowerCase()) ||
          c.name.toLowerCase() === name.toLowerCase()
      );
    };

    if (nextStatus === "completada" && target.status !== "completada") {
      const idx = ensureClient(
        target.cedula,
        target.clientName,
        target.phone,
        target.email
      );
      const c = updatedClients[idx];
      updatedClients[idx] = {
        ...c,
        totalSpentUSD:
          Number(c.totalSpentUSD || 0) + Number(target.priceUSD || 0),
        visits: [
          {
            date: target.date,
            service: target.serviceName,
            amountUSD: target.priceUSD,
            type: `Confirmado (${target.time})`,
          },
          ...(c.visits || []),
        ],
      };
      touchedClient = updatedClients[idx];
    } else {
      const idx = ensureClient(
        target.cedula,
        target.clientName,
        target.phone,
        target.email
      );
      touchedClient = updatedClients[idx];
    }

    if (nextStatus === "fiado" && target.status !== "fiado") {
      ensureClient(target.cedula, target.clientName, target.phone, target.email);
      const amt = Number(target.priceUSD || 0);
      createdFiado = {
        id: "f_" + Date.now(),
        clientName: target.clientName,
        cedula: normalizeCedula(target.cedula || ""),
        totalUSD: amt,
        remainingUSD: amt,
        note: `Cita fiada: ${target.serviceName} (${target.date})`,
        date: selectedDateStr,
        status: "pendiente",
        movements: [
          {
            id: "mv_" + Date.now(),
            date: new Date().toLocaleString("es-VE"),
            type: "Cargo inicial",
            amountUSD: amt,
            note: `Cita ${target.serviceName}`,
          },
        ],
      };
      updatedFiados.unshift(createdFiado);
    }

    setState((prev) => ({
      ...prev,
      appointments: updatedAppointments,
      clients: updatedClients,
      fiados: updatedFiados,
      activityHistory: appendLog(
        prev,
        "Agenda",
        `Cita de ${target.clientName} (${target.serviceName}) marcada como "${nextStatus}"`
      ),
    }));

    syncApptToCloud(updatedAppt);
    if (touchedClient) syncClientToCloud(touchedClient);
    if (createdFiado) syncFiadoToCloud(createdFiado);
  };

  const fiadoClientsSummary = useMemo(() => {
    const map = new Map();
    for (const f of state.fiados || []) {
      const identity = resolveFiadoIdentity(f.cedula, f.clientName);
      const total = Number(f.totalUSD ?? f.amountUSD ?? 0);
      const rem = f.paid
        ? 0
        : Number(f.remainingUSD ?? f.amountUSD ?? total);
      const current = map.get(identity.key) || {
        key: identity.key,
        cedula: identity.cedula,
        clientName: identity.displayName,
        totalUSD: 0,
        remainingUSD: 0,
        records: [],
      };
      if (identity.cedula && !current.cedula) {
        current.cedula = identity.cedula;
      }
      if (identity.displayName && current.clientName.startsWith("Cliente ")) {
        current.clientName = identity.displayName;
      }
      current.totalUSD += total;
      current.remainingUSD += rem;
      current.records.push(f);
      map.set(identity.key, current);
    }
    return Array.from(map.values()).sort((a, b) =>
      a.clientName.localeCompare(b.clientName, "es", { sensitivity: "base" })
    );
  }, [state.fiados, resolveFiadoIdentity]);

  const activeFiadoProfile = useMemo(() => {
    if (!selectedFiadoKey) return null;
    return (
      fiadoClientsSummary.find((c) => c.key === selectedFiadoKey) || null
    );
  }, [fiadoClientsSummary, selectedFiadoKey]);

  const applyAbonoToClientKey = (
    clientKey,
    amountToPay,
    noteText,
    fullPay = false
  ) => {
    const profile = fiadoClientsSummary.find((c) => c.key === clientKey);
    if (!profile) return;

    let remainingBudget = fullPay ? Infinity : Number(amountToPay || 0);
    if (!fullPay && (isNaN(remainingBudget) || remainingBudget <= 0)) {
      return;
    }

    let appliedTotal = 0;
    const changedFiados = [];
    const updatedFiados = (state.fiados || []).map((f) => {
      const fIdentity = resolveFiadoIdentity(f.cedula, f.clientName);
      if (fIdentity.key !== clientKey) return f;
      const currentRem = f.paid
        ? 0
        : Number(f.remainingUSD ?? f.amountUSD ?? 0);
      if (currentRem <= 0 || remainingBudget <= 0) return f;

      const payNow = Math.min(currentRem, remainingBudget);
      remainingBudget -= payNow;
      appliedTotal += payNow;
      const nextRem = Math.max(0, Number((currentRem - payNow).toFixed(2)));
      const isNowPaid = nextRem <= 0.009;

      const mv = {
        id: "mv_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
        date: new Date().toLocaleString("es-VE"),
        type: isNowPaid ? "Pago completo" : "Abono",
        amountUSD: payNow,
        note:
          noteText?.trim() ||
          (isNowPaid ? "Saldo liquidado" : "Abono registrado"),
      };

      const nextRecord = {
        ...f,
        cedula: fIdentity.cedula || normalizeCedula(f.cedula || ""),
        remainingUSD: nextRem,
        paid: isNowPaid,
        status: isNowPaid ? "pagado" : "abonado",
        paidAt: isNowPaid ? new Date().toLocaleString("es-VE") : f.paidAt,
        movements: [mv, ...(f.movements || [])],
      };
      changedFiados.push(nextRecord);
      return nextRecord;
    });

    if (appliedTotal <= 0) return;

    setState((prev) => ({
      ...prev,
      fiados: updatedFiados,
      activityHistory: appendLog(
        prev,
        "Fiados",
        `${fullPay ? "Pago completo" : "Abono"} de $${appliedTotal.toFixed(2)} registrado para ${profile.clientName}${profile.cedula ? ` (CI ${profile.cedula})` : ""}`
      ),
    }));

    changedFiados.forEach((rec) => syncFiadoToCloud(rec));
    setAbonoAmount("");
    setAbonoNote("");
  };

  const paidFiadosList = useMemo(
    () =>
      (state.fiados || []).filter(
        (f) => f.paid || Number(f.remainingUSD ?? f.amountUSD ?? 0) <= 0.009
      ),
    [state.fiados]
  );

  const pendingFiadosUSD = useMemo(
    () =>
      (state.fiados || [])
        .filter((f) => !f.paid)
        .reduce(
          (sum, f) => sum + Number(f.remainingUSD ?? f.amountUSD ?? 0),
          0
        ),
    [state.fiados]
  );

  const syncBcvManual = async () => {
    setBcvSyncMsg("Consultando tasa oficial...");
    try {
      const res = await fetch("https://ve.dolarapi.com/v1/dolares/oficial");
      if (!res.ok) throw new Error("HTTP");
      const data = await res.json();
      const rate = Number(data?.promedio || data?.venta || data?.compra);
      if (rate > 0) {
        setBcvInput(String(rate));
        const stamp = new Date().toLocaleString("es-VE");
        setState((prev) => ({
          ...prev,
          bcvRate: rate,
          bcvLastSync: stamp,
          activityHistory: appendLog(
            prev,
            "BCV",
            `Tasa BCV actualizada desde fuente oficial: Bs. ${rate.toFixed(2)}`
          ),
        }));
        setBcvSyncMsg(`Actualizada a Bs. ${rate.toFixed(2)} (${stamp}).`);
        return;
      }
      throw new Error("Sin valor");
    } catch {
      const manualVal = parseFloat(bcvInput);
      if (!isNaN(manualVal) && manualVal > 0) {
        const stamp = new Date().toLocaleString("es-VE");
        setState((prev) => ({
          ...prev,
          bcvRate: manualVal,
          bcvLastSync: stamp,
          activityHistory: appendLog(
            prev,
            "BCV",
            `Tasa BCV guardada manualmente: Bs. ${manualVal.toFixed(2)}`
          ),
        }));
        setBcvSyncMsg(
          "No hubo conexión directa con la API externa; se guardó tu tasa manual."
        );
      } else {
        setBcvSyncMsg("Ingresa un número válido para actualizar la tasa.");
      }
    }
  };

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || "");
        if (file.name.toLowerCase().endsWith(".json")) {
          const parsed = JSON.parse(text);
          setState((prev) => {
            const merged = {
              ...prev,
              ...parsed,
              services: Array.isArray(parsed.services)
                ? parsed.services
                : prev.services,
              products: Array.isArray(parsed.products)
                ? parsed.products
                : prev.products,
              appointments: Array.isArray(parsed.appointments)
                ? parsed.appointments
                : prev.appointments,
              fiados: Array.isArray(parsed.fiados) ? parsed.fiados : prev.fiados,
              clients: Array.isArray(parsed.clients)
                ? parsed.clients
                : prev.clients,
              dailyCuts: Array.isArray(parsed.dailyCuts)
                ? parsed.dailyCuts
                : prev.dailyCuts,
            };
            return {
              ...merged,
              activityHistory: appendLog(
                merged,
                "Importar",
                `Archivo JSON importado: ${file.name}`
              ),
            };
          });
          setImportStatus(`Importado correctamente: ${file.name}`);
        } else {
          const lines = text
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          const added = [];
          for (const line of lines) {
            const [name, priceStr, stockStr, desc] = line
              .split(",")
              .map((s) => s?.trim());
            const priceUSD = parseFloat(priceStr);
            if (name && !isNaN(priceUSD)) {
              added.push({
                id: "imp_" + Date.now() + "_" + added.length,
                name,
                priceUSD,
                stock: parseInt(stockStr || "5", 10) || 5,
                img: INITIAL_PRODUCTS[0].img,
                desc: desc || "Importado desde archivo",
              });
            }
          }
          if (added.length > 0) {
            setState((prev) => {
              const updated = {
                ...prev,
                products: [...added, ...prev.products],
              };
              return {
                ...updated,
                activityHistory: appendLog(
                  updated,
                  "Importar",
                  `Importados ${added.length} producto(s) desde ${file.name}`
                ),
              };
            });
            setImportStatus(
              `Se importaron ${added.length} productos desde ${file.name}.`
            );
          } else {
            setImportStatus(
              "No se encontraron filas válidas (usa JSON o CSV: nombre,precio,stock,desc)."
            );
          }
        }
      } catch {
        setImportStatus("Error al leer el archivo. Verifica el formato.");
      }
    };
    reader.readAsText(file);
  };

  const filteredLogs = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    const list = state.activityHistory || [];
    if (!q) return list;
    return list.filter(
      (item) =>
        item.action.toLowerCase().includes(q) ||
        item.module.toLowerCase().includes(q) ||
        item.timestamp.toLowerCase().includes(q)
    );
  }, [state.activityHistory, historyFilter]);

  const monthNames = [
    "Enero",
    "Febrero",
    "Marzo",
    "Abril",
    "Mayo",
    "Junio",
    "Julio",
    "Agosto",
    "Septiembre",
    "Octubre",
    "Noviembre",
    "Diciembre",
  ];

  const adminSections = [
    ["resumen", "RESUMEN"],
    ["clientes", "CLIENTES"],
    ["agenda", "AGENDA"],
    ["finanzas", "FINANZAS"],
    ["fiados", "FIADOS"],
    ["catalogo", "CATÁLOGO"],
    ["importar", "IMPORTAR"],
    ["comisiones", "COMISIONES"],
    ["configuracion", "CONFIGURACIÓN"],
    ["historial", "HISTORIAL"],
  ];

  const panelCard = `rounded-3xl border ${palette.borderClass} bg-white/[0.06] backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_18px_40px_rgba(0,0,0,0.5)] ${palette.glowClass}`;
  const subCard = `rounded-2xl border ${palette.borderClass} bg-white/[0.05] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]`;
  const glassPillBtn =
    "rounded-full border border-white/20 bg-white/[0.08] hover:bg-white/[0.15] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] transition";

  const displayUserSubline =
    mode === "admin"
      ? adminUnlocked
        ? "Modo barbero activo"
        : "Acceso protegido por PIN / Face ID"
      : activeSession?.name
      ? `Cliente: ${activeSession.name}${
          activeSession.cedula ? ` • CI ${activeSession.cedula}` : ""
        } • ${sessionClock}`
      : "Invitado • Ingresa con cédula o Face ID";

  const avatarInitial =
    mode === "admin"
      ? "B"
      : (activeSession?.name || "R").trim().charAt(0).toUpperCase() || "R";

  const renderBrandCircle = (
    sizeClass = "h-9 w-9",
    textClass = "text-base",
    withHat = false
  ) => (
    <div className="relative shrink-0">
      {withHat && isChristmas && (
        <SantaHat className="w-6 h-4 -top-2.5 -left-1.5 -rotate-12 z-10 pointer-events-none absolute" />
      )}
      <div
        className={`${sizeClass} rounded-full border ${palette.borderClass} bg-white/10 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] overflow-hidden flex items-center justify-center font-serif ${textClass} text-zinc-100`}
      >
        {state.companyLogo ? (
          <img
            src={state.companyLogo}
            alt="Logo de la empresa"
            className="h-full w-full object-cover"
          />
        ) : (
          <span>{avatarInitial}</span>
        )}
      </div>
    </div>
  );

  const featuredCutsList = state.featuredCuts || INITIAL_FEATURED_CUTS;
  const currentTourStep = TOUR_STEPS[tutorialIndex] || TOUR_STEPS[0];

  const handleHomeCardClick = (card) => {
    if (card.id === "citas") {
      setBookingStep(1);
      setNavTab("citas");
    } else if (card.id === "servicio") {
      setBookingStep(1);
      setNavTab("servicios_promo");
    } else if (card.id === "cortes") {
      setNavTab("servicios_promo");
    } else if (card.id === "productos") {
      setNavTab("productos");
    }
  };

  const currentClientFaceIdRecord = useMemo(() => {
    const cleanCed = normalizeCedula(
      activeSession?.cedula || authForm.cedula || ""
    );
    if (cleanCed && faceRegistry.clients?.[cleanCed]) {
      return faceRegistry.clients[cleanCed];
    }
    if (!cleanCed && !activeSession) {
      const list = Object.values(faceRegistry.clients || {});
      return list[0] || null;
    }
    return null;
  }, [activeSession, authForm.cedula, faceRegistry.clients]);

  const renderClientAuthFields = (compact = false) => {
    const cleanCedula = normalizeCedula(authForm.cedula || "");
    const showRegFields = Boolean(authForm.needsRegistration);
    const hasAnyClientFaceId =
      Object.keys(faceRegistry.clients || {}).length > 0;

    return (
      <div className="space-y-3.5 text-xs">
        <div className="space-y-2">
          <p className={`text-xs ${palette.accentText} font-semibold`}>
            Si ya estás registrado, ingresa con tu cédula o usa Face ID para entrar
            directo.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              placeholder="Cédula (ej. V-12345678 o 12345678)"
              value={authForm.cedula}
              onChange={(e) => {
                const nextCed = e.target.value;
                setAuthForm((prev) => ({
                  ...prev,
                  cedula: nextCed,
                  foundExisting: false,
                }));
                setAuthNotice("");
              }}
              className="flex-1 px-4 py-3.5 rounded-full bg-black/45 border border-white/25 backdrop-blur-md text-white placeholder:text-zinc-400 font-semibold"
            />
            <button
              type="button"
              disabled={authLoading || faceScanning}
              onClick={handleCheckCedulaOrLogin}
              className={`px-6 py-3.5 rounded-full font-extrabold text-xs tracking-wide shrink-0 ${palette.primaryBtn}`}
            >
              {authLoading ? "Buscando..." : "Entrar →"}
            </button>
          </div>

          <button
            type="button"
            disabled={faceScanning || authLoading}
            onClick={handleLoginWithFaceId}
            className={`w-full py-3 rounded-full font-bold text-xs flex items-center justify-center gap-2 ${palette.secondaryPillBtn}`}
          >
            <span>🪪</span>
            <span>
              {faceScanning
                ? "Verificando Face ID..."
                : currentClientFaceIdRecord
                ? `Entrar con Face ID (${currentClientFaceIdRecord.cedula})`
                : hasAnyClientFaceId
                ? "Entrar con Face ID"
                : "Face ID (vincula en tu perfil o cédula)"}
            </span>
          </button>

          <div className="pt-1 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleOpenNewRegistration}
              className={`text-left text-[11px] font-extrabold uppercase tracking-wider ${palette.accentText} hover:opacity-90 underline underline-offset-4`}
            >
              SI ERES NUEVO REGÍSTRATE AQUÍ
            </button>
            {showRegFields && (
              <button
                type="button"
                onClick={() => {
                  setAuthForm((prev) => ({ ...prev, needsRegistration: false }));
                  setAuthNotice("");
                }}
                className="text-[11px] text-zinc-400 hover:text-zinc-200 underline"
              >
                Ocultar registro
              </button>
            )}
          </div>
        </div>

        {showRegFields && (
          <div className="space-y-2.5 pt-3 border-t border-white/15">
            <p className={`text-[11px] ${palette.mutedAccentText} font-semibold`}>
              Registro de usuario nuevo — completa tus 4 datos y se guardarán para
              tus próximos ingresos:
            </p>
            <input
              type="text"
              placeholder="1. Cédula (ej. V-12345678)"
              value={authForm.cedula}
              onChange={(e) =>
                setAuthForm({ ...authForm, cedula: e.target.value })
              }
              className="w-full px-4 py-3 rounded-2xl bg-black/45 border border-white/20 backdrop-blur-md text-white placeholder:text-zinc-400"
            />
            <input
              type="text"
              placeholder="2. Nombre y apellido"
              value={authForm.name}
              onChange={(e) =>
                setAuthForm({ ...authForm, name: e.target.value })
              }
              className="w-full px-4 py-3 rounded-2xl bg-black/45 border border-white/20 backdrop-blur-md text-white placeholder:text-zinc-400"
            />
            <input
              type="tel"
              placeholder="3. Número de teléfono (ej. 04120000000)"
              value={authForm.phone}
              onChange={(e) =>
                setAuthForm({ ...authForm, phone: e.target.value })
              }
              className="w-full px-4 py-3 rounded-2xl bg-black/45 border border-white/20 backdrop-blur-md text-white placeholder:text-zinc-400"
            />
            <input
              type="email"
              placeholder="4. Correo electrónico"
              value={authForm.email}
              onChange={(e) =>
                setAuthForm({ ...authForm, email: e.target.value })
              }
              className="w-full px-4 py-3 rounded-2xl bg-black/45 border border-white/20 backdrop-blur-md text-white placeholder:text-zinc-400"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSendCode}
                className={`px-4 py-2.5 rounded-full font-semibold ${palette.secondaryPillBtn}`}
              >
                {compact ? "Generar código" : "Enviar / Generar código"}
              </button>
              <input
                type="text"
                placeholder="Código de verificación (opcional)"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                className="flex-1 min-w-[140px] px-4 py-2.5 rounded-full bg-black/45 border border-white/20"
              />
            </div>

            {generatedCode && (
              <p className="text-[11px] text-zinc-300">
                Código generado: <b>{generatedCode}</b>
              </p>
            )}

            <button
              type="button"
              onClick={handleRegisterAndLogin}
              className={`w-full py-3.5 rounded-full font-extrabold text-xs tracking-wide ${palette.primaryBtn}`}
            >
              Entrar y Guardar {cleanCedula ? `(${cleanCedula})` : ""} →
            </button>
          </div>
        )}

        {authNotice && <p className={palette.accentText}>{authNotice}</p>}
      </div>
    );
  };

  const welcomeName = (activeSession?.name || authForm.name || "").trim();

  return (
    <div
      className="relative min-h-screen pb-36 text-zinc-100 bg-cover bg-center overflow-x-clip"
      style={{
        backgroundColor: palette.bgBase,
        backgroundImage: `linear-gradient(to bottom, ${
          isChristmas ? "rgba(18,12,16,0.78)" : "rgba(5,11,14,0.88)"
        }, rgba(4,9,12,0.96)), url(${state.bgImage})`,
      }}
    >
      <style>{`
        @keyframes snowFallBg {
          0% {
            transform: translate3d(0, -10vh, 0) rotate(0deg);
            opacity: 0;
          }
          15% {
            opacity: 0.7;
          }
          85% {
            opacity: 0.7;
          }
          100% {
            transform: translate3d(var(--drift, 14px), 105vh, 0) rotate(360deg);
            opacity: 0;
          }
        }
        @keyframes burstPop {
          0% {
            transform: translate(-50%, -50%) scale(0.5);
            opacity: 1;
          }
          100% {
            transform: translate(-50%, -50%) scale(2.3);
            opacity: 0;
          }
        }
        .bg-snowflake {
          position: fixed;
          top: -8vh;
          z-index: 10;
          color: #ffffff;
          text-shadow: 0 0 8px rgba(255,255,255,0.45);
          animation-name: snowFallBg;
          animation-timing-function: linear;
          animation-iteration-count: infinite;
          cursor: grab;
          touch-action: none;
        }
        .bg-snowflake:active {
          cursor: grabbing;
        }
        .burst-fx {
          position: fixed;
          z-index: 25;
          pointer-events: none;
          animation: burstPop 0.65s ease-out forwards;
        }
      `}</style>

      {showSnow &&
        SNOWFLAKES.map((flake) => {
          const isDragged = dragState?.id === flake.id;
          return (
            <span
              key={flake.id}
              onPointerDown={(e) => onFlakePointerDown(e, flake)}
              title="Toca para explotar o gira ~3 vueltas a la derecha"
              className="bg-snowflake select-none px-1.5 py-1"
              style={{
                left: flake.left,
                fontSize: flake.size,
                animationDuration: flake.duration,
                animationDelay: flake.delay,
                "--drift": flake.drift,
                opacity: isDragged ? 0 : undefined,
              }}
            >
              ❄
            </span>
          );
        })}

      {dragState && (
        <div
          style={{
            left: dragState.x,
            top: dragState.y,
            transform: `translate(-50%, -50%) rotate(${dragState.deg}deg) scale(${
              1 + (dragState.turnsPct / 100) * 0.45
            })`,
          }}
          className="fixed z-40 pointer-events-none flex flex-col items-center"
        >
          <span className="text-3xl text-sky-200 drop-shadow-[0_0_12px_rgba(56,189,248,0.9)]">
            ❄
          </span>
          <span className="mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-black/85 text-sky-200 border border-sky-300/40 whitespace-nowrap">
            {dragState.turnsPct}% (3 giros ↻)
          </span>
        </div>
      )}

      {bursts.map((b) => (
        <div
          key={b.key}
          style={{ left: b.x, top: b.y }}
          className="burst-fx text-sky-200 text-2xl font-bold"
        >
          ✦ ❄ ✦
        </div>
      ))}

      {showSanta && <SantaModal onClose={() => setShowSanta(false)} />}

      <header className="sticky top-0 z-30 border-b border-white/15 bg-black/50 backdrop-blur-2xl shadow-[inset_0_-1px_0_rgba(255,255,255,0.08)]">
        <div className="max-w-3xl mx-auto px-4 py-3.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            {renderBrandCircle("h-10 w-10", "text-base", true)}
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-extrabold tracking-[0.12em] text-white truncate">
                BARBER STUDIO RODRIGUEZ {isChristmas ? "🎄" : ""}
              </p>
              <p className="text-[11px] text-zinc-300/85 truncate">
                {displayUserSubline} • BCV Bs. {Number(state.bcvRate).toFixed(2)} •{" "}
                {cloudStatus}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setMode("cliente")}
              className={`px-3.5 py-1.5 rounded-full text-[11px] font-semibold border transition ${
                mode === "cliente"
                  ? palette.activePill
                  : "bg-white/[0.06] text-zinc-300 border-white/15 hover:bg-white/15 backdrop-blur-md"
              }`}
            >
              Cliente
            </button>
            {mode === "admin" && adminUnlocked ? (
              <button
                onClick={() => {
                  setAdminUnlocked(false);
                  setPinInput("");
                  setMode("cliente");
                }}
                className="px-3.5 py-1.5 rounded-full text-[11px] font-semibold tracking-wider uppercase bg-rose-500/25 text-rose-200 border border-rose-300/35 hover:bg-rose-500/35 backdrop-blur-md"
              >
                → SALIR
              </button>
            ) : (
              <button
                onClick={() => setMode("admin")}
                className={`px-3.5 py-1.5 rounded-full text-[11px] font-semibold border transition ${
                  mode === "admin"
                    ? palette.activePill
                    : "bg-white/[0.06] text-zinc-300 border-white/15 hover:bg-white/15 backdrop-blur-md"
                }`}
              >
                Admin
              </button>
            )}
          </div>
        </div>

        {mode === "admin" && adminUnlocked && (
          <div className="border-t border-white/10 bg-black/35 backdrop-blur-xl">
            <div className="max-w-3xl mx-auto px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
              {adminSections.map(([key, label]) => {
                const active = adminTab === key;
                return (
                  <button
                    key={key}
                    onClick={() => setAdminTab(key)}
                    className={`px-3.5 py-1.5 rounded-full text-[11px] font-semibold tracking-wider shrink-0 transition ${
                      active
                        ? palette.activePill
                        : "text-zinc-300 hover:bg-white/10"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      <main className="relative z-20 max-w-3xl mx-auto px-4 pt-5 space-y-5">
        {mode === "admin" ? (
          !adminUnlocked ? (
            <section
              className={`${panelCard} p-6 max-w-xs mx-auto space-y-4 text-center`}
            >
              <span className="text-[10px] uppercase tracking-[0.25em] text-zinc-300 font-semibold">
                ACCESO RESTRINGIDO
              </span>
              <h2 className="text-2xl font-serif font-normal text-white">
                Panel del barbero
              </h2>
              <p className="text-xs text-zinc-300">
                Ingresa el PIN maestro de 4 dígitos o usa Face ID para abrir la
                agenda, las finanzas y los fiados.
              </p>

              {faceRegistry.admin && (
                <button
                  type="button"
                  disabled={faceScanning}
                  onClick={handleUnlockAdminWithFaceId}
                  className={`w-full py-2.5 rounded-full text-xs font-extrabold flex items-center justify-center gap-2 ${palette.primaryBtn}`}
                >
                  <span>🪪</span>
                  <span>
                    {faceScanning ? "Escaneando..." : "Desbloquear con Face ID"}
                  </span>
                </button>
              )}

              <div className="flex justify-center gap-3 py-1">
                {[0, 1, 2, 3].map((idx) => (
                  <span
                    key={idx}
                    className={`h-3 w-3 rounded-full border ${
                      pinInput.length > idx
                        ? `${palette.badgeSoft} bg-amber-300 border-amber-300`
                        : "border-white/35 bg-transparent"
                    }`}
                  />
                ))}
              </div>

              {pinError && <p className="text-xs text-rose-400">{pinError}</p>}

              <div className="grid grid-cols-3 gap-2.5 text-sm font-semibold">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => {
                      if (pinInput.length >= 4) return;
                      const next = pinInput + num;
                      setPinInput(next);
                      setPinError("");
                      if (next.length === 4) {
                        if (next === (state.adminPin || DEFAULT_PIN)) {
                          setAdminUnlocked(true);
                          setPinInput("");
                          pullCloudData();
                          setState((prev) => ({
                            ...prev,
                            activityHistory: appendLog(
                              prev,
                              "Admin",
                              "Acceso al panel del barbero desbloqueado con PIN"
                            ),
                          }));
                        } else {
                          setPinError("PIN incorrecto");
                          setTimeout(() => setPinInput(""), 350);
                        }
                      }
                    }}
                    className={`py-3 ${glassPillBtn}`}
                  >
                    {num}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setPinInput("");
                    setPinError("");
                  }}
                  className={`py-3 text-[11px] uppercase tracking-wider text-zinc-300 ${glassPillBtn}`}
                >
                  LIMPIAR
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (pinInput.length >= 4) return;
                    const next = pinInput + "0";
                    setPinInput(next);
                    if (next.length === 4) {
                      if (next === (state.adminPin || DEFAULT_PIN)) {
                        setAdminUnlocked(true);
                        setPinInput("");
                        pullCloudData();
                      } else {
                        setPinError("PIN incorrecto");
                        setTimeout(() => setPinInput(""), 350);
                      }
                    }
                  }}
                  className={`py-3 ${glassPillBtn}`}
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPinInput((p) => p.slice(0, -1));
                    setPinError("");
                  }}
                  className={`py-3 text-xs ${glassPillBtn}`}
                >
                  ⌫
                </button>
              </div>

              <p className="text-[11px] text-zinc-400">
                PIN inicial {DEFAULT_PIN} • cámbialo en Configuración
              </p>
            </section>
          ) : (
            <div className="space-y-5">
              {isConfirmBlocked && (
                <div
                  className={`${subCard} p-4 border-rose-400/40 bg-rose-500/10 text-xs flex flex-wrap items-center justify-between gap-2`}
                >
                  <span>
                    <b>Bloqueo activo:</b> No se ha liquidado la comisión del{" "}
                    {commRate}% (${commissionDueUSD.toFixed(2)}) del día{" "}
                    {todayKey}. Confirmar citas está bloqueado hasta liberarla.
                  </span>
                  <button
                    onClick={() => setAdminTab("comisiones")}
                    className={`px-4 py-2 rounded-full font-bold ${palette.primaryBtn}`}
                  >
                    Ir a Comisiones
                  </button>
                </div>
              )}

              {adminTab === "resumen" && (
                <div className="space-y-4 text-xs">
                  <div
                    className={`${panelCard} p-5 flex flex-wrap items-center justify-between gap-3`}
                  >
                    <div>
                      <span className="text-[10px] uppercase tracking-[0.22em] text-zinc-300 font-semibold">
                        CENTRO DE CONTROL • {cloudStatus.toUpperCase()}
                      </span>
                      <h2 className="text-2xl font-serif text-white">
                        Resumen de la barbería
                      </h2>
                      <p className="text-zinc-300">
                        Fecha activa: {selectedDateStr} • Tasa BCV: Bs.{" "}
                        {Number(state.bcvRate).toFixed(2)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={pullCloudData}
                      className={`px-4 py-2.5 rounded-full font-bold ${palette.primaryBtn}`}
                    >
                      Actualizar Nube
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className={`${panelCard} p-4`}>
                      <p className="text-zinc-300">Confirmado</p>
                      <p className="text-base font-bold text-white mt-1">
                        ${confirmedUSD.toFixed(2)}
                      </p>
                      <p className="text-zinc-400">
                        Bs. {toBs(confirmedUSD)} • Por confirmar: $
                        {pendingConfirmUSD.toFixed(2)}
                      </p>
                    </div>
                    <div className={`${panelCard} p-4`}>
                      <p className="text-zinc-300">Fiados Pendientes</p>
                      <p
                        className={`text-base font-bold ${palette.accentText} mt-1`}
                      >
                        ${pendingFiadosUSD.toFixed(2)}
                      </p>
                      <p className="text-zinc-400">
                        Bs. {toBs(pendingFiadosUSD)}
                      </p>
                    </div>
                    <div className={`${panelCard} p-4`}>
                      <p className="text-zinc-300">Clientes (A–Z)</p>
                      <p className="text-base font-bold text-white mt-1">
                        {sortedClientsAZ.length}
                      </p>
                      <p className="text-zinc-400">
                        {pendingConfirmCount} cita(s) por confirmar
                      </p>
                    </div>
                    <div className={`${panelCard} p-4`}>
                      <p className={palette.accentText}>Comisión ({commRate}%)</p>
                      <p
                        className={`text-base font-bold ${palette.accentText} mt-1`}
                      >
                        ${commissionDueUSD.toFixed(2)}
                      </p>
                      <p className="text-zinc-400">
                        {isTodayCommissionSettled ? "Liberada hoy" : "Pendiente hoy"}
                      </p>
                    </div>
                  </div>

                  <div className={`${panelCard} p-5 space-y-3`}>
                    <p className="font-bold text-sm text-white">
                      Accesos rápidos del barbero
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setAdminTab("clientes")}
                        className={`${subCard} p-3 text-left hover:border-amber-300/60`}
                      >
                        <p className="font-bold text-white">
                          Clientes ({sortedClientsAZ.length})
                        </p>
                        <p className="text-zinc-400">Ver base A–Z</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdminTab("agenda")}
                        className={`${subCard} p-3 text-left hover:border-amber-300/60`}
                      >
                        <p className="font-bold text-white">
                          Agenda ({state.appointments.length})
                        </p>
                        <p className="text-zinc-400">Turnos y pagos</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdminTab("fiados")}
                        className={`${subCard} p-3 text-left hover:border-amber-300/60`}
                      >
                        <p className="font-bold text-white">Fiados</p>
                        <p className="text-zinc-400">Abonos y saldos</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdminTab("catalogo")}
                        className={`${subCard} p-3 text-left hover:border-amber-300/60`}
                      >
                        <p className="font-bold text-white">Catálogo</p>
                        <p className="text-zinc-400">Precios y galería</p>
                      </button>
                    </div>
                  </div>

                  <div className={`${panelCard} p-5 space-y-2.5`}>
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-sm text-white">
                        Últimas acciones registradas
                      </p>
                      <button
                        type="button"
                        onClick={() => setAdminTab("historial")}
                        className={`${palette.accentText} underline`}
                      >
                        Ver todo
                      </button>
                    </div>
                    {(state.activityHistory || []).slice(0, 3).map((log) => (
                      <div key={log.id} className={`${subCard} p-3`}>
                        <div className="flex items-center justify-between text-[11px]">
                          <span
                            className={`font-semibold ${palette.accentText}`}
                          >
                            {log.module}
                          </span>
                          <span className="text-zinc-400">{log.timestamp}</span>
                        </div>
                        <p className="text-zinc-200 mt-0.5">{log.action}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {adminTab === "clientes" && (
                <div className="space-y-4 text-xs">
                  <div className={`${panelCard} p-5 space-y-3`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] uppercase tracking-[0.22em] text-zinc-300 font-semibold">
                          SOLO ADMINISTRADOR • ORDEN A–Z • {cloudStatus.toUpperCase()}
                        </span>
                        <h2 className="text-2xl font-serif text-white">
                          Base de datos de clientes
                        </h2>
                      </div>
                      <div className="text-right">
                        <span
                          className={`inline-block px-3 py-1 rounded-full border font-bold ${palette.badgeSoft}`}
                        >
                          Total: {sortedClientsAZ.length} cliente(s)
                        </span>
                        <p className="text-[11px] text-zinc-400 mt-1">
                          Con historial: {clientsWithHistoryCount}
                        </p>
                      </div>
                    </div>

                    <input
                      type="text"
                      placeholder="Buscar por cédula, nombre, apellido, teléfono o correo..."
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-black/40 border border-white/15 backdrop-blur-md"
                    />

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const cleanCed = normalizeCedula(newClientForm.cedula || "");
                        const cleanName = newClientForm.name.trim();
                        if (!cleanName && !cleanCed) return;
                        const key = cleanCed || `name:${cleanName.toLowerCase()}`;
                        const nextClients = upsertClientRecord(
                          state.clients || [],
                          {
                            cedula: cleanCed,
                            name: cleanName || `Cliente ${cleanCed}`,
                            phone: newClientForm.phone.trim(),
                            email: newClientForm.email.trim(),
                          }
                        );
                        const saved = nextClients.find(
                          (c) =>
                            (cleanCed &&
                              normalizeCedula(c.cedula || "") === cleanCed) ||
                            c.name.toLowerCase() === cleanName.toLowerCase()
                        );

                        setState((prev) => ({
                          ...prev,
                          clients: nextClients,
                          activityHistory: appendLog(
                            prev,
                            "Clientes",
                            `Cliente registrado/actualizado: ${
                              cleanName || cleanCed
                            } (${cleanCed || "sin cédula"})`
                          ),
                        }));

                        if (saved) syncClientToCloud(saved);
                        setSelectedClientKey(key);
                        setNewClientForm({
                          cedula: "",
                          name: "",
                          phone: "",
                          email: "",
                        });
                      }}
                      className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1"
                    >
                      <input
                        type="text"
                        placeholder="Cédula"
                        value={newClientForm.cedula}
                        onChange={(e) =>
                          setNewClientForm({
                            ...newClientForm,
                            cedula: e.target.value,
                          })
                        }
                        className="px-3 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                      />
                      <input
                        type="text"
                        placeholder="Nombre y apellido"
                        value={newClientForm.name}
                        onChange={(e) =>
                          setNewClientForm({
                            ...newClientForm,
                            name: e.target.value,
                          })
                        }
                        className="px-3 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                      />
                      <input
                        type="text"
                        placeholder="Número de teléfono"
                        value={newClientForm.phone}
                        onChange={(e) =>
                          setNewClientForm({
                            ...newClientForm,
                            phone: e.target.value,
                          })
                        }
                        className="px-3 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                      />
                      <input
                        type="email"
                        placeholder="Correo electrónico"
                        value={newClientForm.email}
                        onChange={(e) =>
                          setNewClientForm({
                            ...newClientForm,
                            email: e.target.value,
                          })
                        }
                        className="px-3 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                      />
                      <button
                        type="submit"
                        className={`sm:col-span-4 py-3 rounded-full font-bold ${palette.primaryBtn}`}
                      >
                        Agregar Cliente a la Base de Datos
                      </button>
                    </form>
                  </div>

                  <div className="space-y-2">
                    {filteredClientsAZ.length === 0 ? (
                      <div
                        className={`${panelCard} p-6 text-center text-zinc-400`}
                      >
                        No hay clientes registrados que coincidan con la búsqueda.
                      </div>
                    ) : (
                      filteredClientsAZ.map((client, idx) => {
                        const isSelected = selectedClientKey === client.key;
                        const visitsCount = Array.isArray(client.visits)
                          ? client.visits.length
                          : 0;
                        const hasFace = Boolean(
                          client.cedula &&
                            faceRegistry.clients?.[
                              normalizeCedula(client.cedula)
                            ]
                        );
                        return (
                          <button
                            key={client.key}
                            type="button"
                            onClick={() => setSelectedClientKey(client.key)}
                            className={`w-full text-left p-4 rounded-2xl border flex items-center justify-between gap-3 transition ${
                              isSelected
                                ? "bg-white/15 border-amber-300/75 backdrop-blur-xl"
                                : `${subCard} hover:border-white/30`
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className={`h-7 min-w-[28px] px-2 rounded-full flex items-center justify-center font-extrabold text-xs border ${palette.badgeSoft}`}
                              >
                                #{idx + 1}
                              </span>
                              <div className="min-w-0">
                                <p className="font-bold text-sm text-white truncate">
                                  {client.name}
                                  {client.cedula ? ` • CI: ${client.cedula}` : ""}
                                  {hasFace ? " • Face ID ✓" : ""}
                                </p>
                                <p className="text-zinc-300 truncate">
                                  {client.phone || "Sin teléfono"}
                                  {client.email ? ` • ${client.email}` : ""}
                                </p>
                              </div>
                            </div>

                            <div className="text-right shrink-0">
                              <p className={`font-bold ${palette.accentText}`}>
                                ${Number(client.totalSpentUSD || 0).toFixed(2)}
                              </p>
                              <p className="text-zinc-400">
                                {visitsCount} historial(es)
                              </p>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {activeClientRecord && (
                    <div className={`${panelCard} p-5 space-y-3`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span
                            className={`text-[10px] uppercase tracking-wider ${palette.accentText}`}
                          >
                            HISTORIAL DEL CLIENTE
                          </span>
                          <h3 className="text-base font-bold text-white">
                            {activeClientRecord.name}
                            {activeClientRecord.cedula
                              ? ` • Cédula ${activeClientRecord.cedula}`
                              : ""}
                          </h3>
                          <p className="text-zinc-300">
                            {activeClientRecord.phone || "Sin teléfono"}
                            {activeClientRecord.email
                              ? ` • ${activeClientRecord.email}`
                              : ""}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className={`font-bold ${palette.accentText}`}>
                            Total: $
                            {Number(
                              activeClientRecord.totalSpentUSD || 0
                            ).toFixed(2)}
                          </p>
                          <p className="text-zinc-400">
                            Bs. {toBs(activeClientRecord.totalSpentUSD || 0)}
                          </p>
                        </div>
                      </div>

                      <div className="border-t border-white/15 pt-2.5 space-y-1.5">
                        <p className="font-semibold text-zinc-200">
                          Historial de visitas y servicios (
                          {(activeClientRecord.visits || []).length})
                        </p>
                        {!activeClientRecord.visits ||
                        activeClientRecord.visits.length === 0 ? (
                          <p className="text-zinc-400 py-2">
                            Este cliente aún no tiene visitas confirmadas en su
                            historial.
                          </p>
                        ) : (
                          activeClientRecord.visits.map((v, vIdx) => (
                            <div
                              key={vIdx}
                              className="p-2.5 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between"
                            >
                              <div>
                                <p className="font-semibold text-white">
                                  {v.service} — $
                                  {Number(v.amountUSD || 0).toFixed(2)}
                                </p>
                                <p className="text-zinc-400">
                                  Fecha: {v.date} • {v.type || "Visita"}
                                </p>
                              </div>
                              <span
                                className={`text-[11px] px-2.5 py-0.5 rounded-full bg-white/10 ${palette.accentText}`}
                              >
                                Bs. {toBs(v.amountUSD || 0)}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {adminTab === "agenda" && (
                <div className="space-y-4 text-xs">
                  <div className={`${panelCard} p-5 space-y-2`}>
                    <span className="text-[10px] uppercase tracking-[0.22em] text-zinc-300 font-semibold">
                      UN SOLO BARBERO
                    </span>
                    <h2 className="text-2xl font-serif text-white">
                      Agenda diaria
                    </h2>
                    <p className="text-zinc-300">{selectedDateStr}</p>
                  </div>

                  <div
                    className={`${subCard} p-4 flex items-center justify-between`}
                  >
                    <span className="text-zinc-200">
                      {state.appointments.length} cita(s) registradas
                    </span>
                    <span className="font-semibold text-white">
                      Confirmado: ${completedUSD.toFixed(2)} · Bs{" "}
                      {toBs(completedUSD)} • Por confirmar: $
                      {pendingConfirmUSD.toFixed(2)}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {state.appointments.length === 0 ? (
                      <div
                        className={`${panelCard} p-6 text-center text-zinc-400`}
                      >
                        No hay citas registradas para este día.
                      </div>
                    ) : (
                      state.appointments.map((a) => {
                        const duplicateRefCount = a.reference
                          ? state.appointments.filter(
                              (other) =>
                                other.id !== a.id &&
                                other.reference &&
                                other.reference.trim().toLowerCase() ===
                                  a.reference.trim().toLowerCase()
                            ).length
                          : 0;

                        return (
                          <div key={a.id} className={`${panelCard} p-4 space-y-2`}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="font-bold text-white">
                                  {a.clientName} — {a.serviceName} (${a.priceUSD})
                                </p>
                                <p className="text-zinc-300">
                                  {a.date} • {a.time} •{" "}
                                  <span
                                    className={`font-semibold ${palette.accentText}`}
                                  >
                                    {a.status}
                                  </span>
                                </p>
                                {a.email && (
                                  <p className="text-zinc-400 mt-0.5">
                                    Correo: {a.email}
                                    {a.phone ? ` • Tel: ${a.phone}` : ""}
                                  </p>
                                )}
                                {a.modelStyle && (
                                  <p className="text-emerald-300 mt-0.5">
                                    Modelo solicitado: <b>{a.modelStyle}</b>
                                  </p>
                                )}
                                {a.reference && (
                                  <p className="text-zinc-200 mt-0.5">
                                    Ref: <b>{a.reference}</b> • Cédula:{" "}
                                    <b>{a.cedula}</b> • {a.paymentChannel} •{" "}
                                    {a.hasReceipt
                                      ? "Con captura"
                                      : "Sin captura"}
                                  </p>
                                )}
                                {duplicateRefCount > 0 && (
                                  <p className="text-rose-300 text-[11px] font-semibold mt-0.5">
                                    ⚠ Referencia repetida en {duplicateRefCount}{" "}
                                    cita(s) más. Verifica antes de confirmar.
                                  </p>
                                )}
                                {a.note && (
                                  <p className={palette.mutedAccentText}>
                                    Nota del cliente: "{a.note}"
                                  </p>
                                )}
                              </div>

                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  disabled={isConfirmBlocked}
                                  onClick={() =>
                                    updateAppointmentStatus(a.id, "completada")
                                  }
                                  className={`px-3.5 py-1.5 rounded-full border font-semibold ${
                                    isConfirmBlocked
                                      ? "bg-white/5 text-zinc-500 border-white/10 cursor-not-allowed"
                                      : "bg-emerald-500/25 text-emerald-200 border-emerald-400/40"
                                  }`}
                                >
                                  Confirmar cita
                                </button>
                                <button
                                  onClick={() =>
                                    updateAppointmentStatus(a.id, "fiado")
                                  }
                                  className="px-3.5 py-1.5 rounded-full bg-amber-500/25 text-amber-200 border border-amber-400/40 font-semibold"
                                >
                                  Fiado
                                </button>
                                <button
                                  onClick={() =>
                                    updateAppointmentStatus(a.id, "cancelada")
                                  }
                                  className="px-3.5 py-1.5 rounded-full bg-rose-500/25 text-rose-200 border border-rose-400/40 font-semibold"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className={`${panelCard} p-5 space-y-3`}>
                    <p className="font-bold text-sm">
                      Bloques de 30 min, Almuerzo y Días con Menos Horas
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <label className="text-zinc-300 block mb-1">Apertura</label>
                        <input
                          type="time"
                          value={schedForm.openHour}
                          onChange={(e) =>
                            setSchedForm({ ...schedForm, openHour: e.target.value })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-black/40 border border-white/15"
                        />
                      </div>
                      <div>
                        <label className="text-zinc-300 block mb-1">Cierre</label>
                        <input
                          type="time"
                          value={schedForm.closeHour}
                          onChange={(e) =>
                            setSchedForm({ ...schedForm, closeHour: e.target.value })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-black/40 border border-white/15"
                        />
                      </div>
                      <div>
                        <label className="text-zinc-300 block mb-1">
                          Almuerzo desde
                        </label>
                        <input
                          type="time"
                          value={schedForm.lunchStart}
                          onChange={(e) =>
                            setSchedForm({
                              ...schedForm,
                              lunchStart: e.target.value,
                            })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-black/40 border border-white/15"
                        />
                      </div>
                      <div>
                        <label className="text-zinc-300 block mb-1">
                          Almuerzo hasta
                        </label>
                        <input
                          type="time"
                          value={schedForm.lunchEnd}
                          onChange={(e) =>
                            setSchedForm({ ...schedForm, lunchEnd: e.target.value })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-black/40 border border-white/15"
                        />
                      </div>
                    </div>
                    <button
                      onClick={() =>
                        setState((prev) => ({
                          ...prev,
                          scheduleConfig: schedForm,
                          activityHistory: appendLog(
                            prev,
                            "Agenda",
                            `Horario actualizado (${schedForm.openHour}-${schedForm.closeHour})`
                          ),
                        }))
                      }
                      className={`px-5 py-2.5 rounded-full font-bold ${palette.primaryBtn}`}
                    >
                      Guardar Horario Base
                    </button>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <input
                        type="date"
                        value={specialDate}
                        onChange={(e) => setSpecialDate(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                      />
                      <input
                        type="time"
                        value={specialEndTime}
                        onChange={(e) => setSpecialEndTime(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                      />
                      <button
                        onClick={() =>
                          setState((prev) => {
                            const updated = {
                              ...prev,
                              scheduleConfig: {
                                ...prev.scheduleConfig,
                                customDayLimits: {
                                  ...(prev.scheduleConfig.customDayLimits || {}),
                                  [specialDate]: specialEndTime,
                                },
                              },
                            };
                            return {
                              ...updated,
                              activityHistory: appendLog(
                                updated,
                                "Agenda",
                                `Jornada recortada el ${specialDate} hasta las ${specialEndTime}`
                              ),
                            };
                          })
                        }
                        className={`px-4 py-2 rounded-full font-semibold ${palette.secondaryPillBtn}`}
                      >
                        Recortar horas ese día
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {adminTab === "finanzas" && (
                <div className="space-y-4 text-xs">
                  <div className={`${panelCard} p-5 space-y-3`}>
                    <div className="flex flex-wrap gap-2 items-end">
                      <div className="flex-1 min-w-[160px]">
                        <label className="text-zinc-300 block mb-1">
                          Tasa BCV (Bs. por USD)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={bcvInput}
                          onChange={(e) => setBcvInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={syncBcvManual}
                        className={`px-5 py-2.5 rounded-full font-bold ${palette.primaryBtn}`}
                      >
                        Sincronizar / Guardar BCV
                      </button>
                    </div>
                    {bcvSyncMsg && (
                      <p className="text-emerald-300">{bcvSyncMsg}</p>
                    )}
                    {state.bcvLastSync && (
                      <p className="text-zinc-400">
                        Última actualización: {state.bcvLastSync}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className={`${panelCard} p-4`}>
                      <p className="text-zinc-300">Confirmado</p>
                      <p className="text-base font-bold">
                        ${confirmedUSD.toFixed(2)}
                      </p>
                      <p className="text-zinc-400">Bs. {toBs(confirmedUSD)}</p>
                    </div>
                    <div className={`${panelCard} p-4`}>
                      <p className="text-zinc-300">Por confirmar</p>
                      <p className="text-base font-bold text-amber-200">
                        ${pendingConfirmUSD.toFixed(2)}
                      </p>
                      <p className="text-zinc-400">
                        Bs. {toBs(pendingConfirmUSD)}
                      </p>
                    </div>
                    <div className={`${panelCard} p-4`}>
                      <p className="text-zinc-300">Fiados Pendientes</p>
                      <p className={`text-base font-bold ${palette.accentText}`}>
                        ${pendingFiadosUSD.toFixed(2)}
                      </p>
                      <p className="text-zinc-400">
                        Bs. {toBs(pendingFiadosUSD)}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {adminTab === "fiados" && (
                <div className="space-y-4 text-xs">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFiadosView("pendientes")}
                      className={`px-4 py-2 rounded-full font-semibold ${
                        fiadosView === "pendientes"
                          ? palette.activePill
                          : palette.secondaryPillBtn
                      }`}
                    >
                      Clientes ({fiadoClientsSummary.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFiadosView("pagados")}
                      className={`px-4 py-2 rounded-full font-semibold ${
                        fiadosView === "pagados"
                          ? palette.primaryBtn
                          : palette.secondaryPillBtn
                      }`}
                    >
                      Pagados ({paidFiadosList.length})
                    </button>
                  </div>

                  {fiadosView === "pendientes" ? (
                    <>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const amt = parseFloat(fiadoForm.amountUSD);
                          if (!fiadoForm.clientName.trim() || isNaN(amt) || amt <= 0)
                            return;
                          const name = fiadoForm.clientName.trim();
                          const identity = resolveFiadoIdentity(
                            fiadoForm.cedula,
                            name
                          );
                          const created = {
                            id: "f_" + Date.now(),
                            clientName: name,
                            cedula: identity.cedula,
                            totalUSD: amt,
                            remainingUSD: amt,
                            note: fiadoForm.note.trim() || "Fiado registrado",
                            date: selectedDateStr,
                            paid: false,
                            status: "pendiente",
                            movements: [
                              {
                                id: "mv_" + Date.now(),
                                date: new Date().toLocaleString("es-VE"),
                                type: "Cargo inicial",
                                amountUSD: amt,
                                note: fiadoForm.note.trim() || "Fiado registrado",
                              },
                            ],
                          };
                          setState((prev) => ({
                            ...prev,
                            fiados: [created, ...prev.fiados],
                            activityHistory: appendLog(
                              prev,
                              "Fiados",
                              `Fiado creado para ${name}${identity.cedula ? ` (CI ${identity.cedula})` : ""} por $${amt.toFixed(2)}`
                            ),
                          }));
                          syncFiadoToCloud(created);
                          setSelectedFiadoKey(identity.key);
                          setFiadoForm({
                            clientName: "",
                            cedula: "",
                            amountUSD: "",
                            note: "",
                          });
                        }}
                        className={`${panelCard} p-4 grid grid-cols-1 sm:grid-cols-4 gap-2`}
                      >
                        <input
                          type="text"
                          placeholder="Nombre y apellido del cliente"
                          value={fiadoForm.clientName}
                          onChange={(e) =>
                            setFiadoForm({
                              ...fiadoForm,
                              clientName: e.target.value,
                            })
                          }
                          className="px-3.5 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                        />
                        <input
                          type="text"
                          placeholder="Cédula (opcional)"
                          value={fiadoForm.cedula}
                          onChange={(e) =>
                            setFiadoForm({
                              ...fiadoForm,
                              cedula: e.target.value,
                            })
                          }
                          className="px-3.5 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                        />
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Monto USD"
                          value={fiadoForm.amountUSD}
                          onChange={(e) =>
                            setFiadoForm({
                              ...fiadoForm,
                              amountUSD: e.target.value,
                            })
                          }
                          className="px-3.5 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                        />
                        <input
                          type="text"
                          placeholder="Detalle / corte"
                          value={fiadoForm.note}
                          onChange={(e) =>
                            setFiadoForm({ ...fiadoForm, note: e.target.value })
                          }
                          className="px-3.5 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                        />
                        <button
                          type="submit"
                          className={`sm:col-span-4 py-3 rounded-full font-bold ${palette.primaryBtn}`}
                        >
                          Agregar Fiado a Cliente
                        </button>
                      </form>

                      <div className="space-y-2.5">
                        {fiadoClientsSummary.length === 0 ? (
                          <div className={`${panelCard} p-5 text-zinc-400`}>
                            No hay clientes con fiados registrados.
                          </div>
                        ) : (
                          fiadoClientsSummary.map((c) => {
                            const isSelected = selectedFiadoKey === c.key;
                            const paidAmount = Math.max(
                              0,
                              c.totalUSD - c.remainingUSD
                            );
                            const progressPct =
                              c.totalUSD > 0
                                ? Math.min(
                                    100,
                                    Math.round((paidAmount / c.totalUSD) * 100)
                                  )
                                : 100;

                            return (
                              <button
                                key={c.key}
                                type="button"
                                onClick={() => setSelectedFiadoKey(c.key)}
                                className={`w-full text-left p-4 rounded-3xl border space-y-2.5 transition ${
                                  isSelected
                                    ? "bg-white/15 border-amber-300/75 backdrop-blur-xl"
                                    : `${subCard} hover:border-white/30`
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2.5">
                                    <span
                                      className={`h-6 w-6 rounded-full flex items-center justify-center text-[11px] font-bold border ${
                                        c.remainingUSD <= 0.009
                                          ? "bg-emerald-400/20 text-emerald-300 border-emerald-300/40"
                                          : isSelected
                                          ? `${palette.primaryBtn}`
                                          : "bg-white/10 text-zinc-300 border-white/20"
                                      }`}
                                    >
                                      {c.remainingUSD <= 0.009
                                        ? "✓"
                                        : isSelected
                                        ? "●"
                                        : ""}
                                    </span>
                                    <div>
                                      <p className="font-bold text-sm text-white">
                                        {c.clientName}
                                        {c.cedula ? ` • CI: ${c.cedula}` : ""}
                                      </p>
                                      <p className="text-zinc-300">
                                        Total: ${c.totalUSD.toFixed(2)} •{" "}
                                        {c.remainingUSD <= 0.009
                                          ? "Pagado"
                                          : "Pendiente"}
                                      </p>
                                    </div>
                                  </div>
                                  <div className="text-right">
                                    <p
                                      className={`font-bold text-sm ${palette.accentText}`}
                                    >
                                      Resta: ${c.remainingUSD.toFixed(2)}
                                    </p>
                                    <p className="text-zinc-400">
                                      Bs. {toBs(c.remainingUSD)}
                                    </p>
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <div className="flex justify-between text-[11px] text-zinc-400">
                                    <span>Abonado: ${paidAmount.toFixed(2)}</span>
                                    <span>{progressPct}% cubierto</span>
                                  </div>
                                  <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-gradient-to-r from-rose-400 via-amber-300 to-emerald-400 transition-all"
                                      style={{ width: `${progressPct}%` }}
                                    />
                                  </div>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>

                      {activeFiadoProfile && (
                        <div className={`${panelCard} p-5 space-y-3`}>
                          <div className="flex items-center justify-between">
                            <div>
                              <span
                                className={`text-[10px] uppercase tracking-wider ${palette.accentText}`}
                              >
                                DETALLE DE CUENTA
                              </span>
                              <h3 className="text-base font-bold">
                                {activeFiadoProfile.clientName}
                                {activeFiadoProfile.cedula
                                  ? ` • CI: ${activeFiadoProfile.cedula}`
                                  : ""}
                              </h3>
                            </div>
                            <div className="text-right">
                              <p className={`font-bold ${palette.accentText}`}>
                                Saldo: $
                                {activeFiadoProfile.remainingUSD.toFixed(2)}
                              </p>
                              <p className="text-zinc-400">
                                Bs. {toBs(activeFiadoProfile.remainingUSD)}
                              </p>
                            </div>
                          </div>

                          {activeFiadoProfile.remainingUSD > 0.009 && (
                            <div className="space-y-2.5">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  placeholder="Monto del abono en USD"
                                  value={abonoAmount}
                                  onChange={(e) =>
                                    setAbonoAmount(e.target.value)
                                  }
                                  className="px-3.5 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                                />
                                <input
                                  type="text"
                                  placeholder="Nota del pago / abono"
                                  value={abonoNote}
                                  onChange={(e) => setAbonoNote(e.target.value)}
                                  className="px-3.5 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                                />
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    applyAbonoToClientKey(
                                      activeFiadoProfile.key,
                                      parseFloat(abonoAmount),
                                      abonoNote,
                                      false
                                    )
                                  }
                                  className={`px-5 py-2.5 rounded-full font-bold ${palette.primaryBtn}`}
                                >
                                  Registrar Abono
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    applyAbonoToClientKey(
                                      activeFiadoProfile.key,
                                      activeFiadoProfile.remainingUSD,
                                      abonoNote || "Pago completo",
                                      true
                                    )
                                  }
                                  className={`px-5 py-2.5 rounded-full font-semibold ${palette.secondaryPillBtn}`}
                                >
                                  Pagar Completo
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="border-t border-white/15 pt-2.5 space-y-1.5">
                            <p className="font-semibold text-zinc-200">
                              Historial de pagos y estados
                            </p>
                            {activeFiadoProfile.records.flatMap((rec) =>
                              (rec.movements || []).map((mv) => (
                                <div
                                  key={mv.id}
                                  className="p-2.5 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between"
                                >
                                  <div>
                                    <p className="font-semibold text-white">
                                      {mv.type} — $
                                      {Number(mv.amountUSD).toFixed(2)}
                                    </p>
                                    <p className="text-zinc-400">
                                      {mv.note} • {mv.date}
                                    </p>
                                  </div>
                                  <span
                                    className={`text-[11px] px-2.5 py-0.5 rounded-full bg-white/10 ${palette.accentText}`}
                                  >
                                    {rec.paid ? "Pagado" : "Abonado / Pendiente"}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="space-y-2">
                      {paidFiadosList.length === 0 ? (
                        <div className={`${panelCard} p-5 text-zinc-400`}>
                          Aún no hay fiados pagados por completo.
                        </div>
                      ) : (
                        paidFiadosList.map((f) => (
                          <div
                            key={f.id}
                            className={`${panelCard} p-4 border-emerald-400/30 flex items-center justify-between`}
                          >
                            <div>
                              <p className="font-bold text-white">
                                {f.clientName}
                                {f.cedula ? ` • CI: ${f.cedula}` : ""} — $
                                {Number(f.totalUSD ?? f.amountUSD).toFixed(2)}
                              </p>
                              <p className="text-zinc-300">
                                {f.note} • Pagado: {f.paidAt || "Completado"}
                              </p>
                            </div>
                            <span className="px-3.5 py-1 rounded-full text-[11px] font-bold bg-emerald-400 text-zinc-950">
                              Pagado
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}

              {adminTab === "catalogo" && (
                <div className="space-y-4 text-xs">
                  <div className={`${panelCard} p-5 space-y-3`}>
                    <p className="font-bold text-sm text-white">
                      Servicios Principales (Precios Modificables y Fotos de Galería)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {state.services.map((srv) => (
                        <div key={srv.id} className={`${subCard} p-3 space-y-2`}>
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-bold text-white">{srv.name}</p>
                            <div className="flex items-center gap-1">
                              <span className="text-zinc-400">$</span>
                              <input
                                type="number"
                                step="0.5"
                                value={srv.priceUSD}
                                onChange={(e) =>
                                  handleUpdateServicePrice(srv.id, e.target.value)
                                }
                                className={`w-16 px-2 py-1 rounded-lg bg-black/50 border border-white/20 text-right font-bold ${palette.accentText}`}
                              />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-zinc-400">
                              Bs. {toBs(srv.priceUSD)}
                            </span>
                            <label className="px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 cursor-pointer text-[11px] font-semibold">
                              {srv.img ? "Cambiar foto 📷" : "Añadir foto 📷"}
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) =>
                                  handleUpdateServicePhoto(
                                    srv.id,
                                    e.target.files?.[0]
                                  )
                                }
                              />
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className={`${panelCard} p-5 space-y-3`}>
                    <p className="font-bold text-sm text-white">
                      Tarjetas Verticales de Cortes (Nombre arriba • Foto abajo)
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {featuredCutsList.map((fc) => (
                        <div key={fc.id} className={`${subCard} p-3 space-y-2`}>
                          <input
                            type="text"
                            value={fc.name}
                            onChange={(e) =>
                              handleUpdateFeaturedCutName(fc.id, e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 rounded-xl bg-black/50 border border-white/20 font-bold text-white"
                          />
                          {fc.img && (
                            <img
                              src={fc.img}
                              alt={fc.name}
                              className="h-24 w-full object-cover rounded-xl border border-white/15"
                            />
                          )}
                          <label className="block w-full text-center py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 cursor-pointer font-semibold">
                            Foto desde galería 📷
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) =>
                                handleUpdateFeaturedCutPhoto(
                                  fc.id,
                                  e.target.files?.[0]
                                )
                              }
                            />
                          </label>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className={`${panelCard} p-5 space-y-2.5`}>
                    <p className="font-bold text-sm">
                      Corte del Día (se restablece en 24 horas)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Título del corte"
                        value={cutForm.title}
                        onChange={(e) =>
                          setCutForm({ ...cutForm, title: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                      />
                      <input
                        type="text"
                        placeholder="Mensaje (ej. ¡HASTA EL MOMENTO! 🎄✨)"
                        value={cutForm.badge}
                        onChange={(e) =>
                          setCutForm({ ...cutForm, badge: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                      />
                      <input
                        type="text"
                        placeholder="Modelo para que el cliente elija"
                        value={cutForm.modelStyle}
                        onChange={(e) =>
                          setCutForm({ ...cutForm, modelStyle: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                      />
                      <label className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 cursor-pointer flex items-center justify-between text-zinc-200">
                        <span>
                          {cutForm.img
                            ? "Foto cargada desde galería ✓"
                            : "Subir foto desde galería"}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const dataUrl = await readImageFileAsDataUrl(
                              file,
                              750,
                              0.72
                            );
                            setCutForm((prev) => ({ ...prev, img: dataUrl }));
                          }}
                        />
                      </label>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!cutForm.title.trim() || !cutForm.img) return;
                          const item = {
                            id: "cut_" + Date.now(),
                            title: cutForm.title.trim(),
                            badge:
                              cutForm.badge.trim() ||
                              "¡HASTA EL MOMENTO! 🎄✨",
                            modelStyle:
                              cutForm.modelStyle.trim() || cutForm.title.trim(),
                            serviceId: cutForm.serviceId,
                            img: cutForm.img,
                            createdAt: Date.now(),
                          };
                          setState((prev) => ({
                            ...prev,
                            dailyCuts: [item, ...(prev.dailyCuts || [])],
                            activityHistory: appendLog(
                              prev,
                              "Catálogo",
                              `Publicado corte del día "${item.title}" (${item.badge}) por 24h`
                            ),
                          }));
                          setCutForm((prev) => ({ ...prev, title: "", img: "" }));
                        }}
                        className={`px-4 py-2 rounded-full font-bold ${palette.primaryBtn}`}
                      >
                        Publicar Foto (24h)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setState((prev) => ({
                            ...prev,
                            dailyCuts: [],
                            activityHistory: appendLog(
                              prev,
                              "Catálogo",
                              "Fotos de cortes del día restablecidas manualmente"
                            ),
                          }))
                        }
                        className={`px-4 py-2 rounded-full font-semibold ${palette.secondaryPillBtn}`}
                      >
                        Limpiar / Restablecer
                      </button>
                    </div>
                  </div>

                  <div className={`${panelCard} p-5 space-y-2.5`}>
                    <p className="font-bold text-sm">
                      Agregar Producto (Foto desde Galería)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Nombre del producto"
                        value={newProduct.name}
                        onChange={(e) =>
                          setNewProduct({ ...newProduct, name: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                      />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Precio USD"
                        value={newProduct.priceUSD}
                        onChange={(e) =>
                          setNewProduct({
                            ...newProduct,
                            priceUSD: e.target.value,
                          })
                        }
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                      />
                      <input
                        type="number"
                        placeholder="Stock disponible"
                        value={newProduct.stock}
                        onChange={(e) =>
                          setNewProduct({ ...newProduct, stock: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                      />
                      <label className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 cursor-pointer flex items-center justify-between text-zinc-200">
                        <span>
                          {newProduct.img
                            ? "Imagen seleccionada ✓"
                            : "Elegir foto de galería"}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const dataUrl = await readImageFileAsDataUrl(
                              file,
                              750,
                              0.72
                            );
                            setNewProduct((prev) => ({ ...prev, img: dataUrl }));
                          }}
                        />
                      </label>
                    </div>
                    <input
                      type="text"
                      placeholder="Descripción corta (opcional)"
                      value={newProduct.desc}
                      onChange={(e) =>
                        setNewProduct({ ...newProduct, desc: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const pUSD = parseFloat(newProduct.priceUSD);
                        if (!newProduct.name.trim() || isNaN(pUSD) || pUSD <= 0)
                          return;
                        const prod = {
                          id: "p_" + Date.now(),
                          name: newProduct.name.trim(),
                          priceUSD: pUSD,
                          stock: parseInt(newProduct.stock || "5", 10) || 5,
                          img: newProduct.img || INITIAL_PRODUCTS[0].img,
                          desc: newProduct.desc.trim() || "Producto de barbería",
                        };
                        setState((prev) => ({
                          ...prev,
                          products: [prod, ...prev.products],
                          activityHistory: appendLog(
                            prev,
                            "Catálogo",
                            `Producto agregado: ${prod.name} ($${prod.priceUSD})`
                          ),
                        }));
                        setNewProduct({
                          name: "",
                          priceUSD: "",
                          stock: "5",
                          img: "",
                          desc: "",
                        });
                      }}
                      className={`px-5 py-2.5 rounded-full font-bold ${palette.primaryBtn}`}
                    >
                      Guardar Producto
                    </button>
                  </div>
                </div>
              )}

              {adminTab === "importar" && (
                <div className={`${panelCard} p-5 space-y-3 text-xs`}>
                  <p className="font-bold text-sm">
                    Importar Archivos (JSON o CSV)
                  </p>
                  <p className="text-zinc-300">
                    Carga un `.json` de respaldo o un `.csv` con columnas
                    `nombre,precioUSD,stock,descripcion`.
                  </p>
                  <input
                    type="file"
                    accept=".json,.csv,application/json,text/csv"
                    onChange={handleImportFile}
                    className={`block w-full text-xs text-zinc-200 file:mr-3 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-bold ${palette.primaryBtn}`}
                  />
                  {importStatus && (
                    <p className="text-emerald-300 font-medium">{importStatus}</p>
                  )}
                </div>
              )}

              {adminTab === "comisiones" && (
                <div className={`${panelCard} p-5 space-y-3 text-xs`}>
                  <p className={`font-bold text-sm ${palette.accentText}`}>
                    Comisión del Desarrollador ({commRate}% diario)
                  </p>
                  <p className="text-zinc-200">
                    Monto a liquidar hoy ({todayKey}):{" "}
                    <b>${commissionDueUSD.toFixed(2)}</b> (Bs.{" "}
                    {toBs(commissionDueUSD)})
                  </p>
                  <div className={`${subCard} p-3.5 space-y-1`}>
                    <p className="font-semibold text-white">
                      {state.devBank.holderName}
                    </p>
                    <p className="text-zinc-300">
                      Cédula / ID: <b>{state.devBank.idNumber}</b> • Banco:{" "}
                      <b>{state.devBank.bankName}</b>
                    </p>
                    <p className="text-zinc-300">
                      Teléfono / Cuenta: <b>{state.devBank.phoneOrAccount}</b>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setState((prev) => ({
                          ...prev,
                          settledCommissionDays: {
                            ...(prev.settledCommissionDays || {}),
                            [todayKey]: new Date().toLocaleString("es-VE"),
                          },
                          activityHistory: appendLog(
                            prev,
                            "Comisiones",
                            `Comisión del ${commRate}% ($${commissionDueUSD.toFixed(2)}) liberada/liquidada para ${todayKey}`
                          ),
                        }))
                      }
                      className="px-4 py-2 rounded-full font-bold bg-emerald-400 text-zinc-950"
                    >
                      Liberar / Liquidar Comisión del Día
                    </button>
                    <span
                      className={`px-3.5 py-1.5 rounded-full font-semibold ${
                        isTodayCommissionSettled
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-rose-500/20 text-rose-300"
                      }`}
                    >
                      {isTodayCommissionSettled
                        ? "Al día — Confirmación habilitada"
                        : "Pendiente — Confirmación bloqueada"}
                    </span>
                  </div>
                </div>
              )}

              {adminTab === "configuracion" && (
                <div className="space-y-4 text-xs">
                  <div className={`${panelCard} p-5 space-y-3`}>
                    <p className="font-bold text-sm">
                      Seguridad Biométrica (Face ID del Administrador)
                    </p>
                    <p className="text-zinc-300">
                      Estado:{" "}
                      {faceRegistry.admin
                        ? `Activo (${
                            faceRegistry.admin.simulated
                              ? "modo local"
                              : "WebAuthn"
                          } • ${faceRegistry.admin.enrolledAt || ""})`
                        : "No configurado"}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={faceScanning}
                        onClick={handleEnrollAdminFaceId}
                        className={`px-4 py-2 rounded-full font-bold ${palette.primaryBtn}`}
                      >
                        {faceScanning
                          ? "Escaneando..."
                          : faceRegistry.admin
                          ? "Actualizar Face ID Admin"
                          : "Activar Face ID Admin"}
                      </button>
                      {faceRegistry.admin && (
                        <button
                          type="button"
                          onClick={() => {
                            setFaceRegistry((prev) => ({
                              ...prev,
                              admin: null,
                            }));
                            setConfigMsg("Face ID de administrador eliminado.");
                          }}
                          className={`px-4 py-2 rounded-full font-semibold ${palette.secondaryPillBtn}`}
                        >
                          Quitar Face ID Admin
                        </button>
                      )}
                    </div>
                  </div>

                  <div className={`${panelCard} p-5 space-y-3`}>
                    <p className="font-bold text-sm">
                      Paleta de Colores y Estilo Liquid Glass
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {Object.values(COLOR_PALETTES).map((pal) => {
                        const active = state.paletteId === pal.id;
                        return (
                          <button
                            key={pal.id}
                            type="button"
                            onClick={() => {
                              setState((prev) => ({
                                ...prev,
                                paletteId: pal.id,
                                activityHistory: appendLog(
                                  prev,
                                  "Configuración",
                                  `Paleta cambiada y guardada: ${pal.label}`
                                ),
                              }));
                              syncConfigToCloud(pal.id, state.snowEnabled);
                              setConfigMsg(`Paleta "${pal.label}" guardada.`);
                            }}
                            className={`p-3 rounded-2xl border text-left font-semibold transition ${
                              active
                                ? palette.activePill
                                : "bg-black/40 border-white/15 text-zinc-300 hover:border-white/30"
                            }`}
                          >
                            {pal.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-zinc-200">
                        Nieve cayendo detrás del texto (modo Navidad)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const nextSnow = !state.snowEnabled;
                          setState((prev) => ({
                            ...prev,
                            snowEnabled: nextSnow,
                            activityHistory: appendLog(
                              prev,
                              "Configuración",
                              `Nieve navideña ${
                                nextSnow ? "activada" : "pausada"
                              }`
                            ),
                          }));
                          syncConfigToCloud(state.paletteId, nextSnow);
                        }}
                        className={`px-3.5 py-1.5 rounded-full font-bold ${
                          state.snowEnabled
                            ? "bg-emerald-400 text-zinc-950"
                            : "bg-white/10 text-zinc-300"
                        }`}
                      >
                        {state.snowEnabled ? "Activa ❄" : "Pausada"}
                      </button>
                    </div>
                  </div>

                  <div className={`${panelCard} p-5 space-y-3`}>
                    <p className="font-bold text-sm">
                      Logo de la Empresa y Fondo de Pantalla desde Galería
                    </p>

                    <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-black/40 border border-white/15">
                      <div className="flex items-center gap-3">
                        {renderBrandCircle("h-11 w-11", "text-lg", true)}
                        <div>
                          <p className="font-semibold text-white">
                            Logo para círculo al lado del nombre
                          </p>
                          <p className="text-zinc-400">
                            {state.companyLogo
                              ? "Logo personalizado cargado"
                              : "Mostrando inicial por defecto"}
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <label
                          className={`px-3.5 py-1.5 rounded-full font-bold cursor-pointer ${palette.primaryBtn}`}
                        >
                          Subir logo
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const dataUrl = await readImageFileAsDataUrl(
                                file,
                                360,
                                0.78
                              );
                              setState((prev) => ({
                                ...prev,
                                companyLogo: dataUrl,
                                activityHistory: appendLog(
                                  prev,
                                  "Configuración",
                                  "Logo de la empresa actualizado desde galería"
                                ),
                              }));
                              setConfigMsg(
                                "Logo de la empresa guardado para el círculo al lado del nombre."
                              );
                            }}
                          />
                        </label>
                        {state.companyLogo && (
                          <button
                            type="button"
                            onClick={() =>
                              setState((prev) => ({
                                ...prev,
                                companyLogo: "",
                                activityHistory: appendLog(
                                  prev,
                                  "Configuración",
                                  "Logo de la empresa restablecido a inicial"
                                ),
                              }))
                            }
                            className="px-3 py-1.5 rounded-full bg-white/10 text-zinc-300"
                          >
                            Quitar
                          </button>
                        )}
                      </div>
                    </div>

                    <label className="w-full p-3 rounded-2xl bg-black/40 border border-white/15 cursor-pointer flex items-center justify-between text-zinc-200">
                      <span>Seleccionar foto de fondo en tu galería</span>
                      <span
                        className={`px-3.5 py-1 rounded-full font-bold ${palette.primaryBtn}`}
                      >
                        Elegir foto
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const dataUrl = await readImageFileAsDataUrl(
                            file,
                            1100,
                            0.72
                          );
                          setState((prev) => ({
                            ...prev,
                            bgImage: dataUrl,
                            activityHistory: appendLog(
                              prev,
                              "Configuración",
                              "Fondo de pantalla actualizado desde galería"
                            ),
                          }));
                          setConfigMsg("Fondo de pantalla actualizado.");
                        }}
                      />
                    </label>
                  </div>

                  <div className={`${panelCard} p-5 space-y-3`}>
                    <p className="font-bold text-sm">
                      Datos Bancarios de la Tienda (Modificables)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Banco de la tienda"
                        value={storeBankForm.bankName}
                        onChange={(e) =>
                          setStoreBankForm({
                            ...storeBankForm,
                            bankName: e.target.value,
                          })
                        }
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                      />
                      <input
                        type="text"
                        placeholder="Teléfono o cuenta de pago"
                        value={storeBankForm.accountOrPhone}
                        onChange={(e) =>
                          setStoreBankForm({
                            ...storeBankForm,
                            accountOrPhone: e.target.value,
                          })
                        }
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                      />
                      <input
                        type="text"
                        placeholder="Cédula o RIF"
                        value={storeBankForm.idNumber}
                        onChange={(e) =>
                          setStoreBankForm({
                            ...storeBankForm,
                            idNumber: e.target.value,
                          })
                        }
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                      />
                      <input
                        type="text"
                        placeholder="Titular"
                        value={storeBankForm.holderName}
                        onChange={(e) =>
                          setStoreBankForm({
                            ...storeBankForm,
                            holderName: e.target.value,
                          })
                        }
                        className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                      />
                    </div>

                    <p className="font-bold text-sm pt-2">
                      WhatsApp del Barbero, PIN y Comisión (%)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="text-zinc-300 block mb-1">
                          WhatsApp barbero (ej. 58412...)
                        </label>
                        <input
                          type="text"
                          value={whatsappInput}
                          onChange={(e) => setWhatsappInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                        />
                      </div>
                      <div>
                        <label className="text-zinc-300 block mb-1">
                          % Comisión diaria
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={ratePercentInput}
                          onChange={(e) => setRatePercentInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                        />
                      </div>
                      <div>
                        <label className="text-zinc-300 block mb-1">
                          Nuevo PIN (4 dígitos)
                        </label>
                        <input
                          type="password"
                          maxLength={4}
                          placeholder="••••"
                          value={newPinInput}
                          onChange={(e) => setNewPinInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const pct = parseFloat(ratePercentInput);
                        const validPin =
                          newPinInput.trim().length === 4
                            ? newPinInput.trim()
                            : state.adminPin;
                        setState((prev) => ({
                          ...prev,
                          storeBank: storeBankForm,
                          barberWhatsapp:
                            whatsappInput.trim() || prev.barberWhatsapp,
                          commissionRatePercent:
                            !isNaN(pct) && pct >= 0
                              ? pct
                              : prev.commissionRatePercent,
                          adminPin: validPin,
                          activityHistory: appendLog(
                            prev,
                            "Configuración",
                            "Datos bancarios de tienda, WhatsApp y ajustes guardados"
                          ),
                        }));
                        setNewPinInput("");
                        setConfigMsg("Configuración guardada correctamente.");
                      }}
                      className={`px-5 py-2.5 rounded-full font-bold ${palette.primaryBtn}`}
                    >
                      Guardar Configuración
                    </button>
                    {configMsg && (
                      <p className="text-emerald-300 font-medium">{configMsg}</p>
                    )}
                  </div>
                </div>
              )}

              {adminTab === "historial" && (
                <div className={`${panelCard} p-5 space-y-3 text-xs`}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-sm">
                      Historial Permanente de Acciones ({filteredLogs.length})
                    </p>
                    <input
                      type="text"
                      placeholder="Filtrar acción o módulo..."
                      value={historyFilter}
                      onChange={(e) => setHistoryFilter(e.target.value)}
                      className="px-3 py-1.5 rounded-full bg-black/40 border border-white/15"
                    />
                  </div>
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                    {filteredLogs.map((log) => (
                      <div key={log.id} className={`${subCard} p-3`}>
                        <div
                          className={`flex items-center justify-between text-[11px] font-semibold ${palette.accentText}`}
                        >
                          <span>{log.module}</span>
                          <span className="text-zinc-400">{log.timestamp}</span>
                        </div>
                        <p className="text-white mt-0.5">{log.action}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        ) : (
          <>
            {navTab === "entrada" && (
              <section
                className={`${panelCard} p-6 max-w-md mx-auto space-y-5`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[10px] uppercase tracking-[0.22em] ${palette.accentText} font-semibold`}
                  >
                    PASO 1 DE 2 • ACCESO POR CÉDULA O FACE ID
                  </span>
                  <span className="text-[11px] px-3 py-1 rounded-full bg-white/10 border border-white/20 text-zinc-200">
                    {activeSession ? `Sesión ${sessionClock}` : "Cédula / Face ID"}
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="relative inline-flex items-center gap-2">
                    {isChristmas && (
                      <SantaHat className="w-6 h-4 -top-2.5 -left-1 -rotate-12 pointer-events-none absolute" />
                    )}
                    <h2 className="text-2xl sm:text-3xl font-serif font-normal text-white">
                      Barber Studio Rodriguez {isChristmas ? "🎄" : ""}
                    </h2>
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Entra directo con tu cédula o Face ID si ya estás registrado,
                    o usa el registro nuevo para guardar tus datos desde hoy.
                  </p>
                </div>

                <form
                  onSubmit={
                    authForm.needsRegistration
                      ? handleRegisterAndLogin
                      : handleCheckCedulaOrLogin
                  }
                >
                  {renderClientAuthFields(false)}
                </form>
              </section>
            )}

            {navTab === "inicio" && (
              <div className="space-y-4">
                <section className={`${panelCard} p-5 space-y-1.5`}>
                  <span
                    className={`text-[10px] uppercase tracking-[0.22em] ${palette.accentText} font-bold`}
                  >
                    INICIO • BARBER STUDIO RODRIGUEZ {isChristmas ? "🎄" : ""}
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-serif font-normal text-white leading-snug">
                    Bienvenido a Barber Studio Rodriguez
                    {welcomeName ? `, ${welcomeName}` : ""}
                  </h2>
                  <p className="text-xs text-zinc-300">
                    Toca cualquiera de las 4 secciones principales para ir directo.
                  </p>
                </section>

                <section className="grid grid-cols-2 gap-3">
                  {HOME_CARDS.map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => handleHomeCardClick(card)}
                      className={`${panelCard} min-h-[152px] sm:min-h-[180px] p-4 flex flex-col items-center justify-center text-center gap-2.5 hover:border-amber-300/75 active:scale-[0.98] transition cursor-pointer`}
                    >
                      <span className="h-14 w-14 rounded-2xl bg-white/[0.1] border border-white/25 flex items-center justify-center text-3xl shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]">
                        {card.icon}
                      </span>
                      <div className="space-y-0.5">
                        <p className="text-base font-extrabold text-white tracking-wide">
                          {card.title}
                        </p>
                        <p className={`text-[11px] font-medium ${palette.accentText}`}>
                          {card.subtitle}
                        </p>
                      </div>
                    </button>
                  ))}
                </section>
              </div>
            )}

            {navTab === "servicios_promo" && (
              <div className="space-y-5">
                <section className={`${panelCard} p-4 space-y-3`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setNavTab("inicio")}
                        className={`px-4 py-1.5 rounded-full text-xs font-semibold ${palette.secondaryPillBtn}`}
                      >
                        ← Inicio
                      </button>
                      <div>
                        <span
                          className={`text-[10px] uppercase tracking-[0.2em] ${palette.accentText} font-semibold block`}
                        >
                          SERVICIOS Y PROMOCIONES
                        </span>
                        <p className="text-xs text-zinc-200 font-semibold">
                          {activeSession
                            ? `${activeSession.name}${
                                activeSession.cedula
                                  ? ` • CI ${activeSession.cedula}`
                                  : ""
                              } • ${activeSession.email} (${sessionClock})`
                            : "Cliente"}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setTutorialSkipped(false);
                        setTutorialIndex(0);
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${palette.secondaryPillBtn}`}
                    >
                      💡 Guía
                    </button>
                  </div>

                  {!tutorialSkipped && (
                    <div className="rounded-2xl border border-amber-300/35 bg-gradient-to-r from-rose-500/15 via-amber-400/10 to-emerald-500/15 backdrop-blur-xl p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[10px] uppercase tracking-[0.2em] ${palette.accentText} font-bold`}
                        >
                          GUÍA • {tutorialIndex + 1} DE {TOUR_STEPS.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => setTutorialSkipped(true)}
                          className={`text-[11px] px-3 py-1 rounded-full font-semibold ${palette.secondaryPillBtn}`}
                        >
                          Omitir
                        </button>
                      </div>
                      <div className="flex items-start gap-3">
                        <span className="text-2xl leading-none shrink-0">
                          {currentTourStep.icon}
                        </span>
                        <div className="space-y-1">
                          <p className="text-sm font-bold text-white">
                            {currentTourStep.title}
                          </p>
                          <p className="text-xs text-zinc-200 leading-relaxed">
                            {currentTourStep.desc}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <button
                          type="button"
                          disabled={tutorialIndex === 0}
                          onClick={() =>
                            setTutorialIndex((i) => Math.max(0, i - 1))
                          }
                          className={`px-3.5 py-1.5 rounded-full text-[11px] font-semibold disabled:opacity-40 ${palette.secondaryPillBtn}`}
                        >
                          ← Anterior
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (tutorialIndex + 1 < TOUR_STEPS.length) {
                              setTutorialIndex((i) => i + 1);
                            } else {
                              setTutorialSkipped(true);
                            }
                          }}
                          className={`px-4 py-1.5 rounded-full text-[11px] font-bold ${palette.primaryBtn}`}
                        >
                          {tutorialIndex + 1 < TOUR_STEPS.length
                            ? "Siguiente →"
                            : "Entendido ✓"}
                        </button>
                      </div>
                    </div>
                  )}
                </section>

                <section className={`${panelCard} p-4 space-y-3`}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] uppercase tracking-[0.2em] text-zinc-300 font-semibold">
                        CATÁLOGO DE SERVICIOS
                      </span>
                      <h3 className="text-lg font-serif text-white">
                        Servicios ({state.services.length})
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setBookingStep(1);
                        setNavTab("citas");
                      }}
                      className={`px-4 py-2 rounded-full text-xs font-extrabold ${palette.primaryBtn}`}
                    >
                      Reservar turno →
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {state.services.slice(0, 4).map((srv) => (
                      <button
                        key={srv.id}
                        type="button"
                        onClick={() => {
                          setBooking((prev) => ({
                            ...prev,
                            serviceId: srv.id,
                          }));
                          setBookingStep(2);
                          setNavTab("citas");
                        }}
                        className="text-left rounded-2xl border border-white/25 bg-white/[0.07] backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_10px_24px_rgba(0,0,0,0.45)] overflow-hidden flex flex-col justify-between cursor-pointer hover:border-amber-300/65 transition"
                      >
                        <div className="p-2.5 space-y-1 border-b border-white/15 bg-white/[0.04] w-full">
                          <p className="text-xs font-bold text-white line-clamp-2">
                            {srv.name}
                          </p>
                          <p
                            className={`text-[11px] font-extrabold ${palette.accentText}`}
                          >
                            ${srv.priceUSD} • Bs. {toBs(srv.priceUSD)}
                          </p>
                        </div>

                        <div className="p-2 w-full">
                          <div className="aspect-[3/4] w-full rounded-xl overflow-hidden border border-white/15 bg-black/35 flex items-center justify-center">
                            {srv.img ? (
                              <img
                                src={srv.img}
                                alt={srv.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="text-[10px] text-zinc-400 px-1 text-center">
                                {srv.desc}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>

                  {state.services.length > 4 && (
                    <div className="pt-2 border-t border-white/15 space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-zinc-300">
                        <span
                          className={`font-semibold ${palette.accentText}`}
                        >
                          Más servicios y promociones (desliza →)
                        </span>
                        <span>+{state.services.length - 4} extra</span>
                      </div>
                      <div className="flex gap-2.5 overflow-x-auto pb-2">
                        {state.services.slice(4).map((srv) => (
                          <button
                            key={srv.id}
                            type="button"
                            onClick={() => {
                              setBooking((prev) => ({
                                ...prev,
                                serviceId: srv.id,
                              }));
                              setBookingStep(2);
                              setNavTab("citas");
                            }}
                            className="w-44 shrink-0 text-left rounded-2xl border border-white/25 bg-white/[0.07] backdrop-blur-2xl overflow-hidden flex flex-col justify-between cursor-pointer hover:border-amber-300/65 transition"
                          >
                            <div className="p-2.5 border-b border-white/15 w-full">
                              <p className="text-xs font-bold text-white line-clamp-2">
                                {srv.name}
                              </p>
                              <p
                                className={`text-[11px] font-extrabold ${palette.accentText} mt-0.5`}
                              >
                                ${srv.priceUSD} • Bs. {toBs(srv.priceUSD)}
                              </p>
                            </div>
                            <div className="p-2 w-full">
                              <div className="aspect-[4/3] w-full rounded-xl overflow-hidden border border-white/15 bg-black/35 flex items-center justify-center">
                                {srv.img ? (
                                  <img
                                    src={srv.img}
                                    alt={srv.name}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <span className="text-[10px] text-zinc-300 px-2 text-center line-clamp-3">
                                    {srv.desc}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                <section className={`${panelCard} p-4 space-y-3`}>
                  <div className="flex items-center justify-between">
                    <div>
                      <span
                        className={`text-[10px] uppercase tracking-[0.2em] ${palette.mutedAccentText} font-semibold`}
                      >
                        PUBLICIDADES Y CORTES • DESLIZA HORIZONTAL →
                      </span>
                      <h3 className="text-lg font-serif text-white">
                        Estilos y Promociones {isChristmas ? "🎄" : ""}
                      </h3>
                    </div>
                  </div>

                  <div className="flex gap-3 overflow-x-auto pb-2">
                    {featuredCutsList.map((fc) => (
                      <button
                        key={fc.id}
                        type="button"
                        onClick={() => {
                          setBooking((prev) => ({
                            ...prev,
                            serviceId: fc.serviceId || prev.serviceId,
                            selectedModelCut: fc.name,
                          }));
                          setBookingStep(1);
                          setNavTab("citas");
                        }}
                        className="w-44 shrink-0 text-left rounded-2xl border border-white/25 bg-white/[0.07] backdrop-blur-2xl overflow-hidden flex flex-col justify-between cursor-pointer hover:border-amber-300/65 transition"
                      >
                        <div className="p-2.5 border-b border-white/15 w-full">
                          <p className="text-xs font-bold text-white truncate">
                            {fc.name}
                          </p>
                        </div>
                        <div className="aspect-[3/4] w-full bg-black/35 overflow-hidden">
                          {fc.img && (
                            <img
                              src={fc.img}
                              alt={fc.name}
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                      </button>
                    ))}

                    {activeDailyCuts.map((cut) => (
                      <button
                        key={cut.id}
                        type="button"
                        onClick={() => {
                          setBooking((prev) => ({
                            ...prev,
                            serviceId: cut.serviceId || prev.serviceId,
                            selectedModelCut: cut.modelStyle,
                          }));
                          setBookingStep(1);
                          setNavTab("citas");
                        }}
                        className="w-48 shrink-0 text-left rounded-2xl border border-amber-300/40 bg-white/[0.08] backdrop-blur-2xl overflow-hidden cursor-pointer flex flex-col justify-between"
                      >
                        <div className="p-2.5 border-b border-white/15 w-full">
                          <span
                            className={`inline-block text-[10px] px-2 py-0.5 rounded-full border font-semibold ${palette.badgeSoft}`}
                          >
                            {cut.badge || "¡HASTA EL MOMENTO! 🎄✨"}
                          </span>
                          <p className="text-xs font-bold text-white mt-1 truncate">
                            {cut.title}
                          </p>
                        </div>
                        <img
                          src={cut.img}
                          alt={cut.title}
                          className="aspect-[3/4] w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </section>

                <section className={`${panelCard} p-4 space-y-3`}>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                    Reseñas (desliza →)
                  </h3>
                  <div className="flex gap-2.5 overflow-x-auto pb-2">
                    {state.reviews.map((r) => (
                      <div
                        key={r.id}
                        className={`${subCard} w-56 shrink-0 p-3 text-xs space-y-1.5`}
                      >
                        <div className="flex justify-between font-semibold">
                          <span className="truncate">{r.author}</span>
                          <span className={palette.accentText}>
                            {"★".repeat(r.rating)}
                          </span>
                        </div>
                        <p className="text-zinc-200 line-clamp-2">{r.comment}</p>
                        {r.img && (
                          <img
                            src={r.img}
                            alt={`Reseña de ${r.author}`}
                            className="h-24 w-full object-cover rounded-xl border border-white/15"
                          />
                        )}
                      </div>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newReview.author.trim() || !newReview.comment.trim())
                        return;
                      setState((prev) => ({
                        ...prev,
                        reviews: [
                          {
                            id: "r_" + Date.now(),
                            author: newReview.author.trim(),
                            rating: newReview.rating,
                            comment: newReview.comment.trim(),
                            img: "",
                          },
                          ...prev.reviews,
                        ],
                        activityHistory: appendLog(
                          prev,
                          "Reseñas",
                          `Nueva reseña de ${newReview.author.trim()}`
                        ),
                      }));
                      setNewReview({
                        author: "",
                        rating: 5,
                        comment: "",
                        img: "",
                      });
                    }}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs"
                  >
                    <input
                      type="text"
                      placeholder="Tu nombre y apellido"
                      value={newReview.author}
                      onChange={(e) =>
                        setNewReview({ ...newReview, author: e.target.value })
                      }
                      className="px-4 py-2.5 rounded-full bg-black/40 border border-white/15"
                    />
                    <input
                      type="text"
                      placeholder="Comentario..."
                      value={newReview.comment}
                      onChange={(e) =>
                        setNewReview({ ...newReview, comment: e.target.value })
                      }
                      className="px-4 py-2.5 rounded-full bg-black/40 border border-white/15"
                    />
                    <button
                      type="submit"
                      className={`py-3 px-5 rounded-full font-extrabold ${palette.primaryBtn}`}
                    >
                      Publicar Reseña
                    </button>
                  </form>
                </section>
              </div>
            )}

            {navTab === "citas" && (
              <div className="space-y-4 text-xs">
                <section
                  className={`${panelCard} p-4 flex items-center justify-between`}
                >
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-zinc-300">
                      PASO {bookingStep} DE 3
                    </p>
                    <h2 className="text-xl font-serif text-white">
                      {bookingStep === 1 && "Elige tu corte y día"}
                      {bookingStep === 2 && "Selecciona el horario"}
                      {bookingStep === 3 && "Autopago"}
                    </h2>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full border font-semibold ${palette.badgeSoft}`}
                  >
                    {bookingStep === 1 && "Servicio y Fecha"}
                    {bookingStep === 2 && "Bloques 30m"}
                    {bookingStep === 3 &&
                      (autopayStage === "choose_method"
                        ? "Método de pago"
                        : "Datos y Confirmación")}
                  </span>
                </section>

                {bookingStep === 1 && (
                  <>
                    <section className="space-y-2.5">
                      {state.services.map((s) => {
                        const active = booking.serviceId === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() =>
                              setBooking({ ...booking, serviceId: s.id })
                            }
                            className={`w-full text-left p-4 rounded-3xl border flex items-center justify-between transition ${
                              active
                                ? "bg-white/15 border-amber-300/75 backdrop-blur-2xl"
                                : `${panelCard} hover:border-white/30`
                            }`}
                          >
                            <div>
                              <p className="font-bold text-sm text-white">
                                {s.name}
                              </p>
                              <p className="text-zinc-300 mt-0.5">{s.desc}</p>
                            </div>
                            <span
                              className={`font-bold ${palette.accentText} ml-3`}
                            >
                              ${s.priceUSD}
                            </span>
                          </button>
                        );
                      })}
                    </section>

                    <section className={`${panelCard} p-4 space-y-3`}>
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-zinc-100">
                          Elige el día:
                        </p>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (calMonth === 0) {
                                setCalMonth(11);
                                setCalYear((y) => y - 1);
                              } else {
                                setCalMonth((m) => m - 1);
                              }
                            }}
                            className={`px-3.5 py-1.5 rounded-full font-bold ${palette.secondaryPillBtn}`}
                          >
                            ‹
                          </button>
                          <span className="font-semibold">
                            {monthNames[calMonth]} {calYear}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (calMonth === 11) {
                                setCalMonth(0);
                                setCalYear((y) => y + 1);
                              } else {
                                setCalMonth((m) => m + 1);
                              }
                            }}
                            className={`px-3.5 py-1.5 rounded-full font-bold ${palette.secondaryPillBtn}`}
                          >
                            ›
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-7 gap-1.5 text-center">
                        {Array.from(
                          { length: daysInSelectedMonth },
                          (_, i) => i + 1
                        ).map((day) => (
                          <button
                            key={day}
                            type="button"
                            onClick={() => setSelectedDay(day)}
                            className={`py-2 rounded-xl font-semibold ${
                              day === selectedDay
                                ? palette.primaryBtn
                                : "bg-white/[0.06] border border-white/15"
                            }`}
                          >
                            {day}
                          </button>
                        ))}
                      </div>
                    </section>

                    <button
                      type="button"
                      onClick={() => setBookingStep(2)}
                      className={`w-full py-3.5 rounded-full font-extrabold text-xs shadow-lg ${palette.primaryBtn}`}
                    >
                      Siguiente →
                    </button>
                  </>
                )}

                {bookingStep === 2 && (
                  <>
                    <section
                      className={`${panelCard} p-4 flex items-center justify-between`}
                    >
                      <span>
                        <b>{selectedServiceObj?.name}</b> • {selectedDateStr}
                      </span>
                      <button
                        type="button"
                        onClick={() => setBookingStep(1)}
                        className={`${palette.accentText} underline`}
                      >
                        Cambiar
                      </button>
                    </section>

                    <section className={`${panelCard} p-4 space-y-3`}>
                      <p className="font-semibold text-zinc-200">
                        Horarios disponibles (cada 30 min):
                      </p>
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                        {daySlots.map((slot) => {
                          const busy = takenSlots.has(slot);
                          const chosen = booking.time === slot;
                          return (
                            <button
                              key={slot}
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                setBooking({ ...booking, time: slot })
                              }
                              className={`py-2.5 rounded-full font-semibold border ${
                                busy
                                  ? "bg-white/5 text-zinc-600 border-white/5 line-through"
                                  : chosen
                                  ? `${palette.primaryBtn} border-transparent`
                                  : "bg-white/[0.07] border-white/15 hover:bg-white/15"
                              }`}
                            >
                              {slot}
                            </button>
                          );
                        })}
                      </div>
                    </section>

                    <div className="flex gap-2.5">
                      <button
                        type="button"
                        onClick={() => setBookingStep(1)}
                        className={`px-5 py-3.5 rounded-full font-semibold ${palette.secondaryPillBtn}`}
                      >
                        ← Atrás
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAutopayStage("choose_method");
                          setBookingStep(3);
                        }}
                        className={`flex-1 py-3.5 rounded-full font-extrabold ${palette.primaryBtn}`}
                      >
                        Siguiente ({booking.time}) →
                      </button>
                    </div>
                  </>
                )}

                {bookingStep === 3 && autopayStage === "choose_method" && (
                  <div className="space-y-4">
                    <section className={`${panelCard} p-5 space-y-4`}>
                      <div className="space-y-1">
                        <h3 className="text-xl font-bold text-white">
                          ¿Cómo deseas pagar?
                        </h3>
                        <p className="text-zinc-300">
                          Selecciona tu método de pago para{" "}
                          <b>{selectedServiceObj?.name}</b> ({selectedDateStr} •{" "}
                          {booking.time}).
                        </p>
                      </div>

                      <div className="space-y-3">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPayMethod("Pago Móvil");
                            setBooking((prev) => ({
                              ...prev,
                              paymentChannel: "Pago Móvil",
                            }));
                            setAutopayStage("pay_details");
                          }}
                          className={`w-full p-4 rounded-3xl border text-left flex items-center justify-between gap-3 transition ${
                            selectedPayMethod === "Pago Móvil"
                              ? "bg-white/15 border-amber-300/70"
                              : `${subCard} hover:border-white/30`
                          }`}
                        >
                          <div className="flex items-center gap-3.5">
                            <span
                              className={`h-11 w-11 rounded-2xl flex items-center justify-center text-lg font-extrabold ${palette.primaryBtn}`}
                            >
                              📱
                            </span>
                            <div>
                              <p className="text-sm font-bold text-white">
                                Pago Móvil
                              </p>
                              <p className="text-zinc-300">
                                (Bs. {toBs(selectedServiceObj?.priceUSD)})
                              </p>
                            </div>
                          </div>
                          <span className="text-zinc-300 text-lg">›</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPayMethod("Transferencia");
                            setBooking((prev) => ({
                              ...prev,
                              paymentChannel: "Transferencia",
                            }));
                            setAutopayStage("pay_details");
                          }}
                          className={`w-full p-4 rounded-3xl border text-left flex items-center justify-between gap-3 transition ${
                            selectedPayMethod === "Transferencia"
                              ? "bg-white/15 border-amber-300/70"
                              : `${subCard} hover:border-white/30`
                          }`}
                        >
                          <div className="flex items-center gap-3.5">
                            <span
                              className={`h-11 w-11 rounded-2xl flex items-center justify-center text-lg font-extrabold ${palette.primaryBtn}`}
                            >
                              🏦
                            </span>
                            <div>
                              <p className="text-sm font-bold text-white">
                                Transferencia
                              </p>
                              <p className="text-zinc-300">
                                (Bs. {toBs(selectedServiceObj?.priceUSD)})
                              </p>
                            </div>
                          </div>
                          <span className="text-zinc-300 text-lg">›</span>
                        </button>
                      </div>

                      <p className="text-[11px] text-zinc-400 pt-1">
                        Próximamente: Cashea y Krece estarán disponibles aquí.
                      </p>
                    </section>

                    <button
                      type="button"
                      onClick={() => setBookingStep(2)}
                      className={`w-full py-3.5 rounded-full font-semibold ${palette.secondaryPillBtn}`}
                    >
                      ← Atrás
                    </button>
                  </div>
                )}

                {bookingStep === 3 && autopayStage === "pay_details" && (
                  <form
                    onSubmit={handleConfirmBookingWithAutopay}
                    className="space-y-4"
                  >
                    <section className={`${panelCard} p-5 space-y-4`}>
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setAutopayStage("choose_method")}
                          className={`px-4 py-2 rounded-full font-semibold ${palette.secondaryPillBtn}`}
                        >
                          ← Cambiar método ({selectedPayMethod})
                        </button>
                        <span
                          className={`px-3 py-1 rounded-full border font-semibold ${palette.badgeSoft}`}
                        >
                          {selectedPayMethod}
                        </span>
                      </div>

                      <div className="text-center py-2 space-y-1">
                        <p className="text-xs text-zinc-300">Monto a pagar</p>
                        <div className="flex items-center justify-center gap-2.5">
                          <p
                            className={`text-3xl font-extrabold ${palette.accentText}`}
                          >
                            Bs. {toBs(selectedServiceObj?.priceUSD)}
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              copyTextValue(
                                "monto_bs",
                                toBs(selectedServiceObj?.priceUSD)
                              )
                            }
                            className={`px-3 py-1.5 rounded-full text-[11px] font-bold ${palette.secondaryPillBtn}`}
                          >
                            {copiedKey === "monto_bs" ? "Copiado ✓" : "Copiar"}
                          </button>
                        </div>
                        <p className="text-zinc-300 font-semibold">
                          ≈ ${Number(selectedServiceObj?.priceUSD || 0).toFixed(2)}
                        </p>
                      </div>

                      <div className="space-y-2">
                        <p className="font-bold text-white">
                          ¿A qué cuenta quieres pagar?
                        </p>
                        <div className="grid grid-cols-2 gap-2.5">
                          {paymentAccounts.map((acc, idx) => {
                            const active = selectedAccountIdx === idx;
                            return (
                              <button
                                key={acc.id}
                                type="button"
                                onClick={() => setSelectedAccountIdx(idx)}
                                className={`p-3.5 rounded-2xl border text-left transition ${
                                  active
                                    ? "bg-amber-400/15 border-amber-300/75"
                                    : `${subCard} hover:border-white/25`
                                }`}
                              >
                                <p className="font-bold text-white truncate">
                                  {acc.tag}
                                </p>
                                <p className="text-zinc-300 truncate mt-0.5">
                                  {acc.detail}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className={`${subCard} divide-y divide-white/10`}>
                        <div className="p-3.5 flex items-center justify-between gap-2">
                          <div>
                            <p className="text-[11px] text-zinc-400">Banco</p>
                            <p className="font-bold text-white">
                              {currentPayAccount.bank}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              copyTextValue("bank", currentPayAccount.bank)
                            }
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold ${palette.secondaryPillBtn}`}
                          >
                            {copiedKey === "bank" ? "Copiado ✓" : "Copiar"}
                          </button>
                        </div>

                        <div className="p-3.5 flex items-center justify-between gap-2">
                          <div>
                            <p className="text-[11px] text-zinc-400">
                              Cédula / RIF
                            </p>
                            <p className="font-bold text-white">
                              {currentPayAccount.idNumber}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              copyTextValue("rif", currentPayAccount.idNumber)
                            }
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold ${palette.secondaryPillBtn}`}
                          >
                            {copiedKey === "rif" ? "Copiado ✓" : "Copiar"}
                          </button>
                        </div>

                        <div className="p-3.5 flex items-center justify-between gap-2">
                          <div>
                            <p className="text-[11px] text-zinc-400">
                              Teléfono / Cuenta
                            </p>
                            <p className="font-bold text-white">
                              {currentPayAccount.phoneOrAccount}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              copyTextValue(
                                "phone_acc",
                                currentPayAccount.phoneOrAccount
                              )
                            }
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold ${palette.secondaryPillBtn}`}
                          >
                            {copiedKey === "phone_acc" ? "Copiado ✓" : "Copiar"}
                          </button>
                        </div>

                        <div className="p-3.5 flex items-center justify-between gap-2">
                          <div>
                            <p className="text-[11px] text-zinc-400">
                              Monto exacto
                            </p>
                            <p className="font-bold text-white">
                              Bs. {toBs(selectedServiceObj?.priceUSD)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              copyTextValue(
                                "exact_bs",
                                toBs(selectedServiceObj?.priceUSD)
                              )
                            }
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold ${palette.secondaryPillBtn}`}
                          >
                            {copiedKey === "exact_bs" ? "Copiado ✓" : "Copiar"}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-3 pt-1">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            placeholder="Número de referencia"
                            value={booking.reference}
                            onChange={(e) =>
                              setBooking({
                                ...booking,
                                reference: e.target.value,
                              })
                            }
                            className="px-4 py-3 rounded-2xl bg-black/45 border border-white/20"
                          />
                          <input
                            type="text"
                            placeholder="Cédula del pagador"
                            value={booking.cedula}
                            onChange={(e) =>
                              setBooking({
                                ...booking,
                                cedula: e.target.value,
                              })
                            }
                            className="px-4 py-3 rounded-2xl bg-black/45 border border-white/20"
                          />
                        </div>

                        <label className="w-full p-3.5 rounded-2xl bg-black/45 border border-white/20 cursor-pointer flex items-center justify-between text-zinc-200">
                          <span>
                            {booking.receiptName
                              ? `Captura lista: ${booking.receiptName}`
                              : "Adjuntar captura de pantalla del pago"}
                          </span>
                          <span
                            className={`${palette.accentText} font-semibold`}
                          >
                            Subir foto
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const dataUrl = await readImageFileAsDataUrl(
                                file,
                                750,
                                0.68
                              );
                              setBooking((prev) => ({
                                ...prev,
                                receiptImg: dataUrl,
                                receiptName: file.name,
                              }));
                            }}
                          />
                        </label>

                        <textarea
                          rows={2}
                          placeholder="Nota opcional para el administrador (no obligatoria)..."
                          value={booking.note}
                          onChange={(e) =>
                            setBooking({ ...booking, note: e.target.value })
                          }
                          className="w-full px-4 py-2.5 rounded-2xl bg-black/45 border border-white/20"
                        />
                      </div>

                      <button
                        type="submit"
                        className={`w-full py-4 rounded-full font-extrabold text-sm tracking-wide ${palette.primaryBtn}`}
                      >
                        Registrar Autopago
                      </button>

                      <p className="text-[11px] text-zinc-400 text-center">
                        Próximamente: Cashea y Krece disponibles en la app.
                      </p>
                    </section>
                  </form>
                )}

                {bookingMsg && (
                  <div
                    className={`${panelCard} p-4 border-emerald-400/40 space-y-2`}
                  >
                    <p className="text-emerald-200 font-medium">{bookingMsg}</p>
                    {lastWhatsappUrl && (
                      <a
                        href={lastWhatsappUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block px-5 py-2.5 rounded-full font-bold bg-emerald-400 text-zinc-950"
                      >
                        Enviar aviso por WhatsApp al barbero
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}

            {navTab === "productos" && (
              <div className="space-y-4">
                <div className={`${panelCard} p-4`}>
                  <h2 className="text-xl font-serif text-white">Productos</h2>
                </div>

                <div className="flex gap-3 overflow-x-auto pb-2">
                  {state.products.map((p) => (
                    <div
                      key={p.id}
                      className={`${panelCard} w-52 shrink-0 overflow-hidden flex flex-col justify-between`}
                    >
                      <div>
                        <img
                          src={p.img}
                          alt={p.name}
                          className="h-32 w-full object-cover"
                        />
                        <div className="p-3 space-y-1">
                          <p className="text-xs font-bold">{p.name}</p>
                          <p
                            className={`text-xs font-bold ${palette.accentText}`}
                          >
                            ${p.priceUSD} • Bs. {toBs(p.priceUSD)}
                          </p>
                        </div>
                      </div>
                      <div className="p-3 pt-0">
                        <button
                          onClick={() => addToCart(p.id)}
                          className={`w-full py-2 rounded-full text-xs font-bold ${palette.secondaryPillBtn}`}
                        >
                          Agregar ({cart[p.id] || 0})
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {cartItems.length > 0 && (
                  <div
                    className={`${panelCard} p-3.5 flex items-center justify-between text-xs`}
                  >
                    <span>
                      Subtotal: ${cartTotalUSD.toFixed(2)} (Bs.{" "}
                      {toBs(cartTotalUSD)})
                    </span>
                    <button
                      onClick={() => {
                        setState((prev) => ({
                          ...prev,
                          activityHistory: appendLog(
                            prev,
                            "Productos",
                            `Pedido apartado por $${cartTotalUSD.toFixed(2)}`
                          ),
                        }));
                        setCart({});
                        setOrderMsg("Pedido apartado para retirar.");
                      }}
                      className={`px-5 py-2.5 rounded-full font-bold ${palette.primaryBtn}`}
                    >
                      Apartar
                    </button>
                  </div>
                )}
                {orderMsg && <p className="text-xs text-emerald-300">{orderMsg}</p>}
              </div>
            )}

            {navTab === "perfil" && (
              <section className={`${panelCard} p-5 space-y-4`}>
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-serif text-white">Perfil (15 min)</h2>
                  {activeSession && (
                    <span className="text-xs px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                      {sessionClock}
                    </span>
                  )}
                </div>

                {activeSession ? (
                  <div className="space-y-3 text-xs">
                    <div className={`${subCard} p-4 space-y-2.5`}>
                      <div>
                        <p className="font-bold text-sm">
                          {activeSession.name}
                        </p>
                        <p className="text-zinc-300">
                          {activeSession.cedula
                            ? `Cédula: ${activeSession.cedula} • `
                            : ""}
                          Teléfono: {activeSession.phone}
                          {activeSession.email ? ` • ${activeSession.email}` : ""}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-white">
                            Face ID de cliente
                          </p>
                          <p className="text-zinc-400">
                            {currentClientFaceIdRecord
                              ? `Vinculado${
                                  currentClientFaceIdRecord.simulated
                                    ? " (modo local)"
                                    : " (WebAuthn)"
                                }`
                              : "Sin vincular"}
                          </p>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={faceScanning}
                            onClick={() => handleEnrollClientFaceId(activeSession)}
                            className={`px-3.5 py-1.5 rounded-full font-bold ${palette.primaryBtn}`}
                          >
                            {faceScanning
                              ? "Escaneando..."
                              : currentClientFaceIdRecord
                              ? "Actualizar Face ID"
                              : "Activar Face ID"}
                          </button>
                          {currentClientFaceIdRecord && activeSession.cedula && (
                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveClientFaceId(activeSession.cedula)
                              }
                              className={`px-3 py-1.5 rounded-full font-semibold ${palette.secondaryPillBtn}`}
                            >
                              Quitar
                            </button>
                          )}
                        </div>
                      </div>
                      {faceStatusMsg && (
                        <p className="text-emerald-300">{faceStatusMsg}</p>
                      )}
                    </div>

                    <div className={`${subCard} p-4 space-y-2`}>
                      <p className="font-bold text-white">
                        Mis citas ({myAppointments.length})
                      </p>
                      {myAppointments.length === 0 ? (
                        <p className="text-zinc-400">
                          Aún no tienes citas registradas con esta cédula.
                        </p>
                      ) : (
                        myAppointments.map((apt) => (
                          <div
                            key={apt.id}
                            className="p-2.5 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between gap-2"
                          >
                            <div>
                              <p className="font-semibold text-white">
                                {apt.serviceName} — ${apt.priceUSD}
                              </p>
                              <p className="text-zinc-400">
                                {apt.date} • {apt.time}
                                {apt.reference ? ` • Ref ${apt.reference}` : ""}
                              </p>
                            </div>
                            <span
                              className={`text-[11px] px-2.5 py-0.5 rounded-full border font-semibold ${palette.badgeSoft}`}
                            >
                              {apt.status}
                            </span>
                          </div>
                        ))
                      )}
                    </div>

                    <button
                      onClick={() => {
                        setAuthForm({
                          cedula: "",
                          name: "",
                          phone: "",
                          email: "",
                          needsRegistration: false,
                          foundExisting: false,
                        });
                        setBooking((prev) => ({ ...prev, cedula: "" }));
                        setState((prev) => ({ ...prev, clientSession: null }));
                        setNavTab("entrada");
                      }}
                      className={`px-5 py-2.5 rounded-full font-semibold ${palette.secondaryPillBtn}`}
                    >
                      Cerrar sesión
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={
                      authForm.needsRegistration
                        ? handleRegisterAndLogin
                        : handleCheckCedulaOrLogin
                    }
                  >
                    {renderClientAuthFields(true)}
                  </form>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {mode === "cliente" && navTab !== "entrada" && (
        <nav className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 w-[95%] max-w-xl rounded-full border border-white/25 bg-white/[0.08] backdrop-blur-2xl px-2 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_20px_45px_rgba(0,0,0,0.65)]">
          <div className="grid grid-cols-5 items-center text-center">
            <button
              onClick={() => setNavTab("servicios_promo")}
              className={`py-2 rounded-full flex flex-col items-center gap-0.5 text-[10px] font-semibold ${
                navTab === "servicios_promo"
                  ? palette.accentText
                  : "text-zinc-200"
              }`}
            >
              <span className="text-sm">✂️</span>
              <span>Servicios</span>
            </button>

            <button
              onClick={() => {
                setBookingStep(1);
                setNavTab("citas");
              }}
              className={`py-2 rounded-full flex flex-col items-center gap-0.5 text-[10px] font-semibold ${
                navTab === "citas" ? palette.accentText : "text-zinc-200"
              }`}
            >
              <span className="text-sm">📅</span>
              <span>Citas</span>
            </button>

            <div className="relative flex justify-center">
              {isChristmas && (
                <SantaHat className="w-7 h-5 -top-7 -left-1 -rotate-12 z-20 pointer-events-none absolute" />
              )}
              <button
                onClick={() => setNavTab("inicio")}
                className={`-mt-5 py-2.5 px-3.5 rounded-full flex flex-col items-center justify-center font-extrabold shadow-xl transition ${
                  navTab === "inicio"
                    ? `${palette.primaryBtn} scale-105`
                    : "bg-white/95 text-zinc-950 hover:scale-105"
                }`}
              >
                <span className="text-base leading-none">🏠</span>
                <span className="text-[10px] mt-0.5">Inicio</span>
              </button>
            </div>

            <button
              onClick={() => setNavTab("productos")}
              className={`py-2 rounded-full flex flex-col items-center gap-0.5 text-[10px] font-semibold ${
                navTab === "productos" ? palette.accentText : "text-zinc-200"
              }`}
            >
              <span className="text-sm">🧴</span>
              <span>Productos</span>
            </button>

            <button
              onClick={() => setNavTab("perfil")}
              className={`py-2 rounded-full flex flex-col items-center gap-0.5 text-[10px] font-semibold ${
                navTab === "perfil" ? palette.accentText : "text-zinc-200"
              }`}
            >
              <span className="text-sm">👤</span>
              <span>Perfil</span>
            </button>
          </div>
        </nav>
      )}

      <footer className="relative z-20 max-w-3xl mx-auto px-4 pt-6 pb-4 flex items-center justify-center gap-2.5 text-xs text-zinc-300">
        {renderBrandCircle("h-7 w-7", "text-xs", true)}
        <span>
          Barber Studio Rodriguez {isChristmas ? "• Navidad 🎄 " : ""}•
          Desarrollado por Swuit_Web
        </span>
      </footer>
    </div>
  );
}
