import { describe, expect, it } from "vitest";
import { encodeEmail } from "./email";
import { encodeGeo } from "./geo";
import { encodePhone } from "./phone";
import { encodeSms } from "./sms";
import { encodeText } from "./text";
import { encodeUrl } from "./url";
import { encodeVcard, escapeVcard, type VcardInput } from "./vcard";
import { encodeWhatsapp } from "./whatsapp";
import { encodeWifi, escapeWifi } from "./wifi";

const payload = (result: { ok: boolean; payload?: string }): string | undefined =>
  result.ok ? result.payload : undefined;

describe("url", () => {
  it("adds https:// only when no scheme is typed", () => {
    expect(payload(encodeUrl({ url: "example.com/a?b=1" }))).toBe("https://example.com/a?b=1");
    expect(payload(encodeUrl({ url: "  http://example.com  " }))).toBe("http://example.com");
    expect(payload(encodeUrl({ url: "localhost:3000/x" }))).toBe("https://localhost:3000/x");
  });
  it("rejects empty input and schemes that are not web links", () => {
    expect(encodeUrl({ url: "" })).toEqual({ ok: false, errors: { url: "required" } });
    expect(encodeUrl({ url: "javascript://x" })).toEqual({ ok: false, errors: { url: "invalid" } });
    expect(encodeUrl({ url: "ftp://example.com" })).toEqual({
      ok: false,
      errors: { url: "invalid" },
    });
    expect(encodeUrl({ url: "https://" })).toEqual({ ok: false, errors: { url: "invalid" } });
    expect(encodeUrl({ url: "not a link" })).toEqual({ ok: false, errors: { url: "invalid" } });
    expect(encodeUrl({ url: "hello" })).toEqual({ ok: false, errors: { url: "invalid" } });
  });
});

describe("text", () => {
  it("keeps raw UTF-8 including emoji and Arabic", () => {
    expect(payload(encodeText({ text: "مرحبا 👋 hello\nline 2" }))).toBe("مرحبا 👋 hello\nline 2");
  });
  it("rejects blank text", () => {
    expect(encodeText({ text: "  \n" })).toEqual({ ok: false, errors: { text: "required" } });
  });
});

