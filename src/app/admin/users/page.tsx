"use client";

import React, { useEffect, useState } from "react";
import { UserPlus, Link2, Power, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, Input, LoadingState, PageHeader, Select } from "@/components/ui";
import {
  TeacherTrackSubjectPicker,
  TeachingSectionsMap,
} from "@/components/TeacherTrackSubjectPicker";
import { roleLabel } from "@/lib/utils";

interface UserRow {
  id: string;
  fullName: string;
  email: string;
  role: string;
  isActive: boolean;
  institute: { name: string };
  studentProfile?: { id: string; rollNumber: string; enrollments: Array<{ batch: { name: string } }> } | null;
  teacherProfile?: { id: string; employeeCode: string; specialization: string } | null;
  parentProfile?: { id: string; relations: Array<{ student: { user: { fullName: string } } }> } | null;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [batches, setBatches] = useState<Array<{ id: string; name: string }>>([]);
  const [courses, setCourses] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  // Create user state
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("STUDENT");
  const [medium, setMedium] = useState<"ENGLISH" | "HINDI">("ENGLISH");
  const [teachingMedium, setTeachingMedium] = useState<"ENGLISH" | "HINDI" | "BOTH">("ENGLISH");
  const [teachingSections, setTeachingSections] = useState<TeachingSectionsMap>({});
  const [batchId, setBatchId] = useState("");

  // Link parent-child
  const [linkParentId, setLinkParentId] = useState("");
  const [linkStudentId, setLinkStudentId] = useState("");

  // Create batch
  const [newBatchName, setNewBatchName] = useState("");
  const [newBatchCourse, setNewBatchCourse] = useState("");

