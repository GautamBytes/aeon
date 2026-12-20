'use client';

import { useRef } from 'react';
import s from './Story.module.css';

export function Story() {
  const dialog = useRef<HTMLDialogElement>(null);
  const film = useRef<HTMLVideoElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        type="button"
        ref={trigger}
        className={s.watch}
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          void film.current?.play().catch(() => {});
        }}
      >
        <svg aria-hidden="true" viewBox="0 0 28 28" width="24" height="24">
          <circle cx="14" cy="14" r="12" fill="#ffdf51" stroke="currentColor" strokeWidth="2" />
          <path d="M11 8L20 14L11 20Z" fill="currentColor" />
        </svg>
        Watch our story <span aria-hidden="true">↗</span>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="story-title"
        className={s.dialog}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        onClose={() => {
          film.current?.pause();
          trigger.current?.focus({ preventScroll: true });
        }}
      >
        <div className={s.frame}>
          <div className={s.bar}>
            <strong id="story-title">In the top drawer</strong>
            <button type="button" aria-label="Close film" onClick={() => dialog.current?.close()}>
              ×
            </button>
          </div>
          <video
            ref={film}
            src="AEON-film.mp4"
            aria-label="AEON family story and Testnet walkthrough"
            playsInline
            controls
            preload="none"
            poster="assets/poster.png"
          >
            <track kind="captions" label="English" src="AEON-film.vtt" srcLang="en" />
          </video>
          <div className={s.notes}>
            <span>AEON · 2 min 56 sec</span>
            <a href="AEON-film.txt" target="_blank" rel="noreferrer">
              Transcript ↗
            </a>
            <a href="AEON-film.mp4" download>
              Save film ↓
            </a>
          </div>
        </div>
      </dialog>
    </>
  );
}
