// The 3D object beside the first-run guide's text. `object` names what to show; when it
// changes, the scene moves on to the new one. Decoration only.
export const GUIDE_OBJECTS = ['dime', 'coins', 'budget', 'calendar', 'goal', 'chart', 'folder', 'gear'];

export default function GuideScene({ object }) {
  return <div className="guide-scene" data-object={object} aria-hidden="true" />;
}
