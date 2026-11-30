import type { ArrivalStatus } from "../../core/calcTypes";

/** What each state of an arrival means. */
export const arrivalTitle: Record<ArrivalStatus, string> = {
  planned: "Not bought yet",
  ordered: "Bought, nothing has arrived",
  partial: "Part of it has arrived",
  received: "Everything has arrived",
  over: "More has arrived than was bought: check the budget",
};
