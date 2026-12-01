import {
  APPOINTMENTS_ENABLED,
  INVENTORY_ENABLED,
  STORE_ENABLED,
  WELLNESS_NUTRITION_PLANS_ENABLED,
  WELLNESS_ASSIGNMENTS_ENABLED,
  PROGRAM_CLINICA_ENABLED,
} from "./feature-visibility";
import type { LucideIcon } from "lucide-react";
import { hasAppointmentPermission } from "./appointment-permissions";
import {
  LayoutDashboard,
  ShieldCheck,
  Bot,
  BarChart3,
  Mic,
  BrainCircuit,
  ScrollText,
  Lock,
  Settings,
  Home,
  FolderKanban,
  Cpu,
  Server,
  ClipboardPenLine,
  UserRound,
  Users,
  Stethoscope,
  Package,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowLeftRight,
  FileBarChart,
  FileAudio,
  PlayCircle,
  ShoppingBag,
  Store,
  Eye,
  Star,
  ShieldAlert,
  Video,
  CalendarDays,
  ClipboardList,
  Inbox,
  Bell,
  Apple,
  Dumbbell,
  Sparkles,
  HeartPulse,
  Activity,
  BellRing,
  Hourglass,
  Layers,
  FileText,
  TrendingUp,
  PieChart,
  Trophy,
  Pill,
  ReceiptText,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  color?: string;
  hidden?: boolean;
  /**
   * Permiso requerido para ver el ítem (o lista any-of). La visibilidad la
   * evalúa el Sidebar y el guard de rutas con el contexto del usuario (global
   * ∪ scoped de la clínica activa); la autorización REAL la aplica el backend.
   */
  permission?: string | string[];
  /** Etiqueta de subgrupo visual en el sidebar expandido. */
  section?: string;
}

export interface NavModule {
  capability?: "medications";
  hidden?: boolean;
  label: string;
  icon: LucideIcon;
  color: string;
  items: NavItem[];
  /** Permiso requerido para ver el módulo completo (or lista any-of). */
  permission?: string | string[];
}

/**
 * Evalúa un permiso declarativo: single code o lista any-of. Durante la
 * transición Phase-1 también acepta los códigos legacy Telemedicine.*
 * equivalentes (ver appointment-permissions).
 */
export function hasNavPermission(
  permission: string | string[] | undefined,
  can: (code: string) => boolean,
): boolean {
  if (!permission) return true;
  const codes = Array.isArray(permission) ? permission : [permission];
  return codes.some((code) => hasAppointmentPermission(can, code));
}

/** Ítems visibles del módulo (filtra hidden y permisos). */
export function visibleNavItems(
  module: NavModule,
  can: (code: string) => boolean,
): NavItem[] {
  return module.items.filter(
    (item) => !item.hidden && hasNavPermission(item.permission, can),
  );
}

/** Módulos visibles: con permiso de módulo y al menos un ítem visible. */
export function visibleNavModules(
  can: (code: string) => boolean,
  medicationsAvailable = false,
): NavModule[] {
  return navModules.filter(
    (module) =>
      !module.hidden &&
      (module.capability !== "medications" || medicationsAvailable) &&
      hasNavPermission(module.permission, can) &&
      visibleNavItems(module, can).length > 0,
  );
}