  const load = async () => {
    setLoading(true);
    const [uRes, catRes] = await Promise.all([
      fetch(`/api/admin/users?role=${roleFilter}`).then((r) => r.json()),
      fetch("/api/catalog").then((r) => r.json()),
    ]);
    setUsers(uRes.users || []);
    setBatches(catRes.batches || []);
    setCourses(catRes.courses || []);
    if (!batchId && catRes.batches?.[0]) setBatchId(catRes.batches[0].id);
    if (!newBatchCourse && catRes.courses?.[0]) setNewBatchCourse(catRes.courses[0].id);
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roleFilter]);

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role === "TEACHER") {
      const hasAny = Object.values(teachingSections).some((arr) => Array.isArray(arr) && arr.length > 0);
      if (!hasAny) {
        alert("Please select at least one teaching class/exam section and subject.");
        return;
      }
    }
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName,
        email,
        role,
        batchId,
        ...(role === "STUDENT" ? { medium } : {}),
        ...(role === "TEACHER" ? { teachingSections, teachingMedium } : {}),
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setMsg(`Created ${roleLabel(role)} account: ${email} (default password: Password@123)`);
      setFullName("");
      setEmail("");
      setMedium("ENGLISH");
      setTeachingMedium("ENGLISH");
      setTeachingSections({});
      load();
    } else alert(d.error);
  };

  const toggleActive = async (u: UserRow) => {
    await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: u.id, isActive: !u.isActive }),
    });
    load();
  };

  const linkParent = async () => {
    if (!linkParentId || !linkStudentId) return;
    await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "LINK_PARENT_CHILD", parentId: linkParentId, studentId: linkStudentId }),
    });
    setMsg("Parent-child account link saved.");
    load();
  };

  const createBatch = async () => {
    if (!newBatchName || !newBatchCourse) return;
    const res = await fetch("/api/admin/entities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entityType: "BATCH", name: newBatchName, courseId: newBatchCourse }),
    });
    if (res.ok) {
      setMsg(`Batch "${newBatchName}" created.`);
      setNewBatchName("");
      load();
    }
  };

  const parents = users.filter((u) => u.parentProfile);
  const students = users.filter((u) => u.studentProfile);

  return (
    <AppShell>
      <PageHeader
        title="Users, Parent-Child Linking & Batches"
        description="Onboard students, teachers, and parents; enforce account activation; organize institute batches."
      />

      {msg && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4" /> {msg}
        </div>
      )}

      <div className="mb-6 grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="p-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold"><UserPlus className="h-4 w-4 text-blue-600" /> Add User</h3>
          <form onSubmit={createUser} className="space-y-2.5">
            <Input required placeholder="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            <Input required type="email" placeholder="Email Address" value={email} onChange={(e) => setEmail(e.target.value)} />
            <div className="grid grid-cols-2 gap-2">
              <Select value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="STUDENT">Student</option>
                <option value="TEACHER">Teacher</option>
                <option value="PARENT">Parent</option>
                <option value="ACADEMIC_COORDINATOR">Coordinator</option>
              </Select>
              {role === "STUDENT" && (
                <Select value={medium} onChange={(e) => setMedium(e.target.value as "ENGLISH" | "HINDI")}>
                  <option value="ENGLISH">English Medium</option>
                  <option value="HINDI">हिंदी माध्यम (Hindi)</option>
                </Select>
              )}
            </div>
            {role === "STUDENT" && (
              <Select value={batchId} onChange={(e) => setBatchId(e.target.value)}>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            )}
            {role === "TEACHER" && (
              <TeacherTrackSubjectPicker
                compact
                value={teachingSections}
                onChange={setTeachingSections}
                medium={teachingMedium}
                onMediumChange={setTeachingMedium}
              />
            )}
            <Button type="submit" size="sm" className="w-full">Create Account</Button>
          </form>
        </Card>

        <Card className="p-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold"><Link2 className="h-4 w-4 text-teal-600" /> Link Parent ↔ Child</h3>
          <div className="space-y-2.5">
            <Select value={linkParentId} onChange={(e) => setLinkParentId(e.target.value)}>
              <option value="">Select Parent…</option>
              {parents.map((p) => <option key={p.parentProfile!.id} value={p.parentProfile!.id}>{p.fullName}</option>)}
            </Select>
            <Select value={linkStudentId} onChange={(e) => setLinkStudentId(e.target.value)}>
              <option value="">Select Student…</option>
              {students.map((s) => <option key={s.studentProfile!.id} value={s.studentProfile!.id}>{s.fullName} ({s.studentProfile!.rollNumber})</option>)}
            </Select>
            <Button size="sm" variant="secondary" className="w-full" onClick={linkParent}>Save Link</Button>
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="mb-3 text-sm font-bold">Create New Batch</h3>
          <div className="space-y-2.5">
            <Input placeholder="e.g. JEE-2028 Spark" value={newBatchName} onChange={(e) => setNewBatchName(e.target.value)} />
            <Select value={newBatchCourse} onChange={(e) => setNewBatchCourse(e.target.value)}>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Button size="sm" variant="outline" className="w-full" onClick={createBatch}>Create Batch</Button>
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-4">
          <h2 className="text-sm font-bold">User Directory ({users.length})</h2>
          <div className="flex flex-wrap gap-1.5">
            {["ALL", "STUDENT", "TEACHER", "PARENT", "INSTITUTE_ADMIN"].map((r) => (
              <button key={r} onClick={() => setRoleFilter(r)} className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold ${roleFilter === r ? "bg-[#1E3A8A] text-white" : "bg-[var(--surface-muted)] text-[var(--fg-muted)]"}`}>
                {r === "ALL" ? "All" : roleLabel(r)}
              </button>
            ))}
          </div>
        </div>
        {loading ? (
          <LoadingState />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--surface-muted)]/60 text-[11px] uppercase text-[var(--fg-muted)]">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Institute</th>
                  <th className="px-4 py-3">Details / Links</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[var(--fg)]">{u.fullName}</p>
                      <p className="text-[var(--fg-muted)]">{u.email}</p>
                    </td>
                    <td className="px-4 py-3"><Badge variant="cobalt">{roleLabel(u.role)}</Badge></td>
                    <td className="px-4 py-3">{u.institute.name}</td>
                    <td className="px-4 py-3 text-[var(--fg-muted)]">
                      {u.studentProfile && `${u.studentProfile.rollNumber} · ${u.studentProfile.enrollments[0]?.batch.name ?? "Unassigned"}`}
                      {u.teacherProfile && `${u.teacherProfile.employeeCode} · ${u.teacherProfile.specialization ?? ""}`}
                      {u.parentProfile && (u.parentProfile.relations.map((r) => r.student.user.fullName).join(", ") || "No linked child")}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={u.isActive ? "emerald" : "crimson"}>{u.isActive ? "Active" : "Disabled"}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="ghost" onClick={() => toggleActive(u)}>
                        <Power className="h-3.5 w-3.5" /> {u.isActive ? "Deactivate" : "Activate"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </AppShell>
  );
}
