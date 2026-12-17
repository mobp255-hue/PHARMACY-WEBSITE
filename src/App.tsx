import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float } from "@react-three/drei";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import {
  ArrowDown, ArrowRight, ArrowUpRight, AudioLines, BadgeCheck, Bell, BookOpen,
  CalendarClock, Check, CheckCircle2, ChevronDown, ChevronRight, Clock3, Headphones,
  Leaf, LockKeyhole, LogIn, Menu, MessageCircle, Pill, Plus, Send, ShieldCheck,
  Sparkles as SparklesIcon, Stethoscope, Video, X, Upload, Image as ImageIcon,
  LogOut, Settings2, Trash2, UserRound, HeartPulse, Microscope, PhoneCall, MapPin, Mail, Phone
} from "lucide-react";
import * as THREE from "three";
const heroPharmacyImage = "https://images.unsplash.com/photo-1580281657527-47f249e8f4df?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=85&w=1600";

type User = { id: string; name: string; age: number | null; isAdmin: boolean };
type Post = { id: string; title: string; body: string; kind: "news" | "announcement"; mediaType: string | null; mediaUrl: string | null; createdAt: string };
type DayHours = { day: string; open: string | null; close: string | null; closed: boolean };
type Message = { id: string; userId: string; role: "customer" | "admin" | "assistant" | "user"; body: string; createdAt?: string };

async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has("content-type")) headers.set("content-type", "application/json");
  const response = await fetch(path, { credentials: "same-origin", ...options, headers });
  const data = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(data.error || "The request could not be completed.");
  return data as T;
}

const defaultHours: DayHours[] = [
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"
].map((day) => ({ day, open: null, close: null, closed: false }));

function Brand({ light = false }: { light?: boolean }) {
  return <a className={"brand" + (light ? " brand-light" : "")} href="#top" aria-label="Mudamburi Pharmacy home">
    <span className="brand-symbol" aria-hidden="true"><svg viewBox="0 0 48 48" width="30" height="30" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="M37.0137 8.99665C36.5522 8.73021 35.9628 8.87245 35.6737 9.32005L28.7745 20H32.6603L37.5725 10.4163C37.8155 9.94209 37.644 9.36059 37.1826 9.09415L37.0137 8.99665ZM34.9077 20L39.3523 11.3286C40.0815 9.90593 39.567 8.16141 38.1826 7.3621L38.0137 7.2646C36.6292 6.46529 34.8612 6.892 33.9937 8.23481L26.3934 20H8H6V22H7V25C7 30.7841 10.7775 35.6859 16 37.373V41C16 41.5523 16.4477 42 17 42H31C31.5523 42 32 41.5523 32 41V37.373C37.2222 35.6859 41 30.7841 41 25V22H42V20H40H34.9077ZM39 22H9V25C9 31.0751 13.9249 36 20 36H28C34.0751 36 39 31.0751 39 25V22ZM20 38H18V40H30V38H28H20Z"/></svg></span>
    <span className="brand-wordmark"><strong>MUDAMBURI</strong><small>PHARMACY & WELLNESS</small></span>
  </a>;
}

function LandingVideo() {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    // Try several published Pexels pharmacy clips so one unavailable asset
    // does not leave the hero without motion.
    const sources = [
      "https://videos.pexels.com/video-files/8657656/8657656-hd_1920_1080_25fps.mp4",
      "https://videos.pexels.com/video-files/8667842/8667842-hd_1920_1080_25fps.mp4",
      "https://videos.pexels.com/video-files/8657620/8657620-hd_1920_1080_25fps.mp4",
    ];
    let sourceIndex = 0;
    const playCurrent = () => { void video.play().catch(() => undefined); };
    const tryNextSource = () => {
      if (sourceIndex >= sources.length) return;
      video.src = sources[sourceIndex++];
      video.load();
    };
    video.addEventListener("loadeddata", playCurrent);
    video.addEventListener("error", tryNextSource);
    tryNextSource();
    return () => {
      video.removeEventListener("loadeddata", playCurrent);
      video.removeEventListener("error", tryNextSource);
    };
  }, []);
  return <video ref={videoRef} className="hero-video" autoPlay muted loop playsInline preload="auto" poster="https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=1920&q=80" aria-hidden="true" />;
}

function ContactHeroVideo() {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const sources = [
      "https://videos.pexels.com/video-files/8657656/8657656-hd_1920_1080_25fps.mp4",
      "https://videos.pexels.com/video-files/8667842/8667842-hd_1920_1080_25fps.mp4",
      "https://videos.pexels.com/video-files/8657620/8657620-hd_1920_1080_25fps.mp4",
    ];
    let sourceIndex = 0;
    const playWhenReady = () => { void video.play().catch(() => undefined); };
    const tryNextSource = () => {
      if (sourceIndex >= sources.length) return;
      video.src = sources[sourceIndex++];
      video.load();
    };
    video.addEventListener("canplay", playWhenReady);
    video.addEventListener("error", tryNextSource);
    tryNextSource();
    return () => {
      video.removeEventListener("canplay", playWhenReady);
      video.removeEventListener("error", tryNextSource);
    };
  }, []);
  return <video ref={videoRef} className="contact-hero-video" autoPlay muted loop playsInline preload="metadata"
    poster="https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=1920&q=85"
    aria-label="Pharmacy care video" />;
}

function CapsuleScene() {
  return <Canvas camera={{ position: [0, 0, 6.8], fov: 38 }} dpr={[1, 1.6]} gl={{ alpha: true, antialias: true }} className="hero-canvas">
    <CapsuleContents />
  </Canvas>;
}

function CapsuleContents() {
  const geometry = useMemo(() => new THREE.CapsuleGeometry(0.36, 0.92, 8, 20), []);
  const small = useMemo(() => new THREE.SphereGeometry(0.23, 32, 32), []);
  return <>
    <ambientLight intensity={1.2} />
    <directionalLight position={[5, 5, 6]} intensity={3.2} color="#fff5df" />
    <pointLight position={[-4, -2, 1]} intensity={2.5} color="#51c795" />
    <Float speed={1.3} rotationIntensity={0.42} floatIntensity={0.72}>
      <group rotation={[0.16, -0.35, -0.38]}>
        <mesh geometry={geometry} rotation={[0, 0, 0.8]} position={[0.1, 0.1, 0]}>
          <meshPhysicalMaterial color="#d8f2e4" roughness={0.22} metalness={0.05} clearcoat={0.8} />
        </mesh>
        <mesh geometry={geometry} rotation={[0, 0, -0.82]} position={[1.18, -0.48, -0.45]} scale={0.72}>
          <meshPhysicalMaterial color="#b8dfc7" roughness={0.2} metalness={0.08} clearcoat={0.9} />
        </mesh>
        <mesh geometry={geometry} rotation={[0.2, 0.5, 0.82]} position={[-1.12, 0.96, -0.65]} scale={0.52}>
          <meshPhysicalMaterial color="#d3b66d" roughness={0.24} metalness={0.48} clearcoat={0.7} />
        </mesh>
        <mesh geometry={small} position={[-1.48, -0.92, -0.2]} scale={0.3}>
          <meshStandardMaterial color="#89c6a6" metalness={0.2} roughness={0.3} />
        </mesh>
        <mesh geometry={small} position={[1.5, 0.95, 0.15]} scale={0.16}>
          <meshStandardMaterial color="#e0c57c" metalness={0.5} roughness={0.24} />
        </mesh>
      </group>
    </Float>
  </>;
}

