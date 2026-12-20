import s from './Friends.module.css';

const ink = '#211937',
  cream = '#fffaf0',
  blue = '#604af3',
  pink = '#ff89bd',
  gold = '#ffde48',
  mint = '#73e5c4',
  red = '#ff6552';
const glint = 'M0 -14Q1 -2 11 0Q2 1 0 14Q-2 1 -11 0Q-2 -1 0 -14Z';

function Smile({ wink = false, look = 0 }: { wink?: boolean; look?: number }) {
  return (
    <g strokeWidth="3">
      <g className={s.blink}>
        {[-13, 13].map((x) =>
          wink && x > 0 ? (
            <path key={x} d="M5 2Q14 -10 23 0" strokeWidth="4" />
          ) : (
            <g key={x}>
              <ellipse cx={x} cy="-3" rx="13" ry="18" fill={cream} />
              <ellipse cx={x + look} cy="-1" rx="6.5" ry="12" fill={ink} stroke="none" />
              <circle cx={x + look - 1} cy="-6" r="2.4" fill="white" stroke="none" />
            </g>
          ),
        )}
      </g>
      <g fill="#ff9086" stroke="none">
        <ellipse cx="-31" cy="14" rx="10" ry="5" />
        <ellipse cx="31" cy="14" rx="10" ry="5" />
      </g>
      <path strokeWidth="1.6" d="M-35 12l-2 4m8 -4 -2 4M29 12l-2 4m8 -4 -2 4" />
      <path d="M-15 18Q0 24 15 17C12 38 -10 39 -15 18Z" fill={ink} />
      <path d="M-9 28Q0 22 9 28Q0 38 -9 28Z" fill={red} strokeWidth="1.8" />
    </g>
  );
}

function Glove({ pose = 'wave' }: { pose?: 'wave' | 'thumb' | 'grip' }) {
  return (
    <g fill={cream} strokeWidth="3.2">
      {pose === 'wave' ? (
        <>
          <path d="M-11 0Q-15 -5 -23 -9C-32 -20 -23 -25 -13 -16C-25 -42 -11 -43 -7 -27L-5 -21C-8 -56 9 -52 6 -23C16 -49 27 -40 16 -16C31 -31 34 -15 22 -7Q13 4 12 5Z" />
          <path fill="none" d="M-13 -16Q0 -12 -2 -4" />
        </>
      ) : pose === 'thumb' ? (
        <>
          <path d="M-13 0Q-17 -18 -6 -24L1 -38C6 -48 16 -41 9 -25C24 -27 30 -21 23 -14Q30 -10 22 -5Q23 4 9 5Z" />
          <path d="M23 -14l-8 -1M22 -5l-8 -2" />
        </>
      ) : (
        <>
          <path d="M-13 0Q-25 -12 -13 -21L-6 -29Q0 -33 2 -25Q16 -31 20 -21Q28 -14 20 -8Q23 3 7 5Z" />
          <path d="M-9 -14Q3 -24 10 -14Q10 -8 3 -7M20 -21L14 -21M20 -8L13 -10" fill="none" />
        </>
      )}
      <rect x="-15" y="-1" width="30" height="11" rx="5" />
    </g>
  );
}

function Heart() {
  return (
    <g className={s.heart}>
      <path fill="#ff4564" d="M0 16C-41 -8 -9 -26 0 -9C12 -26 40 -8 0 16Z" />
      <path stroke={cream} strokeWidth="3" d="M-11 -7l-2 3" />
    </g>
  );
}

