'use client';
import { useRef, useState, type PointerEvent } from 'react';
import p from './Post.module.css';

const ink = '#211937';
const yellow = '#ffdc44';
const paper = '#fffaf0';
const pink = '#ff87bc';
const blue = '#5643ee';
const star =
  'M0 -39 Q5 -42 9 -31 L17 -14 36 -11 Q47 -9 38 1 L24 15 26 34 Q26 44 16 39 L0 30 -17 39 Q-27 44 -26 33 L-23 15 -38 0 Q-46 -9 -36 -11 L-17 -14 -8 -32 Q-5 -39 0 -39Z';

export function Mark() {
  return (
    <svg width="40" height="40" viewBox="-48 -48 96 96" aria-hidden="true">
      <g transform="rotate(-12)" stroke={ink} strokeWidth="5" strokeLinejoin="round">
        <path d={star} fill={yellow} />
        <path d="M-10 -6v8M10 -6v8M-9 12q9 10 18 0" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  );
}
export function PostIcon({ index }: { index: number }) {
  return (
    <svg
      viewBox="0 0 90 76"
      aria-hidden="true"
      width="84"
      height="72"
      stroke={ink}
      strokeWidth="3"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {index === 0 ? (
        <g transform="rotate(-9 45 37)">
          <circle cx="44" cy="41" r="28" fill={ink} />
          <circle cx="44" cy="37" r="28" fill={yellow} />
          <path d="M44 37V9a28 28 0 0 1 26 38Z" fill={pink} />
          <path d="M44 37L70 47A28 28 0 0 1 26 58Z" fill="#83e4c0" />
          <path d="M72 12l5 -6M77 19l8 -2M14 21l-7 -4" fill="none" />
        </g>
      ) : index === 1 ? (
        <g transform="rotate(9 45 37)">
          <rect x="15" y="19" width="60" height="43" rx="5" fill={ink} />
          <rect x="15" y="15" width="60" height="43" rx="5" fill={paper} />
          <path d="M17 18L45 40 73 18M16 56L37 35M74 56L54 35" fill="none" />
          <path d="M45 47C17 31 40 22 45 32C52 21 72 31 45 47Z" fill="#ff6650" />
          <path d="M7 14l-4 -4M11 8V3M78 51l6 3" fill="none" />
        </g>
      ) : (
        <g transform="rotate(-9 45 37)">
          <path d="M31 57l-8 10M58 57l8 10M45 15V7" strokeWidth="5" />
          <path d="M13 25C2 9 24 -1 31 10ZM57 10C66 -1 86 13 76 26Z" fill={blue} />
          <circle cx="44" cy="38" r="27" fill="#8fe4c3" />
          <circle cx="44" cy="38" r="20" fill={paper} />
          <path d="M44 24V38L55 43" fill="none" />
          <path d="M8 37l-5 4M79 33l6 -2" />
        </g>
      )}
    </svg>
  );
}
function Shoe() {
  return (
    <g strokeWidth="4.8">
      <path fill={paper} d="M-23 -15Q-19 -27 -11 -24L15 -20Q23 -19 20 -9L14 2 -22 1Z" />
      <path
        fill={blue}
        d="M-27 -5Q-34 8 -34 35L48 36Q59 10 32 3L18 0Q12 -9 4 -5Q-4 1 -12 -5Q-21 -14 -27 -5Z"
      />
      <path fill={paper} d="M20 33Q19 9 39 6Q55 10 51 34ZM-34 29Q0 36 52 28L51 40Q20 48 -33 40Z" />
      <path d="M5 -2l-7 9M16 0L9 10" stroke={paper} />
      <circle cx="-19" cy="13" r="5" fill={yellow} strokeWidth="2.5" />
    </g>
  );
}
function Spark({ x, y, size, color }: { x: number; y: number; size: number; color: string }) {
  return (
    <g transform={'translate(' + x + ' ' + y + ') scale(' + size + ')'}>
      <path
        className={p.spark}
        d="M0 -23Q3 -3 17 0Q3 3 0 23Q-4 3 -17 0Q-3 -3 0 -23Z"
        fill={color}
        strokeWidth="3"
      />
    </g>
  );
}
export function Courier() {
  const [open, setOpen] = useState(false);
  const art = useRef<HTMLButtonElement>(null);
  function follow(e: PointerEvent<HTMLButtonElement>) {
    if (
      document.documentElement.hasAttribute('data-still') ||
      e.pointerType !== 'mouse' ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.x - r.width / 2,
      y = e.clientY - r.y - r.height / 2;
    const length = Math.hypot(x, y) || 1;
    art.current?.style.setProperty('--dx', (5 * x) / length + 'px');
    art.current?.style.setProperty('--dy', (6 * y) / length + 'px');
  }
  return (
    <button
      type="button"
      ref={art}
      className={p.art}
      aria-expanded={open}
      aria-describedby={open ? 'aeon-letter' : undefined}
      aria-label={
        open ? 'psst, tap me! Tap to close Gautam’s note' : 'psst, tap me! Open Gautam’s note'
      }
      onClick={() => setOpen(!open)}
      onPointerMove={follow}
      onPointerLeave={() => {
        art.current?.style.removeProperty('--dx');
        art.current?.style.removeProperty('--dy');
      }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 610 520"
        fill="none"
        stroke={ink}
        strokeWidth="5"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path
          d="M-7 329C100 384 172 261 99 254C17 246 74 437 301 382S594 176 566 106"
          strokeWidth="2.8"
          strokeDasharray="7 10"
          opacity=".75"
        />
        <path
          fill={paper}
          d="M428 123Q424 104 445 101C453 50 512 58 515 95Q548 77 560 110Q589 104 592 124Z"
          strokeWidth="3.5"
        />
        <path
          fill={paper}
          d="M14 195Q9 175 40 173C42 142 84 130 99 162Q119 147 139 178Q161 174 167 195Z"
          strokeWidth="3.5"
        />
        <path fill="#aaa2f1" stroke="none" d="M105 461C113 434 473 429 498 454S117 493 105 461Z" />
        <Spark x={150} y={88} color={yellow} size={1.05} />
        <Spark x={104} y={114} color={paper} size={0.62} />
        <Spark x={536} y={303} size={1.28} color={pink} />
        <Spark x={567} y={330} size={0.64} color={paper} />
        <Spark x={89} y={417} color={yellow} size={0.84} />
        <g className={p.float}>
          <g transform="rotate(-9 300 251)">
            <path strokeWidth="22" d="M245 309Q245 420 131 371M341 318Q346 381 403 391" />
            <g transform="translate(118 361) rotate(-111)">
              <Shoe />
            </g>
            <g transform="translate(404 397) rotate(-22)">
              <Shoe />
            </g>
            <path strokeWidth="19" d="M432 216Q506 223 519 175" />
            <g transform="translate(521 165) rotate(14)">
              <g className={p.wave}>
                <path
                  d="M-20 -7C-38 -9 -49 -30 -37 -34Q-33 -37 -19 -27C-35 -59 -14 -66 -8 -39L-4 -25C-6 -45 0 -68 13 -58Q20 -52 11 -24C24 -51 39 -40 31 -25L23 -10C45 -26 49 -5 34 6Q25 20 4 20Q-24 23 -20 -7Z"
                  fill={paper}
                  strokeWidth="4"
                />
                <path d="M-20 -27Q6 -17 -6 1M-14 12Q7 18 16 11" strokeWidth="3.5" />
                <rect x="-24" y="13" width="43" height="16" rx="8" fill={paper} strokeWidth="4" />
              </g>
            </g>
            <path
              fill="#f79834"
              d="M289 65Q304 45 324 65L377 154L475 178Q519 190 488 224L409 290L418 370Q418 399 389 387L303 337L203 378Q173 388 173 359L186 275L118 200Q93 166 138 162L236 151Z"
            />
            <path
              fill={yellow}
              d="M277 53Q298 20 321 59L373 146L471 168Q507 176 480 207L398 277L405 353Q407 386 377 370L298 325L193 363Q166 372 174 340L185 267L112 192Q87 160 132 153L228 143Z"
            />
            <path
              d="M265 99L287 61Q294 52 301 59M147 167L205 161"
              stroke="#fff4a8"
              strokeWidth="8"
            />
            <g fill={paper}>
              <ellipse cx="274" cy="170" rx="25" ry="37" />
              <ellipse cx="323" cy="170" rx="25" ry="37" />
            </g>
            <g className={p.eyes} fill={ink} stroke="none">
              {[270, 319].map((x) => (
                <g key={x}>
                  <ellipse cx={x} cy="175" rx="12" ry="21" />
                  <circle cx={x - 3} cy="166" r="4" fill={paper} />
                </g>
              ))}
            </g>
            <path d="M272 218Q299 236 330 215C325 264 285 265 272 218Z" fill={ink} />
            <path d="M285 242Q301 227 321 240Q305 267 285 242Z" fill="#ff756a" strokeWidth="3" />
            <path d="M263 220l10 -8M329 209l9 8" strokeWidth="4" />
            <g stroke="none" fill="#ff9974">
              <ellipse cx="231" cy="208" rx="20" ry="10" />
              <ellipse cx="366" cy="208" rx="20" ry="10" />
            </g>
            <path d="M221 202l-5 10M234 202l-5 10M360 202l-5 10M374 202l-5 10" strokeWidth="2.5" />
            <g transform="rotate(17 286 321)">
              <rect x="199" y="266" width="186" height="119" rx="10" fill={ink} />
              <rect x="195" y="260" width="186" height="119" rx="10" fill="#ff8468" />
              <path d="M199 375L275 306Q286 297 301 308L378 376" fill="#ffac89" />
              <path d="M198 265L276 326Q286 335 301 324L378 265" fill="#ff9975" />
              <path d="M289 344C220 304 277 282 288 309C302 281 357 303 289 344Z" fill="#fc4054" />
              <path d="M273 309l-3 5" stroke={paper} strokeWidth="4" />
            </g>
            <path d="M150 226C92 240 115 333 181 297" strokeWidth="18" />
            <g transform="translate(194 293) rotate(-10)" fill={paper} strokeWidth="4">
              <rect x="-33" y="-15" width="18" height="41" rx="8" />
              <path d="M-14 16Q-21 0 -11 -12L0 -29Q12 -36 12 -20L10 -12Q40 -17 42 -7Q43 0 31 3Q46 5 39 15Q38 20 29 20Q34 33 18 34Q-7 34 -14 16Z" />
              <path fill="none" d="M31 3L17 5M29 20L18 19" />
            </g>
          </g>
        </g>
        <path d="M391 54q5 -23 14 -30M413 70l24 -21M424 90l22 -6" strokeWidth="4" />
        <path d="M534 398Q541 361 460 351M475 341L456 351L470 365" strokeWidth="3" />
      </svg>
      <span className={p.hint} aria-hidden="true">
        psst, tap me!
      </span>
      {open && (
        <span id="aeon-letter" role="note" className={p.letter}>
          <span>Hey there,</span>Try a tiny rehearsal. Give someone a test card and see if they can
          claim their share without you explaining a thing.<strong>With love, Gautam ♡</strong>
          <small>Tap to close</small>
        </span>
      )}
    </button>
  );
}
