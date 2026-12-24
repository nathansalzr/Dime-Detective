import Coin from '../components/Coin.jsx';

// The same objects as in objects3d.js, drawn flat: for devices without 3D, and while 3D loads.
// Their colors are classes in styles/guide3d.css, so they follow the theme.

// A ring segment from one angle to another (degrees, 0 is up), as on the budget dial.
function segment(from, to, inner, outer) {
  const at = (angle, r) => {
    const turn = (angle * Math.PI) / 180;
    return `${(50 + r * Math.sin(turn)).toFixed(2)} ${(54 - r * Math.cos(turn)).toFixed(2)}`;
  };
  return `M${at(from, outer)}A${outer} ${outer} 0 0 1 ${at(to, outer)}L${at(to, inner)}A${inner} ${inner} 0 0 0 ${at(from, inner)}Z`;
}
const DIAL = ['income', 'income', 'income', 'income', 'primary', 'primary', 'track', 'track', 'expense'];

const TEETH = [0, 45, 90, 135, 180, 225, 270, 315];

const DRAWINGS = {
  coins: (
    <>
      {[
        [30, 5],
        [68, 3],
      ].map(([x, count]) =>
        Array.from({ length: count }, (_, i) => (
          <g key={`${x}:${i}`}>
            <path className="flat-metal-dark" d={`M${x - 18} ${76 - i * 9}v7a18 6.5 0 0 0 36 0v-7Z`} />
            <ellipse className="flat-metal flat-edge" cx={x} cy={76 - i * 9} rx="18" ry="6.5" />
          </g>
        )),
      )}
      <path className="flat-primary" d="M50 47v7a18 6.5 0 0 0 36 0v-7Z" opacity="0.7" />
      <ellipse className="flat-primary" cx="68" cy="47" rx="18" ry="6.5" />
    </>
  ),
  budget: (
    <>
      <circle className="flat-panel" cx="50" cy="54" r="42" />
      {DIAL.map((tone, i) => (
        <path key={i} className={`flat-${tone}`} d={segment(-126 + i * 28, -126 + i * 28 + 24, 25, 37)} />
      ))}
      <path className="flat-paper" d="M46 56 71 38 53 60Z" />
      <circle className="flat-metal" cx="50" cy="54" r="7" />
    </>
  ),
  calendar: (
    <>
      <rect className="flat-paper" x="16" y="18" width="68" height="70" rx="5" />
      <path className="flat-primary" d="M16 38V23a5 5 0 0 1 5-5h58a5 5 0 0 1 5 5v15Z" />
      <path className="flat-line flat-line--metal" d="M34 11v14M66 11v14" />
      {[47, 60, 73].map((y) => [24, 38, 52, 66].map((x) => <rect key={`${x}:${y}`} className="flat-day" x={x} y={y} width="10" height="8" rx="1" />))}
      <rect className="flat-expense" x="52" y="60" width="10" height="8" rx="1" />
      <circle className="flat-line flat-line--expense" cx="57" cy="64" r="11" />
    </>
  ),
  goal: (
    <>
      <circle className="flat-expense" cx="46" cy="54" r="38" />
      <circle className="flat-paper" cx="46" cy="54" r="29" />
      <circle className="flat-expense" cx="46" cy="54" r="19" />
      <circle className="flat-primary" cx="46" cy="54" r="9" />
      <path className="flat-line flat-line--metal" d="M46 54 78 22" />
      <path className="flat-income" d="M72 28V16l12-10v10h10L84 28Z" />
    </>
  ),
  chart: (
    <>
      <rect className="flat-expense" x="16" y="54" width="18" height="30" />
      <rect className="flat-primary" x="41" y="36" width="18" height="48" />
      <rect className="flat-income" x="66" y="14" width="18" height="70" />
      <rect className="flat-metal-dark" x="8" y="84" width="84" height="6" rx="1" />
    </>
  ),
  folder: (
    <>
      <path className="flat-folder-dark" d="M10 28a4 4 0 0 1 4-4h24l7 8h41a4 4 0 0 1 4 4v46H10Z" />
      <rect className="flat-paper" x="20" y="12" width="60" height="60" rx="2" />
      <path className="flat-line flat-line--ink" d="M44 24h26M44 32h26" />
      <rect className="flat-primary" x="27" y="19" width="11" height="15" />
      <path className="flat-folder" d="M4 46h92l-7 42H11Z" />
      <rect className="flat-paper" x="34" y="58" width="32" height="13" rx="1" />
    </>
  ),
  gear: (
    <>
      {TEETH.map((angle) => (
        <path key={angle} className="flat-metal" d="M40 22 43 7h14l3 15Z" transform={`rotate(${angle} 50 50)`} />
      ))}
      <circle className="flat-line flat-line--gear" cx="50" cy="50" r="24" />
      <circle className="flat-line flat-line--hub" cx="50" cy="50" r="13" />
    </>
  ),
};

export default function FlatObject({ object }) {
  const drawing = DRAWINGS[object];
  if (!drawing) return <Coin />;
  return (
    <svg className="guide-scene__drawing" viewBox="0 0 100 100">
      {drawing}
    </svg>
  );
}
