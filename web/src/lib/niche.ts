import type { NicheId } from "@shared/contracts";
import { nicheFor, type NicheConfig } from "@shared/niches";

export function nicheOf(id: NicheId): NicheConfig {
  return nicheFor(id);
}

export function capitalize(value: string): string {
  return value.length === 0 ? value : `${value[0]?.toUpperCase()}${value.slice(1)}`;
}
