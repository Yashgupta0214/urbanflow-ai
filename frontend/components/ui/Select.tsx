"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function Select({
  value,
  onChange,
  options,
  placeholder = "Select…",
  disabled = false,
  className = "",
  ariaLabel,
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-xs font-medium transition-colors outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
          open
            ? "border-[#34D399] bg-uf-elevated text-uf-text"
            : "border-uf-border bg-uf-secondary text-uf-text hover:border-uf-dim/70"
        }`}
      >
        <span className={`truncate ${selected ? "text-uf-text" : "text-uf-dim"}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-uf-dim transition-transform duration-150 ${
            open ? "rotate-180 text-[#6EE7B7]" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="no-scrollbar maps-glass-strong absolute left-0 right-0 z-50 mt-1.5 max-h-56 overflow-y-auto rounded-md border border-uf-border p-1"
        >
          {options.length === 0 ? (
            <div className="px-2.5 py-2 text-xs text-uf-dim">{placeholder}</div>
          ) : (
            options.map((opt) => {
              const active = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded px-2.5 py-1.5 text-left text-xs transition-colors ${
                    active
                      ? "bg-[#34D399]/15 font-medium text-[#6EE7B7]"
                      : "text-uf-text hover:bg-uf-secondary"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#6EE7B7]" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
