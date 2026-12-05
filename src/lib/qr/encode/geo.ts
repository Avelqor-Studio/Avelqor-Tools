import { type EncodeResult, type FieldErrors, fail, hasErrors, ok } from "./types";

export interface GeoInput {
  readonly latitude: string;
  readonly longitude: string;
}

const DECIMAL = /^-?\d+(?:\.\d+)?$/;

function coordinate(typed: string, limit: number): "required" | "invalid" | "range" | number {
  const value = typed.trim().replace(",", ".");
  if (value === "") return "required";
  if (!DECIMAL.test(value)) return "invalid";
  const number = Number(value);
  return Math.abs(number) > limit ? "range" : number;
}

/** `geo:<lat>,<lon>`; latitude within ±90 and longitude within ±180. */
export function encodeGeo({
  latitude,
  longitude,
}: GeoInput): EncodeResult<"latitude" | "longitude"> {
  const lat = coordinate(latitude, 90);
  const lon = coordinate(longitude, 180);
  const errors: FieldErrors<"latitude" | "longitude"> = {};
  if (typeof lat === "string") errors.latitude = lat;
  if (typeof lon === "string") errors.longitude = lon;
  if (hasErrors(errors)) return fail(errors);
  return ok(`geo:${lat},${lon}`);
}
