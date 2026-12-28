"use client";

import React, { useEffect, useState, useRef, useCallback } from "react";
import { Video, Send, Eraser, Play, ExternalLink, HelpCircle, Plus } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageContext";
import { Badge, Button, Card, Input, LoadingState, PageHeader, Select } from "@/components/ui";
import { localizeMediumBadge, localizeStatus } from "@/lib/i18n";
import { shortDateTime } from "@/lib/utils";

interface LiveClassItem {
  id: string;
  title: string;
  description: string | null;
  roomCode: string;
  meetingUrl: string | null;
  scheduledAt: string;
  durationMin: number;
  medium?: string;
  status: string;
  teacherJoinedAt?: string | null;
  teacherEndedAt?: string | null;
  actualDurationMin?: number | null;
  batch: { name: string };
  subject: { name: string; color: string };
  teacher: { user: { fullName: string } };
}
interface ChatMsg {
  id: string;
  content: string;
  isDoubt: boolean;
  createdAt: string;
  user: { fullName: string; role: string };
}
interface RecordedItem {
  id: string;
  title: string;
  description: string | null;
  videoUrl: string;
  durationMin: number;
  subject: { name: string };
  teacher?: { user: { fullName: string } } | null;
}

export default function ClassroomPage() {
  return (
    <AppShell>
      <ClassroomInner />
    </AppShell>
  );
}

