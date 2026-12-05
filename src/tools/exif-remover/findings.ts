// The "found" summary of one file, built from the scanner's report in the Worker: only
// these small fields reach the main thread. Values are shown as text and never leave the page.
import type { ImageFormat, MetadataReport } from "../../lib/image/metadata/read";
import type { GpsPosition } from "../../lib/image/metadata/tiff";

export interface Findings {
  readonly format: ImageFormat;
  /** The scanner read everything; false means this list may be incomplete. */
  readonly complete: boolean;
  /** Location in EXIF, XMP or an image after the JPEG; `position` null when unreadable. */
  readonly gps: { readonly position: GpsPosition | null; readonly altitude: number | null } | null;
  readonly device: {
    readonly make: string | null;
    readonly model: string | null;
    /** Body or lens serial number present. */
    readonly serial: boolean;
  } | null;
  /** EXIF DateTimeOriginal as written, with its offset when present. */
  readonly taken: string | null;
  /** Other dates: EXIF DateTimeDigitized and DateTime, PNG tIME (UTC). */
  readonly otherDates: readonly string[];
  readonly software: string | null;
  /** Artist, copyright, XPAuthor and owner name, without repeats. */
  readonly authors: readonly string[];
  /** EXIF IFD1, JFIF or JFXX thumbnail. */
  readonly thumbnail: boolean;
  readonly xmp: boolean;
  readonly iptc: boolean;
  /** Embedded C2PA manifest, or XMP pointing to a remote one. */
  readonly c2pa: boolean;
  /** JPEG comments, PNG text chunks, EXIF ImageDescription and UserComment. */
  readonly comments: number;
  /** Other EXIF data (camera settings, maker notes) beyond the fields above. */
  readonly otherExif: boolean;
  /** Further images stored after the main JPEG image (multi-picture, gain maps). */
  readonly extraImages: boolean;
  /** Kept by design: colour profile and Orientation. */
  readonly icc: boolean;
  readonly orientation: number | null;
  /**
   * EXIF resolution other than 72 dpi with pixel dimensions, in a JPEG or PNG: Chromium and
   * Firefox may size such a file from them, so the cleaned file may show at another size
   * ("Intrinsic size"). Pixels are unchanged.
   */
  readonly sizeMayChange: boolean;
}

const ORIENTATION_TAG = 0x0112;
/**
 * IFD0 tags summarised above, and the GPS IFD pointer. Any other tag, the Exif IFD pointer
 * included (it leads to the camera settings), counts as other EXIF data.
 */
const SUMMARISED_IFD0_TAGS = new Set([
  0x010e, 0x010f, 0x0110, 0x0112, 0x0131, 0x0132, 0x013b, 0x8298, 0x8825, 0x9c9d,
]);
const CM_PER_INCH = 2.54;
const CSS_DPI = 72;

function sizeMayChange(report: MetadataReport): boolean {
  const density = report.exifDensity;
  if (!density || (report.format !== "jpeg" && report.format !== "png")) return false;
  const { x, y, pixelWidth, pixelHeight } = density;
  if (x === null || y === null || x <= 0 || y <= 0 || !pixelWidth || !pixelHeight) return false;
  const factor = density.unit === 3 ? CM_PER_INCH : 1;
  return x * factor !== CSS_DPI || y * factor !== CSS_DPI;
}

const unique = (values: readonly (string | null)[]): string[] => [
  ...new Set(values.filter((value): value is string => value !== null && value !== "")),
];

/** The summary of `report`; null when the format is not JPEG, PNG or WebP. */
export function summarize(report: MetadataReport): Findings | null {
  const { format, exif, xmp, trailer } = report;
  if (format === null) return null;
  const exifPosition = exif?.gps?.position ?? null;
  const position = exifPosition ?? xmp?.position ?? null;
  const hasGps = exif?.gps != null || xmp?.position != null || trailer?.gps === true;
  const serial = exif?.bodySerialNumber != null || exif?.lensSerialNumber != null;
  const device =
    exif && (exif.make || exif.model || serial)
      ? { make: exif.make, model: exif.model, serial }
      : null;
  const taken =
    exif?.dateTimeOriginal == null
      ? null
      : unique([exif.dateTimeOriginal, exif.offsetTimeOriginal]).join(" ");
  const descriptions = (exif?.imageDescription ? 1 : 0) + (exif?.userComment ? 1 : 0);
  return {
    format,
    complete: report.complete,
    gps: hasGps
      ? { position, altitude: exifPosition ? (exif?.gps?.altitude ?? null) : null }
      : null,
    device,
    taken,
    otherDates: unique([
      exif?.dateTimeDigitized ?? null,
      exif?.dateTime ?? null,
      report.pngTime === null ? null : `${report.pngTime} UTC`,
    ]).filter((date) => date !== exif?.dateTimeOriginal),
    software: exif?.software ?? null,
    authors: unique([
      exif?.artist ?? null,
      exif?.copyright ?? null,
      exif?.xpAuthor ?? null,
      exif?.ownerName ?? null,
    ]),
    thumbnail: exif?.thumbnail != null || report.jfifThumbnail,
    xmp: xmp !== null,
    iptc: report.iptc,
    c2pa: report.c2pa !== null || xmp?.c2paRemote === true,
    comments: report.comments.length + descriptions,
    otherExif:
      exif !== null &&
      (exif.makerNote || report.exifIfd0Tags.some((tag) => !SUMMARISED_IFD0_TAGS.has(tag))),
    extraImages: report.mpf || (trailer?.images ?? 0) > 0,
    icc: report.icc,
    orientation: report.exifIfd0Tags.includes(ORIENTATION_TAG) ? (exif?.orientation ?? null) : null,
    sizeMayChange: sizeMayChange(report),
  };
}

/** True when the file holds anything the summary lists, besides the colour profile. */
export function hasFindings(findings: Findings): boolean {
  return (
    findings.gps !== null ||
    findings.device !== null ||
    findings.taken !== null ||
    findings.otherDates.length > 0 ||
    findings.software !== null ||
    findings.authors.length > 0 ||
    findings.thumbnail ||
    findings.xmp ||
    findings.iptc ||
    findings.c2pa ||
    findings.comments > 0 ||
    findings.otherExif ||
    findings.extraImages
  );
}
