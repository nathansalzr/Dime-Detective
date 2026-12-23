// A dime in 3D: two faces and a stack of rims between them for the thickness, all CSS
// transforms (styles/depth.css). Decoration only.
const RIMS = [0, 1, 2, 3, 4, 5, 6, 7];

export default function Coin() {
  return (
    <span className="coin" aria-hidden="true">
      <span className="coin__body">
        {RIMS.map((rim) => (
          <span key={rim} className="coin__rim" style={{ '--rim': rim }} />
        ))}
        <svg className="coin__face coin__face--back" viewBox="0 0 100 100">
          <Field />
          <text className="coin__value" x="50" y="50">
            10¢
          </text>
        </svg>
        <svg className="coin__face coin__face--front" viewBox="0 0 100 100">
          <Field />
          {/* a magnifier */}
          <g className="coin__relief">
            <circle cx="45" cy="44" r="19" />
            <path className="coin__handle" d="M59 58 73 72" />
            <path d="M35 42a11 11 0 0 1 9-9" />
          </g>
        </svg>
      </span>
    </span>
  );
}

function Field() {
  return (
    <>
      <circle className="coin__field" cx="50" cy="50" r="50" />
      <circle className="coin__edge" cx="50" cy="50" r="46.5" />
      <circle className="coin__beads" cx="50" cy="50" r="41.5" />
    </>
  );
}