export const navModules: NavModule[] = [
  {
    label: "Inicio",
    icon: Home,
    color: "#123B63",
    items: [
      {
        label: "Resumen",
        href: "/dashboard",
        icon: LayoutDashboard,
        color: "#123B63",
      },
    ],
  },
  {
    label: "Nutrición",
    icon: Apple,
    color: "#035d4d",
    permission: ["Nutrition.View", "Nutrition.Manage", "Nutrition.Approve"],
    items: [
      {
        label: "Nutrición",
        href: "/nutrition",
        icon: Apple,
        permission: ["Nutrition.View", "Nutrition.Manage", "Nutrition.Approve"],
      },
    ],
  },
  {
    label: "Control de medicamentos",
    icon: Pill,
    color: "#0F766E",
    capability: "medications",
    permission: "Medications.View",
    items: [
      {
        label: "Control de medicamentos",
        href: "/medications",
        icon: Pill,
        permission: "Medications.View",
      },
    ],
  },
  {
    label: "Gestión",
    icon: FolderKanban,
    color: "#1F6E9F",
    items: [
      {
        label: "Usuarios",
        href: "/users",
        icon: Users,
        color: "#0E7490",
        permission: "System.AdminSettings",
      },
      {
        label: "Profesionales",
        href: "/employees",
        icon: Stethoscope,
        color: "#0E7490",
        permission: "Professionals.View",
      },
      {
        label: "Personas",
        href: "/patients",
        icon: UserRound,
        color: "#0E7490",
        permission: ["Patients.View", "Patients.ViewOwn"],
      },
      {
        label: "Indicaciones de medicación",
        href: "/patients/prescriptions",
        icon: ClipboardPenLine,
        color: "#F59E0B",
        hidden: true,
        permission: "Prescriptions.View",
      },
      {
        // KAN-189 · Solo lectura; Auth exige el mismo permiso en el token.
        label: "Suscripciones",
        href: "/subscriptions",
        icon: ReceiptText,
        color: "#B45309",
        permission: "System.AdminSettings",
      },
      {
        label: "Roles y permisos",
        href: "/roles",
        icon: ShieldCheck,
        color: "#10B981",
        permission: "System.AdminSettings",
      },
    ],
  },
  {
    label: "Citas",
    hidden: !APPOINTMENTS_ENABLED,
    icon: Video,
    color: "#0E7490",
    permission: [
      "Appointments.AgendaView",
      "Appointments.AdminView",
      "Appointments.RequestsView",
    ],
    items: [
      {
        label: "Dashboard",
        href: "/appointments",
        icon: LayoutDashboard,
        color: "#123B63",
        permission: "Appointments.AgendaView",
      },
      {
        label: "Agenda",
        href: "/appointments/agenda",
        icon: CalendarDays,
        color: "#2563EB",
        permission: "Appointments.AgendaView",
      },
      {
        label: "Citas",
        href: "/appointments/citas",
        icon: ClipboardList,
        color: "#0891B2",
        permission: "Appointments.View",
      },
      {
        label: "Bandeja",
        href: "/appointments/solicitudes",
        icon: Inbox,
        color: "#F59E0B",
        permission: "Appointments.RequestsView",
      },
      {
        label: "Alertas",
        href: "/appointments/alertas",
        icon: Bell,
        color: "#EF4444",
        permission: "Appointments.AlertsView",
      },
      {
        label: "Administración",
        href: "/appointments/admin",
        icon: BarChart3,
        color: "#7C3AED",
        permission: "Appointments.AdminView",
      },
    ],
  },
  {
    label: "Tests de salud",
    icon: HeartPulse,
    color: "#0D9488",
    permission: ["HealthTests.View", "HealthTests.ViewOwn"],
    items: [
      {
        label: "Dashboard",
        href: "/health-tests",
        icon: HeartPulse,
        color: "#123B63",
      },
      {
        label: "Personas",
        href: "/health-tests/pacientes",
        icon: UserRound,
        color: "#2563EB",
      },
      {
        label: "Alertas",
        href: "/health-tests/alertas",
        icon: BellRing,
        color: "#EF4444",
      },
      {
        label: "Análisis",
        href: "/health-tests/analisis",
        icon: BarChart3,
        color: "#0E7490",
      },
      {
        label: "Catálogo de tests",
        href: "/health-tests/catalogo",
        icon: FileText,
        color: "#0891B2",
      },
      {
        label: "Baterías",
        href: "/health-tests/baterias",
        icon: Layers,
        color: "#64748B",
      },
      // Rutas de análisis ocultas del sidebar — accesibles vía tabs de /analisis
      {
        label: "Cobertura",
        href: "/health-tests/cobertura",
        icon: PieChart,
        color: "#10B981",
        hidden: true,
      },
      {
        label: "Seguimiento",
        href: "/health-tests/seguimiento",
        icon: Hourglass,
        color: "#F59E0B",
        hidden: true,
      },
      {
        label: "Indicadores",
        href: "/health-tests/indicadores",
        icon: Activity,
        color: "#0E7490",
        hidden: true,
      },
      {
        label: "DOFA poblacional",
        href: "/health-tests/dofa",
        icon: TrendingUp,
        color: "#7C3AED",
        hidden: true,
      },
    ],
  },
  {
    label: "Inventario",
    hidden: !INVENTORY_ENABLED,
    icon: Package,
    color: "#7C3AED",
    permission: "Inventory.View",
    items: [
      {
        label: "Productos",
        href: "/inventory",
        icon: Package,
        color: "#7C3AED",
        permission: "Inventory.View",
      },
      {
        label: "Entradas",
        href: "/inventory/entries",
        icon: ArrowDownToLine,
        color: "#10B981",
        permission: "Inventory.View",
      },
      {
        label: "Salidas",
        href: "/inventory/exits",
        icon: ArrowUpFromLine,
        color: "#EF4444",
        permission: "Inventory.View",
      },
      {
        label: "Movimientos",
        href: "/inventory/movements",
        icon: ArrowLeftRight,
        color: "#0E7490",
        permission: "Inventory.View",
      },
      {
        label: "Reportes",
        href: "/inventory/reports",
        icon: FileBarChart,
        color: "#F59E0B",
        permission: "Inventory.View",
      },
    ],
  },
  {
    label: "Tienda de bienestar",
    hidden: !STORE_ENABLED,
    icon: ShoppingBag,
    color: "#10B981",
    permission: "Store.View",
    items: [
      {
        label: "Catálogo",
        href: "/store",
        icon: Store,
        color: "#10B981",
        permission: "Store.View",
      },
      {
        label: "Previsualización",
        href: "/store/preview",
        icon: Eye,
        color: "#0E7490",
        permission: "Store.View",
      },
      {
        label: "Destacados",
        href: "/store/featured",
        icon: Star,
        color: "#F59E0B",
        permission: "Store.View",
      },
    ],
  },
  {
    label: "Agentes AI",
    icon: Cpu,
    color: "#7C3AED",
    permission: "Agents.View",
    items: [
      {
        label: "Agentes especializados",
        href: "/agents",
        icon: Bot,
        color: "#7C3AED",
        permission: "Agents.View",
      },
      {
        label: "Agente Global",
        href: "/agents/knowledge",
        icon: BrainCircuit,
        color: "#6D28D9",
        permission: "Agents.View",
      },
      {
        label: "Playground",
        href: "/agents/playground",
        icon: PlayCircle,
        color: "#059669",
        permission: "Agents.View",
      },
      {
        label: "Monitoreo",
        href: "/agents/monitoring",
        icon: BarChart3,
        color: "#2563EB",
        permission: "Agents.View",
      },
      {
        label: "IA segura",
        href: "/agents/governance",
        icon: ShieldCheck,
        color: "#0F766E",
        permission: "Agents.View",
      },
      {
        label: "Voces",
        href: "/agents/voices",
        icon: Mic,
        color: "#0891B2",
        hidden: true,
        permission: "Agents.View",
      },
      {
        label: "Configuración AI",
        href: "/agents/config",
        icon: Settings,
        color: "#475569",
        hidden: true,
        permission: "Agents.View",
      },
    ],
  },
  {
    label: "Contenido",
    icon: FileAudio,
    color: "#0E7490",
    permission: "Media.View",
    items: [
      {
        label: "Medios",
        href: "/media",
        icon: FileAudio,
        color: "#0E7490",
        permission: "Media.View",
      },
    ],
  },
  {
    label: "Rutinas",
    icon: Dumbbell,
    color: "#059669",
    permission: "Wellness.View",
    items: [
      {
        label: "Planes de alimentación",
        href: "/wellness/nutrition-plans",
        icon: Apple,
        color: "#059669",
        permission: "Wellness.View",
        hidden: !WELLNESS_NUTRITION_PLANS_ENABLED,
      },
      {
        label: "Rutinas",
        href: "/wellness/exercise-routines",
        icon: Dumbbell,
        color: "#0891B2",
        permission: "Wellness.View",
      },
      {
        label: "Asignaciones",
        href: "/wellness/assignments",
        icon: ClipboardList,
        color: "#7C3AED",
        permission: "Wellness.View",
        hidden: !WELLNESS_ASSIGNMENTS_ENABLED,
      },
    ],
  },
  {
    label: "Programa",
    icon: Trophy,
    color: "#D97706",
    items: [
      {
        label: "Dashboard General",
        href: "/program/dashboard",
        icon: BarChart3,
        color: "#123B63",
        permission: "Program.View",
      },
      {
        label: "Adherencia & Rachas",
        href: "/program/adherencia",
        icon: TrendingUp,
        color: "#1D9E75",
        permission: "Program.View",
      },
      {
        label: "Gestión del programa",
        href: "/program/gestion",
        icon: Trophy,
        color: "#D97706",
        permission: ["Program.View", "Program.Edit"],
      },
      {
        label: "Clínica",
        href: "/program/clinica",
        icon: ShieldAlert,
        color: "#DC2626",
        permission: ["Program.View", "Program.Adapt"],
        hidden: !PROGRAM_CLINICA_ENABLED,
      },
    ],
  },
  {
    label: "Comunidad",
    icon: Sparkles,
    color: "#B8860B",
    permission: "Community.View",
    items: [
      {
        label: "Comunidad",
        href: "/community/dashboard",
        icon: Sparkles,
        color: "#B8860B",
        permission: "Community.View",
      },
      {
        label: "Publicaciones",
        href: "/community/posts",
        icon: Sparkles,
        hidden: true,
        permission: "Community.View",
      },
      {
        label: "Moderación",
        href: "/community/moderation",
        icon: Sparkles,
        hidden: true,
        permission: "Community.Moderate",
      },
      {
        label: "Feed en vivo",
        href: "/community/feed",
        icon: Sparkles,
        hidden: true,
        permission: "Community.View",
      },
      {
        label: "Miembros",
        href: "/community/members",
        icon: Sparkles,
        hidden: true,
        permission: "Community.Profiles",
      },
      {
        label: "Sin publicar",
        href: "/community/inactive",
        icon: Sparkles,
        hidden: true,
        permission: "Community.Profiles",
      },
      {
        label: "Rachas y logros",
        href: "/community/streaks",
        icon: Sparkles,
        hidden: true,
        permission: "Community.Profiles",
      },
      {
        label: "Por región",
        href: "/community/regions",
        icon: Sparkles,
        hidden: true,
        permission: "Community.Profiles",
      },
      {
        label: "Por evaluación",
        href: "/community/diagnostics",
        icon: Sparkles,
        hidden: true,
        permission: "Community.Profiles",
      },
      {
        label: "Reconocimientos",
        href: "/community/rewards",
        icon: Sparkles,
        hidden: true,
        permission: "Community.Manage",
      },
      {
        label: "Grupos/Chats",
        href: "/community/groups",
        icon: Sparkles,
        hidden: true,
        permission: "Community.View",
      },
      {
        label: "Redes Agentic Wellness IA",
        href: "/community/networks",
        icon: Sparkles,
        hidden: true,
        permission: "Community.Manage",
      },
    ],
  },
  {
    label: "Sistema",
    icon: Server,
    color: "#475569",
    items: [
      {
        label: "Auditoría",
        href: "/settings/audit",
        icon: ScrollText,
        color: "#F59E0B",
        permission: "Audit.View",
      },
      {
        label: "Seguridad",
        href: "/settings/security",
        icon: Lock,
        color: "#EF4444",
        permission: "System.AdminSettings",
      },
      {
        label: "Configuración",
        href: "/settings",
        icon: Settings,
        color: "#64748B",
      },
    ],
  },
];

