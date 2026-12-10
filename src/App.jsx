import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";

const STORAGE_KEY = "barber_studio_rodriguez_v11";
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
    name: "Corte Clásico / Fade",
    priceUSD: 8,
    durationMin: 30,
    desc: "Degradado limpio, tijera o máquina y acabado profesional.",
  },
  {
    id: "s2",
    name: "Corte + Barba Premium",
    priceUSD: 12,
    durationMin: 60,
    desc: "Corte completo, perfilado a navaja, toalla caliente e hidratación.",
  },
  {
    id: "s3",
    name: "Arreglo de Barba",
    priceUSD: 5,
    durationMin: 30,
    desc: "Diseño de barba, contornos definidos y aceite acondicionador.",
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
    label: "Carbón & Plata",
    bgBase: "#07080B",
    cardBg: "#13151B",
    subCardBg: "#171A21",
    borderClass: "border-white/[0.09]",
    accentText: "text-zinc-100",
    mutedAccentText: "text-zinc-400",
    primaryBtn: "bg-white text-zinc-950",
    activePill: "bg-[#22252E] text-white border border-white/15",
    badgeSoft: "bg-white/10 text-zinc-200 border-white/15",
    glowClass: "",
  },
  oro_barberia: {
    id: "oro_barberia",
    label: "Carbón & Oro Barbería",
    bgBase: "#08080A",
    cardBg: "#141317",
    subCardBg: "#1B181E",
    borderClass: "border-amber-300/20",
    accentText: "text-amber-300",
    mutedAccentText: "text-amber-200/80",
    primaryBtn: "bg-amber-300 text-zinc-950",
    activePill: "bg-amber-300/20 text-amber-200 border border-amber-300/40",
    badgeSoft: "bg-amber-300/15 text-amber-300 border-amber-300/30",
    glowClass: "shadow-amber-950/20",
  },
  navidad: {
    id: "navidad",
    label: "Navidad (Rojo, Verde & Dorado)",
    bgBase: "#090D0B",
    cardBg: "#151114",
    subCardBg: "#131D18",
    borderClass: "border-emerald-400/25",
    accentText: "text-amber-300",
    mutedAccentText: "text-rose-300",
    primaryBtn:
      "bg-gradient-to-r from-rose-500 via-amber-300 to-emerald-400 text-zinc-950",
    activePill: "bg-rose-500/25 text-amber-200 border border-amber-300/40",
    badgeSoft: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
    glowClass: "shadow-emerald-950/30",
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
        className="w-full max-w-sm rounded-3xl border border-amber-300/50 bg-gradient-to-b from-[#1E1116] via-[#121C17] to-[#0B0E11] p-6 text-center shadow-2xl space-y-4"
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
  const [navTab, setNavTab] = useState("resumen");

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

  const [newReview, setNewReview] = useState({ author: "", rating: 5, comment: "" });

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

  const handleVerifyLogin = (e) => {
    e.preventDefault();
    const cleanName = authForm.name.trim();
    const cleanPhone = authForm.phone.trim();
    const phoneDigits = normalizePhoneDigits(cleanPhone);

    if (!cleanName || phoneDigits.length < 7) {
      setAuthNotice(
        "Completa tu nombre y apellido y tu número de celular para registrarte."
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
    setNavTab("resumen");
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

  const panelCard = `rounded-3xl border ${palette.borderClass} bg-[#13151B]/90 backdrop-blur-xl shadow-xl ${palette.glowClass}`;
  const subCard = `rounded-2xl border ${palette.borderClass} bg-[#171A21]/90 backdrop-blur-md`;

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
        className={`${sizeClass} rounded-full border ${palette.borderClass} bg-[#151820] overflow-hidden flex items-center justify-center font-serif ${textClass} text-zinc-100`}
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

  return (
    <div
      className="relative min-h-screen pb-32 text-zinc-100 bg-cover bg-center overflow-x-clip"
      style={{
        backgroundColor: palette.bgBase,
        backgroundImage: `linear-gradient(to bottom, ${
          isChristmas ? "rgba(10,22,16,0.82)" : "rgba(7,8,11,0.88)"
        }, rgba(7,8,11,0.97)), url(${state.bgImage})`,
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

      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#090A0E]/92 backdrop-blur-xl">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            {renderBrandCircle("h-9 w-9", "text-base", true)}
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold tracking-[0.14em] text-zinc-100 truncate">
                {displayTopName} {isChristmas ? "🎄" : ""}
              </p>
              <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-400 truncate">
                BARBER STUDIO RODRIGUEZ • BCV Bs.{" "}
                {Number(state.bcvRate).toFixed(2)} • {cloudStatus}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setMode("cliente")}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition ${
                mode === "cliente"
                  ? palette.activePill
                  : "bg-[#111318] text-zinc-400 border-white/[0.07] hover:text-zinc-200"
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
                className="px-3 py-1.5 rounded-xl text-[11px] font-semibold tracking-wider uppercase bg-[#12141A] text-zinc-300 border border-white/10 hover:bg-[#1C2029]"
              >
                → SALIR
              </button>
            ) : (
              <button
                onClick={() => setMode("admin")}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition ${
                  mode === "admin"
                    ? palette.activePill
                    : "bg-[#111318] text-zinc-400 border-white/[0.07] hover:text-zinc-200"
                }`}
              >
                Admin
              </button>
            )}
          </div>
        </div>

        {mode === "admin" && adminUnlocked && (
          <div className="border-t border-white/[0.06] bg-[#0A0B0F]">
            <div className="max-w-3xl mx-auto px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
              {adminSections.map(([key, label]) => {
                const active = adminTab === key;
                return (
                  <button
                    key={key}
                    onClick={() => setAdminTab(key)}
                    className={`px-3.5 py-1.5 rounded-xl text-[11px] font-semibold tracking-wider shrink-0 transition ${
                      active
                        ? palette.activePill
                        : "text-zinc-400 hover:text-zinc-200"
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
              <span className="text-[10px] uppercase tracking-[0.25em] text-zinc-400 font-semibold">
                ACCESO RESTRINGIDO
              </span>
              <h2 className="text-2xl font-serif font-normal text-white">
                Panel del barbero
              </h2>
              <p className="text-xs text-zinc-400">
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
                        : "border-white/30 bg-transparent"
                    }`}
                  />
                ))}
              </div>

              {pinError && <p className="text-xs text-rose-400">{pinError}</p>}

              <div className="grid grid-cols-3 gap-2 text-sm font-semibold">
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
                    className="py-3 rounded-2xl bg-[#181B22] hover:bg-[#222630] border border-white/[0.08]"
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
                  className="py-3 rounded-2xl text-[11px] uppercase tracking-wider text-zinc-400 bg-[#14161C] border border-white/[0.07]"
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
                  className="py-3 rounded-2xl bg-[#181B22] hover:bg-[#222630] border border-white/[0.08]"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPinInput((p) => p.slice(0, -1));
                    setPinError("");
                  }}
                  className="py-3 rounded-2xl text-xs bg-[#14161C] border border-white/[0.07]"
                >
                  ⌫
                </button>
              </div>

              <p className="text-[11px] text-zinc-500">
                PIN inicial {DEFAULT_PIN} • cámbialo en Configuración
              </p>
            </section>
          ) : (
            <div className="space-y-4">
              {isConfirmBlocked && (
                <div
                  className={`${subCard} p-3.5 border-rose-400/35 text-xs flex flex-wrap items-center justify-between gap-2`}
                >
                  <span>
                    <b>Bloqueo activo:</b> No se ha liquidado la comisión del{" "}
                    {commRate}% (${commissionDueUSD.toFixed(2)}) del día{" "}
                    {todayKey}. Confirmar citas está bloqueado hasta liberarla.
                  </span>
                  <button
                    onClick={() => setAdminTab("comisiones")}
                    className={`px-3 py-1.5 rounded-xl font-bold ${palette.primaryBtn}`}
                  >
                    Ir a Comisiones
                  </button>
                </div>
              )}

              {adminTab === "resumen" && (
                <div className="space-y-4 text-xs">
                  <div className={`${panelCard} p-5 flex flex-wrap items-center justify-between gap-3`}>
                    <div>
                      <span className="text-[10px] uppercase tracking-[0.22em] text-zinc-400 font-semibold">
                        CENTRO DE CONTROL • {cloudStatus.toUpperCase()}
                      </span>
                      <h2 className="text-2xl font-serif text-white">
                        Resumen de la barbería
                      </h2>
                      <p className="text-zinc-400">
                        Fecha activa: {selectedDateStr} • Tasa BCV: Bs.{" "}
                        {Number(state.bcvRate).toFixed(2)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={pullCloudData}
                      className={`px-3.5 py-2 rounded-xl font-bold ${palette.primaryBtn}`}
                    >
                      Actualizar Nube
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className={`${panelCard} p-4`}>
                      <p className="text-zinc-400">Generado</p>
                      <p className="text-base font-bold text-white mt-1">
                        ${completedUSD.toFixed(2)}
                      </p>
                      <p className="text-zinc-400">Bs. {toBs(completedUSD)}</p>
                    </div>
                    <div className={`${panelCard} p-4`}>
                      <p className="text-zinc-400">Fiados Pendientes</p>
                      <p className={`text-base font-bold ${palette.accentText} mt-1`}>
                        ${pendingFiadosUSD.toFixed(2)}
                      </p>
                      <p className="text-zinc-400">
                        Bs. {toBs(pendingFiadosUSD)}
                      </p>
                    </div>
                    <div className={`${panelCard} p-4`}>
                      <p className="text-zinc-400">Clientes (A–Z)</p>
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
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                        <p className="text-zinc-400">Corte del día y stock</p>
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
                        <span className="text-[10px] uppercase tracking-[0.22em] text-zinc-400 font-semibold">
                          SOLO ADMINISTRADOR • ORDEN A–Z • {cloudStatus.toUpperCase()}
                        </span>
                        <h2 className="text-2xl font-serif text-white">
                          Base de datos de clientes
                        </h2>
                      </div>
                      <div className="text-right">
                        <span
                          className={`inline-block px-3 py-1 rounded-xl border font-bold ${palette.badgeSoft}`}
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
                      className="w-full px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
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
                        className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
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
                        className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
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
                        className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                      />
                      <button
                        type="submit"
                        className={`sm:col-span-3 py-2 rounded-xl font-bold ${palette.primaryBtn}`}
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
                                ? "bg-[#1F232E] border-amber-300/70"
                                : `${subCard} hover:border-white/20`
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className={`h-7 min-w-[28px] px-2 rounded-xl flex items-center justify-center font-extrabold text-xs border ${palette.badgeSoft}`}
                              >
                                #{idx + 1}
                              </span>
                              <div className="min-w-0">
                                <p className="font-bold text-sm text-white truncate">
                                  {client.name}
                                </p>
                                <p className="text-zinc-400 truncate">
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
                          <p className="text-zinc-400">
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

                      <div className="border-t border-white/10 pt-2.5 space-y-1.5">
                        <p className="font-semibold text-zinc-300">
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
                              className="p-2.5 rounded-xl bg-[#0D0F14] flex items-center justify-between"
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
                                className={`text-[11px] px-2 py-0.5 rounded-full bg-white/10 ${palette.accentText}`}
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
                    <span className="text-[10px] uppercase tracking-[0.22em] text-zinc-400 font-semibold">
                      UN SOLO BARBERO
                    </span>
                    <h2 className="text-2xl font-serif text-white">
                      Agenda diaria
                    </h2>
                    <p className="text-zinc-400">{selectedDateStr}</p>
                  </div>

                  <div className={`${subCard} p-4 flex items-center justify-between`}>
                    <span className="text-zinc-300">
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
                              <p className="text-zinc-400">
                                {a.date} • {a.time} •{" "}
                                <span className={`font-semibold ${palette.accentText}`}>
                                  {a.status}
                                </span>
                              </p>
                              {a.reference && (
                                <p className="text-zinc-300 mt-0.5">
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

                            <div className="flex gap-1.5">
                              <button
                                disabled={isConfirmBlocked}
                                onClick={() =>
                                  updateAppointmentStatus(a.id, "completada")
                                }
                                className={`px-2.5 py-1 rounded-xl border ${
                                  isConfirmBlocked
                                    ? "bg-white/5 text-zinc-500 border-white/10 cursor-not-allowed"
                                    : "bg-emerald-500/20 text-emerald-300 border-emerald-400/30"
                                }`}
                              >
                                Confirmar cita
                              </button>
                              <button
                                onClick={() =>
                                  updateAppointmentStatus(a.id, "fiado")
                                }
                                className="px-2.5 py-1 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-400/30"
                              >
                                Fiado
                              </button>
                              <button
                                onClick={() =>
                                  updateAppointmentStatus(a.id, "cancelada")
                                }
                                className="px-2.5 py-1 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-400/30"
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
                        <label className="text-zinc-400 block mb-1">Apertura</label>
                        <input
                          type="time"
                          value={schedForm.openHour}
                          onChange={(e) =>
                            setSchedForm({ ...schedForm, openHour: e.target.value })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                        />
                      </div>
                      <div>
                        <label className="text-zinc-400 block mb-1">Cierre</label>
                        <input
                          type="time"
                          value={schedForm.closeHour}
                          onChange={(e) =>
                            setSchedForm({ ...schedForm, closeHour: e.target.value })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                        />
                      </div>
                      <div>
                        <label className="text-zinc-400 block mb-1">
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
                          className="w-full px-2.5 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                        />
                      </div>
                      <div>
                        <label className="text-zinc-400 block mb-1">
                          Almuerzo hasta
                        </label>
                        <input
                          type="time"
                          value={schedForm.lunchEnd}
                          onChange={(e) =>
                            setSchedForm({ ...schedForm, lunchEnd: e.target.value })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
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
                      className={`px-4 py-2 rounded-xl font-bold ${palette.primaryBtn}`}
                    >
                      Guardar Horario Base
                    </button>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <input
                        type="date"
                        value={specialDate}
                        onChange={(e) => setSpecialDate(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                      />
                      <input
                        type="time"
                        value={specialEndTime}
                        onChange={(e) => setSpecialEndTime(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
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
                        className="px-3.5 py-2 rounded-xl font-semibold bg-white text-zinc-950"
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
                        <label className="text-zinc-400 block mb-1">
                          Tasa BCV (Bs. por USD)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={bcvInput}
                          onChange={(e) => setBcvInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={syncBcvManual}
                        className={`px-4 py-2 rounded-xl font-bold ${palette.primaryBtn}`}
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
                      <p className="text-zinc-400">Generado</p>
                      <p className="text-base font-bold">
                        ${completedUSD.toFixed(2)}
                      </p>
                      <p className="text-zinc-400">Bs. {toBs(completedUSD)}</p>
                    </div>
                    <div className={`${panelCard} p-4`}>
                      <p className="text-zinc-400">Fiados Pendientes</p>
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
                      className={`px-3.5 py-1.5 rounded-xl font-semibold ${
                        fiadosView === "pendientes"
                          ? palette.activePill
                          : "bg-[#13151B] text-zinc-400 border border-white/[0.07]"
                      }`}
                    >
                      Clientes ({fiadoClientsSummary.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFiadosView("pagados")}
                      className={`px-3.5 py-1.5 rounded-xl font-semibold ${
                        fiadosView === "pagados"
                          ? "bg-emerald-400 text-zinc-950"
                          : "bg-[#13151B] text-zinc-400 border border-white/[0.07]"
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
                          className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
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
                          className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                        />
                        <input
                          type="text"
                          placeholder="Detalle / corte"
                          value={fiadoForm.note}
                          onChange={(e) =>
                            setFiadoForm({ ...fiadoForm, note: e.target.value })
                          }
                          className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                        />
                        <button
                          type="submit"
                          className={`sm:col-span-3 py-2 rounded-xl font-bold ${palette.primaryBtn}`}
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
                                    ? "bg-[#1F232E] border-amber-300/70"
                                    : `${subCard} hover:border-white/20`
                                }`}
                              >
                                <div>
                                  <p className="font-bold text-sm text-white">
                                    {c.clientName}
                                  </p>
                                  <p className="text-zinc-400">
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
                                  className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                                />
                                <input
                                  type="text"
                                  placeholder="Nota del pago / abono"
                                  value={abonoNote}
                                  onChange={(e) => setAbonoNote(e.target.value)}
                                  className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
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
                                  className={`px-4 py-2 rounded-xl font-bold ${palette.primaryBtn}`}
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
                                  className="px-4 py-2 rounded-xl font-bold bg-emerald-400 text-zinc-950"
                                >
                                  Pagar Completo
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="border-t border-white/10 pt-2.5 space-y-1.5">
                            <p className="font-semibold text-zinc-300">
                              Historial de pagos y estados
                            </p>
                            {activeFiadoProfile.records.flatMap((rec) =>
                              (rec.movements || []).map((mv) => (
                                <div
                                  key={mv.id}
                                  className="p-2.5 rounded-xl bg-[#0D0F14] flex items-center justify-between"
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
                                    className={`text-[11px] px-2 py-0.5 rounded-full bg-white/10 ${palette.accentText}`}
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
                            className={`${panelCard} p-4 border-emerald-400/25 flex items-center justify-between`}
                          >
                            <div>
                              <p className="font-bold text-white">
                                {f.clientName} — $
                                {Number(f.totalUSD ?? f.amountUSD).toFixed(2)}
                              </p>
                              <p className="text-zinc-400">
                                {f.note} • Pagado: {f.paidAt || "Completado"}
                              </p>
                            </div>
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-400 text-zinc-950">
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
                        className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                      />
                      <input
                        type="text"
                        placeholder="Mensaje (ej. ¡HASTA EL MOMENTO! 🎄✨)"
                        value={cutForm.badge}
                        onChange={(e) =>
                          setCutForm({ ...cutForm, badge: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                      />
                      <input
                        type="text"
                        placeholder="Modelo para que elija el cliente"
                        value={cutForm.modelStyle}
                        onChange={(e) =>
                          setCutForm({ ...cutForm, modelStyle: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                      />
                      <label className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10 cursor-pointer flex items-center justify-between text-zinc-300">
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
                        className={`px-4 py-2 rounded-xl font-bold ${palette.primaryBtn}`}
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
                        className="px-3.5 py-2 rounded-xl bg-white/10"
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
                        className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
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
                        className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                      />
                      <input
                        type="number"
                        placeholder="Stock disponible"
                        value={newProduct.stock}
                        onChange={(e) =>
                          setNewProduct({ ...newProduct, stock: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                      />
                      <label className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10 cursor-pointer flex items-center justify-between text-zinc-300">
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
                      className="w-full px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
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
                      className="px-4 py-2 rounded-xl font-bold bg-white text-zinc-950"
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
                  <p className="text-zinc-400">
                    Carga un `.json` de respaldo o un `.csv` con columnas
                    `nombre,precioUSD,stock,descripcion`.
                  </p>
                  <input
                    type="file"
                    accept=".json,.csv,application/json,text/csv"
                    onChange={handleImportFile}
                    className={`block w-full text-xs text-zinc-300 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold ${palette.primaryBtn}`}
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
                  <p className="text-zinc-300">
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
                      className="px-4 py-2 rounded-xl font-bold bg-emerald-400 text-zinc-950"
                    >
                      Liberar / Liquidar Comisión del Día
                    </button>
                    <span
                      className={`px-3 py-1.5 rounded-xl font-semibold ${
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
                      Paleta de Colores y Estilo (Se guarda automáticamente)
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
                                : "bg-[#0D0F14] border-white/10 text-zinc-300 hover:border-white/25"
                            }`}
                          >
                            {pal.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-zinc-300">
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
                        className={`px-3 py-1.5 rounded-xl font-bold ${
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

                    <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#0D0F14] border border-white/10">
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
                          className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${palette.primaryBtn}`}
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
                            className="px-2.5 py-1.5 rounded-xl bg-white/10 text-zinc-300"
                          >
                            Quitar
                          </button>
                        )}
                      </div>
                    </div>

                    <label className="w-full p-3 rounded-2xl bg-[#0D0F14] border border-white/10 cursor-pointer flex items-center justify-between text-zinc-200">
                      <span>Seleccionar foto de fondo en tu galería</span>
                      <span
                        className={`px-3 py-1 rounded-xl font-bold ${palette.primaryBtn}`}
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
                        className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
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
                        className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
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
                        className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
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
                        className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                      />
                    </div>

                    <p className="font-bold text-sm pt-2">
                      WhatsApp del Barbero, PIN y Comisión (%)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="text-zinc-400 block mb-1">
                          WhatsApp barbero (ej. 58412...)
                        </label>
                        <input
                          type="text"
                          value={whatsappInput}
                          onChange={(e) => setWhatsappInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                        />
                      </div>
                      <div>
                        <label className="text-zinc-400 block mb-1">
                          % Comisión diaria
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={ratePercentInput}
                          onChange={(e) => setRatePercentInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                        />
                      </div>
                      <div>
                        <label className="text-zinc-400 block mb-1">
                          Nuevo PIN (4 dígitos)
                        </label>
                        <input
                          type="password"
                          maxLength={4}
                          placeholder="••••"
                          value={newPinInput}
                          onChange={(e) => setNewPinInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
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
                      className={`px-4 py-2 rounded-xl font-bold ${palette.primaryBtn}`}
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
                      className="px-3 py-1.5 rounded-xl bg-[#0D0F14] border border-white/10"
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
            {navTab === "resumen" && (
              <>
                <section className={`${panelCard} p-5 space-y-3`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-[0.22em] text-zinc-400 font-semibold">
                      {isChristmas
                        ? "FELIZ NAVIDAD • BIENVENIDOS(AS)"
                        : "BIENVENIDOS(AS)"}
                    </span>
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#1C1F28] text-zinc-300 border border-white/10">
                      {activeSession
                        ? `${activeSession.name} · ${sessionClock}`
                        : "Sin sesión"}
                    </span>
                  </div>
                  <div className="relative inline-flex items-center gap-2 pt-1">
                    {isChristmas && (
                      <SantaHat className="w-6 h-4 -top-2.5 -left-1 -rotate-12 pointer-events-none absolute" />
                    )}
                    <h2 className="text-2xl font-serif font-normal text-white">
                      Barber Studio Rodriguez {isChristmas ? "🎄" : ""}
                    </h2>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 pt-1 text-center">
                    <button
                      onClick={() => setNavTab("servicios")}
                      className={`${subCard} p-3 hover:border-white/20`}
                    >
                      <p className="text-xs font-bold">Cortes</p>
                      <p className="text-[11px] text-zinc-400">
                        Desde ${state.services[0].priceUSD}
                      </p>
                    </button>
                    <button
                      onClick={() => {
                        setBookingStep(1);
                        setNavTab("citas");
                      }}
                      className={`${subCard} p-3 hover:border-white/20`}
                    >
                      <p className={`text-xs font-bold ${palette.accentText}`}>
                        Agendar
                      </p>
                      <p className="text-[11px] text-zinc-400">Paso a paso</p>
                    </button>
                    <button
                      onClick={() => setNavTab("productos")}
                      className={`${subCard} p-3 hover:border-white/20`}
                    >
                      <p className="text-xs font-bold">Productos</p>
                      <p className="text-[11px] text-zinc-400">
                        {state.products.length} items
                      </p>
                    </button>
                  </div>
                </section>

                {activeDailyCuts.length > 0 && (
                  <section className={`${panelCard} p-5 space-y-3`}>
                    <div className="flex items-center justify-between">
                      <h3
                        className={`text-xs font-bold uppercase tracking-wider ${palette.accentText}`}
                      >
                        {activeDailyCuts[0].badge ||
                          "¡HASTA EL MOMENTO! 🎄✨"}
                      </h3>
                      <span className="text-[11px] text-zinc-400">
                        Vigente 24h • Toca para elegir modelo
                      </span>
                    </div>
                    <div className="flex gap-3 overflow-x-auto pb-2">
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
                          className={`${subCard} min-w-[215px] cursor-pointer overflow-hidden hover:border-amber-300/60 shrink-0`}
                        >
                          <img
                            src={cut.img}
                            alt={cut.title}
                            className="h-36 w-full object-cover"
                          />
                          <div className="p-3 space-y-1">
                            <span
                              className={`inline-block text-[10px] px-2 py-0.5 rounded-full border font-semibold ${palette.badgeSoft}`}
                            >
                              {cut.badge}
                            </span>
                            <p className="text-xs font-bold text-white">
                              {cut.title}
                            </p>
                            <p className="text-[11px] text-zinc-400">
                              Modelo: {cut.modelStyle}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <section className={`${panelCard} p-5 space-y-3`}>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Reseñas
                  </h3>
                  <div className="space-y-2">
                    {state.reviews.map((r) => (
                      <div key={r.id} className={`${subCard} p-3 text-xs`}>
                        <div className="flex justify-between font-semibold">
                          <span>{r.author}</span>
                          <span className={palette.accentText}>
                            {"★".repeat(r.rating)}
                          </span>
                        </div>
                        <p className="text-zinc-300 mt-1">{r.comment}</p>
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
                      setNewReview({ author: "", rating: 5, comment: "" });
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
                      className="px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                    />
                    <input
                      type="text"
                      placeholder="Comentario..."
                      value={newReview.comment}
                      onChange={(e) =>
                        setNewReview({ ...newReview, comment: e.target.value })
                      }
                      className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                    />
                    <button
                      type="submit"
                      className="sm:col-span-3 py-2 rounded-xl font-semibold bg-[#1E222C] hover:bg-[#282D3A] border border-white/10"
                    >
                      Publicar Reseña
                    </button>
                  </form>
                </section>
              </>
            )}

            {navTab === "servicios" && (
              <div className="space-y-3">
                <div className={`${panelCard} p-4`}>
                  <h2 className="text-xl font-serif text-white">Servicios</h2>
                </div>
                {state.services.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => {
                      setBooking((prev) => ({ ...prev, serviceId: s.id }));
                      setBookingStep(2);
                      setNavTab("citas");
                    }}
                    className={`${panelCard} cursor-pointer p-4 hover:border-amber-300/45 transition`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm">{s.name}</span>
                      <span className={`font-bold ${palette.accentText}`}>
                        ${s.priceUSD} • Bs. {toBs(s.priceUSD)}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1">{s.desc}</p>
                  </div>
                ))}
              </div>
            )}

            {navTab === "citas" && (
              <div className="space-y-4 text-xs">
                <section
                  className={`${panelCard} p-4 flex items-center justify-between`}
                >
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-zinc-400">
                      PASO {bookingStep} DE 3
                    </p>
                    <h2 className="text-xl font-serif text-white">
                      {bookingStep === 1 && "Elige tu corte y día"}
                      {bookingStep === 2 && "Selecciona el horario"}
                      {bookingStep === 3 && "Autopago y WhatsApp"}
                    </h2>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-xl border font-semibold ${palette.badgeSoft}`}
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
                                ? "bg-[#1B1E27] border-amber-300/70"
                                : `${panelCard} hover:border-white/20`
                            }`}
                          >
                            <div>
                              <p className="font-bold text-sm text-white">
                                {s.name}
                              </p>
                              <p className="text-zinc-400 mt-0.5">{s.desc}</p>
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
                        <p className="font-semibold text-zinc-200">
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
                            className="px-2.5 py-1 rounded-lg bg-[#1A1D26] border border-white/10"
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
                            className="px-2.5 py-1 rounded-lg bg-[#1A1D26] border border-white/10"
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
                                : "bg-[#171A21] border border-white/[0.07]"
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
                      className={`w-full py-3.5 rounded-2xl font-bold shadow-lg ${palette.primaryBtn}`}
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
                      <p className="font-semibold text-zinc-300">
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
                              className={`py-2.5 rounded-xl font-semibold border ${
                                busy
                                  ? "bg-white/5 text-zinc-600 border-white/5 line-through"
                                  : chosen
                                  ? "bg-white text-zinc-950 border-white"
                                  : "bg-[#171A21] border-white/10"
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
                        className="px-4 py-3 rounded-2xl font-semibold bg-[#171A21] border border-white/10"
                      >
                        ← Atrás
                      </button>
                      <button
                        type="button"
                        onClick={() => setBookingStep(3)}
                        className={`flex-1 py-3 rounded-2xl font-bold ${palette.primaryBtn}`}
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
                      <p className="text-zinc-300">
                        {state.storeBank.bankName} •{" "}
                        <b>{state.storeBank.accountOrPhone}</b> •{" "}
                        {state.storeBank.idNumber}
                      </p>
                      <p className="text-zinc-400">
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
                        className="w-full px-3 py-2.5 rounded-xl bg-[#0D0F14] border border-white/10"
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
                          className="px-3 py-2.5 rounded-xl bg-[#0D0F14] border border-white/10"
                        />
                        <input
                          type="text"
                          placeholder="Cédula del pagador"
                          value={booking.cedula}
                          onChange={(e) =>
                            setBooking({ ...booking, cedula: e.target.value })
                          }
                          className="px-3 py-2.5 rounded-xl bg-[#0D0F14] border border-white/10"
                        />
                      </div>

                      <label className="w-full p-3 rounded-xl bg-[#0D0F14] border border-white/10 cursor-pointer flex items-center justify-between text-zinc-300">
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
                        className="w-full px-3 py-2 rounded-xl bg-[#0D0F14] border border-white/10"
                      />
                    </section>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setBookingStep(2)}
                        className="px-4 py-3 rounded-2xl font-semibold bg-[#171A21] border border-white/10"
                      >
                        ← Atrás
                      </button>
                      <button
                        type="submit"
                        className={`flex-1 py-3 rounded-2xl font-bold ${palette.primaryBtn}`}
                      >
                        Registrar Autopago y Preparar WhatsApp
                      </button>
                    </div>
                  </form>
                )}

                {bookingMsg && (
                  <div
                    className={`${panelCard} p-4 border-emerald-400/35 space-y-2`}
                  >
                    <p className="text-emerald-200 font-medium">{bookingMsg}</p>
                    {lastWhatsappUrl && (
                      <a
                        href={lastWhatsappUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block px-4 py-2 rounded-xl font-bold bg-emerald-400 text-zinc-950"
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
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {state.products.map((p) => (
                    <div
                      key={p.id}
                      className={`${panelCard} overflow-hidden flex flex-col justify-between`}
                    >
                      <div>
                        <img
                          src={p.img}
                          alt={p.name}
                          className="h-28 w-full object-cover"
                        />
                        <div className="p-3 space-y-1">
                          <p className="text-xs font-bold">{p.name}</p>
                          <p className={`text-xs font-bold ${palette.accentText}`}>
                            ${p.priceUSD} • Bs. {toBs(p.priceUSD)}
                          </p>
                        </div>
                      </div>
                      <div className="p-3 pt-0">
                        <button
                          onClick={() => addToCart(p.id)}
                          className="w-full py-2 rounded-xl text-xs font-bold bg-[#1D202A] border border-white/10"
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
                      className={`px-4 py-2 rounded-xl font-bold ${palette.primaryBtn}`}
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
                    <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300">
                      {sessionClock}
                    </span>
                  )}
                </div>

                {activeSession ? (
                  <div className="space-y-3 text-xs">
                    <div className={`${subCard} p-4`}>
                      <p className="font-bold text-sm">{activeSession.name}</p>
                      <p className="text-zinc-400">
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
                      className="px-4 py-2 rounded-xl font-semibold bg-[#1D202A] border border-white/10"
                    >
                      Cerrar sesión
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleVerifyLogin} className="space-y-3 text-xs">
                    <input
                      type="text"
                      placeholder="Nombre y apellido"
                      value={authForm.name}
                      onChange={(e) =>
                        setAuthForm({ ...authForm, name: e.target.value })
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-[#0D0F14] border border-white/10"
                    />
                    <input
                      type="tel"
                      placeholder="Número de celular (ej. 04120000000)"
                      value={authForm.phone}
                      onChange={(e) =>
                        setAuthForm({ ...authForm, phone: e.target.value })
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-[#0D0F14] border border-white/10"
                    />
                    <input
                      type="email"
                      placeholder="Correo (opcional)"
                      value={authForm.email}
                      onChange={(e) =>
                        setAuthForm({ ...authForm, email: e.target.value })
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-[#0D0F14] border border-white/10"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleSendCode}
                        className="px-3.5 py-2.5 rounded-xl font-semibold bg-[#1D202A] border border-white/10"
                      >
                        Generar código
                      </button>
                      <input
                        type="text"
                        placeholder="Código 6 dígitos (opcional)"
                        value={codeInput}
                        onChange={(e) => setCodeInput(e.target.value)}
                        className="flex-1 min-w-[140px] px-3 py-2.5 rounded-xl bg-[#0D0F14] border border-white/10"
                      />
                      <button
                        type="submit"
                        className={`px-4 py-2.5 rounded-xl font-bold ${palette.primaryBtn}`}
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

      {mode === "cliente" && (
        <nav className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 w-[95%] max-w-xl rounded-3xl border border-white/15 bg-[#0C0E13]/92 backdrop-blur-2xl px-2 py-1.5 shadow-2xl">
          <div className="grid grid-cols-5 items-center text-center">
            <button
              onClick={() => setNavTab("servicios")}
              className={`py-2 rounded-2xl flex flex-col items-center gap-0.5 text-[10px] font-semibold ${
                navTab === "servicios" ? palette.accentText : "text-zinc-400"
              }`}
            >
              <span className="text-sm">✂️</span>
              <span>Cortes</span>
            </button>

            <button
              onClick={() => {
                setBookingStep(1);
                setNavTab("citas");
              }}
              className={`py-2 rounded-2xl flex flex-col items-center gap-0.5 text-[10px] font-semibold ${
                navTab === "citas" ? palette.accentText : "text-zinc-400"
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
                onClick={() => setNavTab("resumen")}
                className={`-mt-5 py-2.5 px-3 rounded-2xl flex flex-col items-center justify-center font-extrabold shadow-xl transition ${
                  navTab === "resumen"
                    ? `${palette.primaryBtn} scale-105`
                    : "bg-white text-zinc-950 hover:scale-105"
                }`}
              >
                <span className="text-base leading-none">
                  {isChristmas ? "🎄" : "⚡"}
                </span>
                <span className="text-[10px] mt-0.5">Resumen</span>
              </button>
            </div>

            <button
              onClick={() => setNavTab("productos")}
              className={`py-2 rounded-2xl flex flex-col items-center gap-0.5 text-[10px] font-semibold ${
                navTab === "productos" ? palette.accentText : "text-zinc-400"
              }`}
            >
              <span className="text-sm">🧴</span>
              <span>Productos</span>
            </button>

            <button
              onClick={() => setNavTab("perfil")}
              className={`py-2 rounded-2xl flex flex-col items-center gap-0.5 text-[10px] font-semibold ${
                navTab === "perfil" ? palette.accentText : "text-zinc-400"
              }`}
            >
              <span className="text-sm">👤</span>
              <span>Perfil</span>
            </button>
          </div>
        </nav>
      )}

      <footer className="relative z-20 max-w-3xl mx-auto px-4 pt-6 pb-4 flex items-center justify-center gap-2.5 text-xs text-zinc-400">
        {renderBrandCircle("h-7 w-7", "text-xs", true)}
        <span>
          Barber Studio Rodriguez {isChristmas ? "• Navidad 🎄 " : ""}•
          Desarrollado por Swuit_Web
        </span>
      </footer>
    </div>
  );
}
