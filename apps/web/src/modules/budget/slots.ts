// The slots of the pages of the budget (docs/moduli-architettura.md, §7.4): the others fill them through public.ts.
import type { ComponentType } from "react";
import { defineSlot, type RowActionFill } from "../../core/slots";
import type { Inflow } from "./types";

/**
 * The actions on an inflow of CASH FLOW that need the register: marking it received or not, and deleting it together with what the
 * register has of the same company (the bridge to the treasury). Without them the page lists the inflows and adds new ones.
 */
export const inflowActions = defineSlot<RowActionFill<Inflow>>("budget.cashflow.inflowActions");

/**
 * Whether the site knows where the goods of the purchases are: the bridge to the inventory says so. Without it (the inventory off) the
 * budget shows no ARRIVED column, no arrival date of ACTUAL and no state of arrival (docs/moduli-architettura.md, §4.4).
 */
export const arrivals = defineSlot<true>("budget.arrivals");

/**
 * Whether the site knows what has been paid of the purchases: the bridge to the treasury says so. Without it (the treasury off) a line
 * says nothing about its payment.
 */
export const payments = defineSlot<true>("budget.payments");

/**
 * The item of the inventory a line was done on (a machining of a piece): the bridge to the inventory gives the box, which shows the one of
 * the line until another is picked (`value` undefined), and saves the choice. Without it the line says nothing about it.
 */
export interface DoneOn {
  Field: ComponentType<{ id: string; lineId: number | null; value: string | undefined; onChange: (itemId: string) => void }>;
  save: (lineId: number, itemId: string) => Promise<unknown>;
}
export const doneOn = defineSlot<DoneOn>("budget.line.doneOn");