export function getBreadcrumbSegments(
  pathname: string,
): { label: string; href?: string }[] {
  const segments: { label: string; href?: string }[] = [
    { label: "Agentic Wellness IA", href: "/dashboard" },
  ];

  if (pathname.startsWith("/nutrition/")) {
    segments.push({ label: "Nutrición", href: "/nutrition" });
    segments.push({ label: "Plan nutricional" });
    return segments;
  }

  if (pathname.startsWith("/medications/")) {
    segments.push({ label: "Control de medicamentos", href: "/medications" });
    segments.push({ label: "Ficha de la persona" });
    return segments;
  }

  // Rutas legacy de enrollments: redirigen a Gestión · Perfil 360
  if (pathname.startsWith("/program/enrollments")) {
    segments.push({ label: "Gestión del programa", href: "/program/gestion" });
    segments.push({ label: "Perfil 360" });
    return segments;
  }

  // Rutas anidadas del módulo de inventario (creación en página dedicada).
  if (pathname === "/inventory/new") {
    segments.push({ label: "Productos", href: "/inventory" });
    segments.push({ label: "Nuevo producto" });
    return segments;
  }

  // Rutas anidadas del módulo de tests de salud (creación en página dedicada).
  if (pathname === "/health-tests/baterias/new") {
    segments.push({ label: "Tests de salud", href: "/health-tests/baterias" });
    segments.push({ label: "Nueva batería" });
    return segments;
  }

  // Rutas anidadas del módulo de bienestar (creación en página dedicada).
  if (pathname.startsWith("/wellness/")) {
    const listHref = "/wellness/" + (pathname.split("/")[2] ?? "");
    segments.push({
      label: pathname.startsWith("/wellness/exercise-routines")
        ? "Rutinas"
        : "Bienestar",
      href: listHref,
    });
    if (pathname.endsWith("/new")) {
      if (pathname === "/wellness/nutrition-plans/new") {
        segments.push({ label: "Nuevo plan de alimentación" });
      } else if (pathname === "/wellness/exercise-routines/new") {
        segments.push({ label: "Nueva rutina de ejercicio" });
      } else {
        segments.push({ label: "Nueva asignación" });
      }
    } else {
      segments.push({ label: "Detalle" });
    }
    return segments;
  }

  // Rutas anidadas del módulo de agentes (creación en página dedicada).
  if (pathname === "/agents/new") {
    segments.push({ label: "Agentes especializados", href: "/agents" });
    segments.push({ label: "Nuevo agente" });
    return segments;
  }
  if (pathname.startsWith("/agents/knowledge/new")) {
    segments.push({ label: "Agente Global", href: "/agents/knowledge" });
    segments.push({ label: "Nueva knowledge base" });
    return segments;
  }
  if (/^\/agents\/[^/]+\/versions\/new$/.test(pathname)) {
    segments.push({ label: "Agentes especializados", href: "/agents" });
    segments.push({ label: "Nueva versión" });
    return segments;
  }
  if (/^\/agents\/[^/]+\/knowledge\/new$/.test(pathname)) {
    segments.push({ label: "Agentes especializados", href: "/agents" });
    segments.push({ label: "Nueva knowledge base" });
    return segments;
  }

  // Rutas anidadas del módulo de roles (creación en página dedicada).
  if (pathname.startsWith("/roles/")) {
    segments.push({ label: "Roles y permisos", href: "/roles" });
    if (pathname === "/roles/new") {
      segments.push({ label: "Rol personalizado" });
    } else {
      segments.push({ label: "Detalle" });
    }
    return segments;
  }

  // Rutas anidadas del módulo de medios (creación en página dedicada).
  if (pathname.startsWith("/media/")) {
    segments.push({ label: "Medios", href: "/media" });
    if (pathname === "/media/new") {
      segments.push({ label: "Nuevo medio" });
    } else {
      segments.push({ label: "Detalle" });
    }
    return segments;
  }

  // Rutas anidadas del módulo de empleados/profesionales (detalle).
  // La hoja final la reemplaza el Topbar con el nombre real cuando la page
  // registra el override (useBreadcrumbTitle).
  if (/^\/employees\/[^/]+$/.test(pathname)) {
    segments.push({ label: "Profesionales", href: "/employees" });
    segments.push({ label: "Detalle de profesional" });
    return segments;
  }

  if (pathname.startsWith("/subscriptions/")) {
    segments.push({ label: "Suscripciones", href: "/subscriptions" });
    segments.push({ label: "Detalle de suscripción" });
    return segments;
  }

  // Rutas anidadas del módulo de usuarios (nuevo/importar/detalle/editar).
  if (pathname.startsWith("/users/")) {
    segments.push({ label: "Usuarios", href: "/users" });
    const rest = pathname.slice("/users/".length);
    if (rest === "nuevo") {
      segments.push({ label: "Nuevo usuario" });
    } else if (rest === "importar") {
      segments.push({ label: "Importar masivamente" });
    } else if (rest.endsWith("/editar")) {
      segments.push({ label: "Editar usuario" });
    } else {
      segments.push({ label: "Detalle de usuario" });
    }
    return segments;
  }

  const allItems = navModules.flatMap((m) => m.items);
  const current = allItems.find((item) => item.href === pathname);

  if (current) {
    segments.push({ label: current.label });
  }

  return segments;
}

export function findModuleForPath(pathname: string): NavModule | null {
  return (
    navModules.find((m) =>
      m.items.some(
        (item) =>
          pathname === item.href || pathname.startsWith(`${item.href}/`),
      ),
    ) || null
  );
}
