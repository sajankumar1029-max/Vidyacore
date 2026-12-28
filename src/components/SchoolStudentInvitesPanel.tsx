"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Send,
  Copy,
  Check,
  MessageCircle,
  Mail,
  Ban,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
} from "lucide-react";
import { Badge, Button, Card, Input, Select } from "./ui";

interface InviteRow {
  id: string;
  tokenPreview: string;
  label: string;
  classLevelId: string | null;
  className: string | null;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  createdAt: string;
  createdByName: string;
  status: "ACTIVE" | "USED" | "EXPIRED" | "REVOKED";
}

interface ApprovalRow {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  rollNumber: string;
  className: string;
  medium: string;
  targetExam: string;
  inviteLabel: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  requestedAt: string;
  reviewedAt?: string;
  reviewedByName?: string;
}

function buildStudentInviteMessage(
  meta: {
    url: string;
    schoolName: string;
    label: string;
    className: string | null;
    expiresAt: string;
  },
  lang: "BOTH" | "EN" | "HI"
) {
  const exp = new Date(meta.expiresAt).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const classTag = meta.className ? ` (${meta.className})` : "";

  if (lang === "EN") {
    return [
      `Dear Student & Parents,`,
      ``,
      `We are pleased to share that *${meta.schoolName}*${classTag} has partnered with *VidyaCore* (*Official Academic Partner*) for online classes, tests, attendance & homework.`,
      ``,
      `Official Student Admission Link:`,
      `${meta.url}`,
      ``,
      `How to join:`,
      `1. Open the official link above`,
      `2. Enter Student Name, Email, Mobile, Class & Medium (English / Hindi)`,
      `3. Verify Email & Mobile OTP`,
      `4. Our School Admin will verify & approve your account shortly`,
      ``,
      `Valid until: ${exp}`,
      ``,
      `Warm regards,`,
      `${meta.schoolName} × VidyaCore`,
    ].join("\n");
  }
  if (lang === "HI") {
    return [
      `प्रिय विद्यार्थी एवं अभिभावक,`,
      ``,
      `हमें यह बताते हुए हर्ष है कि *${meta.schoolName}*${classTag} ने ऑनलाइन कक्षाओं, टेस्ट, उपस्थिति और गृहकार्य के लिए *VidyaCore* (*आधिकारिक शैक्षणिक साझेदारी*) के साथ करार किया है।`,
      ``,
      `आधिकारिक छात्र पंजीकरण लिंक:`,
      `${meta.url}`,
      ``,
      `जुड़ने की प्रक्रिया:`,
      `1. ऊपर दिए गए आधिकारिक लिंक को खोलें`,
      `2. अपना नाम, ईमेल, मोबाइल नंबर, कक्षा और माध्यम (English / हिंदी) भरें`,
      `3. ईमेल और मोबाइल OTP सत्यापित करें`,
      `4. स्कूल एडमिन की मंज़ूरी मिलते ही आपका खाता चालू हो जाएगा`,
      ``,
      `अंतिम तिथि: ${exp}`,
      ``,
      `सादर,`,
      `${meta.schoolName} × VidyaCore`,
    ].join("\n");
  }
  return [
    `Dear Student & Parents / प्रिय विद्यार्थी एवं अभिभावक,`,
    ``,
    `Official Academic Partner: *${meta.schoolName} × VidyaCore*${classTag}`,
    `आधिकारिक शैक्षणिक साझेदारी: *${meta.schoolName} × VidyaCore*${classTag}`,
    ``,
    `Official Joining Link / आधिकारिक जुड़ने का लिंक:`,
    `${meta.url}`,
    ``,
    `1. Enter Name, Email, Mobile, Class & Medium / नाम, ईमेल, मोबाइल, कक्षा व माध्यम भरें`,
    `2. Verify Email & Mobile OTP / ईमेल और मोबाइल OTP सत्यापित करें`,
    `3. School Admin approves your account / स्कूल एडमिन मंज़ूरी देंगे`,
    ``,
    `Valid until / अंतिम तिथि: ${exp}`,
  ].join("\n");
}