function PharmacyScene() {
  return <Canvas camera={{ position: [0, 0, 6.5], fov: 38 }} dpr={[1, 1.5]} gl={{ alpha: true, antialias: true }} className="assistant-canvas">
    <PharmacyContents />
  </Canvas>;
}

function PharmacyContents() {
  const bottleGroup = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!bottleGroup.current) return;
    const t = clock.elapsedTime;
    bottleGroup.current.rotation.y = -0.24 + Math.sin(t * 0.32) * 0.22;
    bottleGroup.current.rotation.x = 0.02 + Math.sin(t * 0.21) * 0.025;
    bottleGroup.current.position.y = -0.05 + Math.sin(t * 0.72) * 0.055;
  });
  const capsule = useMemo(() => new THREE.CapsuleGeometry(0.16, 0.42, 8, 20), []);
  const tablet = useMemo(() => new THREE.CylinderGeometry(0.16, 0.16, 0.07, 40), []);
  const bottle = useMemo(() => new THREE.CylinderGeometry(0.48, 0.48, 1.55, 64, 1, false), []);
  const cap = useMemo(() => new THREE.CylinderGeometry(0.51, 0.51, 0.25, 64), []);
  const label = useMemo(() => new THREE.CylinderGeometry(0.486, 0.486, 0.62, 64, 1, true), []);
  const blister = useMemo(() => new THREE.BoxGeometry(1.48, 0.88, 0.075), []);
  return <>
    <ambientLight intensity={1.45} />
    <directionalLight position={[4, 5, 6]} intensity={3.1} color="#fff5df" />
    <pointLight position={[-4, 1, 2]} intensity={2.4} color="#b8ed38" />
    <pointLight position={[2, -3, 1]} intensity={1.8} color="#8ac7a0" />
    <Float speed={1.05} rotationIntensity={0.16} floatIntensity={0.35}>
      <group ref={bottleGroup} position={[-0.92, -0.05, 0]} rotation={[0.02, -0.24, -0.12]}>
        <mesh geometry={bottle} position={[0, 0, 0]}>
          <meshPhysicalMaterial color="#c77a28" roughness={0.2} metalness={0.05} clearcoat={0.9} transparent opacity={0.92} />
        </mesh>
        <mesh geometry={cap} position={[0, 0.91, 0]}>
          <meshStandardMaterial color="#f4f5e9" roughness={0.3} />
        </mesh>
        <mesh geometry={label} position={[0, -0.08, 0.012]}>
          <meshStandardMaterial color="#f8fbf2" roughness={0.68} />
        </mesh>
        <mesh position={[0, -0.08, 0.49]}>
          <boxGeometry args={[0.12, 0.42, 0.035]} />
          <meshStandardMaterial color="#5d9639" />
        </mesh>
        <mesh position={[0, -0.08, 0.51]}>
          <boxGeometry args={[0.38, 0.12, 0.035]} />
          <meshStandardMaterial color="#5d9639" />
        </mesh>
        <mesh position={[0, 0.55, 0]}>
          <cylinderGeometry args={[0.49, 0.49, 0.06, 48]} />
          <meshStandardMaterial color="#e5b66e" roughness={0.28} />
        </mesh>
      </group>
    </Float>
    <Float speed={1.35} rotationIntensity={0.24} floatIntensity={0.42}>
      <group position={[0.95, -0.62, 0.15]} rotation={[0.16, -0.18, -0.3]}>
        <mesh geometry={blister}>
          <meshPhysicalMaterial color="#dce8dd" metalness={0.68} roughness={0.26} clearcoat={0.8} />
        </mesh>
        {Array.from({ length: 8 }, (_, i) => <group key={i} position={[-0.53 + (i % 4) * 0.35, i < 4 ? 0.2 : -0.2, 0.075]}>
          <mesh geometry={tablet} rotation={[Math.PI / 2, 0, 0]}>
            <meshPhysicalMaterial color={i % 3 === 0 ? "#b8ed38" : "#f7f8ef"} roughness={0.24} clearcoat={0.7} />
          </mesh>
          <mesh position={[0, 0, 0.045]}>
            <sphereGeometry args={[0.105, 24, 16]} />
            <meshPhysicalMaterial color={i % 3 === 0 ? "#b8ed38" : "#f7f8ef"} roughness={0.24} />
          </mesh>
        </group>)}
      </group>
    </Float>
    <Float speed={1.7} rotationIntensity={0.55} floatIntensity={0.8}>
      <mesh geometry={capsule} position={[1.3, 0.95, 0.35]} rotation={[0.3, 0.2, -0.72]}>
        <meshPhysicalMaterial color="#b8ed38" roughness={0.2} clearcoat={1} />
      </mesh>
    </Float>
    <Float speed={1.2} rotationIntensity={0.45} floatIntensity={0.65}>
      <mesh geometry={capsule} position={[-0.12, 1.15, -0.5]} rotation={[0.5, 0.1, 0.9]} scale={0.7}>
        <meshPhysicalMaterial color="#f4f7e9" roughness={0.18} clearcoat={1} />
      </mesh>
    </Float>
  </>;
}

function Reveal({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const reduced = useReducedMotion();
  return <motion.div className={className} initial={reduced ? false : { opacity: 0, y: 26 }} whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, amount: 0.16 }} transition={{ duration: 0.72, delay, ease: [0.22, 1, 0.36, 1] }}>
    {children}
  </motion.div>;
}

