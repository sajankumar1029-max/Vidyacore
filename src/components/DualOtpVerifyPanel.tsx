"use client";

import React from "react";
import { Mail, Smartphone, RefreshCw } from "lucide-react";
import { Input } from "@/components/ui";

export function DualOtpVerifyPanel({
  emailOtp,
  onEmailOtpChange,
  phoneOtp,
  onPhoneOtpChange,
  maskedEmail,
  maskedPhone,
  onResend,
  resending,
  onBack,
  backLabel = "← Change details",
  title,
  subtitle,
  emailLabel = "Email OTP (6 digits)",
  phoneLabel = "Mobile OTP (6 digits)",
  resendLabel = "Resend Both OTPs",
  demoEmailOtp,
  demoPhoneOtp,
}: {
  emailOtp: string;
  onEmailOtpChange: (v: string) => void;
  phoneOtp: string;
  onPhoneOtpChange: (v: string) => void;
  maskedEmail?: string;
  maskedPhone?: string;
  onResend?: () => void;
  resending?: boolean;
  onBack?: () => void;
  backLabel?: string;
  title?: string;
  subtitle?: string;
  emailLabel?: string;
  phoneLabel?: string;
  resendLabel?: string;
  demoEmailOtp?: string | null;
  demoPhoneOtp?: string | null;
}) {
  return (
    <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 dark:border-blue-900/60 dark:bg-blue-950/25">
      {(title || subtitle) && (
        <div>
          {title && (
            <p className="text-xs font-bold text-[#1E3A8A] dark:text-blue-200">{title}</p>
          )}
          {subtitle && (
            <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">{subtitle}</p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--fg)]">
            <Mail className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-blue-400" />
            <span>{emailLabel}</span>
            <span className="text-red-500">*</span>
          </label>
          <Input
            type="text"
            required
            inputMode="numeric"
            maxLength={6}
            value={emailOtp}
            onChange={(e) => onEmailOtpChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="000000"
            className="bg-white text-center font-mono text-lg font-bold tracking-[0.35em] dark:bg-slate-900"
          />
          {maskedEmail && (
            <p className="mt-1 truncate text-[10px] text-[var(--fg-muted)]">
              Sent to {maskedEmail}
              {demoEmailOtp ? ` · Demo: ${demoEmailOtp}` : ""}
            </p>
          )}
        </div>

        <div>
          <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--fg)]">
            <Smartphone className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
            <span>{phoneLabel}</span>
            <span className="text-red-500">*</span>
          </label>
          <Input
            type="text"
            required
            inputMode="numeric"
            maxLength={6}
            value={phoneOtp}
            onChange={(e) => onPhoneOtpChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="000000"
            className="bg-white text-center font-mono text-lg font-bold tracking-[0.35em] dark:bg-slate-900"
          />
          {maskedPhone && (
            <p className="mt-1 truncate text-[10px] text-[var(--fg-muted)]">
              Sent to {maskedPhone}
              {demoPhoneOtp ? ` · Demo: ${demoPhoneOtp}` : ""}
            </p>
          )}
        </div>
      </div>

      {(onBack || onResend) && (
        <div className="flex items-center justify-between pt-1 text-xs">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="cursor-pointer font-medium text-[var(--fg-muted)] hover:underline"
            >
              {backLabel}
            </button>
          ) : (
            <span />
          )}
          {onResend && (
            <button
              type="button"
              disabled={resending}
              onClick={onResend}
              className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#1E3A8A] hover:underline disabled:opacity-50 dark:text-blue-400"
            >
              <RefreshCw className={`h-3 w-3 ${resending ? "animate-spin" : ""}`} />
              {resendLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
