/**
 * Servicio de usuarios del frontend contra el Auth Service.
 *
 * La lista completa llega por GET /api/auth/users (Users.View) y el filtrado,
 * búsqueda y paginación se hacen client-side (mismo patrón que media).
 * La creación y edición usan UN SOLO request que incluye los conjuntos
 * completos de roles y permisos (el backend hace el sync total en una
 * transacción; evita el N+1 de asignaciones).
 */

import { apiFetch } from "@/lib/api/http";
import { env } from "@/lib/config/env";
import type {
  PermissionWithOrigin,
  User,
  UserAccountType,
  UserCreateInput,
  UserSort,
  UserStats,
  UserUpdateInput,
  UsersFilters,
  UsersPageResult,
} from "../types";
import type { Permission } from "@/features/permissions/types";
import type { Role } from "@/features/roles/types";
import {
  fetchRolePermissions,
  fetchUserPermissions,
} from "@/features/permissions/services/permissions-service";

const PATH = `${env.apiUrl}/api/auth/users`;

const CREATED_WITHIN_MS: Record<UsersFilters["createdWithin"], number> = {
  all: Number.POSITIVE_INFINITY,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
  "90d": 90 * 24 * 60 * 60 * 1000,
};

/**
 * Lista paginada de usuarios con filtros + ordenamiento aplicados client-side.
 * `signal` permite abortar la request cuando cambian filtros/página (guard de
 * secuencia en use-users).
 */
export async function fetchUsers(
  page: number,
  pageSize: number,
  filters: UsersFilters,
  sort: UserSort,
  signal?: AbortSignal,
): Promise<UsersPageResult> {
  const users = await apiFetch<User[]>(PATH, { signal });

  const filtered = filterUsers(users, filters);
  sortUsers(filtered, sort);

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;

  return {
    data: filtered.slice(start, start + pageSize),
    total,
    page: safePage,
    pageSize,
    totalPages,
    segmentMatches: countSegmentMatches(users, filters),
  };
}

/**
 * Coincidencias por tipo de cuenta con los filtros que se conservan al
 * cambiar de segmento (búsqueda, estado y fecha; el rol se reinicia).
 */
export function countSegmentMatches(
  users: User[],
  filters: UsersFilters,
): Record<UserAccountType, number> {
  const counts: Record<UserAccountType, number> = { erp: 0, patient: 0 };
  for (const user of filterUsers(users, { ...filters, accountType: "all", role: "all" })) {
    counts[getAccountType(user)]++;
  }
  return counts;
}

export function getAccountType(user: User): UserAccountType {
  return user.accountType ?? "erp";
}

/** Búsqueda por identidad y contacto, con filtros del directorio. */
export function filterUsers(users: User[], filters: UsersFilters): User[] {
  const query = filters.search.trim().toLowerCase();
  const withinMs = CREATED_WITHIN_MS[filters.createdWithin];
  const now = Date.now();

  return users.filter((user) => {
    const accountType = getAccountType(user);
    if (filters.accountType !== "all" && accountType !== filters.accountType) return false;
    if (query) {
      const name = getFullName(user).toLowerCase();
      const email = (user.email ?? "").toLowerCase();
      const phone = (user.phoneNumber ?? "").toLowerCase();
      const document = (user.patient?.documentNumber ?? "").toLowerCase();
      if (![name, email, phone, document].some((value) => value.includes(query))) return false;
    }
    if (filters.status !== "all") {
      const active = filters.status === "active";
      if (user.isActive !== active) return false;
    }
    if (filters.role !== "all" && accountType === "patient") return false;
    if (filters.role === "none") {
      // "Sin roles" solo cuando no hay roles globales NI scoped.
      const hasScoped = (user.scopedRoles?.length ?? 0) > 0;
      if (user.roles.length > 0 || hasScoped) return false;
    } else if (filters.role !== "all" && !user.roles.includes(filters.role)) {
      return false;
    }
    if (
      withinMs !== Number.POSITIVE_INFINITY &&
      now - new Date(user.createdAt).getTime() > withinMs
    ) {
      return false;
    }
    return true;
  });
}