function AuthModal({ onClose }: { onClose: () => void }) {
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <motion.div className="auth-card modal-card" initial={{ opacity: 0, y: 20, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
      <button className="icon-button close-button" onClick={onClose} aria-label="Close"><X size={20} /></button>
      <div className="auth-emblem"><LockKeyhole size={23} /></div>
      <p className="eyebrow">YOUR PRIVATE PHARMACY SPACE</p>
      <h2>Care that remembers <em>you.</em></h2>
      <p className="muted">Sign in to continue a personal conversation with the pharmacy team. We ask for your name and age only.</p>
      <a className="google-button" href="/api/auth/google"><GoogleMark /> Continue with Google <ArrowUpRight size={17} /></a>
      <p className="micro-copy">Google sign-in uses your basic profile name. We do not request your Google email address.</p>
      <div className="secure-note"><ShieldCheck size={15} /> Private account · Secure sign-in</div>
    </motion.div>
  </div>;
}

function GoogleMark() {
  return <svg viewBox="0 0 48 48" width="19" height="19" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z" />
    <path fill="#FF3D00" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20 20 0 0 0 24 44Z" />
    <path fill="#4CAF50" d="M12.6 27.6a12 12 0 0 1 0-7.2v-5.2H5.8a20 20 0 0 0 0 17.6l6.8-5.2Z" />
    <path fill="#1976D2" d="M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8A19.4 19.4 0 0 0 24 4 20 20 0 0 0 5.8 15.2l6.8 5.2C14.2 15.6 18.7 12 24 12Z" />
  </svg>;
}

function ProfileModal({ user, onSaved, onClose }: { user: User; onSaved: (user: User) => void; onClose: () => void }) {
  const [name, setName] = useState(user.name);
  const [age, setAge] = useState(user.age ? String(user.age) : "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true); setError("");
    try {
      const data = await api<{ user: User }>("/api/profile", { method: "POST", body: JSON.stringify({ name, age: Number(age) }) });
      onSaved(data.user); onClose();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save your profile."); }
    finally { setSaving(false); }
  }
  return <div className="modal-backdrop">
    <motion.form className="modal-card profile-card" onSubmit={submit} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
      <div className="auth-emblem"><UserRound size={24} /></div>
      <p className="eyebrow">ONE LAST STEP</p>
      <h2>Make it <em>personal.</em></h2>
      <p className="muted">Your Google profile supplied your name. Add your age to complete your account. We do not ask for an email, phone number or date of birth.</p>
      <label className="field-label">Your name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoComplete="name" /></label>
      <label className="field-label">Your age<input value={age} onChange={(e) => setAge(e.target.value)} type="number" min="13" max="120" required placeholder="Age in years" /></label>
      {error && <p className="form-error">{error}</p>}
      <button className="button button-primary full-button" type="submit" disabled={saving}>{saving ? "Saving…" : "Complete my profile"} <ArrowRight size={17} /></button>
      <p className="micro-copy">Accounts are available to people aged 13 and over. If you are under 18, involve a parent or guardian in medicine decisions.</p>
    </motion.form>
  </div>;
}

function AssistantPanel({ onClose }: { onClose: () => void }) {
  const [messages, setMessages] = useState<Message[]>([
    { id: "welcome", userId: "assistant", role: "assistant", body: "Hello. I’m the Mudamburi Pharmacy information assistant. Ask me about how medicines work, common side effects, storage or what to discuss with a pharmacist.\n\nI can share general information, but I can’t diagnose or prescribe." }
  ]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);
  async function send(event: FormEvent) {
    event.preventDefault();
    const value = draft.trim();
    if (!value || busy) return;
    const next = [...messages, { id: crypto.randomUUID(), userId: "you", role: "user" as const, body: value }];
    setMessages(next); setDraft(""); setBusy(true);
    try {
      const data = await api<{ reply: string }>("/api/assistant", {
        method: "POST",
        body: JSON.stringify({ messages: next.filter((m) => m.role === "user" || m.role === "assistant").map((m) => ({ role: m.role, content: m.body })) })
      });
      setMessages((old) => [...old, { id: crypto.randomUUID(), userId: "assistant", role: "assistant", body: data.reply }]);
    } catch (e) {
      setMessages((old) => [...old, { id: crypto.randomUUID(), userId: "assistant", role: "assistant", body: e instanceof Error ? e.message : "I’m temporarily unavailable." }]);
    } finally { setBusy(false); }
  }
  return <motion.aside className="side-panel" initial={{ x: 460 }} animate={{ x: 0 }} exit={{ x: 460 }} transition={{ type: "spring", damping: 30, stiffness: 250 }}>
    <div className="panel-heading"><div className="panel-avatar ai-avatar"><SparklesIcon size={20} /></div><div><strong>Pharmacy knowledge assistant</strong><small><span className="online-dot" /> AI information support</small></div><button className="icon-button" onClick={onClose} aria-label="Close assistant"><X /></button></div>
    <div className="panel-disclaimer"><ShieldCheck size={15} /> General medicine information, not a diagnosis or prescription.</div>
    <div className="conversation">
      {messages.map((message) => <div key={message.id} className={"message-row " + (message.role === "user" ? "message-own" : "")}>
        {message.role !== "user" && <div className="mini-avatar"><SparklesIcon size={14} /></div>}
        <div className="message-bubble"><span className="message-author">{message.role === "user" ? "You" : "Mudamburi assistant"}</span><p>{message.body}</p></div>
      </div>)}
      {busy && <div className="typing"><span /><span /><span /> Thinking carefully…</div>}
      <div ref={endRef} />
    </div>
    <form className="composer" onSubmit={send}>
      <textarea value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask a medicine question…" rows={2} maxLength={2200} />
      <button className="send-button" type="submit" disabled={busy || !draft.trim()} aria-label="Send question"><Send size={18} /></button>
    </form>
    <p className="panel-footnote">Chat messages are stored for continuity. Do not share ID numbers, payment details or information that is not needed for your question.</p>
  </motion.aside>;
}

function LiveChatPanel({ user, onClose, threadId, adminMode = false, inline = false }: {
  user: User | null; onClose: () => void; threadId?: string; adminMode?: boolean; inline?: boolean;
}) {
  const [activeId, setActiveId] = useState(threadId ?? "");
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("Connecting securely…");
  const [error, setError] = useState("");
  const socketRef = useRef<WebSocket | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!user || user.age === null) return;
    let cancelled = false;
    let socket: WebSocket | null = null;
    async function connect() {
      try {
        const detail = adminMode && threadId
          ? await api<{ threadId: string; messages: Message[] }>("/api/admin/chat/" + threadId)
          : await api<{ threadId: string; messages: Message[] }>("/api/chat/thread");
        if (cancelled) return;
        setActiveId(detail.threadId); setMessages(detail.messages ?? []);
        const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";
        socket = new WebSocket(scheme + "//" + window.location.host + (adminMode ? "/api/chat/ws/" : "/api/chat/ws/") + detail.threadId);
        socketRef.current = socket;
        socket.onopen = () => setStatus("Connected · Messages are private");
        socket.onmessage = (event) => {
          try {
            const incoming = JSON.parse(event.data) as Message;
            if (!incoming.id) return;
            setMessages((old) => old.some((item) => item.id === incoming.id) ? old : [...old, incoming]);
          } catch { /* Ignore malformed socket messages. */ }
        };
        socket.onclose = () => setStatus("Connection closed · Reopen chat to reconnect");
        socket.onerror = () => setStatus("Connection interrupted · Please try again");
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Unable to open this chat.");
        setStatus("Not connected");
      }
    }
    connect();
    return () => { cancelled = true; socket?.close(); socketRef.current = null; };
  }, [user?.id, user?.age, threadId, adminMode]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);
  function send(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || socketRef.current?.readyState !== WebSocket.OPEN) return;
    socketRef.current.send(JSON.stringify({ body }));
    setDraft("");
  }
  if (!user) return <div className={inline ? "inline-chat-empty" : "side-panel"}><div className="panel-heading"><strong>Private pharmacist chat</strong><button className="icon-button" onClick={onClose}><X /></button></div><div className="empty-chat"><MessageCircle size={32} /><h3>Sign in to begin</h3><p>Your personal conversation is available after secure Google sign-in.</p></div></div>;
  if (user.age === null) return <div className={inline ? "inline-chat-empty" : "side-panel"}><div className="empty-chat"><UserRound size={32} /><h3>Complete your profile</h3><p>Add your age before starting a private consultation.</p></div></div>;
  const shellClass = inline ? "inline-chat" : "side-panel";
  return <div className={shellClass}>
    <div className="panel-heading"><div className="panel-avatar"><Stethoscope size={19} /></div><div><strong>{adminMode ? "Customer conversation" : "Pharmacy team chat"}</strong><small><span className="online-dot" /> {status}</small></div>{!inline && <button className="icon-button" onClick={onClose} aria-label="Close chat"><X /></button>}</div>
    <div className="human-chat-note"><Headphones size={16} /> {adminMode ? "Reply as the pharmacy administrator." : "Messages are saved to your account so the conversation can continue. A member of the pharmacy team will reply here; availability depends on staff hours."}</div>
    <div className="conversation">
      {!messages.length && <div className="chat-intro"><div className="chat-intro-icon"><MessageCircle /></div><strong>Your conversation starts here.</strong><p>Tell the team what you need help with. Please avoid sharing ID numbers or payment information.</p></div>}
      {messages.map((message) => <div key={message.id} className={"message-row " + (message.userId === user.id ? "message-own" : "")}>
        <div className="message-bubble"><span className="message-author">{message.userId === user.id ? "You" : message.role === "admin" ? "Pharmacy team" : "Customer"}</span><p>{message.body}</p></div>
      </div>)}
      {error && <p className="form-error">{error}</p>}
      <div ref={endRef} />
    </div>
    <form className="composer" onSubmit={send}>
      <textarea value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Write a message…" rows={2} maxLength={1800} />
      <button className="send-button" type="submit" disabled={!draft.trim() || status.startsWith("Not") || status.startsWith("Connection")} aria-label="Send message"><Send size={18} /></button>
    </form>
  </div>;
}

