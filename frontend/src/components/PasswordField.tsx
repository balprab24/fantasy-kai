import { FIELD_LARGE } from "@/components/ui/buttons";

/**
 * A password, and a button in the field's right end that shows it.
 *
 * The button comes after the field, so Tab from the email still lands on the password. The label is
 * tied to the field by `htmlFor` and not wrapped round both, or the button's word would be read out
 * as part of the field's name.
 */
export function PasswordField({
  ref,
  isNew,
  shown,
  onShow,
}: {
  ref: React.Ref<HTMLInputElement>;
  /** Choosing one (sign up): says how long it has to be, and lets a password manager suggest one. */
  isNew: boolean;
  shown: boolean;
  onShow: (shown: boolean) => void;
}) {
  return (
    <div className="grid gap-[7px] text-[15.5px] leading-6 text-soft lap:text-body lap:leading-5">
      <label htmlFor="password">Password</label>
      <div className="relative">
        {/* Shown, it is a text field, and a browser would send its text off to be spell-checked. */}
        <input
          ref={ref}
          id="password"
          type={shown ? "text" : "password"}
          required
          minLength={isNew ? 12 : undefined}
          maxLength={128}
          autoComplete={isNew ? "new-password" : "current-password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby={isNew ? "password-rule" : undefined}
          className={`${FIELD_LARGE} pr-[76px]`}
        />
        <button
          type="button"
          aria-controls="password"
          onClick={() => onShow(!shown)}
          className="absolute inset-y-0 right-0 min-w-16 rounded-[10px] px-4 font-[540] hover:transition-colors hover:text-lit focus-visible:-outline-offset-4"
        >
          {shown ? "Hide" : "Show"}
          <span className="sr-only"> password</span>
        </button>
      </div>
      {isNew && (
        <span id="password-rule" className="text-[14.5px] text-mute">
          At least 12 characters
        </span>
      )}
    </div>
  );
}