/** Ordenamiento client-side; "lastAccess" solo ordena fechas registradas. */
export function sortUsers(users: User[], sort: UserSort): User[] {
  const factor = sort.dir === "asc" ? 1 : -1;
  const byField: Record<
    NonNullable<UserSort["field"]>,
    (a: User, b: User) => number
  > = {
    name: (a, b) => getFullName(a).localeCompare(getFullName(b), "es"),
    email: (a, b) => (a.email ?? "").localeCompare(b.email ?? "", "es"),
    status: (a, b) => Number(b.isActive) - Number(a.isActive),
    createdAt: (a, b) =>
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    lastAccess: (a, b) => (Date.parse(a.lastAccessAt ?? "") || 0) - (Date.parse(b.lastAccessAt ?? "") || 0),
  };

  if (sort.field) {
    users.sort((a, b) => factor * byField[sort.field!](a, b));
  } else {
    // Sin orden activo: los más recientes primero (default histórico).
    users.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }
  return users;
}

/** Obtiene un usuario por id (GET /api/auth/users/{id}, Users.View). */
export async function fetchUser(id: string): Promise<User> {
  return apiFetch<User>(`${PATH}/${id}`);
}

/**
 * Estadísticas del módulo calculadas sobre la lista completa (misma fuente
 * que la tabla): total, activos, inactivos, sin roles y creados en 7 días.
 */
export async function fetchUserStats(
  accountType: UsersFilters["accountType"] = "erp",
  signal?: AbortSignal,
): Promise<UserStats> {
  const users = await apiFetch<User[]>(PATH, { signal });
  const erpTotal = users.filter((user) => getAccountType(user) === "erp").length;
  const segment = accountType === "all" ? users : users.filter((user) => getAccountType(user) === accountType);
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  let active = 0;
  let withoutRoles = 0;
  let newThisWeek = 0;
  let linkedPatients = 0;

  for (const user of segment) {
    if (user.isActive) active++;
    const isErp = getAccountType(user) === "erp";
    if (isErp && user.roles.length === 0 && (user.scopedRoles?.length ?? 0) === 0)
      withoutRoles++;
    if (!isErp && user.patient) linkedPatients++;
    if (new Date(user.createdAt).getTime() >= weekAgo) newThisWeek++;
  }

  return {
    total: segment.length,
    active,
    inactive: segment.length - active,
    withoutRoles,
    newThisWeek,
    linkedPatients,
    erpTotal,
    patientTotal: users.length - erpTotal,
    allTotal: users.length,
  };
}

/**
 * Permisos del usuario para la vista de detalle, con ORIGEN:
 * - heredados: unión de los permisos de cada rol asignado (etiquetados con
 *   el nombre del rol que los aporta).
 * - directos: los asignados directamente al usuario.
 * Los heredados se deduplican conservando el primer rol que los aporta.
 */
export async function fetchUserPermissionSummary(
  userId: string,
  roles: Role[],
): Promise<{ inherited: PermissionWithOrigin[]; direct: Permission[] }> {
  const direct = await fetchUserPermissions(userId);

  const byRole = await Promise.all(
    roles.map(async (role) => ({
      roleName: role.name,
      permissions: await fetchRolePermissions(role.id),
    })),
  );

  const inherited: PermissionWithOrigin[] = [];
  const seen = new Set<string>();
  for (const entry of byRole) {
    for (const permission of entry.permissions) {
      if (seen.has(permission.id)) continue;
      seen.add(permission.id);
      inherited.push({ ...permission, originRole: entry.roleName });
    }
  }

  return { inherited, direct };
}

/**
 * Crea el usuario con sus roles y permisos en UNA llamada
 * (POST /api/auth/users/platform, solo ERP autorizado). El backend valida los
 * ids y persiste cuenta, acceso y asignaciones en una transacción.
 * Sin sesión → 401; sin audiencia/permisos de administración → 403.
 */
