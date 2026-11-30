import type { QueryClient } from "@tanstack/react-query";
import { budgetApi } from "./api";
import { platformApi } from "../../platform/api";
import type { Found } from "../../platform/manifest";
import { FOUND_LIMIT, matches } from "../../platform/findMatches";

/** How long what was read of the areas is good for the search: opening a line reads it again anyway. */
const KEPT = 60_000;

/** The lines of the budget (of the season chosen) with these words in their name, make, model, note, project or area. */
export async function findLines(text: string, queryClient: QueryClient): Promise<Found[]> {
  const areas = await queryClient.fetchQuery({ queryKey: ["areas"], queryFn: platformApi.areas, staleTime: KEPT });
  const codes = areas.filter((area) => !area.derived).map((area) => area.code);
  const sheets = await Promise.all(codes.map((code) => queryClient.fetchQuery({ queryKey: ["sheet", code], queryFn: () => budgetApi.sheet(code), staleTime: KEPT })));
  return sheets
    .flatMap((sheet) => sheet.projects.flatMap((project) => project.lines))
    .filter((line) => matches(text, [line.item, line.brand, line.model, line.note, line.projectName, line.areaName]))
    .slice(0, FOUND_LIMIT)
    .map((line) => ({ key: `line-${line.id}`, label: line.item, detail: `${line.projectName} · ${line.areaName}`, to: `/budget/${line.areaCode}?line=${line.id}` }));
}
