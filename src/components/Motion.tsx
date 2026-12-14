"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";

export function staggerStyle(index: number): React.CSSProperties {
  return { animationDelay: `${Math.min(index, 8) * 40}ms` };
}

/** Angka bergulir halus dengan requestAnimationFrame dan tabular-nums. */
export function RollingNumber({
  value,
  format,
  className = "",
}: {
  value: number;
  format: (n: number) => string;
  className?: string;
}) {
  const reducedMotion = useAppStore((s) => s.reducedMotion);
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const startVal = prevRef.current;
    prevRef.current = value;

    if (reducedMotion || startVal === value) {
      setDisplay(value);
      return;
    }

    const duration = 360;
    let rafId = 0;
    const startTime = performance.now();

    function tick(now: number) {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(startVal + (value - startVal) * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplay(value);
      }
    }

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, reducedMotion]);

  return (
    <span className={`tabular-nums ${className}`}>{format(display)}</span>
  );
}

export type MorphState = "idle" | "loading" | "success";

/** Tombol yang bermorfosis mulus dari tombol penuh -> pil loading bulat -> centang sukses. */
export function MorphButton({
  state,
  idleLabel,
  successLabel = "Tersimpan!",
  className = "",
  disabled,
  type = "button",
  onClick,
  icon,
}: {
  state: MorphState;
  idleLabel: string;
  successLabel?: string;
  className?: string;
  disabled?: boolean;
  type?: "button" | "submit";
  onClick?: () => void;
  icon?: React.ReactNode;
}) {
  const isBusy = state !== "idle";

  return (
    <div className="flex w-full justify-center">
      <button
        type={type}
        disabled={disabled || isBusy}
        onClick={onClick}
        style={{
          transition:
            "width 280ms var(--ease-spring), border-radius 280ms var(--ease-spring), background-color 220ms ease, transform 180ms var(--ease-spring)",
        }}
        className={`flex h-13 items-center justify-center gap-2 font-extrabold active:scale-[0.97] disabled:opacity-45 ${
          state === "loading"
            ? "w-13 rounded-full bg-slate-900 px-0 text-white shadow-md"
            : state === "success"
              ? "w-full rounded-xl bg-emerald-600 px-4 text-white shadow-md"
              : `w-full rounded-xl px-4 ${className}`
        }`}
      >
        {state === "loading" ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : state === "success" ? (
          <span className="catat-pop inline-flex items-center gap-1.5">
            <Check className="h-5 w-5 stroke-[3]" />
            <span>{successLabel}</span>
          </span>
        ) : (
          <>
            {icon}
            <span>{idleLabel}</span>
          </>
        )}
      </button>
    </div>
  );
}

/** Segmented control dengan indikator pil geser (Shared element) dan kurva pegas. */
export function SlidingSegment<T extends string>({
  options,
  value,
  onChange,
  containerClassName = "bg-slate-200 p-1",
  activePillClassName = "bg-slate-950 shadow",
  activeTextClassName = "text-white",
  inactiveTextClassName = "text-slate-700",
  heightClass = "min-h-10",
}: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
  containerClassName?: string;
  activePillClassName?: string;
  activeTextClassName?: string;
  inactiveTextClassName?: string;
  heightClass?: string;
}) {
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  return (
    <div
      className={`relative grid rounded-xl ${containerClassName}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      <div className="pointer-events-none absolute inset-1">
        <div
          className={`catat-spring-pill h-full rounded-lg ${activePillClassName}`}
          style={{
            width: `${100 / options.length}%`,
            transform: `translateX(${activeIndex * 100}%)`,
          }}
        />
      </div>

      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`relative z-10 flex ${heightClass} items-center justify-center rounded-lg px-2 text-xs font-extrabold transition-colors duration-200 ${
              isActive ? activeTextClassName : inactiveTextClassName
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/** Modal sheet dengan animasi masuk 250ms spring dan keluar cepat 150ms. */
export function AnimatedModalShell({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(open);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setExiting(false);
      return;
    }
    if (!mounted) return;
    setExiting(true);
    const timer = setTimeout(() => {
      setMounted(false);
      setExiting(false);
    }, 150);
    return () => clearTimeout(timer);
  }, [open, mounted]);

  useEffect(() => {
    if (!mounted) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mounted, onClose]);

  if (!mounted) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4 ${
        exiting ? "catat-backdrop-out" : "catat-backdrop-in"
      }`}
    >
      <div
        className={`max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl ${
          exiting ? "catat-sheet-out" : "catat-sheet-in"
        }`}
      >
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-lg font-extrabold text-slate-950">{title}</h3>
            {subtitle && (
              <p className="text-xs font-medium text-slate-600">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-slate-100 text-slate-800 transition-transform active:scale-95 active:bg-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
