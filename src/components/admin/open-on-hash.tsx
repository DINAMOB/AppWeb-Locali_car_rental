"use client";

import { useEffect } from "react";

/**
 * Calls back with the element the address points at (#id): on arrival, when the hash changes, and
 * when a link to the same hash is clicked again.
 */
export function onHashTarget(found: (element: HTMLElement) => void): () => void {
  let timer = 0;
  const look = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const element = document.getElementById(window.location.hash.slice(1));
      if (element) found(element);
    });
  };
  const onClick = (e: MouseEvent) => {
    if (e.target instanceof Element && e.target.closest('a[href^="#"]')) look();
  };
  look();
  window.addEventListener("hashchange", look);
  document.addEventListener("click", onClick);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("hashchange", look);
    document.removeEventListener("click", onClick);
  };
}

/** Opens the folds (<details>) around what a link points at: a browser may leave them closed. */
export function OpenOnHash() {
  useEffect(
    () =>
      onHashTarget((element) => {
        for (let e: HTMLElement | null = element; e; e = e.parentElement) {
          if (e instanceof HTMLDetailsElement) e.open = true;
        }
        requestAnimationFrame(() => element.scrollIntoView());
      }),
    [],
  );
  return null;
}