function AdminPanel({ user, posts, hours, onClose, onRefresh }: {
  user: User; posts: Post[]; hours: DayHours[]; onClose: () => void; onRefresh: () => Promise<void>;
}) {
  const [tab, setTab] = useState<"overview" | "hours" | "publish" | "chats">("overview");
  const [workingHours, setWorkingHours] = useState<DayHours[]>(hours.length === 7 ? hours : defaultHours);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<"news" | "announcement">("news");
  const [media, setMedia] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [threads, setThreads] = useState<Array<{ id: string; customer_id: string; customer_name: string; status: string; last_message: string | null }>>([]);
  const [selectedThread, setSelectedThread] = useState("");
  async function saveHours() {
    setSaving(true); setNotice("");
    try { await api("/api/admin/hours", { method: "POST", body: JSON.stringify({ hours: workingHours }) }); setNotice("Opening hours published."); await onRefresh(); }
    catch (e) { setNotice(e instanceof Error ? e.message : "Could not save opening hours."); }
    finally { setSaving(false); }
  }
  async function publish(event: FormEvent) {
    event.preventDefault(); setSaving(true); setNotice("");
    try {
      let uploaded: { key: string; mediaType: string } | null = null;
      if (media) {
        const isVideo = media.type.startsWith("video/");
        const maxUploadBytes = (isVideo ? 100 : 24) * 1024 * 1024;
        if (media.size > maxUploadBytes) {
          throw new Error(isVideo ? "Videos must be 100 MB or smaller on the current media plan." : "Images and audio files must be 24 MB or smaller on the current media plan.");
        }
        const auth = await api<{ token: string; expire: number; signature: string; publicKey: string; folder: string }>(
          "/api/admin/upload-auth",
          { method: "POST", body: JSON.stringify({}) }
        );
        const form = new FormData();
        form.append("file", media);
        form.append("fileName", media.name);
        form.append("token", auth.token);
        form.append("expire", String(auth.expire));
        form.append("signature", auth.signature);
        form.append("publicKey", auth.publicKey);
        form.append("folder", auth.folder);
        form.append("useUniqueFileName", "true");
        form.append("overwriteFile", "false");
        const response = await fetch("https://upload.imagekit.io/api/v1/files", { method: "POST", body: form });
        const result = await response.json() as { fileId?: string; url?: string; message?: string; error?: { message?: string } };
        if (!response.ok || !result.fileId || !result.url) {
          throw new Error(result.message ?? result.error?.message ?? "ImageKit could not upload this file.");
        }
        uploaded = {
          key: JSON.stringify({ provider: "imagekit", fileId: result.fileId, url: result.url }),
          mediaType: media.type
        };
      }
      await api("/api/admin/news", { method: "POST", body: JSON.stringify({ title, body, kind, mediaKey: uploaded?.key, mediaType: uploaded?.mediaType }) });
      setTitle(""); setBody(""); setMedia(null); setNotice(kind === "news" ? "News published." : "Announcement published."); await onRefresh();
    } catch (e) { setNotice(e instanceof Error ? e.message : "Could not publish this update."); }
    finally { setSaving(false); }
  }
  useEffect(() => {
    if (tab !== "chats") return;
    api<{ threads: typeof threads }>("/api/admin/chats").then((data) => setThreads(data.threads)).catch((e) => setNotice(e.message));
  }, [tab]);
  async function removePost(id: string) {
    if (!window.confirm("Remove this update and its uploaded media?")) return;
    try { await api("/api/admin/news/" + id, { method: "DELETE" }); await onRefresh(); }
    catch (e) { setNotice(e instanceof Error ? e.message : "Could not remove the post."); }
  }
  return <div className="modal-backdrop admin-backdrop">
    <motion.div className="admin-modal" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
      <div className="admin-topbar"><div><p className="eyebrow">MUDAMBURI PHARMACY</p><h2>Control <em>room.</em></h2><span className="admin-user"><ShieldCheck size={14} /> Sole administrator · {user.name}</span></div><button className="icon-button" onClick={onClose}><X /></button></div>
      <div className="admin-tabs">
        {([["overview","Overview"],["hours","Opening hours"],["publish","News & notices"],["chats","Live consultations"]] as const).map(([key,label]) =>
          <button key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>)}
      </div>
      {notice && <div className="admin-notice"><CheckCircle2 size={16} /> {notice}</div>}
      <div className="admin-content">
        {tab === "overview" && <div className="admin-overview">
          <div className="admin-stat"><span>Published updates</span><strong>{posts.length}</strong><small>News and announcements</small></div>
          <div className="admin-stat"><span>Opening hours</span><strong>{hours.some((d) => d.open && d.close) ? "Set" : "Pending"}</strong><small>Public hours are controlled here</small></div>
          <div className="admin-stat"><span>Account access</span><strong>1 admin</strong><small>Single administrator lock is active</small></div>
          <div className="admin-guide"><ShieldCheck /><div><strong>You control the public information.</strong><p>Only this administrator account can publish updates, upload media and change the opening schedule. Customers can create accounts to start private chats, but cannot post to the website.</p></div></div>
          <button className="button button-primary" onClick={() => setTab("publish")}>Publish an update <ArrowRight size={16} /></button>
        </div>}
        {tab === "hours" && <div className="hours-editor">
          <div className="section-intro"><h3>Opening hours</h3><p>These times appear on the public website after you publish them. Use local Zimbabwe time.</p></div>
          {workingHours.map((day,index) => <div className="hour-edit-row" key={day.day}>
            <strong>{day.day}</strong>
            <label className="time-input"><span>Opens</span><input type="time" disabled={day.closed} value={day.open ?? ""} onChange={(e) => setWorkingHours((old) => old.map((d,i) => i===index ? {...d,open:e.target.value || null}:d))} /></label>
            <label className="time-input"><span>Closes</span><input type="time" disabled={day.closed} value={day.close ?? ""} onChange={(e) => setWorkingHours((old) => old.map((d,i) => i===index ? {...d,close:e.target.value || null}:d))} /></label>
            <label className="closed-toggle"><input type="checkbox" checked={day.closed} onChange={(e) => setWorkingHours((old) => old.map((d,i) => i===index ? {...d,closed:e.target.checked,open:e.target.checked?null:d.open,close:e.target.checked?null:d.close}:d))} /> Closed</label>
          </div>)}
          <button className="button button-primary" onClick={saveHours} disabled={saving}>{saving ? "Publishing…" : "Save and publish hours"} <Check size={16} /></button>
        </div>}
        {tab === "publish" && <div className="publish-layout">
          <form className="publish-form" onSubmit={publish}>
            <div className="section-intro"><h3>Share an update</h3><p>Post a pharmacy announcement or news with a photo, short video or audio clip.</p></div>
            <label className="field-label">Post type<select value={kind} onChange={(e) => setKind(e.target.value as "news" | "announcement")}><option value="news">News</option><option value="announcement">Announcement</option></select></label>
            <label className="field-label">Headline<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required placeholder="Write a clear headline" /></label>
            <label className="field-label">Message<textarea value={body} onChange={(e) => setBody(e.target.value)} rows={5} maxLength={5000} placeholder="Share the details…" /></label>
            <label className="upload-zone"><Upload size={21} /><span>{media ? media.name : "Add media (optional)"}</span><small>JPG, PNG, WebP, MP4, WebM, MP3, M4A, OGG or WAV · images/audio max 24 MB, videos max 100 MB</small><input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,audio/mpeg,audio/mp4,audio/ogg,audio/wav" onChange={(e) => setMedia(e.target.files?.[0] ?? null)} /></label>
            <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Publishing…" : "Publish to website"} <ArrowUpRight size={16} /></button>
          </form>
          <div className="published-list"><h4>Recent posts</h4>{posts.length ? posts.map((post) => <div className="published-item" key={post.id}><div><strong>{post.title}</strong><small>{post.kind === "news" ? "News" : "Announcement"}</small></div><button className="icon-button danger-icon" onClick={() => removePost(post.id)} aria-label={"Delete "+post.title}><Trash2 size={16} /></button></div>) : <p className="muted">No posts published yet.</p>}</div>
        </div>}
        {tab === "chats" && <div className="admin-chat-grid">
          <div className="thread-list"><div className="section-intro"><h3>Customer conversations</h3><p>Open customer chats and reply in real time.</p></div>{threads.length ? threads.map((thread) => <button className={"thread-card " + (selectedThread === thread.id ? "selected" : "")} key={thread.id} onClick={() => setSelectedThread(thread.id)}><span className="thread-avatar">{thread.customer_name?.slice(0,1) || "C"}</span><span><strong>{thread.customer_name}</strong><small>{thread.last_message || "No messages yet"}</small></span><ChevronRight size={17} /></button>) : <p className="muted">No customer conversations yet.</p>}</div>
          <div>{selectedThread ? <LiveChatPanel user={user} threadId={selectedThread} adminMode inline onClose={() => setSelectedThread("")} /> : <div className="chat-select-empty"><MessageCircle size={28} /><strong>Select a conversation</strong><span>Choose a customer on the left to reply.</span></div>}</div>
        </div>}
      </div>
      <div className="admin-footer"><span><LockKeyhole size={14} /> Changes are saved to Cloudflare D1 and ImageKit.</span><button onClick={onClose}>Close dashboard</button></div>
    </motion.div>
  </div>;
}