export function SchoolStudentInvitesPanel({
  schoolId,
  schoolName,
  classes,
  onChanged,
}: {
  schoolId: string;
  schoolName: string;
  classes: Array<{ id: string; name: string; level: number }>;
  onChanged?: (pendingCount: number) => void;
}) {
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [label, setLabel] = useState("");
  const [classLevelId, setClassLevelId] = useState("");
  const [expiresInDays, setExpiresInDays] = useState("14");
  const [maxUses, setMaxUses] = useState("100");
  const [creating, setCreating] = useState(false);

  const [generatedMeta, setGeneratedMeta] = useState<{
    url: string;
    schoolName: string;
    label: string;
    className: string | null;
    expiresAt: string;
  } | null>(null);
  const [lang, setLang] = useState<"BOTH" | "EN" | "HI">("BOTH");
  const [inviteMessage, setInviteMessage] = useState("");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);

  const [busyApprovalId, setBusyApprovalId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const onChangedRef = React.useRef(onChanged);
  onChangedRef.current = onChanged;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/schools/${schoolId}/student-invites`);
      const d = await res.json();
      if (res.ok) {
        setInvites(d.invites || []);
        setApprovals(d.approvals || []);
        onChangedRef.current?.(Number(d.pendingCount || 0));
      }
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    setCreating(true);
    try {
      const res = await fetch(`/api/admin/schools/${schoolId}/student-invites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_INVITE",
          label: label.trim() || undefined,
          classLevelId: classLevelId || null,
          expiresInDays: Number(expiresInDays) || 14,
          maxUses: Number(maxUses) || 100,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || "Could not create student invite link.");
        return;
      }
      const meta = {
        url: String(d.inviteUrl),
        schoolName: String(d.schoolName || schoolName),
        label: String(d.invite?.label || "Student Admission Link"),
        className: (d.invite?.className as string | null) ?? null,
        expiresAt: String(d.invite?.expiresAt),
      };
      setGeneratedMeta(meta);
      setInviteMessage(buildStudentInviteMessage(meta, lang));
      setCopiedUrl(false);
      setCopiedMsg(false);
      setLabel("");
      setMsg("Student joining link created! Share it via Copy, WhatsApp, or Email.");
      await load();
    } finally {
      setCreating(false);
    }
  };

  const handleReview = async (approvalId: string, decision: "APPROVE_STUDENT" | "REJECT_STUDENT") => {
    setBusyApprovalId(approvalId);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/schools/${schoolId}/student-invites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: decision, approvalId }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || "Action failed.");
        return;
      }
      setMsg(
        decision === "APPROVE_STUDENT"
          ? `Approved ${d.studentName}! They can now sign in and access their class.`
          : `Rejected ${d.studentName}'s registration request.`
      );
      await load();
    } finally {
      setBusyApprovalId(null);
    }
  };

  const handleRevoke = async (inviteId: string) => {
    const res = await fetch(
      `/api/admin/schools/${schoolId}/student-invites?inviteId=${encodeURIComponent(inviteId)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setMsg("Student invite link cancelled.");
      await load();
    }
  };

  const copyText = async (text: string, kind: "url" | "msg") => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    if (kind === "url") {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } else {
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 2500);
    }
  };

  const pendingApprovals = approvals.filter((a) => a.status === "PENDING");
  const pastApprovals = approvals.filter((a) => a.status !== "PENDING");

  return (
    <div className="space-y-5">
      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {err}
        </div>
      )}

      {/* Pending Student Approvals Queue */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-amber-50/50 px-4 py-3 dark:bg-amber-950/20">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--fg)]">
            <Clock className="h-4 w-4 text-amber-600" />
            Pending Student Approvals ({pendingApprovals.length})
          </h3>
          <span className="text-[11px] font-medium text-[var(--fg-muted)]">
            Students cannot log in until approved here
          </span>
        </div>

        {loading ? (
          <p className="p-6 text-center text-xs text-[var(--fg-muted)]">Loading approval requests…</p>
        ) : pendingApprovals.length === 0 ? (
          <p className="p-6 text-center text-xs text-[var(--fg-muted)]">
            No pending student approvals right now. Share a student link below to invite students!
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--surface-muted)]/60 text-[11px] uppercase text-[var(--fg-muted)]">
                <tr>
                  <th className="px-4 py-2.5">Student</th>
                  <th className="px-4 py-2.5">Class / Medium</th>
                  <th className="px-4 py-2.5">Email / Mobile</th>
                  <th className="px-4 py-2.5">Link / Requested</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {pendingApprovals.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3">
                      <p className="font-bold text-[var(--fg)]">{a.fullName}</p>
                      <p className="font-mono text-[11px] text-[var(--fg-muted)]">{a.rollNumber}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="cobalt">{a.className}</Badge>
                      <span className="ml-1.5 text-[11px] text-[var(--fg-muted)]">
                        {a.medium === "HINDI" ? "हिंदी" : "EN"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--fg-muted)]">
                      <p>{a.email}</p>
                      <p className="font-mono text-[11px]">{a.phone}</p>
                    </td>
                    <td className="px-4 py-3 text-[var(--fg-muted)]">
                      <p className="font-medium text-[var(--fg)]">{a.inviteLabel}</p>
                      <p className="text-[10px]">
                        {new Date(a.requestedAt).toLocaleString("en-IN", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <Button
                          size="sm"
                          loading={busyApprovalId === a.id}
                          onClick={() => handleReview(a.id, "APPROVE_STUDENT")}
                          className="bg-emerald-700 hover:bg-emerald-800"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyApprovalId === a.id}
                          onClick={() => handleReview(a.id, "REJECT_STUDENT")}
                          className="text-red-600 hover:bg-red-50"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject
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

      {/* Generate Student Joining Link */}
      <Card className="p-5">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--fg)]">
          <Send className="h-4 w-4 text-[#0F5C5E] dark:text-teal-400" />
          Share Student Joining Link
        </h3>
        <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
          Send this link to students or class WhatsApp groups. When a student joins, you immediately receive an approval notification.
        </p>

        <form onSubmit={handleCreate} className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <Input
            placeholder="Label (e.g. Class 10 Batch A)"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <Select value={classLevelId} onChange={(e) => setClassLevelId(e.target.value)}>
            <option value="">Student chooses class</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                Lock to {c.name}
              </option>
            ))}
          </Select>
          <Select value={expiresInDays} onChange={(e) => setExpiresInDays(e.target.value)}>
            <option value="7">Valid for 7 days</option>
            <option value="14">Valid for 14 days</option>
            <option value="30">Valid for 30 days</option>
            <option value="60">Valid for 60 days</option>
          </Select>
          <Select value={maxUses} onChange={(e) => setMaxUses(e.target.value)}>
            <option value="1">1 student (single-use)</option>
            <option value="50">Up to 50 students</option>
            <option value="100">Up to 100 students</option>
            <option value="500">Up to 500 students</option>
          </Select>
          <Button
            type="submit"
            size="sm"
            loading={creating}
            className="h-10 bg-[#0F5C5E] hover:bg-[#0B4749]"
          >
            Generate Student Link
          </Button>
        </form>

        {generatedMeta && (
          <div className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Ready to Share with Students
              </p>
              <div className="inline-flex rounded-lg border border-emerald-200 bg-white p-0.5 text-[11px] font-semibold dark:border-emerald-800 dark:bg-slate-900">
                {([
                  { k: "BOTH", l: "Bilingual" },
                  { k: "EN", l: "English" },
                  { k: "HI", l: "हिंदी" },
                ] as const).map((o) => (
                  <button
                    key={o.k}
                    type="button"
                    onClick={() => {
                      setLang(o.k);
                      setInviteMessage(buildStudentInviteMessage(generatedMeta, o.k));
                      setCopiedMsg(false);
                    }}
                    className={`cursor-pointer rounded-md px-2.5 py-1 ${
                      lang === o.k ? "bg-emerald-700 text-white" : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {o.l}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                readOnly
                value={generatedMeta.url}
                onFocus={(e) => e.currentTarget.select()}
                className="h-9 flex-1 rounded-lg border border-emerald-300 bg-white px-3 font-mono text-xs text-slate-800 dark:border-emerald-800 dark:bg-slate-900 dark:text-slate-100"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => copyText(generatedMeta.url, "url")}
                className="border-emerald-300 bg-white text-emerald-900"
              >
                {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedUrl ? "Link Copied!" : "Copy Link"}
              </Button>
            </div>

            <textarea
              rows={7}
              value={inviteMessage}
              onChange={(e) => {
                setInviteMessage(e.target.value);
                setCopiedMsg(false);
              }}
              className="w-full rounded-lg border border-emerald-300 bg-white p-3 text-xs leading-relaxed text-slate-800 dark:border-emerald-800 dark:bg-slate-900 dark:text-slate-100"
            />

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => copyText(inviteMessage, "msg")}
                className="bg-emerald-700 hover:bg-emerald-800"
              >
                {copiedMsg ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedMsg ? "Message Copied!" : "Copy Full Message"}
              </Button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(inviteMessage)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-xs font-semibold text-white hover:bg-[#1ebe5d]"
              >
                <MessageCircle className="h-3.5 w-3.5" /> Send on WhatsApp
              </a>
              <a
                href={`mailto:?subject=${encodeURIComponent(
                  `Join ${generatedMeta.schoolName} on VidyaCore`
                )}&body=${encodeURIComponent(inviteMessage.replace(/\*/g, ""))}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-white px-3 text-xs font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-100"
              >
                <Mail className="h-3.5 w-3.5" /> Send via Email
              </a>
            </div>
          </div>
        )}

        {invites.length > 0 && (
          <div className="mt-4 overflow-x-auto border-t border-[var(--border)] pt-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
              Active &amp; Recent Student Links ({invites.length})
            </p>
            <table className="w-full text-left text-xs">
              <thead className="text-[11px] uppercase text-[var(--fg-muted)]">
                <tr>
                  <th className="py-1.5 pr-3">Label</th>
                  <th className="py-1.5 pr-3">Class</th>
                  <th className="py-1.5 pr-3">Status</th>
                  <th className="py-1.5 pr-3">Joined</th>
                  <th className="py-1.5 pr-3">Expires</th>
                  <th className="py-1.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {invites.slice(0, 10).map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-2 pr-3 font-semibold">{inv.label}</td>
                    <td className="py-2 pr-3 text-[var(--fg-muted)]">{inv.className || "Any"}</td>
                    <td className="py-2 pr-3">
                      <Badge
                        variant={
                          inv.status === "ACTIVE"
                            ? "emerald"
                            : inv.status === "USED"
                            ? "cobalt"
                            : inv.status === "REVOKED"
                            ? "crimson"
                            : "amber"
                        }
                      >
                        {inv.status}
                      </Badge>
                    </td>
                    <td className="py-2 pr-3 font-mono text-[var(--fg-muted)]">
                      {inv.usedCount}/{inv.maxUses}
                    </td>
                    <td className="py-2 pr-3 text-[var(--fg-muted)]">
                      {new Date(inv.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                    </td>
                    <td className="py-2 text-right">
                      {inv.status === "ACTIVE" ? (
                        <Button size="sm" variant="ghost" onClick={() => handleRevoke(inv.id)}>
                          <Ban className="h-3.5 w-3.5 text-red-600" /> Revoke
                        </Button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {pastApprovals.length > 0 && (
        <Card className="p-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
            Recent Approval History ({pastApprovals.length})
          </p>
          <div className="space-y-1.5 text-xs">
            {pastApprovals.slice(0, 10).map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-3 py-2">
                <span>
                  <strong>{a.fullName}</strong> ({a.rollNumber} · {a.className})
                </span>
                <div className="flex items-center gap-2">
                  <Badge variant={a.status === "APPROVED" ? "emerald" : "crimson"}>
                    {a.status}
                  </Badge>
                  {a.reviewedByName && (
                    <span className="text-[11px] text-[var(--fg-muted)]">by {a.reviewedByName}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
