import React, { useState, useEffect, useMemo } from "react";

const STORAGE_KEY = "barber_studio_rodriguez_v1";
const ADMIN_PIN = "1234";
const SESSION_DURATION_MS = 15 * 60 * 1000; // 15 minutos

const INITIAL_SERVICES = [
  { id: "s1", name: "Corte Clásico / Fade", priceUSD: 8, durationMin: 45, desc: "Degradado limpio, perfilado a navaja y acabado." },
  { id: "s2", name: "Corte + Barba Premium", priceUSD: 12, durationMin: 60, desc: "Corte completo, diseño de barba y toalla caliente." },
  { id: "s3", name: "Arreglo de Barba", priceUSD: 5, durationMin: 30, desc: "Perfilado, hidratación y acabado con aceites." },
];

const TIME_SLOTS = ["09:00", "10:00", "11:00", "12:00", "14:00", "15:00", "16:00", "17:00", "18:00"];

const INITIAL_CUTS = [
  { id: "c1", title: "Mid Fade + Textura", date: "Hoy", img: "https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=800&q=80" },
  { id: "c2", title: "Crop Clásico", date: "Hoy", img: "https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=800&q=80" },
  { id: "c3", title: "Skin Fade & Barba", date: "Ayer", img: "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=800&q=80" },
];

const INITIAL_REVIEWS = [
  { id: "r1", author: "Carlos M.", rating: 5, comment: "Excelente atención y puntualidad, el fade quedó impecable." },
  { id: "r2", author: "José R.", rating: 5, comment: "Súper rápido para agendar y precios claros en dólares y bolívares." },
];

const DEFAULT_BG = "https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=1400&q=80";

const defaultState = {
  bcvRate: 50,
  bgImage: DEFAULT_BG,
  services: INITIAL_SERVICES,
  cuts: INITIAL_CUTS,
  reviews: INITIAL_REVIEWS,
  clients: [], // { name, phone, email, totalSpentUSD, visits: [] }
  appointments: [], // { id, clientName, phone, email, serviceId, serviceName, priceUSD, date, time, status: 'pendiente'|'completada'|'cancelada'|'fiado' }
  fiados: [], // { id, clientName, phone, email, amountUSD, note, date, paid: false }
  clientSession: null, // { name, phone, email, expiresAt }
};

