// The icons on the header's tabs, drawn here so they look the same on every device: a pale
// shape in the text's color with lines on top. Decoration only; every tab has its name.
const SHAPES = {
  dashboard: (
    <>
      <path className="nav-icon__fill" d="M4 20V11h4.5v9zM15.5 20V8H20v12z" />
      <path d="M4 20V11h4.5v9M9.75 20V4h4.5v16M15.5 20V8H20v12M2.5 20h19" />
    </>
  ),
  transactions: (
    <>
      <circle className="nav-icon__fill" cx="12" cy="12" r="9" />
      <path d="M4 8.5h14.5M15 5l3.5 3.5L15 12M20 15.5H5.5M9 12l-3.5 3.5L9 19" />
    </>
  ),
  budgets: (
    <>
      <path className="nav-icon__fill" d="M14 10V3a7.5 7.5 0 0 1 7 7z" />
      <path d="M10.5 5.5a8 8 0 1 0 8 8h-8zM14 10V3a7.5 7.5 0 0 1 7 7z" />
    </>
  ),
  goals: (
    <>
      <path className="nav-icon__fill" d="M6 4h13l-3.5 4.5L19 13H6z" />
      <path d="M6 21V4h13l-3.5 4.5L19 13H6M3.5 21h5" />
    </>
  ),
  bills: (
    <>
      <path className="nav-icon__fill" d="M5 3h14v18l-2.3-1.7L14.3 21 12 19.3 9.7 21l-2.4-1.7L5 21z" />
      <path d="M5 3h14v18l-2.3-1.7L14.3 21 12 19.3 9.7 21l-2.4-1.7L5 21zM8.5 8h7M8.5 12h7" />
    </>
  ),
  settings: (
    <>
      <circle className="nav-icon__fill" cx="12" cy="12" r="6.5" />
      <circle cx="12" cy="12" r="6.5" />
      <circle cx="12" cy="12" r="2.3" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
    </>
  ),
};

export default function NavIcon({ name }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true">
      {SHAPES[name]}
    </svg>
  );
}
