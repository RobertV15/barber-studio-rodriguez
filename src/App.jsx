import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";

const STORAGE_KEY = "barber_studio_rodriguez_v12";
const DEFAULT_PIN = "1234";
const SESSION_DURATION_MS = 15 * 60 * 1000;
const CUT_TTL_MS = 24 * 60 * 60 * 1000;
const TARGET_RIGHT_TURNS_DEG = 3 * 360;

// Configura estas variables en Vercel o reemplaza los strings si pruebas directo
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
  const base = SUPABASE_URL.replace(/\/+$/, "");
  const res = await fetch(`${base}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=representation",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    throw new Error(`Supabase HTTP ${res.status}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

const mapClientToDb = (c) => {
  const cleanName = String(c.name || "").trim();
  const id =
    c.id ||
    `cli_${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "_") || "anon"}`;
  return {
    id,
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
  cedula: a.cedula || "",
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
  cedula: row.cedula || "",
  hasReceipt: Boolean(row.has_receipt),
  status: row.status || "por_confirmar",
});

const mapFiadoToDb = (f) => ({
  id: f.id,
  client_name: f.clientName || "",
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
  carbon_plata: {
    id: "carbon_plata",
    label: "Carbón & Plata (Liquid Glass)",
    bgBase: "#07080B",
    cardBg: "rgba(255, 255, 255, 0.05)",
    subCardBg: "rgba(255, 255, 255, 0.04)",
    borderClass: "border-white/20",
    accentText: "text-zinc-100",
    mutedAccentText: "text-zinc-300",
    primaryBtn:
      "bg-white/90 hover:bg-white text-zinc-950 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9),0_8px_20px_rgba(0,0,0,0.4)] backdrop-blur-md",
    activePill:
      "bg-white/20 text-white border border-white/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] backdrop-blur-md",
    badgeSoft: "bg-white/10 text-zinc-200 border-white/20",
    glowClass: "shadow-[0_16px_40px_rgba(0,0,0,0.45)]",
  },
  oro_barberia: {
    id: "oro_barberia",
    label: "Carbón & Oro (Liquid Glass)",
    bgBase: "#08080A",
    cardBg: "rgba(251, 191, 36, 0.05)",
    subCardBg: "rgba(255, 255, 255, 0.04)",
    borderClass: "border-amber-300/30",
    accentText: "text-amber-300",
    mutedAccentText: "text-amber-200/85",
    primaryBtn:
      "bg-gradient-to-b from-amber-200 to-amber-400 text-zinc-950 shadow-[inset_0_1px_1px_rgba(255,255,255,0.85),0_8px_20px_rgba(245,158,11,0.3)]",
    activePill:
      "bg-amber-300/20 text-amber-200 border border-amber-300/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] backdrop-blur-md",
    badgeSoft: "bg-amber-300/15 text-amber-300 border-amber-300/35",
    glowClass: "shadow-[0_16px_40px_rgba(120,53,15,0.25)]",
  },
  navidad: {
    id: "navidad",
    label: "Navidad Liquid Glass (Rojo, Verde & Dorado)",
    bgBase: "#070D0A",
    cardBg: "rgba(18, 32, 24, 0.45)",
    subCardBg: "rgba(255, 255, 255, 0.06)",
    borderClass: "border-emerald-300/25",
    accentText: "text-amber-300",
    mutedAccentText: "text-rose-300",
    primaryBtn:
      "bg-gradient-to-r from-rose-500/90 via-amber-300/95 to-emerald-400/90 text-zinc-950 border border-white/40 shadow-[inset_0_1px_1px_rgba(255,255,255,0.8),0_10px_25px_rgba(225,29,72,0.28)] backdrop-blur-md",
    activePill:
      "bg-gradient-to-r from-rose-500/30 to-emerald-500/25 text-amber-200 border border-amber-300/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] backdrop-blur-md",
    badgeSoft: "bg-emerald-500/15 text-emerald-200 border-emerald-300/30",
    glowClass: "shadow-[0_18px_45px_rgba(6,78,59,0.35)]",
  },
};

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
    title: "Servicios y precios editables",
    desc: "Aquí ves cada servicio y promoción. Toca su precio para modificarlo en el momento y toca 'Reservar' para ir a tu turno.",
  },
  {
    id: "tour_galeria",
    icon: "📷",
    title: "Fotos desde tu galería",
    desc: "Cada tarjeta vertical tiene el nombre arriba y abajo su foto. Toca el botón de galería para cargar una imagen desde tu teléfono o agregar nuevos servicios (+1, +2...).",
  },
  {
    id: "tour_publicidad",
    icon: "🎄",
    title: "Publicidades y cortes del día",
    desc: "Desliza horizontalmente para ver promociones, cortes vigentes por 24 horas y reseñas sin alargar demasiado la pantalla hacia abajo.",
  },
  {
    id: "tour_ajustes",
    icon: "⚙️",
    title: "Configuración y acceso rápido",
    desc: "Desde aquí puedes cambiar la paleta Liquid Glass, subir logo o fondo, y usar la barra inferior para pasar a Citas, Productos o Perfil.",
  },
];

const getDayKey = (ts = Date.now()) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
};

const normalizePhoneDigits = (phone = "") => String(phone).replace(/\D/g, "");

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
    paymentMethods: "Pago Móvil / Transferencia / Cashea / Krece",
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

