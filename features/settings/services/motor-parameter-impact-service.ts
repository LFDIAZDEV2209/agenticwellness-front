import { apiFetch } from "@/lib/api/http";
import { env } from "@/lib/config/env";
import { parseParameterImpact } from "../lib/motor-parameter-impact";

/** Persona devuelta por el buscador acotado de Perfil 360 (`GET /api/v1/patients`). */
export interface ImpactPatientOption {
  id: string;
  firstName: string;
  lastName: string;
  medicalRecordNumber: string | null;
}

interface PatientPage {
  data?: ImpactPatientOption[];
}

/** Máximo de coincidencias por búsqueda: la vista elige una persona, no lista la población. */
export const impactPatientPageSize = 5;

/** Busca personas con el mismo endpoint y alcance del buscador de Perfil 360. Exige un término. */
export async function searchImpactPatients(term: string, signal: AbortSignal) {
  const params = new URLSearchParams({ page: "1", pageSize: String(impactPatientPageSize), search: term });
  const page = await apiFetch<PatientPage>(`${env.apiUrl}/api/v1/patients?${params}`, { signal, cache: "no-store" });
  return (Array.isArray(page?.data) ? page.data : []).slice(0, impactPatientPageSize)
    .filter(row => row && typeof row.id === "string" && row.id.length > 0);
}

/**
 * Estimación de solo lectura del plan de una persona con el borrador aplicado. No publica, no
 * guarda nada y no recalcula otros planes. Lanza `invalid_parameter_impact` si la respuesta no
 * corresponde al borrador pedido.
 */
export async function readParameterImpact(personId: string, draft: { id: string; hash: string }, signal: AbortSignal) {
  const raw = await apiFetch<unknown>(
    `${env.apiUrl}/api/v1/people/${encodeURIComponent(personId)}/plan/parameter-impact/${encodeURIComponent(draft.id)}`,
    { signal, cache: "no-store" },
  );
  const impact = parseParameterImpact(raw, { draftId: draft.id, draftHash: draft.hash });
  if (!impact) throw new Error("invalid_parameter_impact");
  return impact;
}
