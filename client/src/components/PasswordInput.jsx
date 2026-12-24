import { PASSWORD_HINT } from '../lib/passwords.js';

// A field for choosing a new password, on the pages that email links open.
export default function PasswordInput({ id, label, hint = false, ...input }) {
  return (
    // the hint sits outside the <label> so it isn't read twice as part of the field's name
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="input"
        type="password"
        autoComplete="new-password"
        aria-describedby={hint ? `${id}-hint` : undefined}
        {...input}
      />
      {hint && (
        <span id={`${id}-hint`} className="field__hint">
          {PASSWORD_HINT}
        </span>
      )}
    </div>
  );
}