export default function App() {
  const [state, setState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? { ...defaultState, ...JSON.parse(saved) } : defaultState;
    } catch {
      return defaultState;
    }
  });

  const [view, setView] = useState("cliente"); // 'cliente' | 'admin'
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [adminTab, setAdminTab] = useState("citas"); // 'citas' | 'clientes' | 'fiados' | 'finanzas' | 'personalizar'

  // Estado de acceso / sesión de cliente (15 min)
  const [now, setNow] = useState(Date.now());
  const [authForm, setAuthForm] = useState({ name: "", phone: "", email: "" });
  const [generatedCode, setGeneratedCode] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [authNotice, setAuthNotice] = useState("");

  // Agenda del cliente
  const todayStr = new Date().toISOString().split("T")[0];
  const [booking, setBooking] = useState({
    serviceId: INITIAL_SERVICES[0].id,
    date: todayStr,
    time: "10:00",
  });
  const [bookingMsg, setBookingMsg] = useState("");

  // Reseñas
  const [newReview, setNewReview] = useState({ author: "", rating: 5, comment: "" });

  // Admin: búsqueda, nuevo fiado, corte y fondo
  const [searchClient, setSearchClient] = useState("");
  const [bcvInput, setBcvInput] = useState(String(state.bcvRate));
  const [fiadoForm, setFiadoForm] = useState({ clientName: "", phone: "", email: "", amountUSD: "", note: "" });
  const [cutForm, setCutForm] = useState({ title: "", img: "" });
  const [bgInput, setBgInput] = useState(state.bgImage);

  // Guardar en localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }, [state]);

  // Reloj para expiración de sesión a los 15 minutos
  useEffect(() => {
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      setState((prev) => {
        if (prev.clientSession && current >= prev.clientSession.expiresAt) {
          setAuthForm({
            name: prev.clientSession.name,
            phone: prev.clientSession.phone,
            email: prev.clientSession.email,
          });
          setCodeInput("");
          setGeneratedCode("");
          setAuthNotice("Tu sesión de 15 minutos expiró. Ingresa nuevamente con tus datos y tu código.");
          return { ...prev, clientSession: null };
        }
        return prev;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const activeSession =
    state.clientSession && now < state.clientSession.expiresAt ? state.clientSession : null;

  const remainingSeconds = activeSession
    ? Math.max(0, Math.floor((activeSession.expiresAt - now) / 1000))
    : 0;
  const remainingFormatted = `${String(Math.floor(remainingSeconds / 60)).padStart(2, "0")}:${String(
    remainingSeconds % 60
  ).padStart(2, "0")}`;

  const toBs = (usd) => (Number(usd || 0) * Number(state.bcvRate || 1)).toFixed(2);

  // Generar código de acceso (respaldo en correo + vista previa de respaldo en pantalla)
  const handleSendCode = (e) => {
    e.preventDefault();
    if (!authForm.name.trim() || !authForm.email.trim()) {
      setAuthNotice("Completa tu nombre y correo electrónico para generar el código.");
      return;
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    setGeneratedCode(code);
    setAuthNotice(
      `Código enviado a ${authForm.email.trim()} (respaldo en pantalla: ${code}). Úsalo para ingresar.`
    );
  };

  // Ingresar con datos + código -> sesión de 15 minutos
  const handleVerifyLogin = (e) => {
    e.preventDefault();
    if (!generatedCode || codeInput.trim() !== generatedCode) {
      setAuthNotice("Código incorrecto. Solicita o revisa el código de acceso.");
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
      return { ...prev, clients: nextClients, clientSession: session };
    });
    setAuthNotice("");
  };

  // Horarios ocupados en fecha seleccionada
  const takenSlots = useMemo(() => {
    return new Set(
      state.appointments
        .filter((a) => a.date === booking.date && a.status !== "cancelada")
        .map((a) => a.time)
    );
  }, [state.appointments, booking.date]);

  // Agendar cita (requiere sesión activa de 15 min)
  const handleBookAppointment = (e) => {
    e.preventDefault();
    if (!activeSession) {
      setBookingMsg("Primero ingresa con tus datos y código (sesión de 15 min).");
      return;
    }
    if (takenSlots.has(booking.time)) {
      setBookingMsg("Ese horario ya está ocupado en esa fecha. Elige otro.");
      return;
    }
    const service = state.services.find((s) => s.id === booking.serviceId) || state.services[0];
    const newAppt = {
      id: "apt_" + Date.now(),
      clientName: activeSession.name,
      phone: activeSession.phone,
      email: activeSession.email,
      serviceId: service.id,
      serviceName: service.name,
      priceUSD: service.priceUSD,
      date: booking.date,
      time: booking.time,
      status: "pendiente",
    };
    setState((prev) => ({
      ...prev,
      appointments: [newAppt, ...prev.appointments],
    }));
    setBookingMsg(`Cita agendada para ${activeSession.name} el ${booking.date} a las ${booking.time}.`);
  };

  // Cambiar estado de cita en Admin
  const updateAppointmentStatus = (apptId, nextStatus) => {
    setState((prev) => {
      const target = prev.appointments.find((a) => a.id === apptId);
      if (!target) return prev;

      const updatedAppointments = prev.appointments.map((a) =>
        a.id === apptId ? { ...a, status: nextStatus } : a
      );

      let updatedClients = [...prev.clients];
      let updatedFiados = [...prev.fiados];

      const ensureClient = (name, phone, email) => {
        const idx = updatedClients.findIndex(
          (c) => c.email.toLowerCase() === (email || "").toLowerCase() || c.name.toLowerCase() === name.toLowerCase()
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
        const idx = ensureClient(target.clientName, target.phone, target.email);
        const c = updatedClients[idx];
        updatedClients[idx] = {
          ...c,
          totalSpentUSD: Number(c.totalSpentUSD || 0) + Number(target.priceUSD || 0),
          visits: [
            ...(c.visits || []),
            { date: target.date, service: target.serviceName, amountUSD: target.priceUSD, type: "Pagado" },
          ],
        };
      }

      if (nextStatus === "fiado" && target.status !== "fiado") {
        ensureClient(target.clientName, target.phone, target.email);
        updatedFiados.unshift({
          id: "f_" + Date.now(),
          clientName: target.clientName,
          phone: target.phone,
          email: target.email,
          amountUSD: Number(target.priceUSD || 0),
          note: `Cita: ${target.serviceName} (${target.date})`,
          date: todayStr,
          paid: false,
        });
      }

      return {
        ...prev,
        appointments: updatedAppointments,
        clients: updatedClients,
        fiados: updatedFiados,
      };
    });
  };

  // Registrar fiado manual
  const handleAddFiado = (e) => {
    e.preventDefault();
    const amount = parseFloat(fiadoForm.amountUSD);
    if (!fiadoForm.clientName.trim() || isNaN(amount) || amount <= 0) return;
    setState((prev) => {
      const idx = prev.clients.findIndex(
        (c) => c.name.toLowerCase() === fiadoForm.clientName.trim().toLowerCase()
      );
      const nextClients = [...prev.clients];
      if (idx === -1) {
        nextClients.push({
          name: fiadoForm.clientName.trim(),
          phone: fiadoForm.phone.trim(),
          email: fiadoForm.email.trim(),
          totalSpentUSD: 0,
          visits: [],
        });
      }
      const nextFiados = [
        {
          id: "f_" + Date.now(),
          clientName: fiadoForm.clientName.trim(),
          phone: fiadoForm.phone.trim(),
          email: fiadoForm.email.trim(),
          amountUSD: amount,
          note: fiadoForm.note.trim() || "Corte fiado",
          date: todayStr,
          paid: false,
        },
        ...prev.fiados,
      ];
      return { ...prev, clients: nextClients, fiados: nextFiados };
    });
    setFiadoForm({ clientName: "", phone: "", email: "", amountUSD: "", note: "" });
  };

  // Marcar fiado como pagado y sumar al historial/total del cliente
  const handlePayFiado = (fiadoId) => {
    setState((prev) => {
      const item = prev.fiados.find((f) => f.id === fiadoId);
      if (!item || item.paid) return prev;
      const nextFiados = prev.fiados.map((f) => (f.id === fiadoId ? { ...f, paid: true } : f));
      const nextClients = prev.clients.map((c) => {
        if (c.name.toLowerCase() === item.clientName.toLowerCase()) {
          return {
            ...c,
            totalSpentUSD: Number(c.totalSpentUSD || 0) + Number(item.amountUSD || 0),
            visits: [
              ...(c.visits || []),
              { date: todayStr, service: item.note || "Abono / Pago de fiado", amountUSD: item.amountUSD, type: "Fiado pagado" },
            ],
          };
        }
        return c;
      });
      return { ...prev, fiados: nextFiados, clients: nextClients };
    });
  };

  // Reseñas
  const handleAddReview = (e) => {
    e.preventDefault();
    if (!newReview.author.trim() || !newReview.comment.trim()) return;
    setState((prev) => ({
      ...prev,
      reviews: [{ id: "r_" + Date.now(), ...newReview }, ...prev.reviews],
    }));
    setNewReview({ author: "", rating: 5, comment: "" });
  };

  // Finanzas & 1% comisión sobre completadas
  const completedIncomeUSD = useMemo(() => {
    return state.appointments
      .filter((a) => a.status === "completada")
      .reduce((sum, a) => sum + Number(a.priceUSD || 0), 0);
  }, [state.appointments]);

  const commission1PercentUSD = completedIncomeUSD * 0.01;
  const pendingFiadosUSD = useMemo(() => {
    return state.fiados.filter((f) => !f.paid).reduce((sum, f) => sum + Number(f.amountUSD || 0), 0);
  }, [state.fiados]);

  // Clientes ordenados A-Z
  const sortedClients = useMemo(() => {
    return [...state.clients]
      .sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }))
      .filter(
        (c) =>
          c.name.toLowerCase().includes(searchClient.toLowerCase()) ||
          (c.email || "").toLowerCase().includes(searchClient.toLowerCase())
      );
  }, [state.clients, searchClient]);

  const glassCard =
    "rounded-2xl border border-white/15 bg-white/[0.06] backdrop-blur-xl shadow-2xl";

  return (
    <div
      className="min-h-screen text-zinc-100 bg-[#0A0A0C] bg-cover bg-center relative"
      style={{
        backgroundImage: `linear-gradient(to bottom, rgba(10,10,12,0.82), rgba(10,10,12,0.95)), url(${state.bgImage})`,
      }}
    >
      {/* Topbar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0A0A0C]/75 backdrop-blur-xl">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-amber-300/80">Tasa BCV: Bs. {state.bcvRate}</p>
            <h1 className="text-base font-semibold tracking-tight">Barber Studio Rodriguez</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setView("cliente")}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition ${
                view === "cliente"
                  ? "bg-white text-zinc-950"
                  : "bg-white/10 text-zinc-200 hover:bg-white/15"
              }`}
            >
              Cliente
            </button>
            <button
              onClick={() => setView("admin")}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition ${
                view === "admin"
                  ? "bg-amber-300 text-zinc-950"
                  : "bg-white/10 text-zinc-200 hover:bg-white/15"
              }`}
            >
              Admin
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6 space-y-6">
        {view === "cliente" ? (
          <>
            {/* Bienvenida */}
            <section className={`${glassCard} p-6 text-center space-y-2`}>
              <p className="text-xs uppercase tracking-[0.25em] text-amber-300/90">BIENVENIDOS(as)</p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">Barber Studio Rodriguez</h2>
              <p className="text-xs text-zinc-400">
                Agenda rápida • Precios en USD y Bs. • Atención personalizada
              </p>
            </section>

            {/* Acceso / Sesión de 15 minutos */}
            <section className={`${glassCard} p-5 space-y-4`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-sm uppercase tracking-wider text-zinc-200">
                  Acceso del Cliente
                </h3>
                {activeSession ? (
                  <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                    Sesión activa: {remainingFormatted}
                  </span>
                ) : (
                  <span className="text-xs px-2.5 py-1 rounded-full bg-white/10 text-zinc-300">
                    Duración máx. 15 min
                  </span>
                )}
              </div>

              {activeSession ? (
                <div className="flex flex-wrap items-center justify-between gap-3 bg-black/30 p-3.5 rounded-xl border border-white/10">
                  <div className="text-xs space-y-0.5">
                    <p className="font-medium text-white">{activeSession.name}</p>
                    <p className="text-zinc-400">{activeSession.email} {activeSession.phone ? `• ${activeSession.phone}` : ""}</p>
                  </div>
                  <button
                    onClick={() => {
                      setAuthForm({ name: activeSession.name, phone: activeSession.phone, email: activeSession.email });
                      setState((prev) => ({ ...prev, clientSession: null }));
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs bg-white/10 hover:bg-white/20"
                  >
                    Cerrar sesión
                  </button>
                </div>
              ) : (
                <form onSubmit={handleVerifyLogin} className="space-y-3 text-sm">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      placeholder="Tu nombre"
                      value={authForm.name}
                      onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                      className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 focus:outline-none focus:border-amber-300/60"
                    />
                    <input
                      type="tel"
                      placeholder="Teléfono"
                      value={authForm.phone}
                      onChange={(e) => setAuthForm({ ...authForm, phone: e.target.value })}
                      className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 focus:outline-none focus:border-amber-300/60"
                    />
                    <input
                      type="email"
                      placeholder="Correo electrónico"
                      value={authForm.email}
                      onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                      className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 focus:outline-none focus:border-amber-300/60"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleSendCode}
                      className="px-3.5 py-2 rounded-xl text-xs font-medium bg-white/15 hover:bg-white/25 border border-white/15"
                    >
                      Enviar código (correo + respaldo)
                    </button>
                    <input
                      type="text"
                      placeholder="Código de 6 dígitos"
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value)}
                      className="flex-1 min-w-[140px] px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs focus:outline-none focus:border-amber-300/60"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl text-xs font-semibold bg-amber-300 text-zinc-950 hover:bg-amber-200"
                    >
                      Ingresar
                    </button>
                  </div>
                  {authNotice && <p className="text-xs text-amber-200/90">{authNotice}</p>}
                </form>
              )}
            </section>

            {/* Catálogo de Servicios */}
            <section className={`${glassCard} p-5 space-y-3`}>
              <h3 className="font-semibold text-sm uppercase tracking-wider text-zinc-200">Servicios</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {state.services.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => setBooking({ ...booking, serviceId: s.id })}
                    className={`cursor-pointer p-4 rounded-xl border transition ${
                      booking.serviceId === s.id
                        ? "border-amber-300/70 bg-amber-300/10"
                        : "border-white/10 bg-black/30 hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-semibold text-sm">{s.name}</p>
                      <span className="text-sm font-bold text-amber-300">${s.priceUSD}</span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1">Bs. {toBs(s.priceUSD)} • {s.durationMin} min</p>
                    <p className="text-xs text-zinc-300/80 mt-2">{s.desc}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Agenda */}
            <section className={`${glassCard} p-5 space-y-3`}>
              <h3 className="font-semibold text-sm uppercase tracking-wider text-zinc-200">Agendar Cita</h3>
              <form onSubmit={handleBookAppointment} className="space-y-3 text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    value={booking.serviceId}
                    onChange={(e) => setBooking({ ...booking, serviceId: e.target.value })}
                    className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                  >
                    {state.services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} (${s.priceUSD} / Bs.{toBs(s.priceUSD)})
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    min={todayStr}
                    value={booking.date}
                    onChange={(e) => setBooking({ ...booking, date: e.target.value })}
                    className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                  />
                  <select
                    value={booking.time}
                    onChange={(e) => setBooking({ ...booking, time: e.target.value })}
                    className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                  >
                    {TIME_SLOTS.map((slot) => (
                      <option key={slot} value={slot} disabled={takenSlots.has(slot)}>
                        {slot} {takenSlots.has(slot) ? "(Ocupado)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200"
                >
                  Confirmar Cita
                </button>
                {bookingMsg && <p className="text-xs text-emerald-300">{bookingMsg}</p>}
              </form>
            </section>

            {/* Carrusel Cortes Recientes del Día */}
            <section className={`${glassCard} p-5 space-y-3`}>
              <h3 className="font-semibold text-sm uppercase tracking-wider text-zinc-200">
                Cortes recientes del día
              </h3>
              <div className="flex gap-3 overflow-x-auto pb-2">
                {state.cuts.map((cut) => (
                  <div
                    key={cut.id}
                    className="min-w-[210px] rounded-xl overflow-hidden border border-white/15 bg-black/40 shrink-0"
                  >
                    <img src={cut.img} alt={cut.title} className="h-36 w-full object-cover" />
                    <div className="p-2.5">
                      <p className="text-xs font-semibold">{cut.title}</p>
                      <p className="text-[11px] text-zinc-400">{cut.date}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Reseñas */}
            <section className={`${glassCard} p-5 space-y-4`}>
              <h3 className="font-semibold text-sm uppercase tracking-wider text-zinc-200">Reseñas</h3>
              <div className="space-y-2.5">
                {state.reviews.map((rev) => (
                  <div key={rev.id} className="p-3 rounded-xl bg-black/30 border border-white/10 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="font-semibold text-white">{rev.author}</span>
                      <span className="text-amber-300">{"★".repeat(rev.rating)}</span>
                    </div>
                    <p className="text-zinc-300">{rev.comment}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddReview} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                <input
                  type="text"
                  placeholder="Tu nombre"
                  value={newReview.author}
                  onChange={(e) => setNewReview({ ...newReview, author: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                />
                <select
                  value={newReview.rating}
                  onChange={(e) => setNewReview({ ...newReview, rating: Number(e.target.value) })}
                  className="px-3 py-2 rounded-xl bg-black/50 border border-white/15"
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} estrellas
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Escribe tu reseña"
                  value={newReview.comment}
                  onChange={(e) => setNewReview({ ...newReview, comment: e.target.value })}
                  className="sm:col-span-2 px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                />
                <button
                  type="submit"
                  className="sm:col-span-4 px-4 py-2 rounded-xl font-semibold bg-white/15 hover:bg-white/25"
                >
                  Publicar reseña
                </button>
              </form>
            </section>
          </>
        ) : !adminUnlocked ? (
          /* Bloqueo PIN Admin */
          <section className={`${glassCard} p-6 max-w-sm mx-auto space-y-4 text-center`}>
            <h2 className="text-lg font-semibold">Panel Administrativo</h2>
            <p className="text-xs text-zinc-400">Ingresa tu PIN de 4 dígitos</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (pinInput === ADMIN_PIN) {
                  setAdminUnlocked(true);
                  setPinError("");
                } else {
                  setPinError("PIN incorrecto.");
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
                className="w-full text-center tracking-[0.5em] text-lg px-4 py-2.5 rounded-xl bg-black/50 border border-white/20"
              />
              {pinError && <p className="text-xs text-rose-400">{pinError}</p>}
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl text-xs font-semibold bg-amber-300 text-zinc-950"
              >
                Entrar al Panel
              </button>
            </form>
          </section>
        ) : (
          /* Panel Admin Desbloqueado */
          <section className={`${glassCard} p-5 space-y-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex flex-wrap gap-1.5">
                {[
                  ["citas", "Citas"],
                  ["clientes", "Clientes A-Z"],
                  ["fiados", "Fiados"],
                  ["finanzas", "BCV y 1%"],
                  ["personalizar", "Fotos/Fondo"],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setAdminTab(key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium ${
                      adminTab === key ? "bg-amber-300 text-zinc-950" : "bg-white/10 text-zinc-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                onClick={() => {
                  setAdminUnlocked(false);
                  setPinInput("");
                }}
                className="text-xs text-zinc-400 hover:text-white"
              >
                Bloquear
              </button>
            </div>

            {adminTab === "citas" && (
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold">Citas Registradas</h3>
                {state.appointments.length === 0 ? (
                  <p className="text-xs text-zinc-400">No hay citas aún.</p>
                ) : (
                  state.appointments.map((a) => (
                    <div
                      key={a.id}
                      className="p-3 rounded-xl bg-black/35 border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-white">
                          {a.clientName} • {a.serviceName} (${a.priceUSD})
                        </p>
                        <p className="text-zinc-400">
                          {a.date} a las {a.time} • Estado: <span className="text-amber-300">{a.status}</span>
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => updateAppointmentStatus(a.id, "completada")}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                        >
                          Completada
                        </button>
                        <button
                          onClick={() => updateAppointmentStatus(a.id, "fiado")}
                          className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-400/30"
                        >
                          Fiado
                        </button>
                        <button
                          onClick={() => updateAppointmentStatus(a.id, "cancelada")}
                          className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-400/30"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {adminTab === "clientes" && (
              <div className="space-y-3">
                <input
                  type="text"
                  placeholder="Buscar cliente por nombre o correo..."
                  value={searchClient}
                  onChange={(e) => setSearchClient(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs"
                />
                {sortedClients.length === 0 ? (
                  <p className="text-xs text-zinc-400">Sin clientes registrados todavía.</p>
                ) : (
                  sortedClients.map((c, i) => (
                    <div key={i} className="p-3 rounded-xl bg-black/35 border border-white/10 text-xs space-y-1">
                      <div className="flex justify-between">
                        <span className="font-semibold text-white">{c.name}</span>
                        <span className="text-amber-300 font-semibold">
                          Gastado: ${Number(c.totalSpentUSD || 0).toFixed(2)} (Bs. {toBs(c.totalSpentUSD)})
                        </span>
                      </div>
                      <p className="text-zinc-400">{c.email} {c.phone ? `• ${c.phone}` : ""}</p>
                      <p className="text-zinc-300">Visitas: {(c.visits || []).length}</p>
                    </div>
                  ))
                )}
              </div>
            )}

            {adminTab === "fiados" && (
              <div className="space-y-4">
                <form onSubmit={handleAddFiado} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                  <input
                    type="text"
                    placeholder="Nombre cliente"
                    value={fiadoForm.clientName}
                    onChange={(e) => setFiadoForm({ ...fiadoForm, clientName: e.target.value })}
                    className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                  />
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Monto USD ($)"
                    value={fiadoForm.amountUSD}
                    onChange={(e) => setFiadoForm({ ...fiadoForm, amountUSD: e.target.value })}
                    className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                  />
                  <input
                    type="text"
                    placeholder="Detalle / corte"
                    value={fiadoForm.note}
                    onChange={(e) => setFiadoForm({ ...fiadoForm, note: e.target.value })}
                    className="sm:col-span-2 px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-4 py-2 rounded-xl font-semibold bg-amber-300 text-zinc-950"
                  >
                    Registrar Fiado
                  </button>
                </form>

                <p className="text-xs text-amber-300">
                  Pendiente por cobrar: ${pendingFiadosUSD.toFixed(2)} (Bs. {toBs(pendingFiadosUSD)})
                </p>

                <div className="space-y-2">
                  {state.fiados.map((f) => (
                    <div
                      key={f.id}
                      className="p-3 rounded-xl bg-black/35 border border-white/10 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-white">
                          {f.clientName} — ${Number(f.amountUSD).toFixed(2)} (Bs. {toBs(f.amountUSD)})
                        </p>
                        <p className="text-zinc-400">{f.note} • {f.date}</p>
                      </div>
                      {f.paid ? (
                        <span className="text-emerald-300 font-medium">Pagado</span>
                      ) : (
                        <button
                          onClick={() => handlePayFiado(f.id)}
                          className="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                        >
                          Marcar Pagado
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {adminTab === "finanzas" && (
              <div className="space-y-4 text-xs">
                <div className="flex flex-wrap items-end gap-2">
                  <div className="flex-1 min-w-[160px]">
                    <label className="block text-zinc-400 mb-1">Tasa BCV (Bs. por $1)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={bcvInput}
                      onChange={(e) => setBcvInput(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                    />
                  </div>
                  <button
                    onClick={() => {
                      const val = parseFloat(bcvInput);
                      if (!isNaN(val) && val > 0) {
                        setState((prev) => ({ ...prev, bcvRate: val }));
                      }
                    }}
                    className="px-4 py-2 rounded-xl font-semibold bg-amber-300 text-zinc-950"
                  >
                    Actualizar Tasa
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-4 rounded-xl bg-black/35 border border-white/10 space-y-1">
                    <p className="text-zinc-400">Ingresos Completados</p>
                    <p className="text-lg font-bold text-white">${completedIncomeUSD.toFixed(2)}</p>
                    <p className="text-zinc-400">Bs. {toBs(completedIncomeUSD)}</p>
                  </div>
                  <div className="p-4 rounded-xl bg-black/35 border border-amber-300/30 space-y-1">
                    <p className="text-amber-300">Comisión Automática (1%)</p>
                    <p className="text-lg font-bold text-amber-300">${commission1PercentUSD.toFixed(2)}</p>
                    <p className="text-zinc-400">Bs. {toBs(commission1PercentUSD)}</p>
                  </div>
                </div>
              </div>
            )}

            {adminTab === "personalizar" && (
              <div className="space-y-4 text-xs">
                <div className="space-y-2">
                  <p className="font-semibold text-white">Añadir foto a "Cortes recientes del día"</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Título del corte"
                      value={cutForm.title}
                      onChange={(e) => setCutForm({ ...cutForm, title: e.target.value })}
                      className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                    />
                    <input
                      type="url"
                      placeholder="URL de imagen (https://...)"
                      value={cutForm.img}
                      onChange={(e) => setCutForm({ ...cutForm, img: e.target.value })}
                      className="px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                    />
                  </div>
                  <button
                    onClick={() => {
                      if (!cutForm.title.trim() || !cutForm.img.trim()) return;
                      setState((prev) => ({
                        ...prev,
                        cuts: [
                          { id: "c_" + Date.now(), title: cutForm.title.trim(), date: "Hoy", img: cutForm.img.trim() },
                          ...prev.cuts,
                        ],
                      }));
                      setCutForm({ title: "", img: "" });
                    }}
                    className="px-4 py-2 rounded-xl font-semibold bg-white text-zinc-950"
                  >
                    Agregar Corte
                  </button>
                </div>

                <div className="space-y-2 border-t border-white/10 pt-3">
                  <p className="font-semibold text-white">Cambiar fondo de pantalla</p>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={bgInput}
                      onChange={(e) => setBgInput(e.target.value)}
                      placeholder="URL del fondo"
                      className="flex-1 px-3 py-2 rounded-xl bg-black/40 border border-white/15"
                    />
                    <button
                      onClick={() => {
                        if (bgInput.trim()) {
                          setState((prev) => ({ ...prev, bgImage: bgInput.trim() }));
                        }
                      }}
                      className="px-4 py-2 rounded-xl font-semibold bg-amber-300 text-zinc-950"
                    >
                      Aplicar Fondo
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}
      </main>

      <footer className="max-w-3xl mx-auto px-4 py-6 text-center text-xs text-zinc-500">
        Desarrollado por Swuit_Web
      </footer>
    </div>
  );
}