function AdminSetupModal({ onClose, onComplete }: { onClose: () => void; onComplete: (user: User) => void }) {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try { await api("/api/admin/bootstrap", { method: "POST", body: JSON.stringify({ setupToken: token.trim() }) }); const data = await api<{ user: User }>("/api/me"); if (data.user) onComplete(data.user); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : "Administrator setup failed."); }
    finally { setBusy(false); }
  }
  return <div className="modal-backdrop"><form className="modal-card profile-card" onSubmit={submit}>
    <div className="auth-emblem"><ShieldCheck size={24} /></div><p className="eyebrow">ONE-TIME OWNER SETUP</p><h2>Claim the <em>admin seat.</em></h2>
    <p className="muted">Sign in with the Google account that should own the pharmacy website, then enter the one-time Cloudflare setup token. The database permits only one administrator.</p>
    <label className="field-label">One-time setup token<input type="password" value={token} onChange={(e) => setToken(e.target.value)} required autoComplete="off" autoCapitalize="off" spellCheck={false} /></label>
    {error && <p className="form-error">{error}</p>}
    <button className="button button-primary full-button" disabled={busy}>{busy ? "Verifying…" : "Claim administrator access"} <ArrowRight size={17} /></button>
    <button type="button" className="text-button" onClick={onClose}>Cancel</button>
  </form></div>;
}

function MediaPreview({ post }: { post: Post }) {
  if (!post.mediaUrl || !post.mediaType) return null;
  if (post.mediaType.startsWith("image/")) return <img className="post-media" src={post.mediaUrl} alt={post.title} loading="lazy" />;
  if (post.mediaType.startsWith("video/")) return <video className="post-media" src={post.mediaUrl} controls preload="metadata" />;
  if (post.mediaType.startsWith("audio/")) return <div className="audio-card"><AudioLines size={22} /><audio src={post.mediaUrl} controls preload="metadata" /></div>;
  return null;
}


