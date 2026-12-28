"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Users,
  IndianRupee,
  CalendarCheck2,
  Download,
  Plus,
  CheckCircle2,
  AlertCircle,
  X,
  Search,
  Trash2,
  Settings2,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, Input, LoadingState, PageHeader, Select, StatCard } from "@/components/ui";
import { SchoolStudentInvitesPanel } from "@/components/SchoolStudentInvitesPanel";

interface SchoolInfo {
  id: string;
  name: string;
  code: string;
  city: string | null;
  state: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  maxStudents: number;
  isActive: boolean;
  sessionName: string;
  defaultAnnualFee: number;
}

interface SchoolSummary {
  totalStudents: number;
  activeClasses: number;
  totalFeesCollected: number;
  totalFeesPending: number;
  collectionRatePct: number;
  overallAttendancePct: number;
  presentToday: number;
  absentToday: number;
  lateToday: number;
  selectedDate: string;
}

interface ClassRow {
  id: string;
  name: string;
  level: number;
  studentCount: number;
  batchCount: number;
  feesCollected: number;
  feesPending: number;
  paidCount: number;
  pendingCount: number;
  presentToday: number;
  absentToday: number;
  lateToday: number;
  attendancePct: number;
  collectionPct: number;
}

interface StudentRow {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  rollNumber: string;
  medium: string;
  classLevelId: string | null;
  className: string;
  batchName: string;
  parentName: string | null;
  parentPhone: string | null;
  attendanceTotal: number;
  attendancePresent: number;
  attendanceAbsent: number;
  attendanceLate: number;
  attendancePct: number;
  todayStatus: string | null;
  feesPaid: number;
  feesPending: number;
  feeStatus: "PAID" | "PARTIAL" | "PENDING" | "NO_FEE";
  avgScore: number | null;
}

interface PaymentRow {
  id: string;
  invoiceNumber: string;
  studentId: string | null;
  studentName: string;
  rollNumber: string;
  className: string;
  amount: number;
  currency: string;
  method: string;
  status: string;
  paidAt: string | null;
  notes: string | null;
  createdAt: string;
}

function formatINR(n: number) {
  return `₹${Number(n || 0).toLocaleString("en-IN")}`;
}

