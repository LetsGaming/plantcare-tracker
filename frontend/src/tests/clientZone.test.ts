/** Every request that tells the server the client's offset also names the client's time zone. */

import { afterEach, describe, expect, it, vi } from "vitest";
import { clientZone, clientZoneQuery } from "@/shared/utils/localDate";

const zoneIs = (timeZone: string | undefined) =>
  vi
    .spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);

afterEach(() => vi.restoreAllMocks());

describe("client time zone", () => {
  it("sends the offset in minutes east of UTC together with the IANA zone", () => {
    vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(-120);
    zoneIs("Europe/Berlin");
    expect(clientZone()).toEqual({ tz_offset: 120, tz_name: "Europe/Berlin" });
    expect(clientZoneQuery()).toBe("tz_offset=120&tz_name=Europe%2FBerlin");
  });

  it("sends only the offset when the browser names no zone", () => {
    vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(-60);
    zoneIs(undefined);
    expect(clientZone()).toEqual({ tz_offset: 60 });
    expect(clientZoneQuery()).toBe("tz_offset=60");
  });
});
