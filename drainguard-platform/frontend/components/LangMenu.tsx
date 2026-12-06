"use client";
import { useEffect, useRef, useState } from "react";
import { LANGS, useI18n } from "@/lib/i18n";

/** Language dropdown: animated menu, keyboard friendly (arrows, Enter, Escape), closes on outside click. */
export default function LangMenu() {
  const { lang, setLang, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const current = LANGS.find((l) => l.code === lang)!;

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);
  useEffect(() => { if (open) items.current[focus]?.focus(); }, [open, focus]);

  const toggle = () => { setFocus(Math.max(0, LANGS.findIndex((l) => l.code === lang))); setOpen((o) => !o); };
  const pick = (code: (typeof LANGS)[number]["code"]) => { setLang(code); setOpen(false); };
  const onKey = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") { setOpen(false); e.preventDefault(); }
    if (e.key === "ArrowDown") { setFocus((f) => (f + 1) % LANGS.length); e.preventDefault(); }
    if (e.key === "ArrowUp") { setFocus((f) => (f - 1 + LANGS.length) % LANGS.length); e.preventDefault(); }
  };

  return (
    <div className="lang" ref={root} onKeyDown={onKey}>
      <button className="btn lang-btn" aria-haspopup="listbox" aria-expanded={open} aria-label={t("lang.label")} onClick={toggle}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
        </svg>
        <span>{current.label}</span>
        <svg className="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
      </button>
      <ul className={`lang-menu ${open ? "open" : ""}`} role="listbox" aria-label={t("lang.label")}>
        {LANGS.map((l, i) => (
          <li key={l.code} role="none">
            <button ref={(el) => { items.current[i] = el; }} role="option" aria-selected={l.code === lang} tabIndex={open ? 0 : -1}
              lang={l.code} dir={l.dir} className={l.code === lang ? "sel" : ""} onClick={() => pick(l.code)}>
              <span className="lang-name">{l.label}</span>
              <span className="lang-code">{l.short}</span>
              {l.code === lang && <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden><path d="m5 12 5 5 9-10" /></svg>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
