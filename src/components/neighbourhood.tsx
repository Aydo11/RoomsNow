import styles from "./neighbourhood.module.css";

// The artwork is illustrative. Only the search results supply vacancy information.
const terraces = [
  [38, 129, "#edaf87"], [128, 112, "#fae0aa"], [218, 128, "#88c3cf"],
  [430, 118, "#8dc3de"], [520, 132, "#ffd9a3"], [610, 120, "#ed9f81"],
  [755, 115, "#ffe3af"], [845, 129, "#91c7cf"], [935, 114, "#efa586"],
  [1135, 130, "#a5ccdb"], [1225, 113, "#ffe1aa"], [1315, 124, "#eaa386"],
] as const;

export function Neighbourhood() {
  return (
    <div className={styles.scene} aria-hidden="true">
      <svg viewBox="0 0 1440 258" preserveAspectRatio="xMidYMax slice" focusable="false">
        <defs>
          <g id="rn-window">
            <rect width="20" height="28" rx="1" fill="#fff5da" />
            <path fill="#315778" d="M2 2h16v23H2z" />
            <path className={styles.light} fill="#ffd078" d="M2 2h16v23H2z" />
            <path stroke="#fff5da" strokeWidth="2" d="M10 0v26M0 10h20M-2 27h24" />
          </g>
          <g id="rn-tree">
            <ellipse cy="-44" rx="23" ry="36" fill="#268980" />
            <path d="M0-80a23 36 0 0 0 0 72Z" fill="#51b19b" />
            <path d="M0 0v-56m0 26 11-12M0-39l-9-10" stroke="#20475c" strokeWidth="4" fill="none" strokeLinecap="round" />
          </g>
          <g id="rn-lamp">
            <path stroke="#234669" strokeWidth="4" d="M0 0v-70" />
            <path fill="#fff1b4" stroke="#234669" strokeWidth="3" d="M-8-79H8L5-65H-5Z" />
            <path fill="#234669" d="M-11-79 0-89l11 10Z" />
          </g>
        </defs>
        <circle cx="1040" cy="91" r="54" fill="#ffcb73" opacity=".85" />
        <g className={styles.clouds} fill="currentColor">
          {[110, 575, 965, 1340].map((x, i) => (
            <path key={x} transform={`translate(${x} ${40 + i % 2 * 24})`} d="M-46 0a16 16 0 0 1 20-16 24 24 0 0 1 46-2A18 18 0 0 1 46 0Z" />
          ))}
        </g>
        <path fill="#66aeca" opacity=".28" d="M0 105Q120 50 350 134T790 126T1190 110T1440 100V224H0Z" />
        <g fill="#528cb4" opacity=".38">
          {Array.from({ length: 38 }, (_, i) => (
            <rect key={i} x={i * 39} y={82 + (i * 31) % 69} width="37" height="136" rx="2" />
          ))}
        </g>
        <g transform="translate(357 0)">
          <path fill="#5084a8" d="M-23 220V73H23V220Z" />
          <path fill="#315473" d="M-29 75 0 24l29 51Zm-1 42h60v6h-60z" />
          <circle cy="96" r="16" fill="#fff1ce" />
          <path d="M0 84v12l9 4" stroke="#274665" strokeWidth="3" fill="none" />
        </g>
        <path fill="#428b83" d="M0 190Q180 134 370 170T740 182T1080 170T1440 165V225H0Z" />
        {terraces.map(([x, y, colour], i) => (
          <g key={x} transform={`translate(${x} ${y})`}>
            <rect width="90" height={222 - y} fill={colour} />
            <path fill="#b96452" d="M61-35h12v30H61zM59-38h16v5H59z" />
            <path fill="#244667" d="M-4 1 8-25h74L94 1Z" />
            <path fill="#18334e" opacity=".2" d="M0 1h90v6H0zM82 6h8v94h-8z" />
            <use href="#rn-window" x="13" y="13" />
            <use href="#rn-window" x="55" y="13" />
            <use href="#rn-window" x="13" y={222 - y - 39} />
            <g transform={`translate(52 ${222 - y - 44})`}>
              <rect width="24" height="44" rx="2" fill={i % 2 ? "#155c65" : "#224975"} />
              <path fill="#ffdc95" d="M5 6h14v10H5z" />
              <circle cx="19" cy="26" r="1.7" fill="#fff" />
              <path stroke="#fff4d5" strokeWidth="4" d="M-4 0h32" />
            </g>
          </g>
        ))}
        {[12, 308, 402, 704, 1060, 1112, 1420].map(x => <use key={x} href="#rn-tree" x={x} y="222" />)}
        {[196, 460, 973, 1340].map(x => <use key={x} href="#rn-lamp" x={x} y="222" />)}
        <path fill="#97b6c7" d="M0 221h1440v9H0z" />
        <path fill="#233f5b" d="M0 230h1440v28H0z" />
        <path stroke="#acc9d9" strokeWidth="2" strokeDasharray="26 22" d="M0 248h1440" />
        <g className={styles.bus}>
          <rect x="0" y="178" width="108" height="56" rx="8" fill="#c94743" />
          <path fill="#ff7863" d="M0 187q0-9 9-9h90q9 0 9 9v1H0Z" />
          <path stroke="#ffdea2" strokeWidth="3" d="M0 205h108" />
          {[7, 26, 45, 64, 83].map(x => <rect key={x} x={x} y="187" width="16" height="13" rx="2" fill="#183857" />)}
          <path fill="#163752" d="M7 210h49v12H7zm56 0h15v22H63zm20 0h25v12H83z" />
          <circle cx="104" cy="227" r="3" fill="#fff5bc" />
          {[19, 89].map(x => <circle key={x} cx={x} cy="234" r="7" fill="#afc9d5" stroke="#152a40" strokeWidth="5" />)}
        </g>
        <g transform="translate(800 80)">
          <g className={styles.pin}>
            <path d="M0 0C-6-9-25-25-25-41a25 25 0 1 1 50 0C25-25 6-9 0 0Z" fill="#1266b0" stroke="white" strokeWidth="3" />
            <path fill="white" d="M-15-41 0-54l15 13h-4v11H3v-9h-6v9h-8v-11Z" />
          </g>
        </g>
      </svg>
    </div>
  );
}
