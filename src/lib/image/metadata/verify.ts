// Verification of a cleaned file: the output is parsed again, and the download
// is offered only when the parse is complete and nothing but the minimal Orientation EXIF is
// left. Colour profiles (ICC) are kept by design.
import type { MetadataReport } from "./read";

/** What the parse found that a cleaned file must not hold. */
export type Residue =
  | "incomplete"
  | "exif"
  | "gps"
  | "thumbnail"
  | "xmp"
  | "iptc"
  | "c2pa"
  | "mpf"
  | "comment"
  | "png-time"
  | "trailer";

export type Verification =
  | { readonly ok: true }
  | { readonly ok: false; readonly residue: Residue[] };

const ORIENTATION_TAG = 0x0112;

/** Residue kinds in a fixed order; an empty list means the file is clean. */
export function findResidue(report: MetadataReport): Residue[] {
  const residue: Residue[] = [];
  const add = (kind: Residue, present: boolean) => {
    if (present) residue.push(kind);
  };
  const { exif } = report;
  add("incomplete", !report.complete || report.format === null);
  add(
    "exif",
    report.exifIfd0Tags.some((tag) => tag !== ORIENTATION_TAG) ||
      report.exifIfd1Tags.length > 0 ||
      (exif !== null && (exif.makerNote || exif.userComment)),
  );
  add("gps", exif?.gps != null || report.xmp?.position != null || report.trailer?.gps === true);
  add("thumbnail", exif?.thumbnail != null || report.jfifThumbnail);
  add("xmp", report.xmp !== null);
  add("iptc", report.iptc);
  add("c2pa", report.c2pa !== null || report.xmp?.c2paRemote === true);
  add("mpf", report.mpf);
  add("comment", report.comments.length > 0);
  add("png-time", report.pngTime !== null);
  add(
    "trailer",
    report.trailer !== null || report.warnings.some((warning) => warning.code === "trailing-data"),
  );
  return residue;
}

export function verifyClean(report: MetadataReport): Verification {
  const residue = findResidue(report);
  return residue.length === 0 ? { ok: true } : { ok: false, residue };
}
