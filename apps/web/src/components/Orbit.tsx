'use client';

import { useState, type ReactNode } from 'react';
import { Mark } from './Post';
import { Motion } from './Motion';
import o from './Orbit.module.css';

type Section = 'owner' | 'heir' | 'guardian';
type Page = Section | 'welcome' | 'lab' | 'study';
const hosted = process.env.NEXT_PUBLIC_AEON_STATIC === '1';
const home = hosted ? './' : '/';
const paths = { owner: 'vault/', heir: 'claim/', guardian: 'guardian/', lab: 'lab/' };
const routes = [
  ['owner', 'My vault'],
  ['heir', 'Claim a share'],
  ['guardian', 'Guardian'],
  ['lab', 'Evidence lab'],
] as const;

export function Badge({
  name,
}: {
  name: Section | 'lab' | 'wallet' | 'home' | 'up' | 'upload' | 'key' | 'time';
}) {
  return (
    <svg
      width="30"
      height="30"
      viewBox="0 0 36 36"
      stroke="#211937"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="#fffaf0"
      aria-hidden="true"
    >
      {name === 'owner' ? (
        <g transform="rotate(-6 18 18)">
          <rect x="3" y="5" width="30" height="27" rx="6" fill="#aa96ff" />
          <rect x="6" y="8" width="24" height="21" rx="4" />
          <circle cx="17" cy="18" r="6" fill="#ffda42" />
          <path d="M17 15v3l-3 2m12 -6v8" />
        </g>
      ) : name === 'heir' ? (
        <g transform="rotate(7 18 18)">
          <rect x="2" y="7" width="32" height="23" rx="4" fill="#ffadd1" />
          <path d="M4 9L18 21L32 9M4 28L12 18M32 28L24 18" />
          <path fill="#ff7356" d="M18 25C3 15 15 11 18 16C22 10 33 16 18 25Z" />
        </g>
      ) : name === 'guardian' ? (
        <>
          <path fill="#86eece" d="M18 2Q23 7 32 8Q33 25 18 34Q3 26 4 8Q12 7 18 2Z" />
          <path fill="#fffaf0" d="M11 18l3 -3 3 3 6 -7 3 3 -9 11Z" />
        </>
      ) : name === 'lab' ? (
        <g transform="rotate(11 18 18)">
          <path d="M12 4H24V8H22V15L31 27Q34 32 27 32H9Q3 32 5 27L14 15V8H12Z" />
          <path fill="#ffdf51" d="M11 20Q15 17 25 20L31 27Q34 32 27 32H9Q3 32 5 27Z" />
          <path d="M15 25h1M21 28h1M28 9h1M7 13h1" />
        </g>
      ) : name === 'wallet' ? (
        <>
          <path d="M4 12L25 4L27 13" fill="#99eac6" />
          <rect x="3" y="11" width="29" height="20" rx="4" fill="#d2c2ff" />
          <rect x="20" y="17" width="14" height="9" rx="3" fill="#fffaf0" />
          <path d="M25 21.5h1" />
        </>
      ) : name === 'up' ? (
        <path d="M7 17L18 6L29 17M18 7V30" fill="none" strokeWidth="3.5" />
      ) : name === 'upload' ? (
        <>
          <path d="M3 22V30Q3 33 6 33H30Q33 33 33 30V22" fill="#ffdb43" />
          <path d="M10 13L18 5L26 13M18 6V25" strokeWidth="3" fill="none" />
        </>
      ) : name === 'time' ? (
        <>
          <circle cx="18" cy="18" r="15" fill="#fffaf0" />
          <path d="M18 9V18L25 22" strokeWidth="3" fill="none" />
        </>
      ) : name === 'key' ? (
        <path d="M21 22a10 10 0 1 0 -7 -7L3 26V33H10V29H15Z M23 10a2 2 0 1 0 1 0Z" fill="#ffdf51" />
      ) : (
        <path fill="#ffbece" d="M3 17L18 3L33 17H30V31H21V22H15V31H6V17Z" />
      )}
    </svg>
  );
}

export function Navigation({
  page,
  move,
  children,
}: {
  page: Page;
  move?: (v: Section | 'welcome') => void;
  children?: ReactNode;
}) {
  const logo = (
    <>
      <Mark />
      aeon
    </>
  );
  return (
    <header className={o.nav} data-hosted={hosted || undefined}>
      {move ? (
        <button className={o.logo} aria-label="AEON home" onClick={() => move('welcome')}>
          {logo}
        </button>
      ) : (
        <a href={home} className={o.logo} aria-label="AEON home">
          {logo}
        </a>
      )}
      <nav aria-label="AEON sections">
        {routes.map(([key, name]) => {
          const content = (
            <>
              <Badge name={key} />
              <span>{name}</span>
              {hosted && (
                <span className={o.short} aria-hidden="true">
                  {key === 'owner'
                    ? 'Vault'
                    : key === 'heir'
                      ? 'Claim'
                      : key === 'guardian'
                        ? 'Guardian'
                        : 'Lab'}
                </span>
              )}
            </>
          );
          return move && key !== 'lab' ? (
            <button
              key={key}
              data-item={key}
              aria-label={name}
              aria-pressed={page === key}
              onClick={() => move(key)}
            >
              {content}
            </button>
          ) : (
            <a
              data-item={key}
              aria-label={name}
              aria-current={page === key ? 'page' : undefined}
              href={hosted ? paths[key] : key === 'lab' ? '/lab' : '/?view=' + key}
              target={move ? '_blank' : undefined}
              rel="noreferrer"
              key={key}
            >
              {content}
            </a>
          );
        })}
        {hosted && (
          <a data-item="demo" href="try/" target="_blank" rel="noreferrer" aria-label="Try Demo">
            <svg
              aria-hidden="true"
              viewBox="0 0 36 36"
              fill="#ff9e93"
              stroke="#211937"
              strokeWidth="2.5"
              strokeLinejoin="round"
            >
              <rect x="2" y="5" width="32" height="26" rx="7" transform="rotate(-6 18 18)" />
              <path d="M14 11L25 18L14 25Z" fill="#ffdf51" />
            </svg>
            <span>Try Demo</span>
            <span className={o.short} aria-hidden="true">
              Demo
            </span>
          </a>
        )}
      </nav>
      <div className={o.end}>
        <span className={o.live}>
          <i />
          Stellar Testnet
        </span>
        {children || (
          <a className={o.back} href={home}>
            <Badge name="home" /> Back home
          </a>
        )}
      </div>
    </header>
  );
}

