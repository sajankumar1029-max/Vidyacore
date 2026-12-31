"use client";

import React, { useEffect, useState } from "react";
import {
  UserPlus,
  Link2,
  Power,
  CheckCircle2,
  Copy,
  Check,
  Mail,
  MessageCircle,
  Ban,
  ArrowLeftRight,
  ShieldCheck,
  X,
  AlertCircle,
  Send,
} from "lucide-react";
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

interface InviteView {
  id: string;
  tokenPreview: string;
  label: string;
  prefillEmail: string | null;
  maxUses: number;
  usedCount: number;
  usedByEmails: string[];
  expiresAt: string;
  createdAt: string;
  createdByName: string;
  revoked: boolean;
  status: "ACTIVE" | "USED" | "EXPIRED" | "REVOKED";
}

function buildTeacherInvitationMessage(
  meta: {
    url: string;
    instituteName: string;
    label: string;
    expiresAt: string;
    singleUse: boolean;
    prefillEmail: string | null;
  },
  lang: "EN" | "HI" | "BOTH"
): string {
  const expiryStr = new Date(meta.expiresAt).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const roleLine =
    meta.label && meta.label !== "Faculty Onboarding Link" ? meta.label : "Faculty";
  const emailNoteEn = meta.prefillEmail
    ? `\n• Please register using this email: ${meta.prefillEmail}`
    : "";
  const emailNoteHi = meta.prefillEmail
    ? `\n• कृपया इसी ईमेल से पंजीकरण करें: ${meta.prefillEmail}`
    : "";
  const useNoteEn = meta.singleUse ? "Single-use personal link" : "Faculty onboarding link";
  const useNoteHi = meta.singleUse
    ? "यह केवल एक बार उपयोग योग्य व्यक्तिगत लिंक है"
    : "यह फ़ैकल्टी ऑनबोर्डिंग लिंक है";

  if (lang === "EN") {
    return [
      `Dear Teacher,`,
      ``,
      `You are warmly invited to join *${meta.instituteName}* (${roleLine}) on *VidyaCore*.`,
      ``,
      `Direct Joining Link:`,
      `${meta.url}`,
      ``,
      `How to join (takes 2 minutes):`,
      `1. Open the link above`,
      `2. Enter your Name, Email, Mobile Number & create a password`,
      `3. Select your Teaching Medium (English / Hindi / Both), Classes & Subjects`,
      `4. Submit — your Teacher Dashboard will open automatically`,
      ``,
      `Important:`,
      `• Valid until: ${expiryStr}`,
      `• ${useNoteEn} — please do not forward it publicly${emailNoteEn}`,
      ``,
      `Warm regards,`,
      `${meta.instituteName} Admin`,
    ].join("\n");
  }

  if (lang === "HI") {
    return [
      `आदरणीय शिक्षक जी,`,
      ``,
      `आपको *${meta.instituteName}* (${roleLine}) की फ़ैकल्टी टीम में *VidyaCore* पर जुड़ने के लिए सादर आमंत्रित किया जाता है।`,
      ``,
      `सीधे जुड़ने का लिंक:`,
      `${meta.url}`,
      ``,
      `जुड़ने की प्रक्रिया (केवल 2 मिनट):`,
      `1. ऊपर दिए गए लिंक को खोलें`,
      `2. अपना नाम, ईमेल, मोबाइल नंबर और नया पासवर्ड दर्ज करें`,
      `3. शिक्षण माध्यम (English / हिंदी / दोनों), कक्षाएँ और विषय चुनें`,
      `4. सबमिट करें — आपका Teacher Dashboard अपने आप खुल जाएगा`,
      ``,
      `महत्वपूर्ण सूचना:`,
      `• अंतिम तिथि: ${expiryStr}`,
      `• ${useNoteHi} — कृपया इसे सार्वजनिक रूप से साझा न करें${emailNoteHi}`,
      ``,
      `सादर,`,
      `${meta.instituteName} प्रशासन`,
    ].join("\n");
  }

  return [
    `Dear Teacher / आदरणीय शिक्षक जी,`,
    ``,
    `You are warmly invited to join *${meta.instituteName}* (${roleLine}) on *VidyaCore*.`,
    `आपको *${meta.instituteName}* (${roleLine}) में *VidyaCore* पर जुड़ने के लिए आमंत्रित किया जाता है।`,
    ``,
    `Direct Joining Link / सीधे जुड़ने का लिंक:`,
    `${meta.url}`,
    ``,
    `Steps / जुड़ने की प्रक्रिया:`,
    `1. Open the link above / ऊपर दिया गया लिंक खोलें`,
    `2. Enter Name, Email, Mobile & Password / नाम, ईमेल, मोबाइल व पासवर्ड दर्ज करें`,
    `3. Select Medium (English / Hindi / Both), Classes & Subjects / माध्यम, कक्षा व विषय चुनें`,
    `4. Submit to open your Teacher Dashboard / सबमिट करते ही डैशबोर्ड खुल जाएगा`,
    ``,
    `Valid until / अंतिम तिथि: ${expiryStr} · ${useNoteEn}${emailNoteEn}`,
    ``,
    `Warm regards / सादर,`,
    `${meta.instituteName} Admin`,
  ].join("\n");
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [allTeachers, setAllTeachers] = useState<UserRow[]>([]);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [batches, setBatches] = useState<Array<{ id: string; name: string }>>([]);
  const [courses, setCourses] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Create user state
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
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

  // Direct teacher invite link state
  const [invites, setInvites] = useState<InviteView[]>([]);
  const [inviteLabel, setInviteLabel] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteExpiryDays, setInviteExpiryDays] = useState("7");
  const [inviteSingleUse, setInviteSingleUse] = useState(true);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [generatedInvite, setGeneratedInvite] = useState<{
    url: string;
    instituteName: string;
    label: string;
    expiresAt: string;
    singleUse: boolean;
    prefillEmail: string | null;
  } | null>(null);
  const [inviteLang, setInviteLang] = useState<"EN" | "HI" | "BOTH">("BOTH");
  const [inviteMessage, setInviteMessage] = useState("");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);

  // Replace teacher modal state
  const [replaceTarget, setReplaceTarget] = useState<UserRow | null>(null);
  const [replaceMode, setReplaceMode] = useState<"EXISTING" | "NEW">("EXISTING");
  const [existingReplacementTeacherId, setExistingReplacementTeacherId] = useState("");
  const [deactivateOld, setDeactivateOld] = useState(true);
  const [newRepName, setNewRepName] = useState("");
  const [newRepEmail, setNewRepEmail] = useState("");
  const [newRepPhone, setNewRepPhone] = useState("");
  const [newRepPassword, setNewRepPassword] = useState("");
  const [newRepMedium, setNewRepMedium] = useState<"ENGLISH" | "HINDI" | "BOTH">("ENGLISH");
  const [newRepSections, setNewRepSections] = useState<TeachingSectionsMap>({});
  const [replacing, setReplacing] = useState(false);
  const [replaceError, setReplaceError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const [uRes, tRes, catRes, invRes] = await Promise.all([
      fetch(`/api/admin/users?role=${roleFilter}`).then((r) => r.json()),
      fetch(`/api/admin/users?role=TEACHER`).then((r) => r.json()),
      fetch("/api/catalog").then((r) => r.json()),
      fetch("/api/admin/teacher-invites").then((r) => (r.ok ? r.json() : { invites: [] })),
    ]);
    setUsers(uRes.users || []);
    setAllTeachers(tRes.users || []);
    setIsSuperAdmin(Boolean(uRes.isSuperAdmin));
    setBatches(catRes.batches || []);
    setCourses(catRes.courses || []);
    setInvites(invRes.invites || []);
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
    setErrMsg(null);
    if (role === "TEACHER") {
      const hasAny = Object.values(teachingSections).some((arr) => Array.isArray(arr) && arr.length > 0);
      if (!hasAny) {
        setErrMsg("Please select at least one teaching class/exam section and subject.");
        return;
      }
    }
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName,
        email,
        password: newUserPassword,
        role,
        batchId,
        ...(role === "STUDENT" ? { medium } : {}),
        ...(role === "TEACHER" ? { teachingSections, teachingMedium } : {}),
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setMsg(`Created ${roleLabel(role)} account: ${email}`);
      setFullName("");
      setEmail("");
      setNewUserPassword("");
      setMedium("ENGLISH");
      setTeachingMedium("ENGLISH");
      setTeachingSections({});
      load();
    } else setErrMsg(d.error || "Could not create user.");
  };

  const toggleActive = async (u: UserRow) => {
    setErrMsg(null);
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: u.id, isActive: !u.isActive }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErrMsg(d.error || "Could not update user status.");
      return;
    }
    load();
  };

  const approveTeacher = async (u: UserRow) => {
    setErrMsg(null);
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: u.id, isActive: true }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErrMsg(d.error || "Could not approve teacher.");
      return;
    }
    setMsg(`Approved Teacher "${u.fullName}"! They can now sign in.`);
    load();
  };

  const rejectTeacher = async (u: UserRow) => {
    if (!confirm(`Reject and remove pending Teacher request for "${u.fullName}" (${u.email})?`)) return;
    setErrMsg(null);
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: u.id, action: "REJECT_TEACHER" }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErrMsg(d.error || "Could not reject teacher.");
      return;
    }
    setMsg(`Rejected pending Teacher request for "${u.fullName}".`);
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

  const generateInviteLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setCreatingInvite(true);
    try {
      const res = await fetch("/api/admin/teacher-invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: inviteLabel.trim() || undefined,
          email: inviteEmail.trim() || undefined,
          expiresInDays: Number(inviteExpiryDays) || 7,
          singleUse: inviteSingleUse,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error || "Could not generate invite link.");
        return;
      }
      const meta = {
        url: String(data.inviteUrl),
        instituteName: String(data.instituteName || "VidyaCore"),
        label: String(data.invite?.label || "Faculty Onboarding Link"),
        expiresAt: String(data.invite?.expiresAt || new Date(Date.now() + 7 * 86400000).toISOString()),
        singleUse: (data.invite?.maxUses ?? 1) === 1,
        prefillEmail: (data.invite?.prefillEmail as string | null) ?? null,
      };
      setGeneratedUrl(meta.url);
      setGeneratedInvite(meta);
      setInviteMessage(buildTeacherInvitationMessage(meta, inviteLang));
      setCopiedUrl(false);
      setCopiedMessage(false);
      setInviteLabel("");
      setInviteEmail("");
      setMsg("Direct teacher invite link & message ready! Share via Copy, WhatsApp, or Email.");
      load();
    } catch {
      setErrMsg("Network error while creating invite link.");
    } finally {
      setCreatingInvite(false);
    }
  };

  const switchInviteLang = (nextLang: "EN" | "HI" | "BOTH") => {
    setInviteLang(nextLang);
    if (generatedInvite) {
      setInviteMessage(buildTeacherInvitationMessage(generatedInvite, nextLang));
      setCopiedMessage(false);
    }
  };

  const revokeInvite = async (id: string) => {
    const res = await fetch(`/api/admin/teacher-invites?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setMsg("Invite link cancelled.");
      load();
    }
  };

  const copyToClipboard = async (text: string, kind: "url" | "message") => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for older browsers / iPad permissions
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
    }
    if (kind === "url") {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } else {
      setCopiedMessage(true);
      setTimeout(() => setCopiedMessage(false), 2500);
    }
  };

  const openReplaceModal = (u: UserRow) => {
    setReplaceTarget(u);
    setReplaceError(null);
    setDeactivateOld(true);
    setNewRepName("");
    setNewRepEmail("");
    setNewRepPhone("");
    setNewRepPassword("");
    setNewRepMedium("ENGLISH");
    setNewRepSections({});
    const candidates = allTeachers.filter(
      (t) => t.isActive && t.teacherProfile && t.teacherProfile.id !== u.teacherProfile?.id
    );
    if (candidates.length > 0) {
      setReplaceMode("EXISTING");
      setExistingReplacementTeacherId(candidates[0].teacherProfile!.id);
    } else {
      setReplaceMode("NEW");
      setExistingReplacementTeacherId("");
    }
  };

  const submitReplaceTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replaceTarget?.teacherProfile) return;
    setReplaceError(null);
    setReplacing(true);
    try {
      const payload =
        replaceMode === "EXISTING"
          ? {
              departingTeacherId: replaceTarget.teacherProfile.id,
              mode: "EXISTING",
              targetTeacherId: existingReplacementTeacherId,
              deactivateOld,
            }
          : {
              departingTeacherId: replaceTarget.teacherProfile.id,
              mode: "NEW",
              deactivateOld,
              newTeacher: {
                fullName: newRepName.trim(),
                email: newRepEmail.trim(),
                phone: newRepPhone.trim() || undefined,
                password: newRepPassword.trim() || undefined,
                teachingMedium: newRepMedium,
                teachingSections: newRepSections,
              },
            };

      const res = await fetch("/api/admin/teachers/replace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setReplaceError(data.error || "Failed to replace teacher.");
        return;
      }

      const c = data.transferredCounts || {};
      const parts = [
        c.assignments ? `${c.assignments} assignments` : "",
        c.questions ? `${c.questions} questions` : "",
        c.tests ? `${c.tests} tests` : "",
        c.testSections ? `${c.testSections} sections` : "",
        c.homeworks ? `${c.homeworks} homeworks` : "",
        c.corrections ? `${c.corrections} corrections` : "",
        c.liveClasses ? `${c.liveClasses} live classes` : "",
        c.recordedClasses ? `${c.recordedClasses} recordings` : "",
        c.studyMaterials ? `${c.studyMaterials} materials` : "",
        c.timetables ? `${c.timetables} timetable slots` : "",
        c.attendance ? `${c.attendance} attendance logs` : "",
        c.ptms ? `${c.ptms} PTMs` : "",
      ].filter(Boolean);

      setMsg(
        `Replaced ${data.departing.fullName} with ${data.replacement.fullName}. All data kept safe (${data.totalTransferred} records transferred${
          parts.length ? `: ${parts.join(", ")}` : ""
        }).${data.departing.deactivated ? " Previous teacher login deactivated." : ""}`
      );
      setReplaceTarget(null);
      load();
    } catch {
      setReplaceError("Network error while replacing teacher. No data was changed.");
    } finally {
      setReplacing(false);
    }
  };

  const parents = users.filter((u) => u.parentProfile);
  const students = users.filter((u) => u.studentProfile);
  const replacementCandidates = allTeachers.filter(
    (t) => t.isActive && t.teacherProfile && t.teacherProfile.id !== replaceTarget?.teacherProfile?.id
  );

  const emailSubject = generatedInvite
    ? `Invitation to Join ${generatedInvite.instituteName} (${
        generatedInvite.label && generatedInvite.label !== "Faculty Onboarding Link"
          ? generatedInvite.label
          : "Faculty"
      }) — VidyaCore`
    : "VidyaCore Faculty Joining Invitation";
  const shareBodyText = inviteMessage || generatedUrl || "";
  const whatsappShareUrl = generatedUrl
    ? `https://wa.me/?text=${encodeURIComponent(shareBodyText)}`
    : "#";
  const mailtoShareUrl = generatedUrl
    ? `mailto:${encodeURIComponent(generatedInvite?.prefillEmail || "")}?subject=${encodeURIComponent(
        emailSubject
      )}&body=${encodeURIComponent(shareBodyText.replace(/\*/g, ""))}`
    : "#";

  const inviteBadgeVariant = (status: InviteView["status"]) => {
    if (status === "ACTIVE") return "emerald";
    if (status === "USED") return "cobalt";
    if (status === "REVOKED") return "crimson";
    return "amber";
  };

  return (
    <AppShell>
      <PageHeader
        title="Users, Parent-Child Linking & Batches"
        description="Onboard students, teachers (via direct invite link or manually), and parents; replace departing teachers with full data safety."
      />

      {msg && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{msg}</span>
          </div>
          <button type="button" onClick={() => setMsg(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {errMsg && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errMsg}</span>
          </div>
          <button type="button" onClick={() => setErrMsg(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {allTeachers.some((u) => !u.isActive) && (
        <Card className="mb-6 border-amber-300 bg-amber-50/60 p-5 dark:border-amber-800 dark:bg-amber-950/20">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-amber-900 dark:text-amber-200">
              <AlertCircle className="h-4 w-4 text-amber-600" />
              Pending Teacher Approvals ({allTeachers.filter((u) => !u.isActive).length})
            </h3>
            {!isSuperAdmin && (
              <Badge variant="amber">Super Admin approval required</Badge>
            )}
          </div>
          <div className="space-y-2.5">
            {allTeachers
              .filter((u) => !u.isActive)
              .map((u) => (
                <div
                  key={u.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-[var(--surface)] p-4 sm:flex-row sm:items-center dark:border-amber-900/60"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-[var(--fg)]">{u.fullName}</p>
                      <Badge variant="amber">Pending Approval</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      {u.email}
                      {u.institute?.name ? ` · ${u.institute.name}` : ""}
                    </p>
                    {u.teacherProfile?.specialization && (
                      <p className="mt-1 text-xs font-medium text-[#1E3A8A] dark:text-blue-300">
                        {u.teacherProfile.specialization}
                      </p>
                    )}
                  </div>
                  {isSuperAdmin ? (
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button size="sm" onClick={() => approveTeacher(u)}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve Teacher
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => rejectTeacher(u)}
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

      <div className="mb-6 grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="p-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold"><UserPlus className="h-4 w-4 text-blue-600" /> Add User</h3>
          <form onSubmit={createUser} className="space-y-2.5">
            <Input required placeholder="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            <Input required type="email" placeholder="Email Address" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Input required type="password" minLength={6} placeholder="Set Password (min 6 chars)" value={newUserPassword} onChange={(e) => setNewUserPassword(e.target.value)} />
            <div className="grid grid-cols-2 gap-2">
              <Select value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="STUDENT">Student</option>
                <option value="TEACHER">Teacher</option>
                <option value="PARENT">Parent</option>
                {isSuperAdmin && (
                  <option value="ACADEMIC_COORDINATOR">Admin (Ops — Under Super Admin)</option>
                )}
              </Select>
              {role === "STUDENT" && (
                <Select value={medium} onChange={(e) => setMedium(e.target.value as "ENGLISH" | "HINDI")}>
                  <option value="ENGLISH">English Medium</option>
                  <option value="HINDI">हिंदी माध्यम (Hindi)</option>
                </Select>
              )}
            </div>
            {role === "ACADEMIC_COORDINATOR" && (
              <p className="rounded-lg bg-blue-50/70 px-2.5 py-2 text-[11px] font-medium text-[#1E3A8A] dark:bg-blue-950/30 dark:text-blue-200">
                Can monitor all schools (teachers, students, attendance) and approve/publish CBTs across the platform. Cannot approve new schools or teachers.
              </p>
            )}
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

      {/* Direct Teacher Invite Link Card */}
      <Card className="mb-6 p-5">
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--fg)]">
              <Send className="h-4 w-4 text-[#1E3A8A] dark:text-blue-400" />
              Direct Teacher Invite Link
            </h3>
            <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
              Generate a secure link to send on WhatsApp or Email. Teachers fill their own details, medium, classes &amp; subjects and are automatically added.
            </p>
          </div>
        </div>

        <form onSubmit={generateInviteLink} className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <Input
            placeholder="Label (e.g. Physics Faculty)"
            value={inviteLabel}
            onChange={(e) => setInviteLabel(e.target.value)}
          />
          <Input
            type="email"
            placeholder="Lock to email (optional)"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
          />
          <Select value={inviteExpiryDays} onChange={(e) => setInviteExpiryDays(e.target.value)}>
            <option value="3">Expires in 3 days</option>
            <option value="7">Expires in 7 days</option>
            <option value="14">Expires in 14 days</option>
            <option value="30">Expires in 30 days</option>
          </Select>
          <label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 px-3 text-xs font-medium text-[var(--fg)]">
            <input
              type="checkbox"
              checked={inviteSingleUse}
              onChange={(e) => setInviteSingleUse(e.target.checked)}
              className="h-4 w-4 accent-[#1E3A8A]"
            />
            Single-use link
          </label>
          <Button type="submit" size="sm" className="h-10 w-full" loading={creatingInvite}>
            Generate Invite Link
          </Button>
        </form>

        {generatedUrl && (
          <div className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Ready-to-Send Invitation Message &amp; Link (shown once for security)
              </p>
              <div className="inline-flex rounded-lg border border-emerald-200 bg-white p-0.5 text-[11px] font-semibold dark:border-emerald-800 dark:bg-slate-900">
                {([
                  { key: "BOTH", label: "Bilingual (EN + HI)" },
                  { key: "EN", label: "English" },
                  { key: "HI", label: "हिंदी" },
                ] as const).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => switchInviteLang(opt.key)}
                    className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors ${
                      inviteLang === opt.key
                        ? "bg-emerald-700 text-white"
                        : "text-slate-600 hover:bg-emerald-50 dark:text-slate-300 dark:hover:bg-slate-800"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-emerald-900/80 dark:text-emerald-200/80">
                Direct Link
              </label>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  readOnly
                  value={generatedUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-9 flex-1 rounded-lg border border-emerald-300 bg-white px-3 font-mono text-xs text-slate-800 dark:border-emerald-800 dark:bg-slate-900 dark:text-slate-100"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => copyToClipboard(generatedUrl, "url")}
                  className="border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200"
                >
                  {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedUrl ? "Link Copied!" : "Copy Link Only"}
                </Button>
              </div>
            </div>

            <div>
              <label className="mb-1 flex items-center justify-between text-[11px] font-semibold text-emerald-900/80 dark:text-emerald-200/80">
                <span>Invitation Message (you can edit before sending, e.g. add teacher&apos;s name)</span>
              </label>
              <textarea
                rows={9}
                value={inviteMessage}
                onChange={(e) => {
                  setInviteMessage(e.target.value);
                  setCopiedMessage(false);
                }}
                className="w-full rounded-lg border border-emerald-300 bg-white p-3 text-xs leading-relaxed text-slate-800 focus:border-emerald-600 focus:outline-none dark:border-emerald-800 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => copyToClipboard(shareBodyText, "message")}
                className="bg-emerald-700 hover:bg-emerald-800"
              >
                {copiedMessage ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedMessage ? "Message Copied!" : "Copy Full Message"}
              </Button>
              <a
                href={whatsappShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-xs font-semibold text-white hover:bg-[#1ebe5d]"
              >
                <MessageCircle className="h-3.5 w-3.5" /> Send on WhatsApp
              </a>
              <a
                href={mailtoShareUrl}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-100"
              >
                <Mail className="h-3.5 w-3.5" /> Send via Email
              </a>
            </div>
          </div>
        )}

        {invites.length > 0 && (
          <div className="mt-4 overflow-x-auto border-t border-[var(--border)] pt-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
              Recent Invite Links ({invites.length})
            </p>
            <table className="w-full text-left text-xs">
              <thead className="text-[11px] uppercase text-[var(--fg-muted)]">
                <tr>
                  <th className="py-1.5 pr-3">Label</th>
                  <th className="py-1.5 pr-3">Token</th>
                  <th className="py-1.5 pr-3">Status</th>
                  <th className="py-1.5 pr-3">Usage</th>
                  <th className="py-1.5 pr-3">Expires</th>
                  <th className="py-1.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {invites.slice(0, 8).map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-2 pr-3">
                      <p className="font-semibold text-[var(--fg)]">{inv.label}</p>
                      {inv.prefillEmail && (
                        <p className="text-[11px] text-[var(--fg-muted)]">Locked to {inv.prefillEmail}</p>
                      )}
                    </td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-[var(--fg-muted)]">{inv.tokenPreview}</td>
                    <td className="py-2 pr-3">
                      <Badge variant={inviteBadgeVariant(inv.status)}>{inv.status}</Badge>
                    </td>
                    <td className="py-2 pr-3 text-[var(--fg-muted)]">
                      {inv.usedCount}/{inv.maxUses}
                      {inv.usedByEmails.length > 0 && (
                        <span className="ml-1 text-[11px]">({inv.usedByEmails[inv.usedByEmails.length - 1]})</span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-[var(--fg-muted)]">
                      {new Date(inv.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                    </td>
                    <td className="py-2 text-right">
                      {inv.status === "ACTIVE" ? (
                        <Button size="sm" variant="ghost" onClick={() => revokeInvite(inv.id)}>
                          <Ban className="h-3.5 w-3.5 text-red-600" /> Revoke
                        </Button>
                      ) : (
                        <span className="text-[11px] text-[var(--fg-muted)]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-4">
          <h2 className="text-sm font-bold">User Directory ({users.length})</h2>
          <div className="flex flex-wrap gap-1.5">
            {["ALL", "STUDENT", "TEACHER", "PARENT", "ACADEMIC_COORDINATOR", "INSTITUTE_ADMIN"].map((r) => (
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
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {u.role === "TEACHER" && u.teacherProfile && (
                          <Button size="sm" variant="outline" onClick={() => openReplaceModal(u)}>
                            <ArrowLeftRight className="h-3.5 w-3.5" /> Replace
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => toggleActive(u)}>
                          <Power className="h-3.5 w-3.5" /> {u.isActive ? "Deactivate" : "Activate"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Replace Teacher Modal */}
      {replaceTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-[var(--fg)]">
                  <ArrowLeftRight className="h-4 w-4 text-[#1E3A8A] dark:text-blue-400" />
                  Replace Teacher — Keep All Data Safe
                </h3>
                <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                  Outgoing: <strong className="text-[var(--fg)]">{replaceTarget.fullName}</strong> (
                  {replaceTarget.teacherProfile?.employeeCode})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplaceTarget(null)}
                className="cursor-pointer rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
              <strong className="flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                Zero Data Loss Handover
              </strong>
              <p className="mt-1 opacity-90">
                All assigned batches &amp; subjects, questions, tests, sections, homework, corrections, timetables, live classes, recordings, study materials, attendance logs &amp; PTMs will automatically move to the replacement teacher profile.
              </p>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-[var(--surface-muted)] p-1">
              <button
                type="button"
                onClick={() => setReplaceMode("EXISTING")}
                className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                  replaceMode === "EXISTING"
                    ? "bg-[var(--surface)] text-[var(--fg)] shadow-xs"
                    : "text-[var(--fg-muted)]"
                }`}
              >
                Transfer to Existing Teacher
              </button>
              <button
                type="button"
                onClick={() => setReplaceMode("NEW")}
                className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                  replaceMode === "NEW"
                    ? "bg-[var(--surface)] text-[var(--fg)] shadow-xs"
                    : "text-[var(--fg-muted)]"
                }`}
              >
                Create New Replacement
              </button>
            </div>

            {replaceError && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{replaceError}</span>
              </div>
            )}

            <form onSubmit={submitReplaceTeacher} className="space-y-3">
              {replaceMode === "EXISTING" ? (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">
                    Select Active Replacement Teacher
                  </label>
                  {replacementCandidates.length === 0 ? (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                      No other active teachers found. Switch to <strong>Create New Replacement</strong> above to add the new teacher inline.
                    </p>
                  ) : (
                    <Select
                      required
                      value={existingReplacementTeacherId}
                      onChange={(e) => setExistingReplacementTeacherId(e.target.value)}
                    >
                      {replacementCandidates.map((t) => (
                        <option key={t.teacherProfile!.id} value={t.teacherProfile!.id}>
                          {t.fullName} ({t.teacherProfile!.employeeCode})
                          {t.teacherProfile!.specialization ? ` — ${t.teacherProfile!.specialization}` : ""}
                        </option>
                      ))}
                    </Select>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <Input
                      required
                      placeholder="New Teacher Full Name *"
                      value={newRepName}
                      onChange={(e) => setNewRepName(e.target.value)}
                    />
                    <Input
                      required
                      type="email"
                      placeholder="New Teacher Email *"
                      value={newRepEmail}
                      onChange={(e) => setNewRepEmail(e.target.value)}
                    />
                    <Input
                      type="tel"
                      inputMode="numeric"
                      placeholder="Mobile (+91, optional)"
                      value={newRepPhone}
                      onChange={(e) => setNewRepPhone(e.target.value)}
                    />
                    <Input
                      type="password"
                      minLength={6}
                      required={replaceMode === "NEW"}
                      placeholder="Set Password (min 6 chars)"
                      value={newRepPassword}
                      onChange={(e) => setNewRepPassword(e.target.value)}
                    />
                  </div>
                  <p className="text-[11px] text-[var(--fg-muted)]">
                    Optional: customize medium/subjects below, or leave blank to inherit{" "}
                    <strong>{replaceTarget.teacherProfile?.specialization || "outgoing teacher's profile"}</strong>.
                  </p>
                  <TeacherTrackSubjectPicker
                    compact
                    value={newRepSections}
                    onChange={setNewRepSections}
                    medium={newRepMedium}
                    onMediumChange={setNewRepMedium}
                  />
                </div>
              )}

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/30 px-3 py-2.5 text-xs font-medium text-[var(--fg)]">
                <input
                  type="checkbox"
                  checked={deactivateOld}
                  onChange={(e) => setDeactivateOld(e.target.checked)}
                  className="h-4 w-4 accent-[#1E3A8A]"
                />
                Deactivate {replaceTarget.fullName}&apos;s login &amp; sign them out immediately
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setReplaceTarget(null)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  loading={replacing}
                  disabled={replaceMode === "EXISTING" && replacementCandidates.length === 0}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  Replace &amp; Transfer All Data
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
