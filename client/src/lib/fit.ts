import { useLayoutEffect, useRef } from "react";

const SMALLEST = 0.4;

/**
 * Make an element exactly as tall as the screen and step its type down until everything
 * in it fits, so nothing has to be scrolled to. Measuring the page (instead of guessing
 * from text length) also covers phones set to large text or zoomed in. At the smallest
 * size the page scrolls again. Sizes inside the element must be in em.
 */
export function useFitToScreen<T extends HTMLElement>(active: boolean, contentKey: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !active) return;
    const fit = () => {
      element.style.height = `${window.innerHeight}px`;
      let scale = 1;
      element.style.fontSize = "1rem";
      while (element.scrollHeight > element.clientHeight + 1 && scale > SMALLEST) {
        scale -= 0.05;
        element.style.fontSize = `${scale}rem`;
      }
      if (element.scrollHeight > element.clientHeight + 1) element.style.height = "auto";
    };
    fit();
    let gone = false;
    // The heavy typeface can arrive after the first measurement.
    void document.fonts?.ready.then(() => !gone && fit());
    window.addEventListener("resize", fit);
    return () => {
      gone = true;
      window.removeEventListener("resize", fit);
      element.style.height = "";
      element.style.fontSize = "";
    };
  }, [active, contentKey]);
  return ref;
}
