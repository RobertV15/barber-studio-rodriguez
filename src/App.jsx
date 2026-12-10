import React, { useState, useEffect, useMemo } from "react";

const STORAGE_KEY = "barber_studio_rodriguez_v3";
const ADMIN_PIN = "1234";
const SESSION_DURATION_MS = 15 * 60 * 1000; // 15 minutos
const CUT_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas

const INITIAL_SERVICES = [
  {
    id: "s1",
    name: "Corte de Cabello / Fade",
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

const defaultState = {
  bcvRate: 50,
  bgImage: DEFAULT_BG,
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
      author: "Carlos M.",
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

export default function App() {
  const [state, setState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? { ...defaultState, ...JSON.parse(saved) } : defaultState;
    } catch {
      return defaultState;
    }
  });

  const appendLog = (prev, moduleName, actionText) => {
    const entry = {
      id: "log_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      timestamp: new Date().toLocaleString("es-VE"),
      module: moduleName,
      action: actionText,
    };
    return [entry, ...(prev.activityHistory || [])];
  };

  const [now, setNow] = useState(Date.now());
  const [mode, setMode] = useState("cliente"); // 'cliente' | 'admin'
  const [navTab, setNavTab] = useState("resumen");

  // Admin PIN y pestañas superiores solicitadas
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [adminTab, setAdminTab] = useState("resumen");
  // 'resumen' | 'agenda' | 'finanzas' | 'fiados' | 'catalogo' | 'importar' | 'comisiones' | 'configuracion' | 'historial'

  // Acceso / Sesión 15 min
  const [authForm, setAuthForm] = useState({ name: "", phone: "", email: "" });
  const [generatedCode, setGeneratedCode] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [authNotice, setAuthNotice] = useState("");

  // Calendario dinámico por mes/año y día del mes
  const todayObj = new Date(now);
  const [calYear, setCalYear] = useState(todayObj.getFullYear());
  const [calMonth, setCalMonth] = useState(todayObj.getMonth());
  const [selectedDay, setSelectedDay] = useState(todayObj.getDate());

  const daysInSelectedMonth = useMemo(() => {
    return new Date(calYear, calMonth + 1, 0).getDate();
  }, [calYear, calMonth]);

  useEffect(() => {
    if (selectedDay > daysInSelectedMonth) {
      setSelectedDay(daysInSelectedMonth);
    }
  }, [daysInSelectedMonth, selectedDay]);

  const selectedDateStr = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(
    selectedDay
  ).padStart(2, "0")}`;

  const [booking, setBooking] = useState({
    serviceId: INITIAL_SERVICES[0].id,
    selectedModelCut: "",
    time: "09:00",
  });
  const [bookingMsg, setBookingMsg] = useState("");

  // Carrito de productos
  const [cart, setCart] = useState({});
  const [orderMsg, setOrderMsg] = useState("");

  // Reseñas
  const [newReview, setNewReview] = useState({ author: "", rating: 5, comment: "" });

  // Formularios Admin
  const [bcvInput, setBcvInput] = useState(String(state.bcvRate));
  const [schedForm, setSchedForm] = useState(state.scheduleConfig);
  const [specialDate, setSpecialDate] = useState(selectedDateStr);
  const [specialEndTime, setSpecialEndTime] = useState("15:00");
  const [cutForm, setCutForm] = useState({
    title: "",
    badge: "¡HASTA EL MOMENTO!🔥",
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
  const [bgInput, setBgInput] = useState(state.bgImage);
  const [importStatus, setImportStatus] = useState("");
  const [historyFilter, setHistoryFilter] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }, [state]);

  // Reloj 1s: expiración sesión 15 min + restablecimiento automático de cortes > 24h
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
            "Tu sesión de 15 minutos expiró. Ingresa de nuevo con tus datos y código."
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

  const activeDailyCuts = useMemo(() => {
    return (state.dailyCuts || []).filter(
      (c) => now - Number(c.createdAt || 0) < CUT_TTL_MS
    );
  }, [state.dailyCuts, now]);

  const toBs = (usd) =>
    (Number(usd || 0) * Number(state.bcvRate || 1)).toFixed(2);

  const isValidEmail = (email) =>
    /^[^\s@]+@[^\s@]+\.(com|net|org|edu|ve|io|co|me)$/i.test(email.trim());

  const handleSendCode = (e) => {
    e.preventDefault();
    const cleanName = authForm.name.trim();
    const cleanEmail = authForm.email.trim();
    if (!cleanName || !cleanEmail) {
      setAuthNotice("Escribe tu nombre y correo electrónico.");
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      setAuthNotice(
        "Revisa el formato del correo (ej. usuario@gmail.com). En navegador estático sin servidor SMTP, el código también se muestra aquí como respaldo."
      );
      return;
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    setGeneratedCode(code);
    setAuthNotice(`Código generado (${code}) para ${cleanEmail}.`);
  };

  const handleVerifyLogin = (e) => {
    e.preventDefault();
    if (!generatedCode || codeInput.trim() !== generatedCode) {
      setAuthNotice("Código incorrecto. Genera o verifica el código.");
      return;
    }
    const session = {
      name: authForm.name.trim(),
      phone: authForm.phone.trim(),
      email: authForm.email.trim(),
      expiresAt: Date.now() + SESSION_DURATION_MS,
    };
    setState((prev) => {
      const exists = prev.clients.some(
        (c) => c.email.toLowerCase() === session.email.toLowerCase()
      );
      const nextClients = exists
        ? prev.clients
        : [
            ...prev.clients,
            {
              name: session.name,
              phone: session.phone,
              email: session.email,
              totalSpentUSD: 0,
              visits: [],
            },
          ];
      return {
        ...prev,
        clients: nextClients,
        clientSession: session,
        activityHistory: appendLog(
          prev,
          "Clientes",
          `Inicio de sesión (15m): ${session.name}`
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

  const handleConfirmBooking = (e) => {
    e.preventDefault();
    if (!activeSession) {
      setBookingMsg("Inicia sesión en Perfil (sesión de 15 min) para agendar.");
      setNavTab("perfil");
      return;
    }
    if (!daySlots.includes(booking.time) || takenSlots.has(booking.time)) {
      setBookingMsg("Ese turno de 30 min no está disponible.");
      return;
    }
    const srv =
      state.services.find((s) => s.id === booking.serviceId) ||
      state.services[0];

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
      status: "pendiente",
    };

    setState((prev) => ({
      ...prev,
      appointments: [newAppt, ...prev.appointments],
      activityHistory: appendLog(
        prev,
        "Agenda",
        `Cita agendada: ${activeSession.name} • ${srv.name} (${selectedDateStr} ${booking.time})`
      ),
    }));
    setBookingMsg(
      `Cita confirmada para ${selectedDateStr} a las ${booking.time}.`
    );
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
    setState((prev) => {
      const target = prev.appointments.find((a) => a.id === id);
      if (!target) return prev;

      const updatedAppointments = prev.appointments.map((a) =>
        a.id === id ? { ...a, status: nextStatus } : a
      );

      let updatedClients = [...prev.clients];
      let updatedFiados = [...prev.fiados];

      const ensureClient = (name, phone, email) => {
        const idx = updatedClients.findIndex(
          (c) =>
            (email && c.email.toLowerCase() === email.toLowerCase()) ||
            c.name.toLowerCase() === name.toLowerCase()
        );
        if (idx >= 0) return idx;
        updatedClients.push({
          name,
          phone: phone || "",
          email: email || "",
          totalSpentUSD: 0,
          visits: [],
        });
        return updatedClients.length - 1;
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
            ...(c.visits || []),
            {
              date: target.date,
              service: target.serviceName,
              amountUSD: target.priceUSD,
              type: "Pagado",
            },
          ],
        };
      }

      if (nextStatus === "fiado" && target.status !== "fiado") {
        ensureClient(target.clientName, target.phone, target.email);
        updatedFiados.unshift({
          id: "f_" + Date.now(),
          clientName: target.clientName,
          amountUSD: Number(target.priceUSD || 0),
          note: `Cita fiada: ${target.serviceName} (${target.date})`,
          date: selectedDateStr,
          paid: false,
        });
      }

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
          // CSV simple: nombre,precioUSD,stock,descripcion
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
              const updated = { ...prev, products: [...added, ...prev.products] };
              return {
                ...updated,
                activityHistory: appendLog(
                  updated,
                  "Importar",
                  `Importados ${added.length} ítem(s) desde ${file.name}`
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

  const completedUSD = useMemo(
    () =>
      state.appointments
        .filter((a) => a.status === "completada")
        .reduce((sum, a) => sum + Number(a.priceUSD || 0), 0),
    [state.appointments]
  );

  const pendingFiadosUSD = useMemo(
    () =>
      state.fiados
        .filter((f) => !f.paid)
        .reduce((sum, f) => sum + Number(f.amountUSD || 0), 0),
    [state.fiados]
  );

  const commission1PercentUSD = completedUSD * 0.01;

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
    ["resumen", "Resumen"],
    ["agenda", "Agenda"],
    ["finanzas", "Finanzas"],
    ["fiados", "Fiados"],
    ["catalogo", "Catálogo"],
    ["importar", "Importar archivos"],
    ["comisiones", "Comisiones"],
    ["configuracion", "Configuración"],
    ["historial", "Historial"],
  ];

  const glassCard =
    "rounded-3xl border border-white/15 bg-white/[0.07] backdrop-blur-2xl shadow-2xl";

  return (
    <div
      className="min-h-screen pb-28 text-zinc-100 bg-[#08080A] bg-cover bg-center"
      style={{
        backgroundImage: `linear-gradient(to bottom, rgba(8,8,10,0.82), rgba(8,8,10,0.96)), url(${state.bgImage})`,
      }}
    >
      {/* Cabecera Superior */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#08080A]/85 backdrop-blur-xl">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] uppercase tracking-[0.22em] text-amber-300 font-semibold">
              BCV: Bs. {Number(state.bcvRate).toFixed(2)}
            </span>
            <h1 className="text-sm sm:text-base font-bold tracking-tight">
              Barber Studio Rodriguez
            </h1>
          </div>

          <div className="flex items-center gap-1.5 bg-white/10 p-1 rounded-2xl border border-white/10">
            <button
              onClick={() => setMode("cliente")}
              className={`px-3 py-1 rounded-xl text-xs font-semibold transition ${
                mode === "cliente"
                  ? "bg-white text-zinc-950"
                  : "text-zinc-300 hover:text-white"
              }`}
            >
              App Cliente
            </button>
            <button
              onClick={() => setMode("admin")}
              className={`px-3 py-1 rounded-xl text-xs font-semibold transition ${
                mode === "admin"
                  ? "bg-amber-300 text-zinc-950"
                  : "text-zinc-300 hover:text-white"
              }`}
            >
              Admin
            </button>
          </div>
        </div>

        {/* Barra de Navegación Superior Interactiva del Panel Admin */}
        {mode === "admin" && adminUnlocked && (
          <div className="border-t border-white/10 bg-black/50">
            <div className="max-w-3xl mx-auto px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
              {adminSections.map(([key, label]) => {
                const active = adminTab === key;
                return (
                  <button
                    key={key}
                    onClick={() => setAdminTab(key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition ${
                      active
                        ? "bg-amber-300 text-zinc-950 shadow"
                        : "bg-white/10 text-zinc-200 hover:bg-white/20"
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

      <main className="max-w-3xl mx-auto px-4 pt-5 space-y-5">
        {mode === "admin" ? (
          !adminUnlocked ? (
            <section
              className={`${glassCard} p-6 max-w-sm mx-auto space-y-4 text-center`}
            >
              <h2 className="text-lg font-bold">Panel Administrativo</h2>
              <p className="text-xs text-zinc-400">Ingresa tu PIN de acceso</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (pinInput === ADMIN_PIN) {
                    setAdminUnlocked(true);
                    setPinError("");
                    setState((prev) => ({
                      ...prev,
                      activityHistory: appendLog(
                        prev,
                        "Admin",
                        "Acceso al panel administrativo desbloqueado"
                      ),
                    }));
                  } else {
                    setPinError("PIN incorrecto");
                  }
                }}
                className="space-y-3"
              >
                <input
                  type="password"
                  maxLength={4}
                  inputMode="numeric"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="••••"
                  className="w-full text-center tracking-[0.5em] text-lg px-4 py-2.5 rounded-2xl bg-black/50 border border-white/20"
                />
                {pinError && <p className="text-xs text-rose-400">{pinError}</p>}
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-2xl text-xs font-bold bg-amber-300 text-zinc-950"
                >
                  Desbloquear
                </button>
              </form>
            </section>
          ) : (
            <section className={`${glassCard} p-4 sm:p-5 space-y-4`}>
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-amber-300">
                  Módulo: {adminSections.find(([k]) => k === adminTab)?.[1]}
                </h2>
                <button
                  onClick={() => {
                    setAdminUnlocked(false);
                    setPinInput("");
                  }}
                  className="text-xs px-3 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-zinc-200"
                >
                  Bloquear
                </button>
              </div>

              {adminTab === "resumen" && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10">
                    <p className="text-zinc-400">Completado</p>
                    <p className="text-base font-extrabold text-white mt-0.5">
                      ${completedUSD.toFixed(2)}
                    </p>
                    <p className="text-zinc-400">Bs. {toBs(completedUSD)}</p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10">
                    <p className="text-zinc-400">Fiados Pendientes</p>
                    <p className="text-base font-extrabold text-amber-300 mt-0.5">
                      ${pendingFiadosUSD.toFixed(2)}
                    </p>
                    <p className="text-zinc-400">
                      Bs. {toBs(pendingFiadosUSD)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10">
                    <p className="text-zinc-400">Citas Totales</p>
                    <p className="text-base font-extrabold text-white mt-0.5">
                      {state.appointments.length}
                    </p>
                    <p className="text-zinc-400">Turnos de 30m</p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-black/40 border border-amber-300/30">
                    <p className="text-amber-300">Comisión 1%</p>
                    <p className="text-base font-extrabold text-amber-300 mt-0.5">
                      ${commission1PercentUSD.toFixed(2)}
                    </p>
                    <p className="text-zinc-400">
                      Bs. {toBs(commission1PercentUSD)}
                    </p>
                  </div>
                </div>
              )}

              {adminTab === "agenda" && (
                <div className="space-y-4 text-xs">
                  <div className="space-y-2">
                    <h3 className="font-bold text-sm">Citas Agendadas</h3>
                    {state.appointments.length === 0 ? (
                      <p className="text-zinc-400">Sin citas todavía.</p>
                    ) : (
                      state.appointments.map((a) => (
                        <div
                          key={a.id}
                          className="p-3 rounded-2xl bg-black/40 border border-white/10 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div>
                            <p className="font-bold text-white">
                              {a.clientName} — {a.serviceName} (${a.priceUSD})
                            </p>
                            <p className="text-zinc-400">
                              {a.date} • {a.time}{" "}
                              {a.modelStyle ? `• Modelo: ${a.modelStyle}` : ""}{" "}
                              • <span className="text-amber-300">{a.status}</span>
                            </p>
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              onClick={() =>
                                updateAppointmentStatus(a.id, "completada")
                              }
                              className="px-2.5 py-1 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                            >
                              Completada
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
                      ))
                    )}
                  </div>

                  <div className="border-t border-white/10 pt-3 space-y-3">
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
                          className="w-full px-2.5 py-2 rounded-xl bg-black/50 border border-white/15"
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
                          className="w-full px-2.5 py-2 rounded-xl bg-black/50 border border-white/15"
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
                          className="w-full px-2.5 py-2 rounded-xl bg-black/50 border border-white/15"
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
                          className="w-full px-2.5 py-2 rounded-xl bg-black/50 border border-white/15"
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
                            `Horario base actualizado (${schedForm.openHour}-${schedForm.closeHour}, almuerzo ${schedForm.lunchStart}-${schedForm.lunchEnd})`
                          ),
                        }))
                      }
                      className="px-4 py-2 rounded-xl font-bold bg-amber-300 text-zinc-950"
                    >
                      Guardar Horario Base
                    </button>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <input
                        type="date"
                        value={specialDate}
                        onChange={(e) => setSpecialDate(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                      />
                      <input
                        type="time"
                        value={specialEndTime}
                        onChange={(e) => setSpecialEndTime(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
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
                  <div className="flex gap-2 items-end">
                    <div className="flex-1">
                      <label className="text-zinc-400 block mb-1">
                        Tasa BCV (Bs. por USD)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={bcvInput}
                        onChange={(e) => setBcvInput(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                      />
                    </div>
                    <button
                      onClick={() => {
                        const v = parseFloat(bcvInput);
                        if (!isNaN(v) && v > 0) {
                          setState((prev) => ({
                            ...prev,
                            bcvRate: v,
                            activityHistory: appendLog(
                              prev,
                              "Finanzas",
                              `Tasa BCV actualizada a Bs. ${v.toFixed(2)}`
                            ),
                          }));
                        }
                      }}
                      className="px-4 py-2 rounded-xl font-bold bg-amber-300 text-zinc-950"
                    >
                      Actualizar BCV
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-4 rounded-2xl bg-black/40 border border-white/10">
                      <p className="text-zinc-400">Ingresos Completados</p>
                      <p className="text-base font-bold">
                        ${completedUSD.toFixed(2)}
                      </p>
                      <p className="text-zinc-400">Bs. {toBs(completedUSD)}</p>
                    </div>
                    <div className="p-4 rounded-2xl bg-black/40 border border-white/10">
                      <p className="text-zinc-400">Por Cobrar en Fiados</p>
                      <p className="text-base font-bold text-amber-300">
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
                <div className="space-y-3 text-xs">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const amt = parseFloat(fiadoForm.amountUSD);
                      if (!fiadoForm.clientName.trim() || isNaN(amt) || amt <= 0)
                        return;
                      setState((prev) => ({
                        ...prev,
                        fiados: [
                          {
                            id: "f_" + Date.now(),
                            clientName: fiadoForm.clientName.trim(),
                            amountUSD: amt,
                            note: fiadoForm.note.trim() || "Servicio fiado",
                            date: selectedDateStr,
                            paid: false,
                          },
                          ...prev.fiados,
                        ],
                        activityHistory: appendLog(
                          prev,
                          "Fiados",
                          `Fiado registrado: ${fiadoForm.clientName.trim()} por $${amt.toFixed(2)}`
                        ),
                      }));
                      setFiadoForm({ clientName: "", amountUSD: "", note: "" });
                    }}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                  >
                    <input
                      type="text"
                      placeholder="Nombre del cliente"
                      value={fiadoForm.clientName}
                      onChange={(e) =>
                        setFiadoForm({ ...fiadoForm, clientName: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Monto USD"
                      value={fiadoForm.amountUSD}
                      onChange={(e) =>
                        setFiadoForm({ ...fiadoForm, amountUSD: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                    />
                    <input
                      type="text"
                      placeholder="Detalle"
                      value={fiadoForm.note}
                      onChange={(e) =>
                        setFiadoForm({ ...fiadoForm, note: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                    />
                    <button
                      type="submit"
                      className="sm:col-span-3 py-2 rounded-xl font-bold bg-amber-300 text-zinc-950"
                    >
                      Registrar Fiado
                    </button>
                  </form>

                  {state.fiados.map((f) => (
                    <div
                      key={f.id}
                      className="p-3 rounded-2xl bg-black/40 border border-white/10 flex items-center justify-between"
                    >
                      <div>
                        <p className="font-bold">
                          {f.clientName} — ${Number(f.amountUSD).toFixed(2)} (Bs.{" "}
                          {toBs(f.amountUSD)})
                        </p>
                        <p className="text-zinc-400">{f.note}</p>
                      </div>
                      {f.paid ? (
                        <span className="text-emerald-300 font-semibold">
                          Pagado
                        </span>
                      ) : (
                        <button
                          onClick={() =>
                            setState((prev) => ({
                              ...prev,
                              fiados: prev.fiados.map((item) =>
                                item.id === f.id ? { ...item, paid: true } : item
                              ),
                              activityHistory: appendLog(
                                prev,
                                "Fiados",
                                `Fiado cobrado a ${f.clientName} ($${Number(f.amountUSD).toFixed(2)})`
                              ),
                            }))
                          }
                          className="px-3 py-1 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                        >
                          Cobrar
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {adminTab === "catalogo" && (
                <div className="space-y-5 text-xs">
                  {/* Corte del Día (24h, bajo demanda) */}
                  <div className="space-y-2.5">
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
                        className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                      />
                      <input
                        type="text"
                        placeholder="Mensaje (ej. ¡HASTA EL MOMENTO!🔥)"
                        value={cutForm.badge}
                        onChange={(e) =>
                          setCutForm({ ...cutForm, badge: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                      />
                      <input
                        type="text"
                        placeholder="Modelo para que elija el cliente"
                        value={cutForm.modelStyle}
                        onChange={(e) =>
                          setCutForm({ ...cutForm, modelStyle: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                      />
                      <input
                        type="url"
                        placeholder="URL de foto (https://...)"
                        value={cutForm.img}
                        onChange={(e) =>
                          setCutForm({ ...cutForm, img: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          if (!cutForm.title.trim() || !cutForm.img.trim())
                            return;
                          const item = {
                            id: "cut_" + Date.now(),
                            title: cutForm.title.trim(),
                            badge:
                              cutForm.badge.trim() || "¡HASTA EL MOMENTO!🔥",
                            modelStyle:
                              cutForm.modelStyle.trim() || cutForm.title.trim(),
                            serviceId: cutForm.serviceId,
                            img: cutForm.img.trim(),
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
                          setCutForm({ ...cutForm, title: "", img: "" });
                        }}
                        className="px-4 py-2 rounded-xl font-bold bg-amber-300 text-zinc-950"
                      >
                        Publicar Foto (24h)
                      </button>
                      <button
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

                  {/* Agregar Producto */}
                  <div className="border-t border-white/10 pt-3 space-y-2">
                    <p className="font-bold text-sm">Agregar Producto</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        placeholder="Nombre producto"
                        value={newProduct.name}
                        onChange={(e) =>
                          setNewProduct({ ...newProduct, name: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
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
                        className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                      />
                      <input
                        type="url"
                        placeholder="URL imagen (opcional)"
                        value={newProduct.img}
                        onChange={(e) =>
                          setNewProduct({ ...newProduct, img: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                      />
                    </div>
                    <button
                      onClick={() => {
                        const pUSD = parseFloat(newProduct.priceUSD);
                        if (!newProduct.name.trim() || isNaN(pUSD)) return;
                        const prod = {
                          id: "p_" + Date.now(),
                          name: newProduct.name.trim(),
                          priceUSD: pUSD,
                          stock: parseInt(newProduct.stock || "5", 10) || 5,
                          img: newProduct.img.trim() || INITIAL_PRODUCTS[0].img,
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
                <div className="space-y-3 text-xs">
                  <p className="font-bold text-sm">
                    Importar Archivos (JSON de respaldo o CSV de productos)
                  </p>
                  <p className="text-zinc-400">
                    Puedes cargar un archivo `.json` con datos del negocio o un
                    `.csv` con columnas `nombre,precioUSD,stock,descripcion`.
                  </p>
                  <input
                    type="file"
                    accept=".json,.csv,application/json,text/csv"
                    onChange={handleImportFile}
                    className="block w-full text-xs text-zinc-300 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-amber-300 file:text-zinc-950"
                  />
                  {importStatus && (
                    <p className="text-emerald-300 font-medium">{importStatus}</p>
                  )}
                </div>
              )}

              {adminTab === "comisiones" && (
                <div className="space-y-3 text-xs">
                  <p className="font-bold text-sm">
                    Cálculo de Comisión (1% sobre citas completadas)
                  </p>
                  <div className="p-4 rounded-2xl bg-black/40 border border-amber-300/30 space-y-1">
                    <p className="text-zinc-400">
                      Base completada: ${completedUSD.toFixed(2)} (Bs.{" "}
                      {toBs(completedUSD)})
                    </p>
                    <p className="text-lg font-extrabold text-amber-300">
                      Comisión 1%: ${commission1PercentUSD.toFixed(2)}
                    </p>
                    <p className="text-sm font-semibold text-white">
                      Equivalente en Bs.: Bs. {toBs(commission1PercentUSD)}
                    </p>
                  </div>
                </div>
              )}

              {adminTab === "configuracion" && (
                <div className="space-y-3 text-xs">
                  <label className="text-zinc-400 block">
                    Imagen de fondo de la web (Liquid Glass)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={bgInput}
                      onChange={(e) => setBgInput(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                    />
                    <button
                      onClick={() => {
                        if (bgInput.trim()) {
                          setState((prev) => ({
                            ...prev,
                            bgImage: bgInput.trim(),
                            activityHistory: appendLog(
                              prev,
                              "Configuración",
                              "Fondo visual actualizado"
                            ),
                          }));
                        }
                      }}
                      className="px-4 py-2 rounded-xl font-bold bg-amber-300 text-zinc-950"
                    >
                      Guardar Fondo
                    </button>
                  </div>
                </div>
              )}

              {adminTab === "historial" && (
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-sm">
                      Historial Permanente de Acciones ({filteredLogs.length})
                    </p>
                    <input
                      type="text"
                      placeholder="Filtrar acción o módulo..."
                      value={historyFilter}
                      onChange={(e) => setHistoryFilter(e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-black/50 border border-white/15"
                    />
                  </div>
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                    {filteredLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-3 rounded-2xl bg-black/40 border border-white/10"
                      >
                        <div className="flex items-center justify-between text-[11px] text-amber-300 font-semibold">
                          <span>{log.module}</span>
                          <span className="text-zinc-400">{log.timestamp}</span>
                        </div>
                        <p className="text-white mt-0.5">{log.action}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )
        ) : (
          /* ================= VISTA CLIENTE ================= */
          <>
            {navTab === "resumen" && (
              <>
                <section className={`${glassCard} p-5 space-y-3`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] uppercase tracking-[0.2em] text-amber-300 font-semibold">
                      BIENVENIDOS(as)
                    </span>
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/10 text-zinc-300">
                      {activeSession ? `Sesión: ${sessionClock}` : "Sin sesión"}
                    </span>
                  </div>
                  <h2 className="text-2xl font-extrabold tracking-tight">
                    Barber Studio Rodriguez
                  </h2>
                  <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                    <button
                      onClick={() => setNavTab("servicios")}
                      className="p-3 rounded-2xl bg-black/40 border border-white/10"
                    >
                      <p className="text-xs font-bold">Cortes</p>
                      <p className="text-[11px] text-zinc-400">
                        Desde ${state.services[0].priceUSD}
                      </p>
                    </button>
                    <button
                      onClick={() => setNavTab("citas")}
                      className="p-3 rounded-2xl bg-black/40 border border-white/10"
                    >
                      <p className="text-xs font-bold text-amber-300">Agendar</p>
                      <p className="text-[11px] text-zinc-400">Cada 30 min</p>
                    </button>
                    <button
                      onClick={() => setNavTab("productos")}
                      className="p-3 rounded-2xl bg-black/40 border border-white/10"
                    >
                      <p className="text-xs font-bold">Productos</p>
                      <p className="text-[11px] text-zinc-400">
                        {state.products.length} items
                      </p>
                    </button>
                  </div>
                </section>

                {activeDailyCuts.length > 0 && (
                  <section className={`${glassCard} p-5 space-y-3`}>
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                        {activeDailyCuts[0].badge || "¡HASTA EL MOMENTO!🔥"}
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
                            setNavTab("citas");
                          }}
                          className="min-w-[215px] cursor-pointer rounded-2xl overflow-hidden border border-white/15 bg-black/40 hover:border-amber-300/60 shrink-0"
                        >
                          <img
                            src={cut.img}
                            alt={cut.title}
                            className="h-36 w-full object-cover"
                          />
                          <div className="p-3 space-y-1">
                            <span className="inline-block text-[10px] px-2 py-0.5 rounded-full bg-amber-300/20 text-amber-300 font-semibold">
                              {cut.badge}
                            </span>
                            <p className="text-xs font-bold text-white">
                              {cut.title}
                            </p>
                            <p className="text-[11px] text-zinc-300">
                              Modelo: {cut.modelStyle}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <section className={`${glassCard} p-5 space-y-3`}>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Reseñas
                  </h3>
                  <div className="space-y-2">
                    {state.reviews.map((r) => (
                      <div
                        key={r.id}
                        className="p-3 rounded-2xl bg-black/35 border border-white/10 text-xs"
                      >
                        <div className="flex justify-between font-semibold">
                          <span>{r.author}</span>
                          <span className="text-amber-300">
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
                      placeholder="Tu nombre"
                      value={newReview.author}
                      onChange={(e) =>
                        setNewReview({ ...newReview, author: e.target.value })
                      }
                      className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                    />
                    <input
                      type="text"
                      placeholder="Comentario..."
                      value={newReview.comment}
                      onChange={(e) =>
                        setNewReview({ ...newReview, comment: e.target.value })
                      }
                      className="sm:col-span-2 px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                    />
                    <button
                      type="submit"
                      className="sm:col-span-3 py-2 rounded-xl font-semibold bg-white/15 hover:bg-white/25"
                    >
                      Publicar Reseña
                    </button>
                  </form>
                </section>
              </>
            )}

            {navTab === "servicios" && (
              <section className={`${glassCard} p-5 space-y-3`}>
                <h2 className="text-base font-bold">Servicios</h2>
                {state.services.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => {
                      setBooking((prev) => ({ ...prev, serviceId: s.id }));
                      setNavTab("citas");
                    }}
                    className="cursor-pointer p-4 rounded-2xl border border-white/10 bg-black/40 hover:border-amber-300/50"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm">{s.name}</span>
                      <span className="font-extrabold text-amber-300">
                        ${s.priceUSD} • Bs. {toBs(s.priceUSD)}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1">{s.desc}</p>
                  </div>
                ))}
              </section>
            )}

            {navTab === "citas" && (
              <section className={`${glassCard} p-5 space-y-4`}>
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold">Calendario (30 min)</h2>
                  <div className="flex items-center gap-1.5 text-xs">
                    <button
                      onClick={() => {
                        if (calMonth === 0) {
                          setCalMonth(11);
                          setCalYear((y) => y - 1);
                        } else {
                          setCalMonth((m) => m - 1);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/10"
                    >
                      ‹
                    </button>
                    <span className="font-semibold">
                      {monthNames[calMonth]} {calYear}
                    </span>
                    <button
                      onClick={() => {
                        if (calMonth === 11) {
                          setCalMonth(0);
                          setCalYear((y) => y + 1);
                        } else {
                          setCalMonth((m) => m + 1);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/10"
                    >
                      ›
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
                  {Array.from({ length: daysInSelectedMonth }, (_, i) => i + 1).map(
                    (day) => (
                      <button
                        key={day}
                        type="button"
                        onClick={() => setSelectedDay(day)}
                        className={`py-2 rounded-xl font-semibold ${
                          day === selectedDay
                            ? "bg-amber-300 text-zinc-950"
                            : "bg-black/40 border border-white/10"
                        }`}
                      >
                        {day}
                      </button>
                    )
                  )}
                </div>

                <form onSubmit={handleConfirmBooking} className="space-y-3 text-xs">
                  <select
                    value={booking.serviceId}
                    onChange={(e) =>
                      setBooking({ ...booking, serviceId: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15"
                  >
                    {state.services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — ${s.priceUSD} (Bs. {toBs(s.priceUSD)})
                      </option>
                    ))}
                  </select>

                  {booking.selectedModelCut && (
                    <div className="p-2.5 rounded-xl bg-amber-300/15 border border-amber-300/30 flex justify-between">
                      <span>
                        Modelo elegido: <b>{booking.selectedModelCut}</b>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setBooking({ ...booking, selectedModelCut: "" })
                        }
                        className="text-amber-300 underline"
                      >
                        Quitar
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {daySlots.map((slot) => {
                      const busy = takenSlots.has(slot);
                      const chosen = booking.time === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          disabled={busy}
                          onClick={() => setBooking({ ...booking, time: slot })}
                          className={`py-2 rounded-xl font-semibold border ${
                            busy
                              ? "bg-white/5 text-zinc-600 border-white/5 line-through"
                              : chosen
                              ? "bg-white text-zinc-950 border-white"
                              : "bg-black/40 border-white/15"
                          }`}
                        >
                          {slot}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="submit"
                    className="w-full py-3 rounded-2xl font-extrabold bg-amber-300 text-zinc-950"
                  >
                    Confirmar Cita ({selectedDateStr} • {booking.time})
                  </button>
                  {bookingMsg && (
                    <p className="text-emerald-300">{bookingMsg}</p>
                  )}
                </form>
              </section>
            )}

            {navTab === "productos" && (
              <section className={`${glassCard} p-5 space-y-4`}>
                <h2 className="text-base font-bold">Productos</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {state.products.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-2xl overflow-hidden bg-black/40 border border-white/10 flex flex-col justify-between"
                    >
                      <div>
                        <img
                          src={p.img}
                          alt={p.name}
                          className="h-28 w-full object-cover"
                        />
                        <div className="p-3 space-y-1">
                          <p className="text-xs font-bold">{p.name}</p>
                          <p className="text-xs font-extrabold text-amber-300">
                            ${p.priceUSD} • Bs. {toBs(p.priceUSD)}
                          </p>
                        </div>
                      </div>
                      <div className="p-3 pt-0">
                        <button
                          onClick={() => addToCart(p.id)}
                          className="w-full py-2 rounded-xl text-xs font-bold bg-white/15"
                        >
                          Agregar ({cart[p.id] || 0})
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {cartItems.length > 0 && (
                  <div className="p-3 rounded-2xl bg-black/50 border border-amber-300/30 flex items-center justify-between text-xs">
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
                      className="px-4 py-2 rounded-xl font-bold bg-amber-300 text-zinc-950"
                    >
                      Apartar
                    </button>
                  </div>
                )}
                {orderMsg && <p className="text-xs text-emerald-300">{orderMsg}</p>}
              </section>
            )}

            {navTab === "perfil" && (
              <section className={`${glassCard} p-5 space-y-4`}>
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold">Perfil (15 min)</h2>
                  {activeSession && (
                    <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300">
                      {sessionClock}
                    </span>
                  )}
                </div>

                {activeSession ? (
                  <div className="space-y-3 text-xs">
                    <div className="p-4 rounded-2xl bg-black/40 border border-white/10">
                      <p className="font-bold text-sm">{activeSession.name}</p>
                      <p className="text-zinc-400">{activeSession.email}</p>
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
                      className="px-4 py-2 rounded-xl font-semibold bg-white/15"
                    >
                      Cerrar sesión
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleVerifyLogin} className="space-y-3 text-xs">
                    <input
                      type="text"
                      placeholder="Nombre"
                      value={authForm.name}
                      onChange={(e) =>
                        setAuthForm({ ...authForm, name: e.target.value })
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15"
                    />
                    <input
                      type="tel"
                      placeholder="Teléfono"
                      value={authForm.phone}
                      onChange={(e) =>
                        setAuthForm({ ...authForm, phone: e.target.value })
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15"
                    />
                    <input
                      type="email"
                      placeholder="Correo (ej. nombre@gmail.com)"
                      value={authForm.email}
                      onChange={(e) =>
                        setAuthForm({ ...authForm, email: e.target.value })
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleSendCode}
                        className="px-3.5 py-2.5 rounded-xl font-semibold bg-white/15"
                      >
                        Generar código
                      </button>
                      <input
                        type="text"
                        placeholder="Código 6 dígitos"
                        value={codeInput}
                        onChange={(e) => setCodeInput(e.target.value)}
                        className="flex-1 min-w-[130px] px-3 py-2.5 rounded-xl bg-black/50 border border-white/15"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2.5 rounded-xl font-bold bg-amber-300 text-zinc-950"
                      >
                        Entrar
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

      {/* Menú Inferior Horizontal con Resumen Central Grande */}
      {mode === "cliente" && (
        <nav className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 w-[95%] max-w-xl rounded-3xl border border-white/20 bg-[#0D0D11]/90 backdrop-blur-2xl px-2 py-1.5 shadow-2xl">
          <div className="grid grid-cols-5 items-center text-center">
            <button
              onClick={() => setNavTab("servicios")}
              className={`py-2 rounded-2xl flex flex-col items-center gap-0.5 text-[10px] font-semibold ${
                navTab === "servicios" ? "text-amber-300" : "text-zinc-400"
              }`}
            >
              <span className="text-sm">✂️</span>
              <span>Cortes</span>
            </button>

            <button
              onClick={() => setNavTab("citas")}
              className={`py-2 rounded-2xl flex flex-col items-center gap-0.5 text-[10px] font-semibold ${
                navTab === "citas" ? "text-amber-300" : "text-zinc-400"
              }`}
            >
              <span className="text-sm">📅</span>
              <span>Citas</span>
            </button>

            <button
              onClick={() => setNavTab("resumen")}
              className={`-mt-5 py-2.5 px-2 rounded-2xl flex flex-col items-center justify-center font-extrabold shadow-xl transition ${
                navTab === "resumen"
                  ? "bg-amber-300 text-zinc-950 scale-105"
                  : "bg-white text-zinc-950 hover:scale-105"
              }`}
            >
              <span className="text-base leading-none">⚡</span>
              <span className="text-[10px] mt-0.5">Resumen</span>
            </button>

            <button
              onClick={() => setNavTab("productos")}
              className={`py-2 rounded-2xl flex flex-col items-center gap-0.5 text-[10px] font-semibold ${
                navTab === "productos" ? "text-amber-300" : "text-zinc-400"
              }`}
            >
              <span className="text-sm">🧴</span>
              <span>Productos</span>
            </button>

            <button
              onClick={() => setNavTab("perfil")}
              className={`py-2 rounded-2xl flex flex-col items-center gap-0.5 text-[10px] font-semibold ${
                navTab === "perfil" ? "text-amber-300" : "text-zinc-400"
              }`}
            >
              <span className="text-sm">👤</span>
              <span>Perfil</span>
            </button>
          </div>
        </nav>
      )}

      <footer className="max-w-3xl mx-auto px-4 pt-8 pb-4 text-center text-xs text-zinc-500">
        Desarrollado por Swuit_Web
      </footer>
    </div>
  );
}
