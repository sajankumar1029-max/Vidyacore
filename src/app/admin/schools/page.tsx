"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  Plus,
  Users,
  IndianRupee,
  CalendarCheck2,
  ArrowRight,
  MapPin,
  X,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, Input, LoadingState, PageHeader, StatCard } from "@/components/ui";

interface SchoolCard {
  id: string;
  name: string;
  code: string;
  city: string | null;
  state: string | null;
  phone: string | null;
  email: string | null;
  maxStudents: number;
  isActive: boolean;
  classCount: number;
  batchCount: number;
  studentCount: number;
  activeStudentCount: number;
  feesCollected: number;
  feesPending: number;
  attendancePct: number;
  defaultAnnualFee?: number;
  approvalStatus?: string;
  createdAt?: string;
}

interface Summary {
  totalSchools: number;
  totalStudents: number;
  totalFeesCollected: number;
  totalFeesPending: number;
  avgAttendancePct: number;
}

function formatINR(n: number) {
  return `₹${Number(n || 0).toLocaleString("en-IN")}`;
}

export default function AdminSchoolsDirectoryPage() {
  const router = useRouter();
  const [schools, setSchools] = useState<SchoolCard[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [canCreate, setCanCreate] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Create School Form
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [city, setCity] = useState("");
  const [stateVal, setStateVal] = useState("Rajasthan");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [defaultAnnualFee, setDefaultAnnualFee] = useState("24000");
  const [selectedClasses, setSelectedClasses] = useState<number[]>([6, 7, 8, 9, 10, 11, 12]);
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPhone, setAdminPhone] = useState("");
  const [adminPassword, setAdminPassword] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/schools");
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "Could not load schools.");
        setLoading(false);
        return;
      }
      // Single-school admins jump straight into their own isolated School Profile
      if (!data.isPlatformAdmin && !data.canCreateSchool && data.ownInstituteId) {
        router.replace(`/admin/schools/${data.ownInstituteId}`);
        return;
      }
      setSchools(data.schools || []);
      setSummary(data.summary || null);
      setCanCreate(Boolean(data.canCreateSchool));
      setIsSuperAdmin(Boolean(data.isSuperAdmin));
    } catch {
      setErr("Network error while loading schools.");
    } finally {
      setLoading(false);
    }
  };

  const handleSchoolApproval = async (school: SchoolCard, action: "APPROVE" | "REJECT") => {
    if (action === "REJECT" && !confirm(`Reject school registration for "${school.name}"?`)) {
      return;
    }
    setErr(null);
    setMsg(null);
    setActionBusyId(school.id);
    try {
      const res = await fetch("/api/admin/schools", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ schoolId: school.id, action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "Could not update school approval.");
        return;
      }
      setMsg(
        action === "APPROVE"
          ? `Approved "${school.name}" (${school.code})! Its School Portal is now active.`
          : `Rejected "${school.name}" (${school.code}).`
      );
      await load();
    } catch {
      setErr("Network error while updating approval status.");
    } finally {
      setActionBusyId(null);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleClass = (lvl: number) => {
    setSelectedClasses((prev) =>
      prev.includes(lvl) ? prev.filter((x) => x !== lvl) : [...prev, lvl].sort((a, b) => a - b)
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    setCreating(true);
    try {
      const res = await fetch("/api/admin/schools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          code: code || undefined,
          city,
          state: stateVal,
          phone,
          email,
          defaultAnnualFee: Number(defaultAnnualFee) || 0,
          classes: selectedClasses,
          adminName: adminName || undefined,
          adminEmail: adminEmail || undefined,
          adminPhone: adminPhone || undefined,
          adminPassword: adminPassword || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "Could not create school profile.");
        return;
      }
      setMsg(
        `Created school profile "${data.school.name}" (Code: ${data.school.code})${
          data.schoolAdmin ? ` · Admin: ${data.schoolAdmin.email}` : ""
        } · Share login link: ${typeof window !== "undefined" ? `${window.location.origin}/school/login` : "/school/login"}`
      );
      setShowCreate(false);
      setName("");
      setCode("");
      setCity("");
      setPhone("");
      setEmail("");
      setAdminName("");
      setAdminEmail("");
      setAdminPhone("");
      setAdminPassword("");
      await load();
    } finally {
      setCreating(false);
    }
  };

  return (
    <AppShell>
      <PageHeader
        title="Schools & Institute Management Profiles"
        description="Manage individual partner schools with isolated class-wise student records, daily attendance tracking, and INR fee collection."
        actions={
          canCreate ? (
            <Button onClick={() => setShowCreate(true)}>
              <Plus className="h-4 w-4" /> Register New School
            </Button>
          ) : undefined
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

      {schools.some((s) => !s.isActive) && (
        <Card className="mb-6 border-amber-300 bg-amber-50/60 p-5 dark:border-amber-800 dark:bg-amber-950/20">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-amber-900 dark:text-amber-200">
              <AlertCircle className="h-4 w-4 text-amber-600" />
              Pending School / Institute Approvals ({schools.filter((s) => !s.isActive).length})
            </h3>
            {!isSuperAdmin && (
              <Badge variant="amber">Super Admin approval required</Badge>
            )}
          </div>
          <div className="space-y-2.5">
            {schools
              .filter((s) => !s.isActive)
              .map((s) => (
                <div
                  key={s.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-[var(--surface)] p-4 sm:flex-row sm:items-center dark:border-amber-900/60"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="cobalt">{s.code}</Badge>
                      <Badge variant="amber">
                        {s.approvalStatus === "REJECTED" ? "Rejected" : "Pending Approval"}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-[var(--fg)]">{s.name}</p>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      {[s.city, s.state].filter(Boolean).join(", ") || "Location not set"}
                      {s.email ? ` · ${s.email}` : ""}
                      {s.phone ? ` · ${s.phone}` : ""}
                    </p>
                  </div>
                  {isSuperAdmin ? (
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button
                        size="sm"
                        loading={actionBusyId === s.id}
                        onClick={() => handleSchoolApproval(s, "APPROVE")}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve School
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={actionBusyId === s.id}
                        onClick={() => handleSchoolApproval(s, "REJECT")}
                        className="border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300"
                      >
                        Reject
                      </Button>
                    </div>
                  ) : (
                    <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                      Awaiting Super Admin
                    </span>
                  )}
                </div>
              ))}
          </div>
        </Card>
      )}

      {summary && (
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard label="Schools" value={summary.totalSchools} sublabel="Individual profiles" icon={<Building2 className="h-5 w-5" />} tone="cobalt" />
          <StatCard label="Total Students" value={summary.totalStudents} sublabel="Across all schools" icon={<Users className="h-5 w-5" />} tone="teal" />
          <StatCard label="Fees Collected" value={formatINR(summary.totalFeesCollected)} sublabel="Completed payments" icon={<IndianRupee className="h-5 w-5" />} tone="emerald" />
          <StatCard label="Fees Pending" value={formatINR(summary.totalFeesPending)} sublabel="Outstanding dues" icon={<IndianRupee className="h-5 w-5" />} tone="amber" />
          <StatCard label="Avg Attendance" value={`${summary.avgAttendancePct}%`} sublabel="Student attendance" icon={<CalendarCheck2 className="h-5 w-5" />} tone="cobalt" />
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading school profiles…" />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {schools.map((s) => {
            const billed = s.feesCollected + s.feesPending;
            const collPct = billed > 0 ? Math.round((s.feesCollected / billed) * 100) : 0;
            return (
              <Card key={s.id} className="flex flex-col justify-between p-5 transition-shadow hover:shadow-md">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge variant="cobalt">{s.code}</Badge>
                        <Badge variant={s.isActive ? "emerald" : "amber"}>
                          {s.isActive ? "Active" : s.approvalStatus === "REJECTED" ? "Rejected" : "Pending Approval"}
                        </Badge>
                      </div>
                      <h3 className="mt-2 truncate font-display text-base font-bold text-[var(--fg)]">
                        {s.name}
                      </h3>
                      {(s.city || s.state) && (
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-[var(--fg-muted)]">
                          <MapPin className="h-3 w-3" /> {[s.city, s.state].filter(Boolean).join(", ")}
                        </p>
                      )}
                    </div>
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/60 dark:text-blue-300">
                      <Building2 className="h-5 w-5" />
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[var(--surface-muted)]/60 p-3 text-center">
                    <div>
                      <p className="font-mono text-sm font-bold text-[var(--fg)]">{s.studentCount}</p>
                      <p className="text-[10px] font-medium text-[var(--fg-muted)]">Students</p>
                    </div>
                    <div>
                      <p className="font-mono text-sm font-bold text-[var(--fg)]">{s.classCount}</p>
                      <p className="text-[10px] font-medium text-[var(--fg-muted)]">Classes</p>
                    </div>
                    <div>
                      <p className="font-mono text-sm font-bold text-teal-700 dark:text-teal-300">
                        {s.attendancePct}%
                      </p>
                      <p className="text-[10px] font-medium text-[var(--fg-muted)]">Attendance</p>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--fg-muted)]">Fees Collected</span>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                        {formatINR(s.feesCollected)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--fg-muted)]">Fees Pending</span>
                      <span className="font-mono font-bold text-amber-700 dark:text-amber-300">
                        {formatINR(s.feesPending)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all"
                        style={{ width: `${collPct}%` }}
                      />
                    </div>
                    <p className="text-right text-[10px] font-semibold text-[var(--fg-muted)]">
                      {collPct}% fee collection rate
                    </p>
                  </div>
                </div>

                <Link
                  href={`/admin/schools/${s.id}`}
                  className="mt-4 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-[#1E3A8A] text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF]"
                >
                  Open School Profile <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Card>
            );
          })}
        </div>
      )}

      {/* Register New School Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold text-[var(--fg)]">
                <Building2 className="h-4 w-4 text-[#1E3A8A]" /> Register New School Profile
              </h3>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer rounded-lg p-1 hover:bg-[var(--surface-muted)]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold">School Name *</label>
                  <Input required placeholder="e.g. Delhi Public School, Kota" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">School Code</label>
                  <Input placeholder="e.g. DPS-KOTA" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Default Annual Fee (₹)</label>
                  <Input type="number" min={0} value={defaultAnnualFee} onChange={(e) => setDefaultAnnualFee(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">City</label>
                  <Input placeholder="e.g. Kota" value={city} onChange={(e) => setCity(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">State</label>
                  <Input placeholder="Rajasthan" value={stateVal} onChange={(e) => setStateVal(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">School Phone</label>
                  <Input placeholder="0744-XXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">School Email</label>
                  <Input type="email" placeholder="office@school.in" value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold">Classes Offered</label>
                <div className="flex flex-wrap gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((lvl) => {
                    const active = selectedClasses.includes(lvl);
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => toggleClass(lvl)}
                        className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                          active
                            ? "border-[#1E3A8A] bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/50 dark:text-blue-200"
                            : "border-[var(--border)] text-[var(--fg-muted)]"
                        }`}
                      >
                        Class {lvl}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/35 p-3">
                <p className="mb-2 text-xs font-bold text-[var(--fg)]">
                  School Admin Login (optional — lets this school manage only their own data)
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <Input placeholder="Principal / Admin Name" value={adminName} onChange={(e) => setAdminName(e.target.value)} />
                  <Input type="email" placeholder="Admin Email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} />
                  <Input type="tel" placeholder="Admin Mobile (+91)" value={adminPhone} onChange={(e) => setAdminPhone(e.target.value)} />
                  <Input type="password" minLength={6} required={Boolean(adminEmail.trim())} placeholder="Set Admin Password (min 6 chars)" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={creating}>
                  Create School Profile
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