function Planet({ happy }: { happy: boolean }) {
  return (
    <svg viewBox="0 0 280 168" aria-hidden="true" className={o.planet}>
      <g fill="none" strokeWidth="4" stroke="#211937" strokeLinecap="round" strokeLinejoin="round">
        <g transform="rotate(-17 140 84)">
          <ellipse cx="140" cy="84" rx="134" ry="25" fill="#fa8bbd" />
          <circle cx="140" cy="84" r="72" fill="#ffda44" />
          <path d="M72 64Q93 3 156 16" stroke="#fff99f" strokeWidth="6" />
          <path d="M85 129Q160 168 209 69C219 156 123 183 85 129" fill="#ff9667" stroke="none" />
          <g fill="#211937" transform="rotate(10 140 84)">
            {happy ? (
              <path
                fill="#ff5773"
                d="M110 75C74 51 104 41 110 55C116 40 145 51 110 75ZM162 75C126 51 156 41 162 55C168 40 197 51 162 75Z"
              />
            ) : (
              <path fill="none" d="M100 66Q110 47 119 66M151 66Q161 47 171 66" />
            )}
            <path d="M126 71Q136 91 147 71" fill="none" />
            <g fill="#ff8472" stroke="none">
              <ellipse cx="97" cy="78" rx="10" ry="6" />
              <ellipse cx="174" cy="78" rx="10" ry="6" />
            </g>
          </g>
          <path d="M6 84C35 104 228 107 274 84C274 120 6 121 6 84Z" fill="#ff95c9" />
          <path d="M21 94Q70 118 249 100" stroke="#ffd1df" strokeWidth="3" />
        </g>
        <g stroke="none" fill="#ffdb53">
          <path d="M36 14Q36 33 51 34Q38 36 36 55Q34 36 21 34Q35 33 36 14Z" />
          <path d="M240 113Q240 130 258 132Q240 135 240 152Q238 135 223 132Q238 130 240 113Z" />
        </g>
      </g>
    </svg>
  );
}
export function Footer() {
  const [happy, setHappy] = useState(false);
  return (
    <footer className={o.foot}>
      <div className={o.land}>
        <div className={o.sign}>
          <span>
            Made with <b>♥</b> by Gautam
          </span>
          <strong>
            See you in <em>orbit!</em>
          </strong>
        </div>
        <button
          type="button"
          className={o.world}
          aria-label={
            happy
              ? 'right back at you! Send the planet some love'
              : 'give me a little love · Send the planet some love'
          }
          aria-pressed={happy}
          onClick={() => setHappy(!happy)}
        >
          <Planet happy={happy} />
          <span>{happy ? 'right back at you!' : 'give me a little love'}</span>
        </button>
        <div className={o.links} data-hosted={hosted || undefined}>
          <a href={hosted ? paths.lab : '/lab'} target="_blank" rel="noreferrer">
            Evidence lab ↗
          </a>
          {hosted ? (
            <>
              <a href="evidence/" target="_blank" rel="noreferrer">
                Test results ↗
              </a>
              <a href="recover/" target="_blank" rel="noreferrer">
                Recovery kit ↗
              </a>
              <a href="AEON-pitch.pdf" target="_blank" rel="noreferrer">
                Pitch deck ↗
              </a>
              <a href="https://github.com/GautamBytes/aeon" target="_blank" rel="noreferrer">
                GitHub ↗
              </a>
            </>
          ) : (
            <a href="/study" target="_blank" rel="noreferrer">
              Usability study ↗
            </a>
          )}
          <Motion />
        </div>
        <button
          className={o.up}
          type="button"
          onClick={() => {
            window.scrollTo({
              top: 0,
              behavior:
                document.documentElement.hasAttribute('data-still') ||
                matchMedia('(prefers-reduced-motion: reduce)').matches
                  ? 'instant'
                  : 'smooth',
            });
            document
              .querySelector<HTMLElement>('header [aria-label="AEON home"]')
              ?.focus({ preventScroll: true });
          }}
          aria-label="Back to top"
        >
          <Badge name="up" />
        </button>
      </div>
      <div className={o.bottom}>
        <span>Stellar Testnet only · Use fictional data. No real assets or legal will.</span>
        <span>
          {hosted
            ? 'Keep this tab open while using a disposable wallet.'
            : 'Disposable wallet access ends with the session or server.'}
        </span>
      </div>
    </footer>
  );
}
