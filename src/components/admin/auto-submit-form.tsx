"use client";

import Form from "next/form";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * A search form (GET) that sends itself when a field is done changing: a select picked, a date
 * completed, a text field left. Only once every required field is valid, so half a period is
 * never sent. Without JavaScript, the `fallback` button sends it.
 * `reset`: fields emptied when another one changes ({ vehicle: ["rate"] }: a new car, its own rate).
 */
export function AutoSubmitForm({
  action,
  children,
  fallback,
  reset = {},
  className,
}: {
  action: string;
  children: ReactNode;
  fallback: ReactNode;
  reset?: Record<string, string[]>;
  className?: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const resetRef = useRef(reset);
  useEffect(() => {
    resetRef.current = reset;
  });
  useEffect(() => {
    const el = form.current;
    if (!el) return;
    // The native "change" event, not React's onChange (which fires on every key typed).
    const onChange = (e: Event) => {
      const name = (e.target as HTMLInputElement | null)?.name;
      for (const other of (name && resetRef.current[name]) || []) {
        const field = el.elements.namedItem(other);
        if (field instanceof HTMLInputElement) field.value = "";
      }
      if (el.checkValidity()) el.requestSubmit();
    };
    el.addEventListener("change", onChange);
    return () => el.removeEventListener("change", onChange);
  }, []);
  return (
    <Form ref={form} action={action} replace scroll={false} className={className}>
      {children}
      <noscript>{fallback}</noscript>
    </Form>
  );
}
