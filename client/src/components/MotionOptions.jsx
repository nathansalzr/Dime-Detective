import { useId } from 'react';
import { MOTION_CHOICES, saveMotion, useMotionAllowed, useMotionChoice } from '../lib/motion.js';

// The Motion setting, in the menu and in Settings > Appearance.
export default function MotionOptions() {
  const name = useId();
  const choice = useMotionChoice();
  const moving = useMotionAllowed();

  return (
    <fieldset className="motion-options">
      <legend>Motion and 3D effects</legend>
      <div className="motion-options__choices">
        {MOTION_CHOICES.map(({ id, label }) => (
          <label key={id} className="motion-options__choice">
            <input type="radio" name={name} value={id} checked={choice === id} onChange={() => saveMotion(id)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      {choice === 'device' && !moving && <p className="motion-options__note">Your device asks for less motion, so it’s off. Choose On to see it.</p>}
    </fieldset>
  );
}