function readImageFileAsDataUrl(file, maxWidth = 1100, quality = 0.78) {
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
          className="w-full py-3 rounded-2xl font-extrabold text-xs bg-gradient-to-r from-rose-500 via-amber-300 to-emerald-400 text-zinc-950"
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

  const appendLog = (prev, moduleName, actionText) => {
    const entry = {
      id: "log_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      timestamp: new Date().toLocaleString("es-VE"),
      module: moduleName,
      action: actionText,
    };
    return [entry, ...(prev.activityHistory || [])];
  };

  const syncClientToCloud = useCallback(async (clientObj) => {
    if (!cloudEnabled || !clientObj?.name) return;
    try {
      await sbRequest("barber_clients", {
        method: "POST",
        body: [mapClientToDb(clientObj)],
      });
      setCloudStatus("Sincronizado con nube");
    } catch {
      setCloudStatus("Respaldo local activo");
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
    } catch {
      setCloudStatus("Respaldo local activo");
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
    } catch {
      setCloudStatus("Respaldo local activo");
    }
  }, []);

  const pullCloudData = useCallback(async () => {
    if (!cloudEnabled) return;
    try {
      const [dbClients, dbAppts, dbFiados] = await Promise.all([
        sbRequest("barber_clients?select=*&order=name.asc"),
        sbRequest("barber_appointments?select=*&order=created_at.desc"),
        sbRequest("barber_fiados?select=*&order=created_at.desc"),
      ]);
      setState((prev) => ({
        ...prev,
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
    } catch {
      setCloudStatus("Respaldo local activo");
    }
  }, []);

  useEffect(() => {
    pullCloudData();
  }, [pullCloudData]);

  const [now, setNow] = useState(Date.now());
  const [mode, setMode] = useState("cliente");

  // Flujo progresivo paso a paso:
  // "entrada" -> Primera página exclusiva (captación y bienvenida)
  // "servicios_promo" -> Segunda página: Servicios, publicidades, íconos, configuraciones y mini tutorial guiado
  // "citas", "productos", "perfil" -> Resto de vistas existentes
  const [navTab, setNavTab] = useState("entrada");

  // Mini tutorial paso a paso (uno por uno, con Siguiente y Omitir)
  const [tutorialIndex, setTutorialIndex] = useState(0);
  const [tutorialSkipped, setTutorialSkipped] = useState(false);

  // Panel rápido de configuración de íconos/apariencia dentro de la página de servicios y publicidades
  const [showQuickConfig, setShowQuickConfig] = useState(false);

  // Agregar nuevo servicio (+1, +2...) desde la vista de servicios
  const [extraServiceForm, setExtraServiceForm] = useState({
    name: "",
    priceUSD: "",
    desc: "",
    img: "",
  });
  const [showAddServiceBox, setShowAddServiceBox] = useState(false);

  // Estados para edición rápida de precios en servicios y cortes destacados
  const [editingPriceId, setEditingPriceId] = useState(null);
  const [tempPriceValue, setTempPriceValue] = useState("");
  const [editingFeaturedId, setEditingFeaturedId] = useState(null);
  const [tempFeaturedName, setTempFeaturedName] = useState("");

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
    name: "",
    phone: "",
    email: "",
  });

  const [authForm, setAuthForm] = useState({ name: "", phone: "", email: "" });
  const [generatedCode, setGeneratedCode] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [authNotice, setAuthNotice] = useState("");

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
  const [booking, setBooking] = useState({
    serviceId: INITIAL_SERVICES[0].id,
    selectedModelCut: "",
    time: "09:00",
    note: "",
    paymentChannel: "Pago Móvil / Autopago",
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
    amountUSD: "",
    note: "",
  });
  const [selectedFiadoClient, setSelectedFiadoClient] = useState("");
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
    } catch {}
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
          setAuthForm({
            name: prev.clientSession.name,
            phone: prev.clientSession.phone,
            email: prev.clientSession.email,
          });
          setCodeInput("");
          setGeneratedCode("");
          setAuthNotice(
            "Tu sesión de 15 minutos expiró. Ingresa de nuevo con tu nombre, apellido y celular."
          );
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
    const byName = new Map();

    for (const c of raw) {
      const name = String(c.name || "").trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const prev = byName.get(key) || {
        id: c.id,
        key,
        name,
        phone: c.phone || "",
        email: c.email || "",
        totalSpentUSD: 0,
        visits: [],
      };
      prev.id = c.id || prev.id;
      prev.phone = c.phone || prev.phone;
      prev.email = c.email || prev.email;
      prev.totalSpentUSD = Math.max(
        Number(prev.totalSpentUSD || 0),
        Number(c.totalSpentUSD || 0)
      );
      if (Array.isArray(c.visits) && c.visits.length > 0) {
        prev.visits = [...c.visits, ...prev.visits];
      }
      byName.set(key, prev);
    }

    for (const apt of state.appointments || []) {
      const name = String(apt.clientName || "").trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const existing = byName.get(key);
      if (!existing) {
        byName.set(key, {
          key,
          name,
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
                    type: "Confirmado",
                  },
                ]
              : [],
        });
      }
    }

    return Array.from(byName.values()).sort((a, b) =>
      a.name.localeCompare(b.name, "es", { sensitivity: "base" })
    );
  }, [state.clients, state.appointments]);

  const filteredClientsAZ = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return sortedClientsAZ;
    return sortedClientsAZ.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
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

  const toBs = (usd) =>
    (Number(usd || 0) * Number(state.bcvRate || 1)).toFixed(2);

  const handleUpdateServicePrice = (serviceId, nextPriceRaw) => {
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
    setEditingPriceId(null);
  };

  const handleUpdateServicePhoto = async (serviceId, file) => {
    if (!file) return;
    const dataUrl = await readImageFileAsDataUrl(file, 900, 0.8);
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

  const handleAddExtraService = (e) => {
    e.preventDefault();
    const cleanName = extraServiceForm.name.trim();
    const priceVal = parseFloat(extraServiceForm.priceUSD);
    if (!cleanName || isNaN(priceVal) || priceVal < 0) return;

    const newSrv = {
      id: "srv_extra_" + Date.now(),
      name: cleanName,
      priceUSD: priceVal,
      durationMin: 30,
      desc:
        extraServiceForm.desc.trim() ||
        "Servicio adicional agregado por la barbería.",
      img: extraServiceForm.img || "",
    };

    setState((prev) => ({
      ...prev,
      services: [...prev.services, newSrv],
      activityHistory: appendLog(
        prev,
        "Servicios",
        `Nuevo servicio agregado (+1): ${newSrv.name} ($${newSrv.priceUSD})`
      ),
    }));

    setExtraServiceForm({ name: "", priceUSD: "", desc: "", img: "" });
    setShowAddServiceBox(false);
  };

  const handleUpdateFeaturedCutPhoto = async (cutId, file) => {
    if (!file) return;
    const dataUrl = await readImageFileAsDataUrl(file, 900, 0.82);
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
    const clean = String(nextName || "").trim();
    if (!clean) return;
    setState((prev) => ({
      ...prev,
      featuredCuts: (prev.featuredCuts || INITIAL_FEATURED_CUTS).map((fc) =>
        fc.id === cutId ? { ...fc, name: clean } : fc
      ),
    }));
    setEditingFeaturedId(null);
  };

  const upsertClientRecord = (list, { name, phone, email }) => {
    const cleanName = String(name || "").trim();
    const cleanPhone = String(phone || "").trim();
    const cleanEmail = String(email || "").trim();
    const phoneDigits = normalizePhoneDigits(cleanPhone);

    if (!cleanName && !phoneDigits) return list;

    const idx = list.findIndex(
      (c) =>
        (cleanName &&
          String(c.name || "").trim().toLowerCase() === cleanName.toLowerCase()) ||
        (phoneDigits && normalizePhoneDigits(c.phone) === phoneDigits)
    );

    if (idx >= 0) {
      const updated = [...list];
      updated[idx] = {
        ...updated[idx],
        name: cleanName || updated[idx].name,
        phone: cleanPhone || updated[idx].phone,
        email: cleanEmail || updated[idx].email,
      };
      return updated;
    }

    return [
      ...list,
      {
        id: `cli_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName || `Cliente ${cleanPhone}`,
        phone: cleanPhone,
        email: cleanEmail,
        totalSpentUSD: 0,
        visits: [],
      },
    ];
  };

  const handleSendCode = (e) => {
    e.preventDefault();
    const cleanName = authForm.name.trim();
    const cleanPhone = authForm.phone.trim();
    const phoneDigits = normalizePhoneDigits(cleanPhone);

    if (!cleanName || phoneDigits.length < 7) {
      setAuthNotice(
        "Ingresa tu nombre y apellido y un número de celular válido."
      );
      return;
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    setGeneratedCode(code);
    setCodeInput(code);
    setAuthNotice(
      `Código ${code} listo para ${cleanName} (${cleanPhone}). Toca "Registrar y Entrar".`
    );
  };

  const handleVerifyLoginAndAdvance = (e) => {
    e.preventDefault();
    const cleanName = authForm.name.trim();
    const cleanPhone = authForm.phone.trim();
    const phoneDigits = normalizePhoneDigits(cleanPhone);

    if (!cleanName || phoneDigits.length < 7) {
      setAuthNotice(
        "Completa tu nombre y apellido y tu número de celular para continuar al siguiente paso."
      );
      return;
    }

    const session = {
      name: cleanName,
      phone: cleanPhone,
      email: authForm.email.trim(),
      expiresAt: Date.now() + SESSION_DURATION_MS,
    };

    setState((prev) => {
      const nextClients = upsertClientRecord(prev.clients || [], session);
      const savedClient = nextClients.find(
        (c) => c.name.toLowerCase() === cleanName.toLowerCase()
      );
      if (savedClient) syncClientToCloud(savedClient);
      return {
        ...prev,
        clients: nextClients,
        clientSession: session,
        activityHistory: appendLog(
          prev,
          "Clientes",
          `Cliente guardado (${session.name} • ${session.phone}) — Sesión 15m`
        ),
      };
    });
    setAuthNotice("");
    setTutorialSkipped(false);
    setTutorialIndex(0);
    setNavTab("servicios_promo");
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

  const completedUSD = useMemo(
    () =>
      state.appointments
        .filter((a) => a.status === "completada" || a.status === "por_confirmar")
        .reduce((sum, a) => sum + Number(a.priceUSD || 0), 0),
    [state.appointments]
  );

  const pendingConfirmCount = useMemo(
    () =>
      state.appointments.filter((a) => a.status === "por_confirmar").length,
    [state.appointments]
  );

  const commRate = Number(state.commissionRatePercent ?? 1);
  const commissionDueUSD = completedUSD * (commRate / 100);
  const todayKey = getDayKey(now);
  const isTodayCommissionSettled =
    commissionDueUSD <= 0.0001 || Boolean(state.settledCommissionDays?.[todayKey]);
  const isConfirmBlocked = !isTodayCommissionSettled;

  const selectedServiceObj =
    state.services.find((s) => s.id === booking.serviceId) || state.services[0];

  const handleConfirmBookingWithAutopay = (e) => {
    e.preventDefault();
    if (!activeSession) {
      setBookingMsg(
        "Regístrate o inicia sesión en Perfil con tu nombre, apellido y celular para continuar."
      );
      setNavTab("perfil");
      return;
    }
    if (!daySlots.includes(booking.time) || takenSlots.has(booking.time)) {
      setBookingMsg("Ese turno de 30 min ya no está disponible.");
      return;
    }
    if (!booking.reference.trim() || !booking.cedula.trim()) {
      setBookingMsg("Ingresa el número de referencia y la cédula del autopago.");
      return;
    }

    const srv = selectedServiceObj;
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
      paymentChannel: booking.paymentChannel,
      reference: booking.reference.trim(),
      cedula: booking.cedula.trim(),
      hasReceipt: Boolean(booking.receiptImg),
      status: "por_confirmar",
    };

    const cleanPhone = String(state.barberWhatsapp || "584120000000").replace(
      /\D/g,
      ""
    );
    const waText = [
      "Hola barbero, el pago de la cita ya está listo.",
      `Cliente: ${activeSession.name}`,
      activeSession.phone ? `Celular: ${activeSession.phone}` : "",
      `Servicio: ${srv.name} ($${srv.priceUSD} / Bs. ${toBs(srv.priceUSD)})`,
      booking.selectedModelCut ? `Modelo elegido: ${booking.selectedModelCut}` : "",
      `Fecha y hora: ${selectedDateStr} a las ${booking.time}`,
      `Método: ${booking.paymentChannel}`,
      `Referencia: ${booking.reference.trim()}`,
      `Cédula: ${booking.cedula.trim()}`,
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

    setState((prev) => {
      const nextClients = upsertClientRecord(prev.clients || [], {
        name: activeSession.name,
        phone: activeSession.phone || "",
        email: activeSession.email || "",
      });
      const savedClient = nextClients.find(
        (c) => c.name.toLowerCase() === activeSession.name.toLowerCase()
      );
      if (savedClient) syncClientToCloud(savedClient);
      syncApptToCloud(newAppt);
      return {
        ...prev,
        clients: nextClients,
        appointments: [newAppt, ...prev.appointments],
        activityHistory: appendLog(
          prev,
          "Autopago",
          `Autopago enviado por ${activeSession.name} • Ref ${booking.reference.trim()} • ${selectedDateStr} ${booking.time}`
        ),
      };
    });

    setLastWhatsappUrl(waUrl);
    setBookingMsg(
      "Pago registrado como 'Por confirmar'. Envía el aviso por WhatsApp al barbero para que valide referencia, cédula y captura."
    );
    setBooking((prev) => ({
      ...prev,
      note: "",
      reference: "",
      cedula: "",
      receiptImg: "",
      receiptName: "",
    }));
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

    setState((prev) => {
      const target = prev.appointments.find((a) => a.id === id);
      if (!target) return prev;

      const updatedAppt = { ...target, status: nextStatus };
      const updatedAppointments = prev.appointments.map((a) =>
        a.id === id ? updatedAppt : a
      );

      let updatedClients = upsertClientRecord([...(prev.clients || [])], {
        name: target.clientName,
        phone: target.phone || "",
        email: target.email || "",
      });
      let updatedFiados = [...prev.fiados];
      let touchedClient = null;
      let createdFiado = null;

      const ensureClient = (name, phone, email) => {
        updatedClients = upsertClientRecord(updatedClients, {
          name,
          phone,
          email,
        });
        return updatedClients.findIndex(
          (c) =>
            (email && c.email && c.email.toLowerCase() === email.toLowerCase()) ||
            c.name.toLowerCase() === name.toLowerCase()
        );
      };

      if (nextStatus === "completada" && target.status !== "completada") {
        const idx = ensureClient(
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
          target.clientName,
          target.phone,
          target.email
        );
        touchedClient = updatedClients[idx];
      }

      if (nextStatus === "fiado" && target.status !== "fiado") {
        ensureClient(target.clientName, target.phone, target.email);
        const amt = Number(target.priceUSD || 0);
        createdFiado = {
          id: "f_" + Date.now(),
          clientName: target.clientName,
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

      syncApptToCloud(updatedAppt);
      if (touchedClient) syncClientToCloud(touchedClient);
      if (createdFiado) syncFiadoToCloud(createdFiado);

      const nextBase = {
        ...prev,
        appointments: updatedAppointments,
        clients: updatedClients,
        fiados: updatedFiados,
      };

      return {
        ...nextBase,
        activityHistory: appendLog(
          nextBase,
          "Agenda",
          `Cita de ${target.clientName} (${target.serviceName}) marcada como "${nextStatus}"`
        ),
      };
    });
  };

  const fiadoClientsSummary = useMemo(() => {
    const map = new Map();
    for (const f of state.fiados || []) {
      const key = (f.clientName || "Cliente").trim();
      const total = Number(f.totalUSD ?? f.amountUSD ?? 0);
      const rem = f.paid
        ? 0
        : Number(f.remainingUSD ?? f.amountUSD ?? total);
      const current = map.get(key) || {
        clientName: key,
        totalUSD: 0,
        remainingUSD: 0,
        records: [],
      };
      current.totalUSD += total;
      current.remainingUSD += rem;
      current.records.push(f);
      map.set(key, current);
    }
    return Array.from(map.values());
  }, [state.fiados]);

  const activeFiadoProfile = useMemo(() => {
    if (!selectedFiadoClient) return null;
    return (
      fiadoClientsSummary.find((c) => c.clientName === selectedFiadoClient) ||
      null
    );
  }, [fiadoClientsSummary, selectedFiadoClient]);

  const applyAbonoToClient = (
    clientName,
    amountToPay,
    noteText,
    fullPay = false
  ) => {
    setState((prev) => {
      let remainingBudget = fullPay ? Infinity : Number(amountToPay || 0);
      if (!fullPay && (isNaN(remainingBudget) || remainingBudget <= 0)) {
        return prev;
      }

      let appliedTotal = 0;
      const changedFiados = [];
      const updatedFiados = (prev.fiados || []).map((f) => {
        if ((f.clientName || "").trim() !== clientName) return f;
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
          remainingUSD: nextRem,
          paid: isNowPaid,
          status: isNowPaid ? "pagado" : "abonado",
          paidAt: isNowPaid ? new Date().toLocaleString("es-VE") : f.paidAt,
          movements: [mv, ...(f.movements || [])],
        };
        changedFiados.push(nextRecord);
        return nextRecord;
      });

      if (appliedTotal <= 0) return prev;
      changedFiados.forEach((rec) => syncFiadoToCloud(rec));

      const nextBase = { ...prev, fiados: updatedFiados };
      return {
        ...nextBase,
        activityHistory: appendLog(
          nextBase,
          "Fiados",
          `${fullPay ? "Pago completo" : "Abono"} de $${appliedTotal.toFixed(2)} registrado para ${clientName}`
        ),
      };
    });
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

  // Estilo Liquid Glass (cristal esmerilado translúcido + reflejo superior interno)
  const panelCard = `rounded-3xl border ${palette.borderClass} bg-white/[0.06] backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_18px_40px_rgba(0,0,0,0.5)] ${palette.glowClass}`;
  const subCard = `rounded-2xl border ${palette.borderClass} bg-white/[0.05] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]`;
  const glassPillBtn =
    "rounded-2xl border border-white/20 bg-white/[0.08] hover:bg-white/[0.15] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] transition";

  const displayTopName =
    mode === "admin"
      ? "PANEL DEL BARBERO"
      : activeSession?.name
      ? activeSession.name.toUpperCase()
      : "BARBER STUDIO RODRIGUEZ";

  const avatarInitial =
    mode === "admin"
      ? "R"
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

  return (
    <div
      className="relative min-h-screen pb-36 text-zinc-100 bg-cover bg-center overflow-x-clip"
      style={{
        backgroundColor: palette.bgBase,
        backgroundImage: `linear-gradient(to bottom, ${
          isChristmas ? "rgba(18,12,16,0.78)" : "rgba(7,8,11,0.86)"
        }, rgba(6,11,9,0.96)), url(${state.bgImage})`,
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
          <span className="text-3xl text-amber-200 drop-shadow-[0_0_12px_rgba(251,191,36,0.9)]">
            ❄
          </span>
          <span className="mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-black/85 text-amber-300 border border-amber-300/40 whitespace-nowrap">
            {dragState.turnsPct}% (3 giros ↻)
          </span>
        </div>
      )}

      {bursts.map((b) => (
        <div
          key={b.key}
          style={{ left: b.x, top: b.y }}
          className="burst-fx text-amber-200 text-2xl font-bold"
        >
          ✦ ❄ ✦
        </div>
      ))}

      {showSanta && <SantaModal onClose={() => setShowSanta(false)} />}

      <header className="sticky top-0 z-30 border-b border-white/15 bg-black/45 backdrop-blur-2xl shadow-[inset_0_-1px_0_rgba(255,255,255,0.08)]">
        <div className="max-w-3xl mx-auto px-4 py-3.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            {renderBrandCircle("h-9 w-9", "text-base", true)}
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold tracking-[0.14em] text-zinc-100 truncate">
                {displayTopName} {isChristmas ? "🎄" : ""}
              </p>
              <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-300/80 truncate">
                BARBER STUDIO RODRIGUEZ • BCV Bs.{" "}
                {Number(state.bcvRate).toFixed(2)} • {cloudStatus}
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

      <main className="relative z-20 max-w-3xl mx-auto px-4 pt-6 space-y-6">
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
                Ingresa el PIN maestro de 4 dígitos para abrir la agenda, las
                finanzas y los fiados.
              </p>

              <div className="flex justify-center gap-3 py-1">
                {[0, 1, 2, 3].map((idx) => (
                  <span
                    key={idx}
                    className={`h-3 w-3 rounded-full border ${
                      pinInput.length > idx
                        ? "bg-amber-300 border-amber-300"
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
                    className={`px-3.5 py-1.5 rounded-full font-bold ${palette.primaryBtn}`}
                  >
                    Ir a Comisiones
                  </button>
                </div>
              )}

              {adminTab === "resumen" && (
                <div className="space-y-4 text-xs">
                  <div className={`${panelCard} p-5 flex flex-wrap items-center justify-between gap-3`}>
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
                      className={`px-4 py-2 rounded-full font-bold ${palette.primaryBtn}`}
                    >
                      Actualizar Nube
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className={`${panelCard} p-4`}>
                      <p className="text-zinc-300">Generado</p>
                      <p className="text-base font-bold text-white mt-1">
                        ${completedUSD.toFixed(2)}
                      </p>
                      <p className="text-zinc-400">Bs. {toBs(completedUSD)}</p>
                    </div>
                    <div className={`${panelCard} p-4`}>
                      <p className="text-zinc-300">Fiados Pendientes</p>
                      <p className={`text-base font-bold ${palette.accentText} mt-1`}>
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
                      <p className={`text-base font-bold ${palette.accentText} mt-1`}>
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
                        <p className="font-bold text-white">Clientes ({sortedClientsAZ.length})</p>
                        <p className="text-zinc-400">Ver base A–Z</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdminTab("agenda")}
                        className={`${subCard} p-3 text-left hover:border-amber-300/60`}
                      >
                        <p className="font-bold text-white">Agenda ({state.appointments.length})</p>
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
                          <span className={`font-semibold ${palette.accentText}`}>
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
                      placeholder="Buscar por nombre, apellido, celular o correo..."
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-black/40 border border-white/15 backdrop-blur-md"
                    />

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const cleanName = newClientForm.name.trim();
                        if (!cleanName) return;
                        const key = cleanName.toLowerCase();
                        setState((prev) => {
                          const nextClients = upsertClientRecord(
                            prev.clients || [],
                            {
                              name: cleanName,
                              phone: newClientForm.phone.trim(),
                              email: newClientForm.email.trim(),
                            }
                          );
                          const saved = nextClients.find(
                            (c) => c.name.toLowerCase() === key
                          );
                          if (saved) syncClientToCloud(saved);
                          return {
                            ...prev,
                            clients: nextClients,
                            activityHistory: appendLog(
                              prev,
                              "Clientes",
                              `Cliente registrado/actualizado: ${cleanName}`
                            ),
                          };
                        });
                        setSelectedClientKey(key);
                        setNewClientForm({ name: "", phone: "", email: "" });
                      }}
                      className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1"
                    >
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
                        placeholder="Número de celular"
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
                        placeholder="Correo (opcional)"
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
                        className={`sm:col-span-3 py-2.5 rounded-full font-bold ${palette.primaryBtn}`}
                      >
                        Agregar Cliente a la Base de Datos
                      </button>
                    </form>
                  </div>

                  <div className="space-y-2">
                    {filteredClientsAZ.length === 0 ? (
                      <div className={`${panelCard} p-6 text-center text-zinc-400`}>
                        No hay clientes registrados que coincidan con la búsqueda.
                      </div>
                    ) : (
                      filteredClientsAZ.map((client, idx) => {
                        const isSelected = selectedClientKey === client.key;
                        const visitsCount = Array.isArray(client.visits)
                          ? client.visits.length
                          : 0;
                        return (
                          <button
                            key={client.key}
                            type="button"
                            onClick={() => setSelectedClientKey(client.key)}
                            className={`w-full text-left p-4 rounded-2xl border flex items-center justify-between gap-3 transition ${
                              isSelected
                                ? "bg-white/15 border-amber-300/70 backdrop-blur-xl"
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
                                </p>
                                <p className="text-zinc-300 truncate">
                                  {client.phone || "Sin celular"}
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
                          </h3>
                          <p className="text-zinc-300">
                            {activeClientRecord.phone || "Sin celular"}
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

                  <div className={`${subCard} p-4 flex items-center justify-between`}>
                    <span className="text-zinc-200">
                      {state.appointments.length} cita(s) registradas
                    </span>
                    <span className="font-semibold text-white">
                      ${completedUSD.toFixed(2)} · Bs {toBs(completedUSD)}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {state.appointments.length === 0 ? (
                      <div className={`${panelCard} p-6 text-center text-zinc-400`}>
                        No hay citas registradas para este día.
                      </div>
                    ) : (
                      state.appointments.map((a) => (
                        <div key={a.id} className={`${panelCard} p-4 space-y-2`}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="font-bold text-white">
                                {a.clientName} — {a.serviceName} (${a.priceUSD})
                              </p>
                              <p className="text-zinc-300">
                                {a.date} • {a.time} •{" "}
                                <span className={`font-semibold ${palette.accentText}`}>
                                  {a.status}
                                </span>
                              </p>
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
                              {a.note && (
                                <p className="text-amber-200/90 mt-0.5">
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
                                className={`px-3 py-1.5 rounded-full border font-semibold ${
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
                                className="px-3 py-1.5 rounded-full bg-amber-500/25 text-amber-200 border border-amber-400/40 font-semibold"
                              >
                                Fiado
                              </button>
                              <button
                                onClick={() =>
                                  updateAppointmentStatus(a.id, "cancelada")
                                }
                                className="px-3 py-1.5 rounded-full bg-rose-500/25 text-rose-200 border border-rose-400/40 font-semibold"
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        </div>
                      ))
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
                      className={`px-4 py-2 rounded-full font-bold ${palette.primaryBtn}`}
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
                        className="px-4 py-2 rounded-full font-semibold bg-white/90 text-zinc-950"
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
                        className={`px-4 py-2 rounded-full font-bold ${palette.primaryBtn}`}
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

                  <div className="grid grid-cols-2 gap-3">
                    <div className={`${panelCard} p-4`}>
                      <p className="text-zinc-300">Generado</p>
                      <p className="text-base font-bold">
                        ${completedUSD.toFixed(2)}
                      </p>
                      <p className="text-zinc-400">Bs. {toBs(completedUSD)}</p>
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
                      className={`px-4 py-1.5 rounded-full font-semibold ${
                        fiadosView === "pendientes"
                          ? palette.activePill
                          : "bg-white/[0.06] text-zinc-300 border border-white/15"
                      }`}
                    >
                      Clientes ({fiadoClientsSummary.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFiadosView("pagados")}
                      className={`px-4 py-1.5 rounded-full font-semibold ${
                        fiadosView === "pagados"
                          ? "bg-emerald-400 text-zinc-950"
                          : "bg-white/[0.06] text-zinc-300 border border-white/15"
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
                          const created = {
                            id: "f_" + Date.now(),
                            clientName: name,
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
                          syncFiadoToCloud(created);
                          setState((prev) => ({
                            ...prev,
                            fiados: [created, ...prev.fiados],
                            activityHistory: appendLog(
                              prev,
                              "Fiados",
                              `Fiado creado para ${name} por $${amt.toFixed(2)}`
                            ),
                          }));
                          setSelectedFiadoClient(name);
                          setFiadoForm({ clientName: "", amountUSD: "", note: "" });
                        }}
                        className={`${panelCard} p-4 grid grid-cols-1 sm:grid-cols-3 gap-2`}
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
                          className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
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
                          className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                        />
                        <input
                          type="text"
                          placeholder="Detalle / corte"
                          value={fiadoForm.note}
                          onChange={(e) =>
                            setFiadoForm({ ...fiadoForm, note: e.target.value })
                          }
                          className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                        />
                        <button
                          type="submit"
                          className={`sm:col-span-3 py-2.5 rounded-full font-bold ${palette.primaryBtn}`}
                        >
                          Agregar Fiado a Cliente
                        </button>
                      </form>

                      <div className="space-y-2">
                        {fiadoClientsSummary.length === 0 ? (
                          <div className={`${panelCard} p-5 text-zinc-400`}>
                            No hay clientes con fiados registrados.
                          </div>
                        ) : (
                          fiadoClientsSummary.map((c) => {
                            const isSelected =
                              selectedFiadoClient === c.clientName;
                            return (
                              <button
                                key={c.clientName}
                                type="button"
                                onClick={() =>
                                  setSelectedFiadoClient(c.clientName)
                                }
                                className={`w-full text-left p-4 rounded-2xl border flex items-center justify-between transition ${
                                  isSelected
                                    ? "bg-white/15 border-amber-300/70 backdrop-blur-xl"
                                    : `${subCard} hover:border-white/30`
                                }`}
                              >
                                <div>
                                  <p className="font-bold text-sm text-white">
                                    {c.clientName}
                                  </p>
                                  <p className="text-zinc-300">
                                    Total: ${c.totalUSD.toFixed(2)} •{" "}
                                    {c.remainingUSD <= 0.009
                                      ? "Pagado"
                                      : "Pendiente"}
                                  </p>
                                </div>
                                <div className="text-right">
                                  <p className={`font-bold ${palette.accentText}`}>
                                    Resta: ${c.remainingUSD.toFixed(2)}
                                  </p>
                                  <p className="text-zinc-400">
                                    Bs. {toBs(c.remainingUSD)}
                                  </p>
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
                                Perfil de Cliente
                              </span>
                              <h3 className="text-base font-bold">
                                {activeFiadoProfile.clientName}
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
                            <div className="space-y-2">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  placeholder="Monto del abono en USD"
                                  value={abonoAmount}
                                  onChange={(e) =>
                                    setAbonoAmount(e.target.value)
                                  }
                                  className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                                />
                                <input
                                  type="text"
                                  placeholder="Nota del pago / abono"
                                  value={abonoNote}
                                  onChange={(e) => setAbonoNote(e.target.value)}
                                  className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                                />
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    applyAbonoToClient(
                                      activeFiadoProfile.clientName,
                                      parseFloat(abonoAmount),
                                      abonoNote,
                                      false
                                    )
                                  }
                                  className={`px-4 py-2 rounded-full font-bold ${palette.primaryBtn}`}
                                >
                                  Registrar Abono
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    applyAbonoToClient(
                                      activeFiadoProfile.clientName,
                                      activeFiadoProfile.remainingUSD,
                                      abonoNote || "Pago completo",
                                      true
                                    )
                                  }
                                  className="px-4 py-2 rounded-full font-bold bg-emerald-400 text-zinc-950"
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
                                {f.clientName} — $
                                {Number(f.totalUSD ?? f.amountUSD).toFixed(2)}
                              </p>
                              <p className="text-zinc-300">
                                {f.note} • Pagado: {f.paidAt || "Completado"}
                              </p>
                            </div>
                            <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-400 text-zinc-950">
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
                                className="w-16 px-2 py-1 rounded-lg bg-black/50 border border-white/20 text-right font-bold text-amber-300"
                              />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-zinc-400">
                              Bs. {toBs(srv.priceUSD)}
                            </span>
                            <label className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 cursor-pointer text-[11px] font-semibold">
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
                            const dataUrl = await readImageFileAsDataUrl(file);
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
                        className="px-4 py-2 rounded-full bg-white/10 border border-white/15"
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
                            const dataUrl = await readImageFileAsDataUrl(file);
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
                      className="px-4 py-2 rounded-full font-bold bg-white text-zinc-950"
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
                      Paleta de Colores y Estilo Liquid Glass
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
                        onClick={() =>
                          setState((prev) => ({
                            ...prev,
                            snowEnabled: !prev.snowEnabled,
                            activityHistory: appendLog(
                              prev,
                              "Configuración",
                              `Nieve navideña ${
                                !prev.snowEnabled ? "activada" : "pausada"
                              }`
                            ),
                          }))
                        }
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
                                400,
                                0.85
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
                            1400,
                            0.78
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
                      className={`px-4 py-2.5 rounded-full font-bold ${palette.primaryBtn}`}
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
            {/* PASO 1: PRIMERA PÁGINA EXCLUSIVA (SOLO ESTA PÁGINA AL ENTRAR) */}
            {navTab === "entrada" && (
              <section className={`${panelCard} p-6 max-w-md mx-auto space-y-5`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] uppercase tracking-[0.22em] text-amber-300 font-semibold">
                    PASO 1 DE 2 • BIENVENIDA
                  </span>
                  <span className="text-[11px] px-3 py-1 rounded-full bg-white/10 border border-white/20 text-zinc-200">
                    {activeSession ? `Sesión ${sessionClock}` : "Registro"}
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
                    Completa tus datos para comenzar. Al avanzar pasarás a la
                    página de servicios, publicidades y guía paso a paso.
                  </p>
                </div>

                <form
                  onSubmit={handleVerifyLoginAndAdvance}
                  className="space-y-3 text-xs"
                >
                  <input
                    type="text"
                    placeholder="Nombre y apellido"
                    value={authForm.name}
                    onChange={(e) =>
                      setAuthForm({ ...authForm, name: e.target.value })
                    }
                    className="w-full px-4 py-3 rounded-2xl bg-black/40 border border-white/20 backdrop-blur-md text-white placeholder:text-zinc-400"
                  />
                  <input
                    type="tel"
                    placeholder="Número de celular (ej. 04120000000)"
                    value={authForm.phone}
                    onChange={(e) =>
                      setAuthForm({ ...authForm, phone: e.target.value })
                    }
                    className="w-full px-4 py-3 rounded-2xl bg-black/40 border border-white/20 backdrop-blur-md text-white placeholder:text-zinc-400"
                  />
                  <input
                    type="email"
                    placeholder="Correo (opcional)"
                    value={authForm.email}
                    onChange={(e) =>
                      setAuthForm({ ...authForm, email: e.target.value })
                    }
                    className="w-full px-4 py-3 rounded-2xl bg-black/40 border border-white/20 backdrop-blur-md text-white placeholder:text-zinc-400"
                  />

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleSendCode}
                      className="px-3.5 py-2.5 rounded-2xl font-semibold bg-white/10 hover:bg-white/20 border border-white/20"
                    >
                      Código opcional
                    </button>
                    <input
                      type="text"
                      placeholder="Código (opcional)"
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value)}
                      className="flex-1 min-w-[120px] px-3.5 py-2.5 rounded-2xl bg-black/40 border border-white/20"
                    />
                  </div>

                  {authNotice && (
                    <p className="text-amber-200">{authNotice}</p>
                  )}

                  <button
                    type="submit"
                    className={`w-full py-3.5 rounded-2xl font-extrabold text-xs tracking-wide ${palette.primaryBtn}`}
                  >
                    Continuar a Servicios y Publicidades →
                  </button>
                </form>

                <div className="pt-2 border-t border-white/15 flex items-center justify-between text-xs">
                  <span className="text-zinc-300">
                    {activeSession
                      ? `Listo como ${activeSession.name}`
                      : "¿Solo quieres ver sin registrar aún?"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setTutorialSkipped(false);
                      setTutorialIndex(0);
                      setNavTab("servicios_promo");
                    }}
                    className={`${palette.accentText} font-bold underline`}
                  >
                    Ir al Paso 2 →
                  </button>
                </div>
              </section>
            )}

            {/* PASO 2: PÁGINA DE SERVICIOS, PUBLICIDADES, ÍCONOS, CONFIGURACIONES Y MINI TUTORIAL */}
            {navTab === "servicios_promo" && (
              <div className="space-y-5">
                {/* Barra de estado + Íconos de acción y configuraciones */}
                <section className={`${panelCard} p-4 space-y-3`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setNavTab("entrada")}
                        className="px-3 py-1.5 rounded-full text-xs font-semibold bg-white/10 hover:bg-white/20 border border-white/20"
                      >
                        ← Paso 1
                      </button>
                      <div>
                        <span className="text-[10px] uppercase tracking-[0.2em] text-amber-300 font-semibold block">
                          PASO 2 • SERVICIOS Y PUBLICIDADES
                        </span>
                        <p className="text-xs text-zinc-200 font-semibold">
                          {activeSession
                            ? `${activeSession.name} (${sessionClock})`
                            : "Visitante"}
                        </p>
                      </div>
                    </div>

                    {/* Íconos rápidos de funciones y configuraciones */}
                    <div className="flex items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setTutorialSkipped(false);
                          setTutorialIndex(0);
                        }}
                        title="Ver mini tutorial paso a paso"
                        className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 font-semibold"
                      >
                        💡 Guía
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowAddServiceBox((v) => !v)}
                        title="Agregar más servicios (+1, +2...)"
                        className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 font-semibold"
                      >
                        + Servicio
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowQuickConfig((v) => !v)}
                        title="Configuraciones rápidas de tema y fondo"
                        className={`px-3 py-1.5 rounded-full font-bold ${
                          showQuickConfig ? palette.activePill : "bg-white/10 border border-white/20"
                        }`}
                      >
                        ⚙️ Ajustes
                      </button>
                    </div>
                  </div>

                  {/* Mini tutorial guiado uno a uno con Omitir y Siguiente */}
                  {!tutorialSkipped && (
                    <div className="rounded-2xl border border-amber-300/45 bg-gradient-to-r from-rose-500/15 via-amber-400/10 to-emerald-500/15 backdrop-blur-xl p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] uppercase tracking-[0.2em] text-amber-300 font-bold">
                          MINI TUTORIAL • {tutorialIndex + 1} DE {TOUR_STEPS.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => setTutorialSkipped(true)}
                          className="text-[11px] px-2.5 py-0.5 rounded-full bg-black/40 hover:bg-black/60 border border-white/20 text-zinc-200 font-semibold"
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
                          className="px-3 py-1 rounded-full text-[11px] font-semibold bg-white/10 border border-white/15 disabled:opacity-40"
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

                  {/* Configuraciones rápidas desplegables */}
                  {showQuickConfig && (
                    <div className={`${subCard} p-3.5 space-y-2.5 text-xs`}>
                      <p className="font-bold text-white">
                        Configuración rápida de apariencia
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {Object.values(COLOR_PALETTES).map((pal) => (
                          <button
                            key={pal.id}
                            type="button"
                            onClick={() =>
                              setState((prev) => ({
                                ...prev,
                                paletteId: pal.id,
                              }))
                            }
                            className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border ${
                              state.paletteId === pal.id
                                ? palette.activePill
                                : "bg-black/35 border-white/15 text-zinc-300"
                            }`}
                          >
                            {pal.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setState((prev) => ({
                              ...prev,
                              snowEnabled: !prev.snowEnabled,
                            }))
                          }
                          className="px-3 py-1.5 rounded-full bg-white/10 border border-white/20 text-[11px] font-semibold"
                        >
                          Nieve: {state.snowEnabled ? "Activa ❄" : "Pausada"}
                        </button>
                        <label className="px-3 py-1.5 rounded-full bg-white/10 border border-white/20 text-[11px] font-semibold cursor-pointer">
                          Cambiar fondo 📷
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const dataUrl = await readImageFileAsDataUrl(
                                file,
                                1400,
                                0.78
                              );
                              setState((prev) => ({
                                ...prev,
                                bgImage: dataUrl,
                              }));
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Formulario para agregar +1, +2 servicios adicionales */}
                  {showAddServiceBox && (
                    <form
                      onSubmit={handleAddExtraService}
                      className={`${subCard} p-3.5 space-y-2 text-xs`}
                    >
                      <p className="font-bold text-amber-300">
                        Agregar nuevo servicio (+1)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="Nombre del servicio"
                          value={extraServiceForm.name}
                          onChange={(e) =>
                            setExtraServiceForm({
                              ...extraServiceForm,
                              name: e.target.value,
                            })
                          }
                          className="px-3 py-2 rounded-xl bg-black/45 border border-white/20"
                        />
                        <input
                          type="number"
                          step="0.5"
                          placeholder="Precio USD"
                          value={extraServiceForm.priceUSD}
                          onChange={(e) =>
                            setExtraServiceForm({
                              ...extraServiceForm,
                              priceUSD: e.target.value,
                            })
                          }
                          className="px-3 py-2 rounded-xl bg-black/45 border border-white/20"
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="Descripción corta"
                        value={extraServiceForm.desc}
                        onChange={(e) =>
                          setExtraServiceForm({
                            ...extraServiceForm,
                            desc: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-black/45 border border-white/20"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <label className="px-3 py-1.5 rounded-full bg-white/10 border border-white/20 cursor-pointer text-[11px]">
                          {extraServiceForm.img
                            ? "Foto lista ✓"
                            : "+ Foto galería"}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const dataUrl = await readImageFileAsDataUrl(
                                file,
                                900,
                                0.8
                              );
                              setExtraServiceForm((prev) => ({
                                ...prev,
                                img: dataUrl,
                              }));
                            }}
                          />
                        </label>
                        <button
                          type="submit"
                          className={`px-4 py-1.5 rounded-full font-bold ${palette.primaryBtn}`}
                        >
                          Guardar Servicio
                        </button>
                      </div>
                    </form>
                  )}
                </section>

                {/* TARJETAS VERTICALES LIQUID GLASS (NOMBRE ARRIBA, FOTO ABAJO EN GALERÍA)
                    Dimensionadas para verse los 4 primeros servicios con foto + botón +1 / +2 */}
                <section className={`${panelCard} p-4 space-y-3`}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] uppercase tracking-[0.2em] text-zinc-300 font-semibold">
                        TARJETAS VERTICALES • LIQUID GLASS
                      </span>
                      <h3 className="text-lg font-serif text-white">
                        Servicios ({state.services.length})
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAddServiceBox((v) => !v)}
                      className="px-3 py-1 rounded-full text-[11px] font-bold bg-white/15 hover:bg-white/25 border border-white/25 text-amber-200"
                    >
                      +{Math.max(1, state.services.length - 3)} servicios 📷
                    </button>
                  </div>

                  {/* Cuadrícula de 4 tarjetas verticales compactas para ver los 4 primeros con sus fotos */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {state.services.slice(0, 4).map((srv) => {
                      const isEditing = editingPriceId === srv.id;
                      return (
                        <div
                          key={srv.id}
                          className="rounded-2xl border border-white/25 bg-white/[0.07] backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_10px_24px_rgba(0,0,0,0.45)] overflow-hidden flex flex-col justify-between"
                        >
                          {/* Nombre arriba + precio modificable */}
                          <div className="p-2.5 space-y-1 border-b border-white/15 bg-white/[0.04]">
                            <p
                              onClick={() => {
                                setBooking((prev) => ({
                                  ...prev,
                                  serviceId: srv.id,
                                }));
                                setBookingStep(2);
                                setNavTab("citas");
                              }}
                              className="text-xs font-bold text-white line-clamp-2 cursor-pointer"
                            >
                              {srv.name}
                            </p>

                            {isEditing ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  step="0.5"
                                  value={tempPriceValue}
                                  onChange={(e) =>
                                    setTempPriceValue(e.target.value)
                                  }
                                  className="w-12 px-1.5 py-0.5 rounded bg-black/60 border border-amber-300/60 text-[11px] font-bold text-amber-300"
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateServicePrice(
                                      srv.id,
                                      tempPriceValue
                                    )
                                  }
                                  className="px-1.5 py-0.5 rounded bg-emerald-400 text-zinc-950 text-[10px] font-bold"
                                >
                                  ✓
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPriceId(srv.id);
                                  setTempPriceValue(String(srv.priceUSD));
                                }}
                                className="text-[11px] font-extrabold text-amber-300"
                              >
                                ${srv.priceUSD} ✎
                              </button>
                            )}
                          </div>

                          {/* Recuadro de imagen abajo para seleccionar en galería */}
                          <div className="p-2 space-y-1.5">
                            <div
                              onClick={() => {
                                setBooking((prev) => ({
                                  ...prev,
                                  serviceId: srv.id,
                                }));
                                setBookingStep(2);
                                setNavTab("citas");
                              }}
                              className="aspect-[3/4] w-full rounded-xl overflow-hidden border border-white/15 bg-black/35 cursor-pointer flex items-center justify-center"
                            >
                              {srv.img ? (
                                <img
                                  src={srv.img}
                                  alt={srv.name}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <span className="text-[10px] text-zinc-400 px-1 text-center">
                                  Sin foto
                                </span>
                              )}
                            </div>

                            <label className="block w-full text-center py-1 rounded-xl text-[10px] font-bold bg-white/12 hover:bg-white/22 border border-white/20 cursor-pointer text-zinc-100">
                              📷 Galería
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
                      );
                    })}
                  </div>

                  {/* Desplazamiento horizontal para servicios adicionales (+1, +2, mascarillas, promociones) */}
                  {state.services.length > 4 && (
                    <div className="pt-2 border-t border-white/15 space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-zinc-300">
                        <span className="font-semibold text-amber-300">
                          Más servicios y promociones (desliza →)
                        </span>
                        <span>+{state.services.length - 4} extra</span>
                      </div>
                      <div className="flex gap-2.5 overflow-x-auto pb-2">
                        {state.services.slice(4).map((srv) => (
                          <div
                            key={srv.id}
                            className="w-44 shrink-0 rounded-2xl border border-white/25 bg-white/[0.07] backdrop-blur-2xl overflow-hidden flex flex-col justify-between"
                          >
                            <div className="p-2.5 border-b border-white/15">
                              <p className="text-xs font-bold text-white line-clamp-2">
                                {srv.name}
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPriceId(srv.id);
                                  setTempPriceValue(String(srv.priceUSD));
                                }}
                                className="text-[11px] font-extrabold text-amber-300 mt-0.5"
                              >
                                ${srv.priceUSD} • Bs. {toBs(srv.priceUSD)} ✎
                              </button>
                            </div>
                            <div className="p-2 space-y-1.5">
                              <div
                                onClick={() => {
                                  setBooking((prev) => ({
                                    ...prev,
                                    serviceId: srv.id,
                                  }));
                                  setBookingStep(2);
                                  setNavTab("citas");
                                }}
                                className="aspect-[4/3] w-full rounded-xl overflow-hidden border border-white/15 bg-black/35 cursor-pointer flex items-center justify-center"
                              >
                                {srv.img ? (
                                  <img
                                    src={srv.img}
                                    alt={srv.name}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <span className="text-[10px] text-zinc-400">
                                    Añadir foto
                                  </span>
                                )}
                              </div>
                              <label className="block w-full text-center py-1 rounded-xl text-[10px] font-bold bg-white/12 hover:bg-white/22 border border-white/20 cursor-pointer">
                                📷 Galería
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
                  )}
                </section>

                {/* DESPLAZAMIENTO HORIZONTAL PARA CORTES Y PUBLICIDADES (MANTIENE ALTURA COMPACTA) */}
                <section className={`${panelCard} p-4 space-y-3`}>
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-[10px] uppercase tracking-[0.2em] text-rose-300 font-semibold">
                        PUBLICIDADES Y CORTES • DESLIZA HORIZONTAL →
                      </span>
                      <h3 className="text-lg font-serif text-white">
                        Estilos y Promociones {isChristmas ? "🎄" : ""}
                      </h3>
                    </div>
                  </div>

                  <div className="flex gap-3 overflow-x-auto pb-2">
                    {featuredCutsList.map((fc) => (
                      <div
                        key={fc.id}
                        className="w-44 shrink-0 rounded-2xl border border-white/25 bg-white/[0.07] backdrop-blur-2xl overflow-hidden flex flex-col justify-between"
                      >
                        <div className="p-2.5 border-b border-white/15">
                          {editingFeaturedId === fc.id ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={tempFeaturedName}
                                onChange={(e) =>
                                  setTempFeaturedName(e.target.value)
                                }
                                className="w-full px-1.5 py-0.5 rounded bg-black/60 border border-amber-300/60 text-[11px] text-white"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateFeaturedCutName(
                                    fc.id,
                                    tempFeaturedName
                                  )
                                }
                                className="px-1.5 py-0.5 rounded bg-emerald-400 text-zinc-950 text-[10px] font-bold"
                              >
                                ✓
                              </button>
                            </div>
                          ) : (
                            <p
                              onClick={() => {
                                setEditingFeaturedId(fc.id);
                                setTempFeaturedName(fc.name);
                              }}
                              className="text-xs font-bold text-white truncate cursor-pointer"
                            >
                              {fc.name}
                            </p>
                          )}
                        </div>
                        <div
                          onClick={() => {
                            setBooking((prev) => ({
                              ...prev,
                              serviceId: fc.serviceId || prev.serviceId,
                              selectedModelCut: fc.name,
                            }));
                            setBookingStep(1);
                            setNavTab("citas");
                          }}
                          className="aspect-[3/4] w-full bg-black/35 cursor-pointer overflow-hidden"
                        >
                          {fc.img && (
                            <img
                              src={fc.img}
                              alt={fc.name}
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                        <div className="p-2 border-t border-white/15">
                          <label className="block w-full text-center py-1 rounded-xl text-[10px] font-bold bg-white/12 hover:bg-white/22 border border-white/20 cursor-pointer text-amber-200">
                            + Foto galería 📷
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
                      </div>
                    ))}

                    {activeDailyCuts.map((cut) => (
                      <div
                        key={cut.id}
                        onClick={() => {
                          setBooking((prev) => ({
                            ...prev,
                            serviceId: cut.serviceId || prev.serviceId,
                            selectedModelCut: cut.modelStyle,
                          }));
                          setBookingStep(1);
                          setNavTab("citas");
                        }}
                        className="w-48 shrink-0 rounded-2xl border border-amber-300/40 bg-white/[0.08] backdrop-blur-2xl overflow-hidden cursor-pointer flex flex-col justify-between"
                      >
                        <div className="p-2.5 border-b border-white/15">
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
                      </div>
                    ))}
                  </div>
                </section>

                {/* RESEÑAS EN DESPLAZAMIENTO HORIZONTAL + FORMULARIO COMPACTO */}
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
                          { id: "r_" + Date.now(), ...newReview },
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
                    className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs"
                  >
                    <input
                      type="text"
                      placeholder="Tu nombre y apellido"
                      value={newReview.author}
                      onChange={(e) =>
                        setNewReview({ ...newReview, author: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                    />
                    <input
                      type="text"
                      placeholder="Comentario..."
                      value={newReview.comment}
                      onChange={(e) =>
                        setNewReview({ ...newReview, comment: e.target.value })
                      }
                      className="sm:col-span-2 px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                    />
                    <label className="sm:col-span-2 px-3 py-2 rounded-xl bg-white/[0.06] border border-white/20 cursor-pointer flex items-center justify-between text-zinc-200">
                      <span className="truncate">
                        {newReview.img
                          ? "Foto adjunta ✓"
                          : "Foto desde galería (opcional)"}
                      </span>
                      <span className={`${palette.accentText} font-bold`}>
                        📷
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
                            800,
                            0.75
                          );
                          setNewReview((prev) => ({ ...prev, img: dataUrl }));
                        }}
                      />
                    </label>
                    <button
                      type="submit"
                      className={`py-2 px-4 rounded-xl font-bold ${palette.primaryBtn}`}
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
                      {bookingStep === 3 && "Autopago y WhatsApp"}
                    </h2>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full border font-semibold ${palette.badgeSoft}`}
                  >
                    {bookingStep === 1 && "Servicio y Fecha"}
                    {bookingStep === 2 && "Bloques 30m"}
                    {bookingStep === 3 && "Confirmación"}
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
                            <span className={`font-bold ${palette.accentText} ml-3`}>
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
                            className="px-3 py-1 rounded-full bg-white/10 border border-white/15"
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
                            className="px-3 py-1 rounded-full bg-white/10 border border-white/15"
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
                      className={`w-full py-3.5 rounded-full font-bold shadow-lg ${palette.primaryBtn}`}
                    >
                      Siguiente: elegir horario →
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
                              className={`py-2.5 rounded-2xl font-semibold border ${
                                busy
                                  ? "bg-white/5 text-zinc-600 border-white/5 line-through"
                                  : chosen
                                  ? "bg-white text-zinc-950 border-white shadow-md"
                                  : "bg-white/[0.07] border-white/15 hover:bg-white/15"
                              }`}
                            >
                              {slot}
                            </button>
                          );
                        })}
                      </div>
                    </section>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setBookingStep(1)}
                        className="px-4 py-3 rounded-full font-semibold bg-white/10 border border-white/15"
                      >
                        ← Atrás
                      </button>
                      <button
                        type="button"
                        onClick={() => setBookingStep(3)}
                        className={`flex-1 py-3 rounded-full font-bold ${palette.primaryBtn}`}
                      >
                        Continuar al Autopago ({booking.time}) →
                      </button>
                    </div>
                  </>
                )}

                {bookingStep === 3 && (
                  <form
                    onSubmit={handleConfirmBookingWithAutopay}
                    className="space-y-3"
                  >
                    <section className={`${panelCard} p-4 space-y-1`}>
                      <p className="font-bold text-white">
                        Total a pagar: ${selectedServiceObj?.priceUSD} (Bs.{" "}
                        {toBs(selectedServiceObj?.priceUSD)})
                      </p>
                      <p className="text-zinc-200">
                        {state.storeBank.bankName} •{" "}
                        <b>{state.storeBank.accountOrPhone}</b> •{" "}
                        {state.storeBank.idNumber}
                      </p>
                      <p className="text-zinc-300">
                        Métodos: {state.storeBank.paymentMethods}
                      </p>
                    </section>

                    <section className={`${panelCard} p-4 space-y-2.5`}>
                      <select
                        value={booking.paymentChannel}
                        onChange={(e) =>
                          setBooking({
                            ...booking,
                            paymentChannel: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                      >
                        <option value="Pago Móvil / Autopago">
                          Pago Móvil / Autopago
                        </option>
                        <option value="Cashea">Cashea</option>
                        <option value="Krece">Krece</option>
                        <option value="Transferencia">Transferencia</option>
                      </select>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                          className="px-3 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                        />
                        <input
                          type="text"
                          placeholder="Cédula del pagador"
                          value={booking.cedula}
                          onChange={(e) =>
                            setBooking({ ...booking, cedula: e.target.value })
                          }
                          className="px-3 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                        />
                      </div>

                      <label className="w-full p-3 rounded-2xl bg-black/40 border border-white/15 cursor-pointer flex items-center justify-between text-zinc-200">
                        <span>
                          {booking.receiptName
                            ? `Captura lista: ${booking.receiptName}`
                            : "Adjuntar captura de pantalla del pago"}
                        </span>
                        <span className={`${palette.accentText} font-semibold`}>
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
                              900,
                              0.72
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
                        className="w-full px-3 py-2 rounded-2xl bg-black/40 border border-white/15"
                      />
                    </section>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setBookingStep(2)}
                        className="px-4 py-3 rounded-full font-semibold bg-white/10 border border-white/15"
                      >
                        ← Atrás
                      </button>
                      <button
                        type="submit"
                        className={`flex-1 py-3 rounded-full font-bold ${palette.primaryBtn}`}
                      >
                        Registrar Autopago y Preparar WhatsApp
                      </button>
                    </div>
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
                        className="inline-block px-4 py-2 rounded-full font-bold bg-emerald-400 text-zinc-950"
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

                {/* Desplazamiento horizontal en productos */}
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
                          <p className={`text-xs font-bold ${palette.accentText}`}>
                            ${p.priceUSD} • Bs. {toBs(p.priceUSD)}
                          </p>
                        </div>
                      </div>
                      <div className="p-3 pt-0 space-y-1.5">
                        <button
                          onClick={() => addToCart(p.id)}
                          className="w-full py-2 rounded-full text-xs font-bold bg-white/15 hover:bg-white/25 border border-white/20"
                        >
                          Agregar ({cart[p.id] || 0})
                        </button>
                        <label className="block w-full text-center py-1.5 rounded-full text-[11px] font-semibold bg-black/35 border border-white/15 cursor-pointer text-zinc-300">
                          Cambiar foto 📷
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const dataUrl = await readImageFileAsDataUrl(
                                file,
                                800,
                                0.78
                              );
                              setState((prev) => ({
                                ...prev,
                                products: prev.products.map((item) =>
                                  item.id === p.id
                                    ? { ...item, img: dataUrl }
                                    : item
                                ),
                              }));
                            }}
                          />
                        </label>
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
                      className={`px-4 py-2 rounded-full font-bold ${palette.primaryBtn}`}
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
                    <div className={`${subCard} p-4`}>
                      <p className="font-bold text-sm">{activeSession.name}</p>
                      <p className="text-zinc-300">
                        Celular: {activeSession.phone}
                        {activeSession.email ? ` • ${activeSession.email}` : ""}
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setAuthForm({
                          name: activeSession.name,
                          phone: activeSession.phone,
                          email: activeSession.email,
                        });
                        setState((prev) => ({ ...prev, clientSession: null }));
                      }}
                      className="px-4 py-2 rounded-full font-semibold bg-white/15 border border-white/20"
                    >
                      Cerrar sesión
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={handleVerifyLoginAndAdvance}
                    className="space-y-3 text-xs"
                  >
                    <input
                      type="text"
                      placeholder="Nombre y apellido"
                      value={authForm.name}
                      onChange={(e) =>
                        setAuthForm({ ...authForm, name: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                    />
                    <input
                      type="tel"
                      placeholder="Número de celular (ej. 04120000000)"
                      value={authForm.phone}
                      onChange={(e) =>
                        setAuthForm({ ...authForm, phone: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                    />
                    <input
                      type="email"
                      placeholder="Correo (opcional)"
                      value={authForm.email}
                      onChange={(e) =>
                        setAuthForm({ ...authForm, email: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleSendCode}
                        className="px-4 py-2.5 rounded-full font-semibold bg-white/12 border border-white/20"
                      >
                        Generar código
                      </button>
                      <input
                        type="text"
                        placeholder="Código 6 dígitos (opcional)"
                        value={codeInput}
                        onChange={(e) => setCodeInput(e.target.value)}
                        className="flex-1 min-w-[140px] px-3.5 py-2.5 rounded-2xl bg-black/40 border border-white/15"
                      />
                      <button
                        type="submit"
                        className={`px-4 py-2.5 rounded-full font-bold ${palette.primaryBtn}`}
                      >
                        Registrar y Entrar
                      </button>
                    </div>
                    {authNotice && (
                      <p className="text-amber-200">{authNotice}</p>
                    )}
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
                onClick={() => setNavTab("entrada")}
                className={`-mt-5 py-2.5 px-3.5 rounded-full flex flex-col items-center justify-center font-extrabold shadow-xl transition ${
                  navTab === "entrada"
                    ? `${palette.primaryBtn} scale-105`
                    : "bg-white/95 text-zinc-950 hover:scale-105"
                }`}
              >
                <span className="text-base leading-none">
                  {isChristmas ? "🎄" : "⚡"}
                </span>
                <span className="text-[10px] mt-0.5">Paso 1</span>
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