describe("wifi", () => {
  const base = { ssid: "Home", password: "correct horse", security: "WPA", hidden: false } as const;
  it("writes the documented format", () => {
    expect(payload(encodeWifi(base))).toBe("WIFI:T:WPA;S:Home;P:correct horse;H:false;;");
    expect(payload(encodeWifi({ ...base, hidden: true }))).toBe(
      "WIFI:T:WPA;S:Home;P:correct horse;H:true;;",
    );
  });
  it("escapes backslash, semicolon, comma, colon and double quote", () => {
    expect(escapeWifi('a\\b;c,d:e"f')).toBe('a\\\\b\\;c\\,d\\:e\\"f');
    expect(
      payload(encodeWifi({ ...base, ssid: 'My;Net,work:"1"', password: 'pa\\ss;word:,"' })),
    ).toBe('WIFI:T:WPA;S:My\\;Net\\,work\\:\\"1\\";P:pa\\\\ss\\;word\\:\\,\\";H:false;;');
  });
  it("writes no password for an open network", () => {
    expect(payload(encodeWifi({ ...base, security: "nopass", password: "ignored" }))).toBe(
      "WIFI:T:nopass;S:Home;H:false;;",
    );
  });
  it("keeps spaces and non-ASCII names as typed", () => {
    expect(payload(encodeWifi({ ...base, ssid: " شبكة المنزل " }))).toContain("S: شبكة المنزل ;");
  });
  it("limits the name to 32 bytes of UTF-8, not 32 characters", () => {
    expect(payload(encodeWifi({ ...base, ssid: "x".repeat(32) }))).toContain(
      `S:${"x".repeat(32)};`,
    );
    expect(payload(encodeWifi({ ...base, ssid: "ش".repeat(16) }))).toContain("ش");
    // 17 Arabic letters are 17 characters but 34 bytes.
    expect(encodeWifi({ ...base, ssid: "ش".repeat(17) })).toEqual({
      ok: false,
      errors: { ssid: "tooLong" },
    });
    expect(encodeWifi({ ...base, ssid: "😀".repeat(9) })).toEqual({
      ok: false,
      errors: { ssid: "tooLong" },
    });
  });
  it("accepts a 64-digit hex WPA key and counts a passphrase in bytes", () => {
    const key = "0123456789abcdefABCDEF0123456789abcdef0123456789abcdef0123456789";
    expect(key).toHaveLength(64);
    expect(payload(encodeWifi({ ...base, password: key }))).toBe(
      `WIFI:T:WPA;S:Home;P:${key};H:false;;`,
    );
    expect(encodeWifi({ ...base, password: `${key}g` })).toEqual({
      ok: false,
      errors: { password: "tooLong" },
    });
    expect(encodeWifi({ ...base, password: "x".repeat(63) }).ok).toBe(true);
    // Four Arabic letters are 8 bytes: long enough.
    expect(encodeWifi({ ...base, password: "كلمةسر1" }).ok).toBe(true);
  });
  it("checks lengths and required fields", () => {
    expect(encodeWifi({ ...base, ssid: "" })).toEqual({ ok: false, errors: { ssid: "required" } });
    expect(encodeWifi({ ...base, ssid: "x".repeat(33) })).toEqual({
      ok: false,
      errors: { ssid: "tooLong" },
    });
    expect(encodeWifi({ ...base, password: "short" })).toEqual({
      ok: false,
      errors: { password: "tooShort" },
    });
    expect(encodeWifi({ ...base, password: "x".repeat(64) })).toEqual({
      ok: false,
      errors: { password: "tooLong" },
    });
    expect(encodeWifi({ ...base, security: "WEP", password: "" })).toEqual({
      ok: false,
      errors: { password: "required" },
    });
    expect(payload(encodeWifi({ ...base, security: "WEP", password: "12345" }))).toBe(
      "WIFI:T:WEP;S:Home;P:12345;H:false;;",
    );
  });
});

const card: VcardInput = {
  firstName: "Ada",
  lastName: "Lovelace",
  organization: "Analytical Engines, Ltd.",
  jobTitle: "Programmer",
  phone: "+44 (0)20 7946 0958",
  email: "ada@example.com",
  website: "example.com/ada",
  street: "12 St James's Square",
  city: "London",
  region: "",
  postalCode: "SW1Y 4JH",
  country: "UK",
  note: "Line one;\nline two, with a \\ backslash",
};