function ContactPage() {
  const contacts = [
    { label: "Main telephone", value: "039 238 0575", href: "tel:+263392380575", icon: <Phone size={19} /> },
    { label: "WhatsApp", value: "0779 517 062", href: "https://wa.me/263779517062", icon: <MessageCircle size={19} /> },
    { label: "WhatsApp", value: "0773 231 962", href: "https://wa.me/263773231962", icon: <MessageCircle size={19} /> },
    { label: "WhatsApp", value: "0715 451 973", href: "https://wa.me/263715451973", icon: <MessageCircle size={19} /> },
  ];
  const mapQuery = encodeURIComponent("11129 Mudamburi Street, Chivi G.P, Chivi, Zimbabwe");
  const wellnessQuotes = [
    { quote: "Take care of your body. It’s the only place you have to live.", note: "A reminder to make your wellbeing a priority." },
    { quote: "Small healthy choices, made consistently, can make a meaningful difference.", note: "Build habits that support your everyday health." },
    { quote: "When it comes to your health, asking questions is a strength.", note: "Speak with a qualified healthcare professional when you need guidance." },
  ];
  return <main className="contact-page">
    <section className="contact-hero">
      <ContactHeroVideo />
      <div className="contact-hero-overlay" />
      <span className="eyebrow">YOUR HEALTH, OUR PRIORITY</span>
      <h1>We’re here for <em>your wellbeing.</em></h1>
      <p>Visit Mudamburi Pharmacy in Chivi, call our team, or send us a message. We’ll be glad to hear from you.</p>
      <span className="contact-hero-mark" aria-hidden="true"><ShieldCheck size={22} /></span>
    </section>
    <section className="contact-content">
      <div className="contact-details-card">
        <div className="contact-card-heading"><span className="contact-icon"><MapPin size={21} /></span><div><span className="eyebrow">VISIT US</span><h2>Find our pharmacy</h2></div></div>
        <address>11129 Mudamburi Street<br />Chivi G.P<br />Chivi, Zimbabwe</address>
        <a className="contact-map-link" href={`https://www.google.com/maps/search/?api=1&query=${mapQuery}`} target="_blank" rel="noreferrer">Open directions in Google Maps <ArrowUpRight size={16} /></a>
      </div>
      <div className="contact-details-card">
        <div className="contact-card-heading"><span className="contact-icon"><Phone size={21} /></span><div><span className="eyebrow">CALL OR MESSAGE</span><h2>Phone & WhatsApp</h2></div></div>
        <div className="contact-method-list">
          {contacts.map((item) => <a className="contact-method" href={item.href} key={item.value} target={item.label === "WhatsApp" ? "_blank" : undefined} rel={item.label === "WhatsApp" ? "noopener noreferrer" : undefined}>
            <span className="contact-method-icon">{item.icon}</span><span><small>{item.label}</small><strong>{item.value}</strong></span><ArrowUpRight className="contact-method-arrow" size={16} />
          </a>)}
        </div>
      </div>
      <div className="contact-details-card contact-email-card">
        <div className="contact-card-heading"><span className="contact-icon"><Mail size={21} /></span><div><span className="eyebrow">EMAIL US</span><h2>We’re one message away</h2></div></div>
        <a className="contact-email-link" href="mailto:mudamburipharm23@gmail.com">mudamburipharm23@gmail.com <ArrowUpRight size={16} /></a>
      </div>
      <section className="contact-map-card">
        <div className="contact-map-heading">
          <span className="contact-icon"><MapPin size={21} /></span>
          <div><span className="eyebrow">COME AND SEE US</span><h2>Find us in Chivi</h2><p>Use the map to explore the area or open Google Maps for directions.</p></div>
        </div>
        <iframe
          className="contact-google-map"
          title="Google Map showing the search area for Mudamburi Pharmacy, 11129 Mudamburi Street, Chivi, Zimbabwe"
          src={`https://www.google.com/maps?q=${mapQuery}&output=embed`}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
        <a className="contact-map-link" href={`https://www.google.com/maps/search/?api=1&query=${mapQuery}`} target="_blank" rel="noreferrer">View larger map & get directions <ArrowUpRight size={16} /></a>
      </section>
    </section>
    <section className="contact-wellness">
      <div className="contact-wellness-heading"><span className="eyebrow">A LITTLE REMINDER FROM US</span><h2>Healthy living starts with <em>small steps.</em></h2><p>Thoughts to inspire a healthier, more mindful day.</p></div>
      <div className="contact-quote-grid">
        {wellnessQuotes.map((item, index) => <article className="contact-quote-card" key={item.quote}>
          <span className="contact-quote-mark">“</span><p>{item.quote}</p><small>{item.note}</small>
        </article>)}
      </div>
    </section>
    <section className="contact-bottom">
      <h2>We look forward to hearing from you.</h2>
      <p>For medicine advice, please speak directly with a qualified pharmacist.</p>
    </section>
  </main>;
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [hours, setHours] = useState<DayHours[]>(defaultHours);
  const [loading, setLoading] = useState(true);
  const [authOpen, setAuthOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [notice, setNotice] = useState("");
  const [newsPage, setNewsPage] = useState(1);
  const reducedMotion = useReducedMotion();

  async function refreshContent() {
    const data = await api<{ posts: Post[]; hours: DayHours[] }>("/api/public/content");
    setPosts(data.posts ?? []);
    setHours(data.hours?.length === 7 ? data.hours : defaultHours);
  }
  async function refreshUser() {
    const data = await api<{ user: User | null }>("/api/me");
    setUser(data.user);
    return data.user;
  }
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("adminSetup") === "1") setSetupOpen(true);
    if (params.get("signedIn") === "1") setNotice("You’re signed in. Complete your profile to start a private chat.");
    Promise.all([refreshContent().catch(() => undefined), refreshUser().catch(() => null)]).finally(() => setLoading(false));
  }, []);
  useEffect(() => { if (user && user.age === null) setProfileOpen(true); }, [user?.id, user?.age]);
  async function logout() {
    try { await api("/api/auth/logout", { method: "POST" }); } catch { /* the cookie is cleared by the server when available */ }
    setUser(null); setAdminOpen(false); setChatOpen(false);
  }
  function openChat() {
    if (!user) { setAuthOpen(true); return; }
    if (user.age === null) { setProfileOpen(true); return; }
    setChatOpen(true);
  }
  const announced = posts.find((post) => post.kind === "announcement");
  const allNews = posts.filter((post) => post.kind === "news");
  const newsPageSize = 6;
  const newsPageCount = Math.max(1, Math.ceil(allNews.length / newsPageSize));
  const safeNewsPage = Math.min(newsPage, newsPageCount);
  const visibleNews = allNews.slice((safeNewsPage - 1) * newsPageSize, safeNewsPage * newsPageSize);
  useEffect(() => { if (newsPage > newsPageCount) setNewsPage(newsPageCount); }, [newsPage, newsPageCount]);
  const hoursReady = hours.every((day) => day.closed || (day.open && day.close));
  const isContactPage = window.location.pathname.replace(/\/+$/, "") === "/contact";
  const sectionHref = (id: string) => isContactPage ? `/#${id}` : `#${id}`;

  return <div className="site-shell" id="top">
    <div className="announcement-strip"><span className="strip-dot" />Thoughtful care. Clear answers. A healthier everyday.</div>
    <header className="site-header">
      <Brand />
      <nav className={"main-nav " + (mobileMenu ? "nav-open" : "")}>
        <a href={sectionHref("care")} onClick={() => setMobileMenu(false)}>Our care</a>
        <a href={sectionHref("assistant")} onClick={() => setMobileMenu(false)}>Medicine guide</a>
        <a href={sectionHref("updates")} onClick={() => setMobileMenu(false)}>Updates</a>
        <a href={sectionHref("hours")} onClick={() => setMobileMenu(false)}>Opening hours</a>
        <a href="/contact" onClick={() => setMobileMenu(false)} aria-current={isContactPage ? "page" : undefined}>Contact us</a>
      </nav>
      <div className="header-actions">
        {user ? <div className="signed-in"><span className="user-avatar">{user.name.slice(0,1).toUpperCase()}</span><span className="signed-name">{user.name}</span>{user.isAdmin && <button className="button button-admin" onClick={() => setAdminOpen(true)}><Settings2 size={15} /> Admin</button>}<button className="icon-button header-logout" title="Sign out" onClick={logout}><LogOut size={17} /></button></div>
          : <button className="button button-outline header-signin" onClick={() => setAuthOpen(true)}>Sign in <ArrowUpRight size={15} /></button>}
        <button className="button button-primary header-chat" onClick={openChat}>Talk to our team <MessageCircle size={16} /></button>
      </div>
      <button className="mobile-menu-button" onClick={() => setMobileMenu((v) => !v)} aria-label="Toggle navigation">{mobileMenu ? <X /> : <Menu />}</button>
    </header>

    {isContactPage ? <ContactPage /> : <main>
      <section className="hero-section">
        <LandingVideo />
        <div className="hero-video-overlay" />
        <div className="hero-glow hero-glow-one" /><div className="hero-glow hero-glow-two" />
        <div className="hero-content">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }} className="hero-copy">
            <div className="hero-kicker"><span className="kicker-line" /> YOUR HEALTH, HELD WITH CARE</div>
            <h1>Good health is built on <em>good care.</em></h1>
            <p className="hero-lede">A more thoughtful pharmacy experience. Clear medicine information, helpful people and a place to feel looked after.</p>
            <div className="hero-actions">
              <button className="button button-gold" onClick={openChat}>Speak with our team <ArrowRight size={17} /></button>
              <a className="quiet-link" href={sectionHref("care")}>Discover our approach <ArrowDown size={15} /></a>
            </div>
            <div className="hero-proof"><span className="proof-icon"><ShieldCheck size={16} /></span><span>Human support when it matters.<br /><strong>Helpful information, without the guesswork.</strong></span></div>
          </motion.div>
          <motion.div className="hero-art" initial={{ opacity: 0, scale: 0.88, rotate: -4 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: 1, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}>
            <div className="hero-art-ring ring-one" /><div className="hero-art-ring ring-two" />
            <div className="hero-art-orbit"><span /><span /><span /></div>
            <img className="hero-pharmacist-image" src={heroPharmacyImage} alt="A pharmacist selecting medicine from a pharmacy shelf" loading="eager" fetchPriority="high" />
            <div className="floating-label label-trust"><span className="floating-icon"><BadgeCheck size={17} /></span><span><strong>Care, considered.</strong><small>Every question matters.</small></span></div>
            <div className="floating-label label-ai"><span className="floating-icon floating-gold"><SparklesIcon size={17} /></span><span><strong>Medicine guidance</strong><small>Clear, helpful answers.</small></span></div>
          </motion.div>
        </div>
        <div className="hero-bottom"><span>PHARMACY, WITH A HUMAN TOUCH</span><span>SCROLL TO EXPLORE <ChevronDown size={14} /></span></div>
      </section>

      {announced && <section className="announcement-card"><span><Bell size={17} /> PHARMACY NOTICE</span><strong>{announced.title}</strong><p>{announced.body}</p></section>}

      <section className="intro-section section-pad" id="care">
        <Reveal className="section-heading"><span className="eyebrow">A LITTLE MORE PERSONAL</span><h2>Care that goes beyond <em>the counter.</em></h2><p>Healthcare feels better when information is clear and support is easy to reach. We are building a simpler way to connect with Mudamburi Pharmacy.</p></Reveal>
        <div className="care-grid">
          <Reveal className="care-card care-card-featured" delay={0.06}><div className="care-number">01 / PERSONAL SUPPORT</div><div className="care-icon"><Stethoscope size={23} /></div><h3>A real conversation.</h3><p>Start a private chat with the pharmacy team and keep your conversation in one place.</p><button className="arrow-action" onClick={openChat}>Start a conversation <ArrowUpRight size={17} /></button><div className="card-watermark"><MessageCircle /></div></Reveal>
          <Reveal className="care-card" delay={0.13}><div className="care-number">02 / MEDICINE CLARITY</div><div className="care-icon care-icon-soft"><Microscope size={22} /></div><h3>Understand your medicines.</h3><p>Explore medicine information, common side effects and useful questions to take to a pharmacist.</p><a className="arrow-action" href={sectionHref("assistant")}>Explore the guide <ArrowUpRight size={17} /></a></Reveal>
          <Reveal className="care-card" delay={0.2}><div className="care-number">03 / STAY INFORMED</div><div className="care-icon care-icon-gold"><Bell size={22} /></div><h3>Know what is happening.</h3><p>Find pharmacy announcements, helpful updates and the latest information shared by the team.</p><a className="arrow-action" href={sectionHref("updates")}>See latest updates <ArrowUpRight size={17} /></a></Reveal>
        </div>
      </section>

      <section className="assistant-section section-pad" id="assistant">
        <Reveal className="assistant-decoration"><div className="assistant-scene-glow" /><PharmacyScene /><span className="scene-caption">CARE • SCIENCE • WELLNESS</span></Reveal>
        <Reveal className="assistant-copy"><span className="eyebrow eyebrow-light">ASK. LEARN. FEEL INFORMED.</span><h2>Medicine questions deserve <em>thoughtful answers.</em></h2><p>Ask our AI pharmacy information assistant about how medicines work, medicine safety, common side effects and what to discuss with a pharmacist.</p><ul className="assistant-points"><li><CheckCircle2 size={17} /> Clear explanations, without unnecessary jargon</li><li><CheckCircle2 size={17} /> General information about medicine use and safety</li><li><CheckCircle2 size={17} /> Knows when to direct you to a human professional</li></ul><button className="button button-gold" onClick={() => setAssistantOpen(true)}>Ask the pharmacy assistant <ArrowUpRight size={17} /></button><small className="assistant-small">AI-generated information is not a diagnosis or prescription.</small></Reveal>
      </section>

      <section className="updates-section section-pad" id="updates">
        <Reveal className="section-topline"><div><span className="eyebrow">FROM THE PHARMACY</span><h2>News, notes & <em>good to know.</em></h2></div><span className="updates-side-note">Updates published by the pharmacy team</span></Reveal>
        {visibleNews.length ? <>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={safeNewsPage} className="news-grid" initial={reducedMotion ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={reducedMotion ? undefined : { opacity: 0, y: -10 }} transition={{ duration: reducedMotion ? 0 : 0.28, ease: "easeOut" }}>
              {visibleNews.map((post,index) => <motion.article key={post.id} className={"news-card news-card-" + index} layout initial={reducedMotion ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.14 }} transition={{ duration: reducedMotion ? 0 : 0.65, delay: reducedMotion ? 0 : index * 0.07, ease: [0.22, 1, 0.36, 1] }}>
                <div className="news-media">{post.mediaUrl ? <MediaPreview post={post} /> : <div className="news-placeholder"><div className="news-placeholder-mark"><Plus size={22} /></div><span>MUDAMBURI PHARMACY</span><small>Care, with clarity.</small></div>}</div>
                <div className="news-card-body"><span className="news-kind">{post.kind === "announcement" ? "ANNOUNCEMENT" : "PHARMACY NEWS"} <span>{new Date(post.createdAt).toLocaleDateString()}</span></span><h3>{post.title}</h3><p>{post.body || "An update from the Mudamburi Pharmacy team."}</p></div>
              </motion.article>)}
            </motion.div>
          </AnimatePresence>
          {newsPageCount > 1 && <nav className="news-pagination" aria-label="News pages">
            <button type="button" className="pagination-button" onClick={() => setNewsPage((page) => Math.max(1, page - 1))} disabled={safeNewsPage === 1} aria-label="Previous news page">Previous</button>
            <div className="pagination-pages">{Array.from({ length: newsPageCount }, (_, index) => index + 1).map((page) => <button type="button" key={page} className={"pagination-page" + (page === safeNewsPage ? " active" : "")} onClick={() => setNewsPage(page)} aria-label={"Go to news page " + page} aria-current={page === safeNewsPage ? "page" : undefined}>{page}</button>)}</div>
            <button type="button" className="pagination-button" onClick={() => setNewsPage((page) => Math.min(newsPageCount, page + 1))} disabled={safeNewsPage === newsPageCount} aria-label="Next news page">Next</button>
            <span className="pagination-status">Page {safeNewsPage} of {newsPageCount}</span>
          </nav>}
        </> : <div className="empty-updates"><div className="empty-icon"><BookOpen size={23} /></div><div><strong>Updates will appear here.</strong><p>When the pharmacy team shares news, announcements, photos, videos or audio, you will find them in this space.</p></div></div>}
      </section>

      <section className="hours-section section-pad" id="hours">
        <div className="hours-card">
          <Reveal className="hours-intro"><span className="eyebrow eyebrow-light">PLAN YOUR VISIT</span><h2>Here when you <em>need us.</em></h2><p>Our published opening schedule is kept up to date by the pharmacy administrator.</p><div className="hours-contact-hint"><Clock3 size={17} /><span>Times are shown in Zimbabwe time (CAT).</span></div></Reveal>
          <Reveal className="hours-table" delay={0.12}>
            <div className="hours-table-heading"><strong>Opening hours</strong><span className={hoursReady ? "hours-status-set" : "hours-status-pending"}><span />{hoursReady ? "Published schedule" : "Awaiting confirmation"}</span></div>
            {hours.map((day) => <div className="hours-row" key={day.day}><span>{day.day}</span><strong>{day.closed ? "Closed" : day.open && day.close ? day.open + " – " + day.close : "To be confirmed"}</strong></div>)}
            {!hoursReady && <p className="hours-pending-note">The pharmacy team has not published confirmed hours yet. Please message the team before visiting.</p>}
          </Reveal>
        </div>
      </section>

      <section className="closing-section section-pad">
        <Reveal className="closing-inner"><span className="closing-mark"><HeartPulse size={24} /></span><span className="eyebrow">WE ARE HERE TO HELP</span><h2>A better care experience starts with <em>a conversation.</em></h2><p>Have a question about a medicine or need to speak with the pharmacy team? Start here.</p><div className="closing-actions"><button className="button button-primary" onClick={openChat}>Chat with the pharmacy <MessageCircle size={16} /></button><button className="button button-outline" onClick={() => setAssistantOpen(true)}>Ask the AI assistant <SparklesIcon size={16} /></button></div></Reveal>
      </section>
    </main>}

    <footer className="site-footer"><div className="footer-main"><Brand light /><p>Thoughtful pharmacy care, clear medicine information and a simpler way to connect.</p><div className="footer-quick"><a href={sectionHref("care")}>Our care</a><a href={sectionHref("assistant")}>Medicine guide</a><a href={sectionHref("updates")}>Updates</a><a href={sectionHref("hours")}>Opening hours</a><a href="/contact">Contact us</a></div></div><div className="footer-bottom"><span>© {new Date().getFullYear()} Mudamburi Pharmacy. All rights reserved.</span><span className="footer-disclaimer">AI information is educational and does not replace professional care.</span><a href="/?adminSetup=1" className="staff-link">Staff access</a></div></footer>

    <div className="floating-actions"><button className="float-assistant" onClick={() => setAssistantOpen(true)} aria-label="Open AI pharmacy assistant"><SparklesIcon size={20} /></button><button className="float-chat" onClick={openChat} aria-label="Open pharmacy live chat"><MessageCircle size={21} /><span>Chat</span></button></div>

    <AnimatePresence>{authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}</AnimatePresence>
    <AnimatePresence>{assistantOpen && <><div className="panel-scrim" onClick={() => setAssistantOpen(false)} /><AssistantPanel onClose={() => setAssistantOpen(false)} /></>}</AnimatePresence>
    <AnimatePresence>{chatOpen && <><div className="panel-scrim" onClick={() => setChatOpen(false)} /><LiveChatPanel user={user} onClose={() => setChatOpen(false)} /></>}</AnimatePresence>
    <AnimatePresence>{profileOpen && user && user.age === null && <ProfileModal user={user} onSaved={setUser} onClose={() => setProfileOpen(false)} />}</AnimatePresence>
    <AnimatePresence>{adminOpen && user?.isAdmin && <AdminPanel user={user} posts={posts} hours={hours} onClose={() => setAdminOpen(false)} onRefresh={refreshContent} />}</AnimatePresence>
    <AnimatePresence>{setupOpen && <AdminSetupModal onClose={() => { setSetupOpen(false); history.replaceState({}, "", "/"); }} onComplete={setUser} />}</AnimatePresence>
    {notice && <motion.div className="toast-notice" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }}><CheckCircle2 size={17} />{notice}<button onClick={() => setNotice("")}><X size={15} /></button></motion.div>}
    {loading && <div className="page-loader"><div className="loader-mark"><Plus /></div><span>Preparing a little more care…</span></div>}
  </div>;
}

export default App;