export default function SchoolProfilePage() {
  const params = useParams<{ id: string }>();
  const schoolId = String(params?.id || "");

  const [tab, setTab] = useState<"overview" | "students" | "fees" | "attendance" | "approvals">("overview");
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [school, setSchool] = useState<SchoolInfo | null>(null);
  const [summary, setSummary] = useState<SchoolSummary | null>(null);
  const [classes, setClasses] = useState<Array<{ id: string; name: string; level: number }>>([]);
  const [classWise, setClassWise] = useState<ClassRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [classFilter, setClassFilter] = useState("ALL");
  const [feeFilter, setFeeFilter] = useState("ALL");
  const [searchQ, setSearchQ] = useState("");
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attDraft, setAttDraft] = useState<Record<string, "PRESENT" | "ABSENT" | "LATE">>({});

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Modals
  const [feeModalOpen, setFeeModalOpen] = useState(false);
  const [feeStudentId, setFeeStudentId] = useState("");
  const [feeAmount, setFeeAmount] = useState("");
  const [feeMethod, setFeeMethod] = useState("UPI");
  const [feeStatus, setFeeStatus] = useState<"COMPLETED" | "PENDING">("COMPLETED");
  const [feeNotes, setFeeNotes] = useState("Tuition Fee");

  const [classFeeModalOpen, setClassFeeModalOpen] = useState(false);
  const [bulkClassId, setBulkClassId] = useState("");
  const [bulkAmount, setBulkAmount] = useState("");
  const [bulkNotes, setBulkNotes] = useState("Term 1 School Fee");

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editState, setEditState] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editDefaultFee, setEditDefaultFee] = useState("");

  const load = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        classLevelId: classFilter,
        feeStatus: feeFilter,
        q: searchQ,
        date: attDate,
      });
      const res = await fetch(`/api/admin/schools/${schoolId}?${qs.toString()}`);
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || "Could not load school profile.");
        return;
      }
      setSchool(d.school);
      setSummary(d.summary);
      setClasses(d.classes || []);
      setClassWise(d.classWise || []);
      setStudents(d.students || []);
      setPayments(d.payments || []);
      if (!bulkClassId && d.classes?.[0]) setBulkClassId(d.classes[0].id);

      // Initialize attendance draft for visible students
      const initAtt: Record<string, "PRESENT" | "ABSENT" | "LATE"> = {};
      for (const s of (d.students || []) as StudentRow[]) {
        if (s.todayStatus === "ABSENT" || s.todayStatus === "LATE" || s.todayStatus === "PRESENT") {
          initAtt[s.id] = s.todayStatus;
        } else {
          initAtt[s.id] = "PRESENT";
        }
      }
      setAttDraft(initAtt);
    } catch {
      setErr("Network error while loading school profile.");
    } finally {
      setLoading(false);
    }
  }, [schoolId, classFilter, feeFilter, searchQ, attDate, bulkClassId]);

  useEffect(() => {
    try {
      const qs = new URLSearchParams(window.location.search);
      const tParam = qs.get("tab");
      if (tParam === "approvals" || tParam === "students" || tParam === "fees" || tParam === "attendance") {
        setTab(tParam);
      }
    } catch {
      // ignore
    }
    if (schoolId) {
      fetch(`/api/admin/schools/${schoolId}/student-invites`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d && typeof d.pendingCount === "number") {
            setPendingApprovalsCount(d.pendingCount);
          }
        })
        .catch(() => {});
    }
    load();
  }, [load, schoolId]);

  const openFeeForStudent = (st?: StudentRow) => {
    setFeeStudentId(st?.id || students[0]?.id || "");
    setFeeAmount(
      st && st.feesPending > 0
        ? String(st.feesPending)
        : school?.defaultAnnualFee
        ? String(school.defaultAnnualFee)
        : ""
    );
    setFeeMethod("UPI");
    setFeeStatus("COMPLETED");
    setFeeNotes("School Tuition Fee");
    setFeeModalOpen(true);
  };

  const handleRecordFee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/schools/${schoolId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RECORD_FEE",
          studentId: feeStudentId,
          amount: Number(feeAmount),
          method: feeMethod,
          status: feeStatus,
          notes: feeNotes,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || "Could not record fee.");
        return;
      }
      setMsg(
        feeStatus === "COMPLETED"
          ? `Fee payment of ${formatINR(Number(feeAmount))} recorded (${d.payment.invoiceNumber}).`
          : `Pending fee invoice of ${formatINR(Number(feeAmount))} created (${d.payment.invoiceNumber}).`
      );
      setFeeModalOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleAssignClassFee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/schools/${schoolId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "GENERATE_CLASS_FEES",
          classLevelId: bulkClassId,
          amount: Number(bulkAmount),
          notes: bulkNotes,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || "Could not assign class fees.");
        return;
      }
      setMsg(`Assigned ${formatINR(Number(bulkAmount))} fee invoice to ${d.createdCount} student(s).`);
      setClassFeeModalOpen(false);
      setBulkAmount("");
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleMarkPaid = async (paymentId: string) => {
    setErr(null);
    const res = await fetch(`/api/admin/schools/${schoolId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "MARK_PAYMENT_PAID", paymentId, method: "UPI" }),
    });
    if (res.ok) {
      setMsg("Fee invoice marked as PAID.");
      await load();
    } else {
      const d = await res.json();
      setErr(d.error || "Failed to update payment.");
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (!confirm("Remove this fee entry?")) return;
    const res = await fetch(`/api/admin/schools/${schoolId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "DELETE_PAYMENT", paymentId }),
    });
    if (res.ok) {
      setMsg("Fee entry removed.");
      await load();
    }
  };

  const handleSaveAttendance = async () => {
    if (students.length === 0) return;
    setSaving(true);
    setErr(null);
    setMsg(null);
    try {
      const entries = students.map((s) => ({
        studentId: s.id,
        status: attDraft[s.id] || "PRESENT",
      }));
      const res = await fetch(`/api/admin/schools/${schoolId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "MARK_CLASS_ATTENDANCE",
          date: attDate,
          entries,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || "Could not save attendance.");
        return;
      }
      setMsg(`Attendance saved for ${d.saved} student(s) on ${attDate}.`);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleAssignClass = async (studentId: string, classLevelId: string) => {
    const res = await fetch(`/api/admin/schools/${schoolId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "ASSIGN_STUDENT_CLASS",
        studentId,
        classLevelId: classLevelId || null,
      }),
    });
    if (res.ok) {
      setMsg("Student class updated.");
      await load();
    }
  };

  const openEditSchool = () => {
    if (!school) return;
    setEditName(school.name);
    setEditCity(school.city || "");
    setEditState(school.state || "");
    setEditPhone(school.phone || "");
    setEditEmail(school.email || "");
    setEditDefaultFee(String(school.defaultAnnualFee || 0));
    setEditOpen(true);
  };

  const handleEditSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/schools/${schoolId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName,
          city: editCity,
          state: editState,
          phone: editPhone,
          email: editEmail,
          defaultAnnualFee: Number(editDefaultFee) || 0,
        }),
      });
      if (res.ok) {
        setMsg("School profile updated.");
        setEditOpen(false);
        await load();
      } else {
        const d = await res.json();
        setErr(d.error || "Update failed.");
      }
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = () => {
    if (!school) return;
    const header = ["Roll No", "Student Name", "Class", "Batch", "Parent Name", "Parent Phone", "Attendance %", "Fees Paid (INR)", "Fees Pending (INR)", "Fee Status"];
    const lines = students.map((s) =>
      [
        s.rollNumber,
        `"${s.fullName.replace(/"/g, '""')}"`,
        `"${s.className}"`,
        `"${s.batchName}"`,
        `"${s.parentName || ""}"`,
        s.parentPhone || "",
        `${s.attendancePct}%`,
        s.feesPaid,
        s.feesPending,
        s.feeStatus,
      ].join(",")
    );
    const csv = [header.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${school.code}_students_fees_attendance.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const feeBadgeVariant = (status: string) => {
    if (status === "PAID" || status === "COMPLETED") return "emerald";
    if (status === "PARTIAL") return "cobalt";
    if (status === "PENDING") return "amber";
    return "neutral";
  };

  if (loading && !school) {
    return (
      <AppShell>
        <LoadingState label="Loading school profile…" />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mb-3">
        <Link
          href="/admin/schools"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E3A8A] hover:underline dark:text-blue-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Schools
        </Link>
      </div>

      <PageHeader
        title={school?.name || "School Profile"}
        description={
          school
            ? `${school.code} · Session ${school.sessionName}${
                school.city || school.state
                  ? ` · ${[school.city, school.state].filter(Boolean).join(", ")}`
                  : ""
              }${school.phone ? ` · ${school.phone}` : ""}`
            : ""
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={openEditSchool}>
              <Settings2 className="h-3.5 w-3.5" /> Edit School
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" onClick={() => openFeeForStudent()}>
              <Plus className="h-3.5 w-3.5" /> Collect Fee
            </Button>
          </>
        }
      />

      {msg && (
        <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
          <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4" /> {msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="cursor-pointer"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {err && (
        <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          <span className="flex items-center gap-2"><AlertCircle className="h-4 w-4" /> {err}</span>
          <button type="button" onClick={() => setErr(null)} className="cursor-pointer"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {summary && (
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard label="Students" value={summary.totalStudents} sublabel={`${summary.activeClasses} classes active`} icon={<Users className="h-5 w-5" />} tone="cobalt" />
          <StatCard label="Attendance" value={`${summary.overallAttendancePct}%`} sublabel={`Today: ${summary.presentToday}P · ${summary.absentToday}A · ${summary.lateToday}L`} icon={<CalendarCheck2 className="h-5 w-5" />} tone="teal" />
          <StatCard label="Fees Collected" value={formatINR(summary.totalFeesCollected)} sublabel={`${summary.collectionRatePct}% collected`} icon={<IndianRupee className="h-5 w-5" />} tone="emerald" />
          <StatCard label="Fees Pending" value={formatINR(summary.totalFeesPending)} sublabel="Remaining dues" icon={<IndianRupee className="h-5 w-5" />} tone="amber" />
          <StatCard label="School Code" value={school?.code || "—"} sublabel={`Session ${school?.sessionName || "2026-27"}`} icon={<Building2 className="h-5 w-5" />} tone="default" />
        </div>
      )}

      {/* Tabs */}
      <div className="mb-5 flex flex-wrap gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5">
        {([
          { id: "overview", label: "Class-Wise Overview" },
          { id: "students", label: `Students (${students.length})` },
          { id: "fees", label: `Fee Collection (${payments.length})` },
          { id: "attendance", label: "Class Attendance" },
          {
            id: "approvals",
            label:
              pendingApprovalsCount > 0
                ? `Student Invites & Approvals (${pendingApprovalsCount})`
                : "Student Invites & Approvals",
          },
        ] as const).map((tItem) => (
          <button
            key={tItem.id}
            type="button"
            onClick={() => setTab(tItem.id)}
            className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
              tab === tItem.id
                ? "bg-[#1E3A8A] text-white"
                : tItem.id === "approvals" && pendingApprovalsCount > 0
                ? "bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-950/60 dark:text-amber-200"
                : "text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
            }`}
          >
            {tItem.label}
          </button>
        ))}
      </div>

      {/* TAB 1: CLASS-WISE OVERVIEW */}
      {tab === "overview" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card className="p-5">
              <h3 className="mb-4 text-sm font-bold text-[var(--fg)]">
                Fee Collection vs Pending by Class (₹)
              </h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={classWise}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val) => formatINR(Number(val))} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="feesCollected" name="Collected" fill="#059669" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="feesPending" name="Pending" fill="#d97706" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="mb-4 text-sm font-bold text-[var(--fg)]">
                Attendance % by Class
              </h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={classWise}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val) => `${val}%`} />
                    <Bar dataKey="attendancePct" name="Attendance %" fill="#1E3A8A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
              <h3 className="text-sm font-bold text-[var(--fg)]">Class-Wise Breakdown</h3>
              <Button size="sm" variant="outline" onClick={() => setClassFeeModalOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Assign Class Fee
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--surface-muted)]/60 text-[11px] uppercase text-[var(--fg-muted)]">
                  <tr>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3">Students</th>
                    <th className="px-4 py-3">Attendance %</th>
                    <th className="px-4 py-3">Today (P / A / L)</th>
                    <th className="px-4 py-3">Collected</th>
                    <th className="px-4 py-3">Pending</th>
                    <th className="px-4 py-3">Collection %</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {classWise.map((c) => (
                    <tr key={c.id} className="hover:bg-[var(--surface-muted)]/30">
                      <td className="px-4 py-3 font-bold text-[var(--fg)]">{c.name}</td>
                      <td className="px-4 py-3 font-mono">{c.studentCount}</td>
                      <td className="px-4 py-3">
                        <Badge variant={c.attendancePct >= 75 ? "emerald" : c.attendancePct > 0 ? "amber" : "neutral"}>
                          {c.attendancePct}%
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-[var(--fg-muted)]">
                        {c.presentToday} / {c.absentToday} / {c.lateToday}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                        {formatINR(c.feesCollected)}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-amber-700 dark:text-amber-300">
                        {formatINR(c.feesPending)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                            <div className="h-full rounded-full bg-emerald-600" style={{ width: `${c.collectionPct}%` }} />
                          </div>
                          <span className="font-mono text-[11px]">{c.collectionPct}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setClassFilter(c.id);
                            setTab("students");
                          }}
                        >
                          View Students
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: CLASS-WISE STUDENTS */}
      {tab === "students" && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2.5 border-b border-[var(--border)] p-4">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fg-muted)]" />
              <Input
                placeholder="Search student, roll no, parent…"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                className="h-9 pl-8 text-xs"
              />
            </div>
            <Select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="h-9 w-40 text-xs">
              <option value="ALL">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
              <option value="UNASSIGNED">Unassigned</option>
            </Select>
            <Select value={feeFilter} onChange={(e) => setFeeFilter(e.target.value)} className="h-9 w-36 text-xs">
              <option value="ALL">All Fee Status</option>
              <option value="PAID">Paid</option>
              <option value="PARTIAL">Partial</option>
              <option value="PENDING">Pending</option>
              <option value="NO_FEE">No Fee Entry</option>
            </Select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--surface-muted)]/60 text-[11px] uppercase text-[var(--fg-muted)]">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Parent / Phone</th>
                  <th className="px-4 py-3">Attendance</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3">Pending</th>
                  <th className="px-4 py-3">Fee Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {students.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-[var(--fg-muted)]">
                      No students match the selected filter.
                    </td>
                  </tr>
                ) : (
                  students.map((s) => (
                    <tr key={s.id} className="hover:bg-[var(--surface-muted)]/30">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[var(--fg)]">{s.fullName}</p>
                        <p className="font-mono text-[11px] text-[var(--fg-muted)]">{s.rollNumber} · {s.batchName}</p>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={s.classLevelId || ""}
                          onChange={(e) => handleAssignClass(s.id, e.target.value)}
                          className="h-7 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-xs font-medium"
                        >
                          <option value="">Unassigned</option>
                          {classes.map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-[var(--fg-muted)]">
                        <p>{s.parentName || "—"}</p>
                        <p className="font-mono text-[11px]">{s.parentPhone || s.phone || "—"}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={s.attendancePct >= 75 ? "emerald" : s.attendanceTotal > 0 ? "amber" : "neutral"}>
                          {s.attendancePct}%
                        </Badge>
                        {s.attendanceTotal > 0 && (
                          <span className="ml-1.5 text-[10px] text-[var(--fg-muted)]">
                            ({s.attendancePresent + s.attendanceLate}/{s.attendanceTotal})
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                        {formatINR(s.feesPaid)}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-amber-700 dark:text-amber-300">
                        {formatINR(s.feesPending)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={feeBadgeVariant(s.feeStatus)}>
                          {s.feeStatus.replace("_", " ")}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant="outline" onClick={() => openFeeForStudent(s)}>
                          <IndianRupee className="h-3 w-3" /> Collect
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 3: FEE COLLECTION LEDGER */}
      {tab === "fees" && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] p-4">
            <h3 className="text-sm font-bold text-[var(--fg)]">Fee Collection Ledger</h3>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setClassFeeModalOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Assign Class Fee
              </Button>
              <Button size="sm" onClick={() => openFeeForStudent()}>
                <Plus className="h-3.5 w-3.5" /> Record Payment
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--surface-muted)]/60 text-[11px] uppercase text-[var(--fg-muted)]">
                <tr>
                  <th className="px-4 py-3">Invoice</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Date / Notes</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-[var(--fg-muted)]">
                      No fee records yet. Use <strong>Record Payment</strong> or <strong>Assign Class Fee</strong> to start tracking.
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono text-[11px] font-semibold">{p.invoiceNumber}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[var(--fg)]">{p.studentName}</p>
                        <p className="font-mono text-[10px] text-[var(--fg-muted)]">{p.rollNumber}</p>
                      </td>
                      <td className="px-4 py-3">{p.className}</td>
                      <td className="px-4 py-3 font-mono font-bold text-[var(--fg)]">{formatINR(p.amount)}</td>
                      <td className="px-4 py-3 text-[var(--fg-muted)]">{p.method}</td>
                      <td className="px-4 py-3">
                        <Badge variant={feeBadgeVariant(p.status)}>{p.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-[var(--fg-muted)]">
                        <p>{new Date(p.paidAt || p.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p>
                        {p.notes && <p className="text-[10px]">{p.notes}</p>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {p.status === "PENDING" && (
                            <Button size="sm" onClick={() => handleMarkPaid(p.id)} className="bg-emerald-700 hover:bg-emerald-800">
                              Mark Paid
                            </Button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeletePayment(p.id)}
                            className="cursor-pointer rounded p-1.5 text-[var(--fg-muted)] hover:bg-red-50 hover:text-red-600"
                            title="Delete entry"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 4: CLASS ATTENDANCE */}
      {tab === "attendance" && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border)] p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="h-9 w-40 text-xs">
                <option value="ALL">All Classes</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
                <option value="UNASSIGNED">Unassigned</option>
              </Select>
              <Input
                type="date"
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
                className="h-9 w-40 text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const next: Record<string, "PRESENT" | "ABSENT" | "LATE"> = {};
                  students.forEach((s) => (next[s.id] = "PRESENT"));
                  setAttDraft(next);
                }}
              >
                Mark All Present
              </Button>
              <Button size="sm" loading={saving} onClick={handleSaveAttendance} disabled={students.length === 0}>
                Save Attendance ({students.length})
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--surface-muted)]/60 text-[11px] uppercase text-[var(--fg-muted)]">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Overall %</th>
                  <th className="px-4 py-3 text-right">Status for {attDate}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {students.map((s) => {
                  const cur = attDraft[s.id] || "PRESENT";
                  return (
                    <tr key={s.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[var(--fg)]">{s.fullName}</p>
                        <p className="font-mono text-[10px] text-[var(--fg-muted)]">{s.rollNumber}</p>
                      </td>
                      <td className="px-4 py-3">{s.className}</td>
                      <td className="px-4 py-3">
                        <Badge variant={s.attendancePct >= 75 ? "emerald" : s.attendanceTotal > 0 ? "amber" : "neutral"}>
                          {s.attendancePct}%
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          {(["PRESENT", "ABSENT", "LATE"] as const).map((stVal) => {
                            const active = cur === stVal;
                            const activeCls =
                              stVal === "PRESENT"
                                ? "border-emerald-600 bg-emerald-600 text-white"
                                : stVal === "ABSENT"
                                ? "border-red-600 bg-red-600 text-white"
                                : "border-amber-500 bg-amber-500 text-white";
                            return (
                              <button
                                key={stVal}
                                type="button"
                                onClick={() => setAttDraft((prev) => ({ ...prev, [s.id]: stVal }))}
                                className={`h-8 cursor-pointer rounded-lg border px-3 text-[11px] font-bold transition-colors ${
                                  active
                                    ? activeCls
                                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)]"
                                }`}
                              >
                                {stVal === "PRESENT" ? "P" : stVal === "ABSENT" ? "A" : "L"}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 5: STUDENT INVITES & APPROVALS */}
      {tab === "approvals" && school && (
        <SchoolStudentInvitesPanel
          schoolId={school.id}
          schoolName={school.name}
          classes={classes}
          onChanged={(cnt) => {
            setPendingApprovalsCount(cnt);
          }}
        />
      )}

      {/* MODAL: RECORD FEE PAYMENT */}
      {feeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--fg)]">Record Student Fee</h3>
              <button type="button" onClick={() => setFeeModalOpen(false)} className="cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleRecordFee} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Student *</label>
                <Select required value={feeStudentId} onChange={(e) => setFeeStudentId(e.target.value)}>
                  <option value="">Select student…</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.rollNumber} · {s.className})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Amount (₹) *</label>
                  <Input required type="number" min={1} value={feeAmount} onChange={(e) => setFeeAmount(e.target.value)} placeholder="e.g. 12000" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Payment Status</label>
                  <Select value={feeStatus} onChange={(e) => setFeeStatus(e.target.value as "COMPLETED" | "PENDING")}>
                    <option value="COMPLETED">Paid (Received)</option>
                    <option value="PENDING">Pending (Invoice)</option>
                  </Select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Payment Method</label>
                <Select value={feeMethod} onChange={(e) => setFeeMethod(e.target.value)}>
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="BANK_TRANSFER">Bank Transfer / NEFT</option>
                  <option value="CARD">Card</option>
                  <option value="CHEQUE">Cheque</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Notes / Fee Term</label>
                <Input value={feeNotes} onChange={(e) => setFeeNotes(e.target.value)} placeholder="e.g. Term 1 Tuition Fee" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setFeeModalOpen(false)}>Cancel</Button>
                <Button type="submit" loading={saving}>Save Fee Entry</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ASSIGN CLASS FEE */}
      {classFeeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--fg)]">Assign Fee to Entire Class</h3>
              <button type="button" onClick={() => setClassFeeModalOpen(false)} className="cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <p className="mb-3 text-xs text-[var(--fg-muted)]">
              Creates a <strong>Pending</strong> fee invoice for every active student in the selected class so you can track paid vs unpaid students easily.
            </p>
            <form onSubmit={handleAssignClassFee} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Class *</label>
                <Select required value={bulkClassId} onChange={(e) => setBulkClassId(e.target.value)}>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Fee Amount per Student (₹) *</label>
                <Input required type="number" min={1} value={bulkAmount} onChange={(e) => setBulkAmount(e.target.value)} placeholder="e.g. 15000" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Description *</label>
                <Input required value={bulkNotes} onChange={(e) => setBulkNotes(e.target.value)} placeholder="e.g. Term 1 Tuition Fee" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setClassFeeModalOpen(false)}>Cancel</Button>
                <Button type="submit" loading={saving}>Assign Fee Invoices</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT SCHOOL PROFILE */}
      {editOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--fg)]">Edit School Profile</h3>
              <button type="button" onClick={() => setEditOpen(false)} className="cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleEditSchool} className="space-y-3">
              <Input required placeholder="School Name" value={editName} onChange={(e) => setEditName(e.target.value)} />
              <div className="grid grid-cols-2 gap-2.5">
                <Input placeholder="City" value={editCity} onChange={(e) => setEditCity(e.target.value)} />
                <Input placeholder="State" value={editState} onChange={(e) => setEditState(e.target.value)} />
              </div>
              <Input placeholder="Phone" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
              <Input type="email" placeholder="Email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
              <div>
                <label className="mb-1 block text-xs font-semibold">Default Annual Fee (₹)</label>
                <Input type="number" min={0} value={editDefaultFee} onChange={(e) => setEditDefaultFee(e.target.value)} />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
                <Button type="submit" loading={saving}>Save Changes</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