describe("vcard", () => {
  it("writes vCard 3.0 with CRLF line endings", () => {
    expect(payload(encodeVcard(card))).toBe(
      [
        "BEGIN:VCARD",
        "VERSION:3.0",
        "N:Lovelace;Ada;;;",
        "FN:Ada Lovelace",
        "ORG:Analytical Engines\\, Ltd.",
        "TITLE:Programmer",
        "TEL;TYPE=CELL:+4402079460958",
        "EMAIL;TYPE=INTERNET:ada@example.com",
        "URL:https://example.com/ada",
        "ADR;TYPE=WORK:;;12 St James's Square;London;;SW1Y 4JH;UK",
        "NOTE:Line one\\;\\nline two\\, with a \\\\ backslash",
        "END:VCARD",
        "",
      ].join("\r\n"),
    );
  });
  it("escapes backslash, comma, semicolon and newlines", () => {
    expect(escapeVcard("a\\b,c;d\r\ne\nf")).toBe("a\\\\b\\,c\\;d\\ne\\nf");
    const result = encodeVcard({ ...card, lastName: "Smith, Jr.", firstName: "A;B" });
    expect(payload(result)).toContain("N:Smith\\, Jr.;A\\;B;;;");
  });
  it("keeps non-ASCII names, Arabic included", () => {
    const result = encodeVcard({
      ...card,
      firstName: "سُليمان",
      lastName: "İbrahim Ünal",
      organization: "",
    });
    expect(payload(result)).toContain("N:İbrahim Ünal;سُليمان;;;");
    expect(payload(result)).toContain("FN:سُليمان İbrahim Ünal");
  });
  it("leaves out empty optional fields", () => {
    const only = encodeVcard({
      ...card,
      organization: "",
      jobTitle: "",
      phone: "",
      email: "",
      website: "",
      street: "",
      city: "",
      postalCode: "",
      country: "",
      note: "",
    });
    expect(payload(only)).toBe(
      "BEGIN:VCARD\r\nVERSION:3.0\r\nN:Lovelace;Ada;;;\r\nFN:Ada Lovelace\r\nEND:VCARD\r\n",
    );
  });
  it("needs a name or an organization, and valid optional fields", () => {
    const empty = { ...card, firstName: "", lastName: "", organization: "" };
    expect(encodeVcard(empty)).toEqual({ ok: false, errors: { firstName: "required" } });
    expect(payload(encodeVcard({ ...empty, organization: "Acme" }))).toContain("FN:Acme");
    expect(encodeVcard({ ...card, phone: "call me", email: "nope", website: "ftp://x.y" })).toEqual(
      {
        ok: false,
        errors: { phone: "invalid", email: "invalid", website: "invalid" },
      },
    );
  });
});

describe("email, phone, sms, whatsapp and location", () => {
  it("percent-encodes the mailto fields", () => {
    expect(
      payload(
        encodeEmail({ to: "a.b@example.com", subject: "Hi there & más", body: "Line 1\nLine 2" }),
      ),
    ).toBe("mailto:a.b@example.com?subject=Hi%20there%20%26%20m%C3%A1s&body=Line%201%0ALine%202");
    expect(payload(encodeEmail({ to: "a@b.co", subject: "", body: "" }))).toBe("mailto:a@b.co");
    expect(encodeEmail({ to: "not an address", subject: "", body: "" })).toEqual({
      ok: false,
      errors: { to: "invalid" },
    });
  });
  it("normalizes phone numbers", () => {
    expect(payload(encodePhone({ number: "+1 (555) 010-9999" }))).toBe("tel:+15550109999");
    expect(payload(encodePhone({ number: "020 7946 0958" }))).toBe("tel:02079460958");
    expect(encodePhone({ number: "12" })).toEqual({ ok: false, errors: { number: "invalid" } });
    expect(encodePhone({ number: "abc" })).toEqual({ ok: false, errors: { number: "invalid" } });
  });
  it("writes SMSTO with the message as typed", () => {
    expect(payload(encodeSms({ number: "+1 555 010 9999", message: "Meet at 5: bring é" }))).toBe(
      "SMSTO:+15550109999:Meet at 5: bring é",
    );
  });
  it("builds a wa.me link from digits only", () => {
    expect(payload(encodeWhatsapp({ number: "+44 7700 900123", message: "Hello, you" }))).toBe(
      "https://wa.me/447700900123?text=Hello%2C%20you",
    );
    expect(payload(encodeWhatsapp({ number: "0044 7700 900123", message: "" }))).toBe(
      "https://wa.me/447700900123",
    );
    expect(encodeWhatsapp({ number: "123", message: "" })).toEqual({
      ok: false,
      errors: { number: "invalid" },
    });
  });
  it("validates latitude and longitude ranges", () => {
    expect(payload(encodeGeo({ latitude: "51.5007", longitude: "-0,1246" }))).toBe(
      "geo:51.5007,-0.1246",
    );
    expect(encodeGeo({ latitude: "91", longitude: "" })).toEqual({
      ok: false,
      errors: { latitude: "range", longitude: "required" },
    });
    expect(encodeGeo({ latitude: "x", longitude: "181" })).toEqual({
      ok: false,
      errors: { latitude: "invalid", longitude: "range" },
    });
  });
});
