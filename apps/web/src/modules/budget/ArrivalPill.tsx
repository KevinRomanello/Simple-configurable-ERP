import type { ArrivalStatus } from "../../core/calcTypes";
import { Label } from "../../platform/labels";
import { arrivalTitle } from "./arrivalTitle";

/**
 * Where the goods of a purchase are (`line.arrival`, which the bridge to the inventory fills on the server), as a label: in the ARRIVED
 * column and on the card of a line, and in PENDING (the bridge uses it from public.ts).
 */
export function ArrivalPill({ status }: { status: ArrivalStatus }) {
  return <Label kind="arrival" value={status} title={arrivalTitle[status]} />;
}
