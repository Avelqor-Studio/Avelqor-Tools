# iPhone device files

Real iPhone photos for the EXIF remover's device tests (`src/lib/image/metadata/device.test.ts`,
`tests/e2e/exif-remover.spec.ts`). There was no iPhone at hand, so these come from the web under
open licences that allow redistribution. Both are byte-identical to the published originals and
only renamed: no crop, no re-encode, no metadata change. Do not edit them; the SHA-256 values in
`../README.md` are checked by `tests/unit/image-fixtures.test.ts`.

Licences checked by the compliance advisor on 2026-11-16: CC0 1.0 and CC BY 4.0, attribution as below.

## `iphone-jpeg-gps.jpg`

| | |
|---|---|
| Title | Ambassador Bridge and Gordie Howe International Bridge 2026-04-14 |
| Source | <https://commons.wikimedia.org/wiki/File:Ambassador_Bridge_and_Gordie_Howe_International_Bridge_2026-04-14.jpg> (original file: <https://upload.wikimedia.org/wikipedia/commons/4/4b/Ambassador_Bridge_and_Gordie_Howe_International_Bridge_2026-04-14.jpg>) |
| Author | TheWxResearcher (Wikimedia Commons user; uploaded as "own work") |
| Licence | CC0 1.0 Universal Public Domain Dedication (`{{self\|cc-zero}}`), <https://creativecommons.org/publicdomain/zero/1.0/> |
| Downloaded | 2026-11-16 |
| Bytes, SHA-1 | 2,469,559 B; SHA-1 `abda8b80b71328e9ceabdf193f4eeaec6ecbdb0f`, equal to the SHA-1 the Commons API reports for the original |
| Upload history | One version, 2026-04-14T16:57:29Z, "Uploaded own work with UploadWizard" (about three hours after capture) |
| Device | Make `Apple`, Model `iPhone 16`, Software `26.3.1`, HostComputer `iPhone 16`, lens "iPhone 16 back dual wide camera 5.96mm f/1.6" |
| Captured | 2026:04:14 09:54:05 −04:00 |
| Image | 4032×3024 baseline JPEG, Orientation 1 |
| Location | GPS 42.322022 N 83.060753 W, alt 178 m, heading 228°: the Detroit Riverwalk, looking at the Ambassador Bridge (the Gordie Howe bridge behind it) |
| Segments | `APP0 JFIF, APP1 Exif (MM; IFD0, Exif IFD with Apple MakerNote, GPS IFD, IFD1 thumbnail 6,525 B), APP2 MPF (2 images), APP2 ISO 21496-1 URN, APP2 ICC (Display P3), APP10 AROT (HDR gain curve), DQT, DRI, SOF0, DHT, SOS … EOI`, then the MPF second image: a 361,962 B JPEG HDR gain map |
| Personal fields | No Artist, Copyright, OwnerName or SerialNumber. Apple MakerNote is present (as on every iPhone photo) |
| Content | River, rocks, a painted utility box and the bridges; no people, faces, number plates or house numbers |

Native capture or upload conversion: an iPhone set to High Efficiency can convert HEIC to JPEG
when a photo is uploaded through a browser, and that JPEG is still written by iOS on the phone. The file
alone cannot tell the two apart; either way it is an Apple-encoded JPEG, unchanged since it left
the phone (no editor in Software, no XMP edit history, Commons stores the upload as is).

## `iphone-heic-12mp-gps.heic`

| | |
|---|---|
| Title | `IMG_4064.HEIC` in "A collection of fieldnotes on Rma/Qiang by Jonathan Evans" |
| Source | <https://zenodo.org/records/17765342> (file: <https://zenodo.org/records/17765342/files/IMG_4064.HEIC>), DOI [10.5281/zenodo.17765342](https://doi.org/10.5281/zenodo.17765342) |
| Author | Nathaniel A. Sims (data curator) and Jonathan Evans (data collector), the record's creators with their roles as listed on Zenodo; per the record, Sims scanned the notebooks and uploaded them |
| Licence | Creative Commons Attribution 4.0 International, <https://creativecommons.org/licenses/by/4.0/>. Attribution: "IMG_4064.HEIC" by Nathaniel A. Sims and Jonathan Evans, from *A collection of fieldnotes on Rma/Qiang by Jonathan Evans* (Zenodo, 2025), CC BY 4.0. Changes: renamed only |
| Downloaded | 2026-11-16 |
| Bytes, MD5 | 2,517,096 B; MD5 `aa8d8636e18f7d4fa7cf9f1d19d6e644`, equal to the checksum Zenodo publishes for the file |
| Device | Make `Apple`, Model `iPhone 13 Pro Max`, Software `17.2.1`, HostComputer `iPhone 13 Pro Max`, lens "iPhone 13 Pro Max back triple camera 5.7mm f/1.5" |
| Captured | 2024:02:15 19:08:56 |
| Image | `ftyp` major `heic`, compatible `mif1 MiHE MiPr miaf MiHB heic`; 4032×3024 grid of 512×512 HEVC tiles, Orientation 6 (`irot`), 320×240 thumbnail, auxiliary image `urn:com:apple:photo:2020:aux:hdrgainmap` |
| Location | GPS 44.043714 N 123.073258 W, alt 135 m, horizontal error 275 m: University of Oregon campus, Eugene (1585 E 13th Ave) |
| Metadata | Exif (IFD0, Exif IFD with Apple MakerNote including a Live Photo ContentIdentifier, GPS IFD), XMP (XMP Core 6.0.0), ICC Display P3 |
| Personal fields | No Artist, Copyright, OwnerName or SerialNumber |
| Content | The closed cover of a printed "Office Notebook" on a desk, handwritten label "Shuitang 2006"; no people or personal data |

`exiftool -validate -warning -a`: `OK` for the HEIC; the JPEG gives one warning, `Missing required
JPEG GPS tag 0x0000 GPSVersionID`, which iPhones never write.

## Checks used

ExifTool 13.60 (archive SHA-256 in `../README.md`):

```sh
exiftool -a -G1 -s -n -Make -Model -Software -HostComputer -DateTimeOriginal "-gps*" -Artist -OwnerName -SerialNumber -Copyright tests/fixtures/images/device
exiftool -v1 tests/fixtures/images/device/iphone-jpeg-gps.jpg
exiftool -validate -warning -a tests/fixtures/images/device
```

## Candidates left out

- `drewnoakes/metadata-extractor-images` (`heic/`): iPhone 8, XR and 11 Pro HEIC files with GPS
  (iOS 11.2–13.4). The README says "You are free to use these media files however you wish", but
  there is no licence file and the files come from various contributors, so the licence is
  unclear. Its iPhone JPEGs are iPhone 4–6 era.
- `MikeKovarik/exifr` (`test/fixtures/heic-iphone*.heic`): the repository is MIT, which covers the
  code; the photos have no stated author or licence.
- `immich-app/test-assets` (`formats/heic/IMG_2682.heic`, iPhone 7, iOS 12.1.4): AGPL-3.0, a
  software licence applied to a photo; left out as unclear.
- Wikimedia Commons does not accept HEIC uploads, so it has JPEGs only.
- No openly licensed 48 MP HEIF MAX file under 3 MB was found (`iphone-heic-48mp.heic`).
