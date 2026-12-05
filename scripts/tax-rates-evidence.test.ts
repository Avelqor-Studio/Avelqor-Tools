import { describe, expect, it } from "vitest";
import { decodeEntities, htmlToLines, tedbToLines } from "./tax-rates-evidence";

describe("tax rates evidence capture", () => {
  it("decodes named and numeric entities", () => {
    expect(decodeEntities("8,1&nbsp;% &amp; 9&#x2011;70 &#8364; &unknown;")).toBe(
      "8,1 % & 9‑70 € &unknown;",
    );
  });

  it("renders HTML as one line per block and one line per table row", () => {
    const html = `<html><head><style>p{}</style><script>var a = "<p>no</p>";</script></head><body>
      <h2>VAT  rates</h2><p>The standard
      rate is 20%</p><!-- <p>hidden</p> -->
      <table><tr>
        <td><p>AT</p></td>
        <td>Austria</td><td>10 / 13</td>
      </tr></table><ul><li>One</li><li>Two<br>lines</li></ul></body></html>`;
    expect(htmlToLines(html)).toEqual([
      "VAT rates",
      "The standard rate is 20%",
      "AT | Austria | 10 / 13 |",
      "One",
      "Two",
      "lines",
    ]);
  });

  it("keeps a TEDB rate result without its code lists, description and comment", () => {
    const xml =
      "<env:Body><vatRateResults><memberState>BE</memberState><type>REDUCED</type><rate><type>PARKING_RATE</type><value>12.0</value></rate>" +
      "<situationOn>2026-07-01+02:00</situationOn><cnCodes><code><value>27</value></code></cnCodes>" +
      "<category><identifier>FUEL</identifier><description>Fuels &amp; oils</description></category><comment>x</comment></vatRateResults></env:Body>";
    expect(tedbToLines(xml)).toEqual([
      "<memberState>BE</memberState><type>REDUCED</type><rate><type>PARKING_RATE</type><value>12.0</value></rate><situationOn>2026-07-01+02:00</situationOn><category><identifier>FUEL</identifier></category>",
    ]);
  });
});
