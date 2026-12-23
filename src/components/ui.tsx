"use client";

import { animate, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";

export const spring = { type: "spring", stiffness: 420, damping: 34 } as const;

/** Text whose digits roll to their new value, like a counter. */
export function Rolling({ value, className }: { value: string; className?: string }) {
  const chars = [...value];
  return (
    <span className={`rolling ${className ?? ""}`}>
      <span className="sr-only">{value}</span>
      <span aria-hidden className="rolling-row">
        {chars.map((c, i) => {
          const place = chars.length - i;
          if (!/\d/.test(c)) return <span key={`s${place}`}>{c}</span>;
          return (
            <span key={`d${place}`} className="rolling-digit">
              <span className="rolling-strip" style={{ transform: `translateY(${-Number(c) * 10}%)`, transitionDelay: `${i * 35}ms` }}>
                {"0123456789".split("").map((n) => <span key={n}>{n}</span>)}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}

export function Card({ title, extra, children, className = "", index = 0 }: { title?: string; extra?: ReactNode; children: ReactNode; className?: string; index?: number }) {
  const still = useReducedMotion();
  return (
    <motion.section
      className={`card ${className}`}
      initial={still ? false : { opacity: 0, scale: 0.97, y: 14 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ ...spring, stiffness: 260, delay: index * 0.05 }}
    >
      {title && (
        <header className="card-head">
          <h2>{title}</h2>
          {extra}
        </header>
      )}
      {children}
    </motion.section>
  );
}

/** Fills from zero on first view and glides between values after that. */
export function Bar({ share, tone, striped }: { share: number; tone: "blue" | "green" | "pink"; striped?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef(0);
  const still = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const run = animate(last.current, share, { duration: still ? 0 : 0.9, ease: [0.2, 0.8, 0.2, 1], onUpdate: (v) => { last.current = v; el.style.width = `${v * 100}%`; } });
    return () => run.stop();
  }, [share, still]);
  return <span className="bar"><span ref={ref} className={`bar-fill ${tone} ${striped ? "striped" : ""}`} /></span>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