function ClassroomInner() {
  const { lang, t } = useLang();
  const [liveClasses, setLiveClasses] = useState<LiveClassItem[]>([]);
  const [recorded, setRecorded] = useState<RecordedItem[]>([]);
  const [activeClass, setActiveClass] = useState<LiveClassItem | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [chatText, setChatText] = useState("");
  const [isDoubt, setIsDoubt] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showSchedule, setShowSchedule] = useState(false);
  const [userRole, setUserRole] = useState("");
  const [catalog, setCatalog] = useState<{ batches: Array<{ id: string; name: string }>; subjects: Array<{ id: string; name: string }> }>({ batches: [], subjects: [] });
  const [newTitle, setNewTitle] = useState("");
  const [newBatch, setNewBatch] = useState("");
  const [newSubj, setNewSubj] = useState("");

  // Whiteboard canvas state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [penColor, setPenColor] = useState("#1E3A8A");
  const [penWidth, setPenWidth] = useState(3);
  const [wbSaved, setWbSaved] = useState("");

  const loadChat = useCallback(async (id: string) => {
    const res = await fetch(`/api/classroom/${id}/chat`);
    if (res.ok) {
      const d = await res.json();
      setMessages(d.messages || []);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const [clsRes, meRes, catRes] = await Promise.all([
      fetch("/api/classroom").then((r) => r.json()),
      fetch("/api/auth/me").then((r) => r.json()),
      fetch("/api/catalog").then((r) => r.json()),
    ]);
    const list: LiveClassItem[] = clsRes.liveClasses || [];
    setLiveClasses(list);
    setRecorded(clsRes.recordedClasses || []);
    setUserRole(meRes.user?.role || "");
    setCatalog({ batches: catRes.batches || [], subjects: catRes.subjects || [] });
    if (catRes.batches?.[0]) setNewBatch(catRes.batches[0].id);
    if (catRes.subjects?.[0]) setNewSubj(catRes.subjects[0].id);
    if (list[0]) {
      setActiveClass(list[0]);
      loadChat(list[0].id);
    }
    setLoading(false);
  }, [loadChat]);

  useEffect(() => {
    load();
  }, [load]);

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass || !chatText.trim()) return;
    const res = await fetch(`/api/classroom/${activeClass.id}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: chatText, isDoubt }),
    });
    if (res.ok) {
      setChatText("");
      setIsDoubt(false);
      loadChat(activeClass.id);
    }
  };

  const scheduleClass = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/classroom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: newTitle, batchId: newBatch, subjectId: newSubj, startNow: true }),
    });
    if (res.ok) {
      setNewTitle("");
      setShowSchedule(false);
      load();
    }
  };

  // Whiteboard drawing handlers
  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
    };
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const p = getPos(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = penWidth;
    ctx.lineCap = "round";
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const p = getPos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };
  const onUp = () => {
    drawingRef.current = false;
  };
  const clearBoard = () => {
    const c = canvasRef.current;
    const ctx = c?.getContext("2d");
    if (c && ctx) ctx.clearRect(0, 0, c.width, c.height);
  };
  const saveBoardSnapshot = async () => {
    if (!activeClass || !canvasRef.current) return;
    const dataUrl = canvasRef.current.toDataURL("image/png");
    await fetch(`/api/classroom/${activeClass.id}/whiteboard`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ strokes: [{ snapshot: dataUrl.slice(0, 2000), updatedAt: new Date().toISOString() }] }),
    });
    setWbSaved("Snapshot synced ✓");
    setTimeout(() => setWbSaved(""), 2500);
  };

  const canTeach = ["TEACHER", "SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"].includes(userRole);

  return (
    <>
      <PageHeader
        title={t("Live Online Classroom & Whiteboard", "लाइव ऑनलाइन क्लासरूम एवं व्हाइटबोर्ड")}
        description={t(
          "Launch Jitsi video rooms, collaborate on the interactive stylus whiteboard, raise live doubts, or watch recorded lectures.",
          "लाइव वीडियो कक्षा, इंटरएक्टिव व्हाइटबोर्ड, लाइव डाउट चैट और रिकॉर्ड की गई कक्षाएँ देखें।"
        )}
        actions={
          canTeach && (
            <Button size="sm" onClick={() => setShowSchedule(!showSchedule)}>
              <Plus className="h-4 w-4" /> {t("Schedule / Start Live Class", "लाइव कक्षा निर्धारित करें")}
            </Button>
          )
        }
      />

      {showSchedule && (
        <Card className="mb-6 p-5">
          <form onSubmit={scheduleClass} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Input required placeholder="Lecture title…" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} className="sm:col-span-2" />
            <Select value={newBatch} onChange={(e) => setNewBatch(e.target.value)}>
              {catalog.batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
            <div className="flex gap-2">
              <Select value={newSubj} onChange={(e) => setNewSubj(e.target.value)}>
                {catalog.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
              <Button type="submit" size="sm">Launch</Button>
            </div>
          </form>
        </Card>
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            {/* Active Whiteboard + Video Room Launcher */}
            <Card className="p-5 xl:col-span-8">
              {activeClass ? (
                <>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge variant={activeClass.status === "LIVE" ? "crimson" : "teal"}>{activeClass.status}</Badge>
                        <Badge variant="cobalt">{activeClass.subject.name}</Badge>
                        <span className="text-xs text-[var(--fg-muted)]">{activeClass.batch.name}</span>
                      </div>
                      <h2 className="mt-1.5 text-lg font-bold">{activeClass.title}</h2>
                      <p className="text-xs text-[var(--fg-muted)]">
                        {activeClass.teacher.user.fullName} · {shortDateTime(activeClass.scheduledAt)} ({activeClass.durationMin} min)
                        {activeClass.teacherJoinedAt && (
                          <span className="ml-2 font-mono text-emerald-700 dark:text-emerald-400">
                            · Joined {shortDateTime(activeClass.teacherJoinedAt)}
                            {activeClass.actualDurationMin !== null && activeClass.actualDurationMin !== undefined
                              ? ` · Taught ${activeClass.actualDurationMin} min`
                              : ""}
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {canTeach && activeClass.status !== "ENDED" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              const r = await fetch(`/api/classroom/${activeClass.id}/attendance`, {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ action: "JOIN" }),
                              });
                              if (r.ok) {
                                const d = await r.json();
                                setActiveClass(d.liveClass);
                                setLiveClasses((prev) => prev.map((c) => (c.id === d.liveClass.id ? d.liveClass : c)));
                              }
                            }}
                          >
                            Mark Joined / Start
                          </Button>
                          {activeClass.status === "LIVE" && (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={async () => {
                                const r = await fetch(`/api/classroom/${activeClass.id}/attendance`, {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ action: "END" }),
                                });
                                if (r.ok) {
                                  const d = await r.json();
                                  setActiveClass(d.liveClass);
                                  setLiveClasses((prev) => prev.map((c) => (c.id === d.liveClass.id ? d.liveClass : c)));
                                }
                              }}
                            >
                              End Class
                            </Button>
                          )}
                        </>
                      )}
                      {activeClass.meetingUrl && (
                        <a href={activeClass.meetingUrl} target="_blank" rel="noreferrer">
                          <Button size="sm">
                            <Video className="h-4 w-4" /> Join Video Room <ExternalLink className="h-3.5 w-3.5" />
                          </Button>
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Interactive Whiteboard Toolbar */}
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-muted)] px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[var(--fg-muted)]">Whiteboard:</span>
                      {["#1E3A8A", "#DC2626", "#059669", "#0F172A"].map((c) => (
                        <button
                          key={c}
                          onClick={() => setPenColor(c)}
                          className={`h-6 w-6 cursor-pointer rounded-full border-2 ${penColor === c ? "border-white ring-2 ring-blue-500" : "border-transparent"}`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                      <input type="range" min={1} max={10} value={penWidth} onChange={(e) => setPenWidth(Number(e.target.value))} className="w-20 accent-[#1E3A8A]" />
                    </div>
                    <div className="flex items-center gap-2">
                      {wbSaved && <span className="text-[11px] font-semibold text-emerald-600">{wbSaved}</span>}
                      <Button variant="ghost" size="sm" onClick={clearBoard}><Eraser className="h-3.5 w-3.5" /> Clear</Button>
                      {canTeach && <Button variant="outline" size="sm" onClick={saveBoardSnapshot}>Save Board</Button>}
                    </div>
                  </div>

                  <canvas
                    ref={canvasRef}
                    width={900}
                    height={420}
                    onPointerDown={onDown}
                    onPointerMove={onMove}
                    onPointerUp={onUp}
                    onPointerLeave={onUp}
                    className="w-full touch-none rounded-xl border border-[var(--border)] bg-white shadow-inner cursor-crosshair"
                  />
                </>
              ) : (
                <p className="p-10 text-center text-sm text-[var(--fg-muted)]">No live classes scheduled yet.</p>
              )}
            </Card>

            {/* Right: Schedule Selector + Live Doubt Chat */}
            <div className="flex flex-col gap-5 xl:col-span-4">
              <Card className="p-4">
                <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">{t("Sessions", "कक्षाएँ")}</p>
                <div className="space-y-2">
                  {liveClasses.map((lc) => (
                    <button
                      key={lc.id}
                      onClick={() => { setActiveClass(lc); loadChat(lc.id); }}
                      className={`w-full cursor-pointer rounded-xl border p-3 text-left transition-colors ${
                        activeClass?.id === lc.id ? "border-[#1E3A8A] bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30" : "border-[var(--border)] hover:bg-[var(--surface-muted)]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold">{lc.title}</span>
                        <Badge variant={lc.status === "LIVE" ? "crimson" : "neutral"}>{localizeStatus(lc.status, lang)}</Badge>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
                        {lc.subject.name} · {lc.batch.name} {lc.medium ? `· ${localizeMediumBadge(lc.medium, lang)}` : ""}
                      </p>
                    </button>
                  ))}
                </div>
              </Card>

              <Card className="flex flex-1 flex-col p-4">
                <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">{t("Live Chat & Doubt Queue", "लाइव चैट एवं प्रश्न/डाउट")}</p>
                <div className="mb-3 max-h-60 flex-1 space-y-2 overflow-y-auto pr-1">
                  {messages.map((m) => (
                    <div key={m.id} className={`rounded-xl p-2.5 text-xs ${m.isDoubt ? "border border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30" : "bg-[var(--surface-muted)]/60"}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[var(--fg)]">{m.user.fullName}</span>
                        {m.isDoubt && <Badge variant="amber"><HelpCircle className="h-3 w-3" /> {t("Doubt", "डाउट")}</Badge>}
                      </div>
                      <p className="mt-0.5 text-[var(--fg-muted)]">{m.content}</p>
                    </div>
                  ))}
                </div>
                <form onSubmit={sendChat} className="space-y-2">
                  <div className="flex gap-2">
                    <Input value={chatText} onChange={(e) => setChatText(e.target.value)} placeholder={t("Ask a question or post a note…", "प्रश्न पूछें या संदेश लिखें…")} className="h-9 text-xs" />
                    <Button type="submit" size="sm"><Send className="h-3.5 w-3.5" /></Button>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[var(--fg-muted)]">
                    <input type="checkbox" checked={isDoubt} onChange={(e) => setIsDoubt(e.target.checked)} className="h-3.5 w-3.5 accent-amber-500" />
                    <span>{t("Mark as academic doubt", "इसे डाउट के रूप में चिह्नित करें")}</span>
                  </label>
                </form>
              </Card>
            </div>
          </div>

          {/* Recorded Lecture Library */}
          <div className="mt-8">
            <h2 className="mb-4 font-display text-lg font-bold text-[var(--fg)]">{t("Recorded Lecture Library", "रिकॉर्ड की गई कक्षाएँ")}</h2>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {recorded.map((rec) => (
                <Card key={rec.id} className="overflow-hidden">
                  <div className="relative bg-slate-900">
                    <video controls preload="metadata" className="aspect-video w-full object-cover">
                      <source src={rec.videoUrl} type="video/mp4" />
                    </video>
                  </div>
                  <div className="p-4">
                    <div className="flex items-center justify-between">
                      <Badge variant="cobalt">{rec.subject.name}</Badge>
                      <span className="flex items-center gap-1 text-[11px] text-[var(--fg-muted)]"><Play className="h-3 w-3" /> {rec.durationMin} {t("min", "मिनट")}</span>
                    </div>
                    <h3 className="mt-2 text-sm font-bold">{rec.title}</h3>
                    <p className="mt-1 text-xs text-[var(--fg-muted)]">{rec.teacher?.user.fullName ?? t("Faculty", "शिक्षक")} · {rec.description}</p>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  );
}
