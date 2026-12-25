import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gstOn, type Issuer } from "./gst";

const maharashtra = { code: "27", name: "Maharashtra" };
const karnataka = { code: "29", name: "Karnataka" };
const issuer: Issuer = { city: "Mumbai", state: maharashtra, gstin: "27ABCDE1234F1Z5", lut: { arn: "AD270000000000X" } };

describe("gstOn", () => {
  it("charges IGST to another state, and CGST and SGST inside Maharashtra", () => {
    assert.deepEqual(gstOn(16_400_000, { state: karnataka }, issuer), [{ label: "IGST 18%", paise: 2_952_000 }]);
    assert.deepEqual(gstOn(10_000_000, { state: maharashtra }, issuer), [
      { label: "CGST 9%", paise: 900_000 },
      { label: "SGST 9%", paise: 900_000 },
    ]);
  });
  it("charges nothing on an export under the LUT, and IGST without one", () => {
    assert.deepEqual(gstOn(10_000_000, { state: null }, issuer), []);
    assert.deepEqual(gstOn(10_000_000, { state: null }, { ...issuer, lut: null }), [{ label: "IGST 18%", paise: 1_800_000 }]);
  });
  it("charges nothing while Blank isn't registered", () => {
    assert.deepEqual(gstOn(10_000_000, { state: karnataka }, { ...issuer, gstin: null }), []);
  });
});
