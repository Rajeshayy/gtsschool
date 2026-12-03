"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import campus from "./campus.webp";
import transport from "./transport.webp";
import styles from "./login.module.css";

const scenes = [
  { image: campus, label: "Campus courtyard" },
  { image: transport, label: "School bus" },
];

export function SchoolScenes() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (paused || reducedMotion) return;
    const timer = window.setTimeout(() => setActive((active + 1) % scenes.length), 6500);
    return () => window.clearTimeout(timer);
  }, [active, paused, reducedMotion]);

  return (
    <section className={styles.scenes} aria-label="School life">
      {scenes.map(({ image, label }, index) => (
        <Image
          key={label}
          src={image}
          alt=""
          fill
          unoptimized
          priority={index === 0}
          loading={index === 0 ? undefined : "eager"}
          className={active === index ? styles.activeScene : undefined}
        />
      ))}
      <div className={styles.sceneCopy}>
        <p className={styles.sceneLabel}>Life at Premia</p>
        <h2>Every school day starts with a journey.</h2>
        <p>From the first pickup to the last bell, we help families and school teams stay connected.</p>
        <div className={styles.sceneControls} role="group" aria-label="School photo controls">
          {scenes.map(({ label }, index) => (
            <button key={label} type="button" className={styles.sceneDot}
              aria-label={label} aria-pressed={active === index}
              onClick={() => { setActive(index); setPaused(true); }} />
          ))}
          {!reducedMotion && (
            <button type="button" className={styles.pause} onClick={() => setPaused(value => !value)}>
              {paused ? "Play slideshow" : "Pause slideshow"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
