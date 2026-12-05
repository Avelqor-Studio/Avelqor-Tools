// Shared shapes of the QR content encoders: one pure encoder per content type
// that validates its fields and returns the string the QR code holds. No DOM, no I/O.

/** Why a field was rejected; the island maps each code to a UI string `qr.error.<code>`. */
export type FieldError = "required" | "invalid" | "tooLong" | "tooShort" | "range";

export type FieldErrors<K extends string> = Partial<Record<K, FieldError>>;

export type EncodeResult<K extends string> =
  | { readonly ok: true; readonly payload: string }
  | { readonly ok: false; readonly errors: FieldErrors<K> };

export const ok = (payload: string): { readonly ok: true; readonly payload: string } => ({
  ok: true,
  payload,
});

export function fail<K extends string>(errors: FieldErrors<K>): EncodeResult<K> {
  return { ok: false, errors };
}

/** True when validation found at least one error. */
export const hasErrors = (errors: object): boolean => Object.keys(errors).length > 0;