export async function createUser(input: UserCreateInput): Promise<User> {
  return apiFetch<User>(`${PATH}/platform`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/**
 * Actualiza el perfil y hace sync TOTAL de roles y permisos directos en UNA
 * llamada (PUT /api/auth/users/{id}). El front siempre envía los conjuntos
 * completos (el backend distingue null = no tocar de lista vacía = quitar
 * todo). Requiere Users.Update y, si se envían asignaciones, Roles.Assign +
 * Permissions.Assign → 403 si faltan.
 */
export async function updateUser(
  id: string,
  input: UserUpdateInput,
): Promise<void> {
  await apiFetch<void>(`${PATH}/${id}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

/** Elimina un usuario (DELETE /api/auth/users/{id}) → 204. */
export async function deleteUser(id: string): Promise<void> {
  await apiFetch<void>(`${PATH}/${id}`, { method: "DELETE" });
}

// --- Alta vinculada (el correo ya tiene cuenta) ---

/** Estado de la cuenta existente para un correo (GET email-availability). */
export interface UserEmailAvailability {
  exists: boolean;
  isActive: boolean;
  hasPassword: boolean;
  userId: string | null;
  firstName: string | null;
  lastName: string | null;
}

/**
 * Preflight del alta: consulta si el correo ya tiene cuenta para ofrecer
 * vincularla (roles/permisos en unión) en vez de fallar al final.
 */
export async function checkUserEmailAvailability(
  email: string,
): Promise<UserEmailAvailability> {
  const query = new URLSearchParams({ email });
  return apiFetch<UserEmailAvailability>(
    `${PATH}/email-availability?${query.toString()}`,
  );
}

/**
 * Vincula los roles/permisos seleccionados a la cuenta existente
 * (POST /api/auth/users/link). El backend hace unión pura: no quita nada y
 * no cambia las credenciales.
 */
export async function linkUserAccount(input: {
  email: string;
  roleIds?: string[];
  permissionIds?: string[];
}): Promise<User> {
  return apiFetch<User>(`${PATH}/link`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// --- Creación masiva de usuarios (CSV) ---

/** Fila individual enviada al bulk endpoint de usuarios. */
export interface BulkCreateUserRowInput {
  firstName: string;
  lastName: string;
  email: string;
  roleName: string | null;
  /** Nombre de la clínica para role scoped (opcional). Server-side validation. */
  clinicName?: string | null;
  /** Código de clínica (opcional, precedence sobre clinicName). */
  clinicCode?: string | null;
  status: string;
}

/** Resultado individual de una fila en la importación masiva. */
export interface BulkUserRowResult {
  line: number;
  success: boolean;
  userId?: string;
  email?: string;
  temporaryPassword?: string;
  error?: string;
}

/** Resultado agregado de la importación masiva de usuarios. */
export interface BulkCreateUsersResult {
  results: BulkUserRowResult[];
  created: number;
  failed: number;
}

/**
 * Crea usuarios de forma masiva.
 * POST /api/auth/users/platform/bulk — cuenta y acceso ERP atómicos por fila.
 */
export async function createBulkUsers(
  rows: BulkCreateUserRowInput[],
): Promise<BulkCreateUsersResult> {
  return apiFetch<BulkCreateUsersResult>(`${PATH}/platform/bulk`, {
    method: "POST",
    body: JSON.stringify({ rows }),
  });
}

// --- Lecturas de asignaciones del usuario (precarga del form de edición) ---

/** Roles asignados a un usuario (GET /api/auth/roles/user/{userId}). */
export async function fetchUserRoles(userId: string): Promise<Role[]> {
  return apiFetch<Role[]>(`${env.apiUrl}/api/auth/roles/user/${userId}`);
}

// --- Helpers de presentación ---

export function getFullName(user: User): string {
  return `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim();
}

export function getInitials(user: Pick<User, "firstName" | "lastName">): string {
  return (
    `${user.firstName?.match(/\p{L}/u)?.[0] ?? ""}${user.lastName?.match(/\p{L}/u)?.[0] ?? ""}`.toUpperCase() ||
    "US"
  );
}

export function getStatusLabel(active: boolean): "Activo" | "Inactivo" {
  return active ? "Activo" : "Inactivo";
}

// Badges de estado y fechas: compartidos con el módulo de roles.
export { getStatusColor, formatDate } from "@/features/auth-common/utils";

/** Catálogo de roles para el multi-select (GET /api/auth/roles). */
export { fetchRoles } from "@/features/roles/services/roles-service";

/** Catálogo de permisos y permisos directos del usuario (precarga del form). */
export {
  fetchPermissions,
  fetchUserPermissions,
} from "@/features/permissions/services/permissions-service";