function Clock() {
  return (
    <>
      <path strokeWidth="10" d="M139 155L115 188M196 151L222 188M168 44V28" />
      <path strokeWidth="9" d="M150 27H185" />
      <g className={s.ring}>
        <g fill={red}>
          <path d="M90 78C66 52 111 10 136 34Z" />
          <path d="M197 33C227 5 269 56 242 76Z" />
        </g>
        <path stroke={cream} d="M95 54Q98 46 108 41M217 34Q225 36 232 43" />
        <path d="M81 22l7 10M63 38l12 6M254 23l-9 10M272 42l-12 4" />
      </g>
      <circle cx="175" cy="109" r="69" fill={blue} />
      <circle cx="166" cy="106" r="69" fill={mint} />
      <circle cx="166" cy="106" r="56" fill={cream} />
      <g transform="translate(166 106)">
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} transform={'rotate(' + i * 30 + ')'} d="M0 -49V-45" strokeWidth="3" />
        ))}
        <g transform="translate(0 5) scale(.86)">
          <Smile look={-3} />
        </g>
        <path strokeWidth="5" d="M-20 -22l-8 -6M14 -23l9 -12" />
      </g>
      <path d="M99 102Q40 106 68 156M239 105Q279 142 279 104" strokeWidth="10" />
      <g transform="translate(66 149) rotate(137)">
        <Glove pose="grip" />
      </g>
      <g transform="translate(278 103) rotate(17)">
        <g className={s.wave}>
          <Glove />
        </g>
      </g>
    </>
  );
}
function Coins() {
  return (
    <>
      <g transform="translate(83 38) rotate(-26)">
        <g className={s.toss}>
          <ellipse rx="23" ry="13" cy="6" fill="#ff9035" />
          <ellipse rx="23" ry="13" fill={gold} />
          <path d="M-8 4L7 -4M-11 15V11M2 17V13M13 14V11" strokeWidth="2.5" />
        </g>
      </g>
      <path strokeWidth="2.7" d="M65 62l-5 13M76 61l-2 7M243 54l5 -9M253 61l9 -4" />
      <g transform="rotate(10 174 112)">
        <circle fill="#f18b3d" cx="183" cy="110" r="76" />
        <path
          d="M242 66l7 0M249 82l6 -1M250 101l8 -1M249 120h9M244 138l9 -1M235 155l9 -1M221 168l10 1"
          strokeWidth="2.5"
        />
        <circle fill={gold} cx="168" cy="110" r="76" />
        <circle fill="#ffbd3d" cx="168" cy="110" r="61" strokeWidth="3" />
        <circle fill="#ffe365" cx="165" cy="106" r="56" stroke="none" />
        <path stroke={cream} strokeWidth="6" d="M114 72Q126 54 151 47M176 45l7 1" />
        <g transform="translate(166 104) scale(1.14)">
          <Smile wink look={-4} />
        </g>
      </g>
      <path strokeWidth="10" d="M98 122Q62 154 61 108M243 135Q266 177 285 135" />
      <g transform="translate(59 112) rotate(-18)">
        <Glove />
      </g>
      <g transform="translate(284 135) rotate(11)">
        <g className={s.wave}>
          <Glove pose="thumb" />
        </g>
      </g>
    </>
  );
}
function Mail() {
  return (
    <g transform="rotate(-6 170 110)">
      <path strokeWidth="10" d="M101 129Q50 152 57 107M247 129Q285 139 287 104" />
      <g transform="translate(58 105) rotate(-32)">
        <g className={s.wave}>
          <Glove />
        </g>
      </g>
      <g transform="translate(288 104) rotate(35)">
        <Glove />
      </g>
      <path
        fill="#eb4560"
        d="M82 96L156 29Q168 18 184 30L258 96V173Q258 188 238 188H98Q82 188 82 171Z"
      />
      <g className={s.letter}>
        <rect x="101" y="42" width="138" height="118" rx="8" fill={cream} />
        <path strokeWidth="3" d="M112 53h12M112 60h8M220 54h8" />
        <g transform="translate(170 80)">
          <Smile look={3} />
        </g>
      </g>
      <path fill={pink} d="M82 94L171 148L258 94V176Q258 188 246 188H94Q82 188 82 176Z" />
      <path
        fill="#ffa38c"
        d="M84 182L159 133Q170 126 181 133L255 182Q252 188 245 188H95Q87 188 84 182Z"
      />
      <path d="M101 181H234" strokeDasharray="8 7" strokeWidth="2" />
      <g transform="translate(170 139)">
        <Heart />
      </g>
    </g>
  );
}
function Safe() {
  return (
    <g transform="rotate(4 170 108)">
      <path strokeWidth="12" d="M116 169v18h22M228 171v16h-19" />
      <rect x="103" y="39" width="158" height="140" rx="22" fill={blue} />
      <rect x="86" y="39" width="158" height="140" rx="22" fill="#ae9afc" />
      <path d="M97 65Q97 49 114 49H147" stroke={cream} />
      <rect x="103" y="56" width="124" height="107" rx="13" fill="#e8dfff" />
      <path strokeWidth="7" d="M135 66h60" />
      <g fill={gold}>
        <rect x="94" y="73" width="15" height="25" rx="4" />
        <rect x="94" y="124" width="15" height="25" rx="4" />
      </g>
      <g transform="translate(151 108) scale(.78)">
        <Smile look={3} />
      </g>
      <g transform="translate(202 116)">
        <g className={s.dial}>
          <circle r="22" fill={gold} />
          <circle r="13" fill={red} strokeWidth="3" />
          <path d="M0 -17v-4M17 0h4M0 17v4M-17 0h-4M-7 0H7" strokeWidth="3" />
        </g>
      </g>
      <path strokeWidth="10" d="M257 105Q285 119 289 84M87 109Q48 94 57 143" />
      <g transform="translate(288 83) rotate(16)">
        <Glove pose="thumb" />
      </g>
      <g transform="translate(59 142) rotate(167)">
        <Glove pose="grip" />
      </g>
    </g>
  );
}
function Shield() {
  return (
    <>
      <path d="M118 109Q68 142 57 102M220 103Q276 99 277 142" strokeWidth="10" />
      <g transform="translate(57 103) rotate(-18)">
        <g className={s.wave}>
          <Glove pose="thumb" />
        </g>
      </g>
      <g transform="translate(276 143) rotate(158)">
        <Glove pose="grip" />
      </g>
      <g transform="rotate(-5 170 107)">
        <path fill={blue} d="M166 23Q202 49 249 54Q265 152 178 190Q91 166 93 52Z" />
        <path fill={mint} d="M164 22Q195 47 238 50Q251 143 165 184Q79 144 91 50Q131 49 164 22Z" />
        <path
          fill="#d7fff2"
          strokeWidth="3"
          d="M164 39Q192 59 225 63Q231 129 165 168Q101 134 104 63Q138 59 164 39Z"
        />
        <path d="M100 79V60L118 56" stroke={cream} />
        <g transform="translate(165 96)">
          <Smile wink look={3} />
        </g>
        <g transform="translate(165 143) scale(.63)">
          <Heart />
        </g>
      </g>
      <path d="M246 36l7 -14M254 44l15 -8M81 48l-10 -9" strokeWidth="3" />
    </>
  );
}
function Study() {
  return (
    <>
      <g transform="rotate(-9 155 100)">
        <rect x="91" y="34" width="141" height="153" rx="13" fill="#ae5237" />
        <rect x="85" y="30" width="141" height="153" rx="13" fill="#ff965c" />
        <rect x="97" y="42" width="117" height="128" rx="5" fill={cream} strokeWidth="3" />
        <path
          fill={blue}
          d="M119 53V39Q119 31 127 31H140A15 15 0 0 1 170 31H183Q191 31 191 39V53Z"
        />
        <circle cx="155" cy="30" r="4" fill={cream} strokeWidth="2" />
        <g transform="translate(155 91) scale(.85)">
          <Smile look={3} />
        </g>
        <path
          strokeWidth="2.5"
          d="M108 130h12v12h-12ZM132 136H197M132 155H177M108 149h12v12h-12Z"
        />
        <path stroke="#148567" strokeWidth="4" d="M109 135l5 4 10 -12M109 153l5 5 10 -11" />
      </g>
      <path d="M90 107Q55 126 56 88M228 122Q249 151 265 124" strokeWidth="10" />
      <g transform="translate(57 90) rotate(-15)">
        <Glove />
      </g>
      <g className={s.pencil}>
        <g transform="translate(263 114) rotate(24)">
          <path fill={gold} d="M-11 -59H11V33L0 57 -11 33Z" />
          <path fill={pink} d="M-11 -59V-67Q-11 -77 0 -77Q11 -77 11 -67V-59Z" />
          <path d="M-11 33H11L0 57Z" fill={cream} />
          <path d="M0 57V49M-10 -50H10" />
          <g transform="translate(2 12) rotate(44)">
            <Glove pose="grip" />
          </g>
        </g>
      </g>
    </>
  );
}
const friends = {
  clock: Clock,
  coins: Coins,
  safe: Safe,
  mail: Mail,
  shield: Shield,
  study: Study,
};

export function Friend({ kind }: { kind: keyof typeof friends }) {
  const Drawing = friends[kind];
  return (
    <svg
      viewBox="0 0 340 220"
      width="100%"
      aria-hidden="true"
      focusable="false"
      className={s.friend}
      data-friend={kind}
      stroke={ink}
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      <ellipse cx="170" cy="199" rx="93" ry="8" fill={ink} stroke="none" opacity=".14" />
      <path d="M18 124q-12 -42 14 -72M254 181q44 14 68 -32" strokeWidth="2" strokeDasharray="4 8" />
      <g className={s.twinkle} strokeWidth="2.5">
        <path d={glint} transform="translate(39 44)" fill={cream} />
        <path d={glint} transform="translate(308 153)" fill={gold} />
        <path d={glint} transform="translate(23 162) scale(.8)" fill={pink} />
        <path d={glint} transform="translate(296 25) scale(.76)" fill={cream} />
      </g>
      <g className={s.body}>
        <Drawing />
      </g>
    </svg>
  );
}
