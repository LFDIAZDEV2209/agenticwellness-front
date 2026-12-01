import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { foreignProfilePatientId, mockProfile360Http, profilePatientId } from "./fixtures/profile360-http";

const profile = `/patients/${profilePatientId}/360`;
const timeline = `${profile}/motor-timeline`;
const api = `**/api/v1/program/erp/patients/${profilePatientId}/motor-timeline`;

test("corrige una sesión desde el ERP contra HTTP y PostgreSQL @real-session", async ({ page }) => {
  const localApi = process.env.COP_KAN151_SESSIONS_API;
  const token = process.env.COP_KAN151_SESSIONS_TOKEN;
  const patient = process.env.COP_KAN151_SESSIONS_PATIENT;
  test.skip(!localApi || !token || !patient, "Requiere el fixture aislado de Motor365TimelinePostgresTests");
  const server = new URL(localApi!);
  expect(server.hostname).toBe("127.0.0.1");
  await mockProfile360Http(page, { permissions: ["Patients.View", "Program.Profile360View", "Program.ExerciseSessionView", "Program.ExerciseSessionManage"] });
  await page.route(`${api}/sessions**`, async route => {
    const request = route.request();
    const url = new URL(request.url());
    const response = await route.fetch({
      url: server.origin + url.pathname.replace(profilePatientId, patient!) + url.search,
      headers: { ...request.headers(), authorization: `Bearer ${token}` },
      maxRedirects: 0,
    });
    await route.fulfill({ response });
  });
  await page.route(`${api}?*`, route => route.fulfill({ json: { events: [], page: 1, hasNext: false } }));
  await page.goto(timeline);
  const section = page.getByRole("region", { name: "Sesiones de ejercicio del equipo" });
  const card = section.getByRole("listitem").filter({ hasText: "Día 14" });
  await expect(card).toContainText("18 min");
  await card.getByRole("button", { name: "Ver o corregir" }).click();
  const dialog = page.getByRole("dialog", { name: "Sesión del día 14" });
  await expect(dialog.getByRole("region", { name: "Registrado por la persona en la app" })).toContainText("Ejercicio completado: No");
  await dialog.getByRole("button", { name: "Corregir sesión" }).click();
  await dialog.getByLabel("Duración real (min)").fill("19");
  await dialog.getByLabel("Motivo de la corrección").fill("Corrección desde el navegador QA.");
  await dialog.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card).toContainText("19 min");
  await page.reload();
  await expect(card).toContainText("19 min");
});
const example = {
  id: "086946a7-0ce9-4ccf-a07c-caaa771a184a",
  day: 14, kind: "ajuste", occurredAt: "2026-11-12T14:00:00Z", planVersion: 8,
  parametersVersion: 2, engineVersion: "v5.2", calorieDelta: -80, ratePercent: null,
  messageEs: "Ajuste según la adherencia registrada.", messageEn: "Adjustment based on recorded adherence.",
};

test("abre la bitácora del Perfil 360 y exporta solo la selección filtrada", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await mockProfile360Http(page, { permissions: ["Patients.View", "Program.Profile360View", "Program.Export"] });
  const queries: URLSearchParams[] = [];
  await page.route(`${api}?*`, route => {
    const query = new URL(route.request().url()).searchParams;
    queries.push(query);
    const filtered = query.get("kind") === "ajuste";
    return route.fulfill({ json: {
      events: filtered ? [example] : [example, {
        ...example, id: "6c2ecbf4-dc5a-4a94-86bc-a9e1d766ef00", day: 10,
        kind: "modo", occurredAt: "2026-10-08T14:00:00Z", messageEs: "Cambio de fase QA.",
      }],
      page: 1, hasNext: false,
    } });
  });
  const exported: URLSearchParams[] = [];
  await page.route(`${api}/export?*`, route => {
    expect(route.request().method()).toBe("POST");
    exported.push(new URL(route.request().url()).searchParams);
    return route.fulfill({ contentType: "text/csv; charset=utf-8", body: `"ID","Event"\n"${example.id}","ajuste"\n` });
  });
  await page.goto(profile);
  await page.getByRole("link", { name: "Bitácora del Motor 365" }).click();
  await expect(page).toHaveURL(timeline);
  await expect(page.getByRole("heading", { name: "Bitácora del Motor 365" })).toBeVisible();
  await expect(page.getByText("Cambio de fase QA.")).toBeVisible();
  await expect(page.getByText("Ajuste según la adherencia registrada.")).toBeVisible();
  await page.getByLabel("Desde (UTC)").fill("2026-11-01");
  await page.getByLabel("Hasta (UTC)").fill("2026-11-30");
  await page.getByLabel("Tipo de evento").selectOption("ajuste");
  await page.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(page.getByText("Cambio de fase QA.")).toHaveCount(0);
  await expect(page.getByText("Ajuste según la adherencia registrada.")).toBeVisible();
  expect(Object.fromEntries(queries.at(-1)!)).toMatchObject({ from: "2026-11-01", to: "2026-11-30", kind: "ajuste", page: "1" });
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar CSV" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("motor-365-events.csv");
  expect(await readFile((await download.path())!, "utf8")).toContain(example.id);
  expect(Object.fromEntries(exported[0])).toMatchObject({ from: "2026-11-01", to: "2026-11-30", kind: "ajuste", lang: "es" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("traduce explicación, pagina y no ofrece exportación al perfil de solo lectura", async ({ page }) => {
  await mockProfile360Http(page, { english: true, permissions: ["Patients.View", "Program.Profile360View"] });
  await page.route(`${api}?*`, route => {
    const next = new URL(route.request().url()).searchParams.get("page") === "2";
    return route.fulfill({ json: {
      events: next ? [{ ...example, messageEn: "Previous decision QA." }] : [example],
      page: next ? 2 : 1, hasNext: !next,
    } });
  });
  await page.goto(timeline);
  await expect(page.getByText("Adjustment based on recorded adherence.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download CSV" })).toHaveCount(0);
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("Previous decision QA.")).toBeVisible();
  await expect(page.getByText("Adjustment based on recorded adherence.")).toHaveCount(0);
});

test("rechaza el perfil ajeno y no presenta ningún historial", async ({ page }) => {
  await mockProfile360Http(page);
  await page.goto(`/patients/${foreignProfilePatientId}/360/motor-timeline`);
  await expect(page.getByRole("alert").filter({ hasText: "No tienes acceso a la bitácora de esta persona." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Descargar CSV" })).toHaveCount(0);
});

test("distingue pausa y reanudación del ejercicio sin confundirlas con una fase", async ({ page }) => {
  await mockProfile360Http(page, { permissions: ["Patients.View", "Program.Profile360View", "Program.Export"] });
  const events = [{ ...example, kind: "reanudar_ej", messageEs: "El motor registró el fin de la pausa de ejercicio.", day: 16 },
    { ...example, id: "bb433532-c3a5-4815-8726-e2955ae14580", kind: "pausa_ej", messageEs: "El motor registró una pausa de ejercicio.", day: 14 },
    { ...example, id: "03c15126-6cff-4c33-a040-ed5b2f36ba84", kind: "modo", messageEs: "Cambio de fase QA." }];
  await page.route(`${api}?*`, route => {
    const kind = new URL(route.request().url()).searchParams.get("kind");
    return route.fulfill({ json: { events: kind ? events.filter(event => event.kind === kind) : events, page: 1, hasNext: false } });
  });
  await page.goto(timeline);
  await expect(page.getByRole("heading", { name: "Pausa de ejercicio", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Fin de pausa de ejercicio" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cambio de fase" })).toBeVisible();
  await page.getByLabel("Tipo de evento").selectOption({ label: "Pausa de ejercicio" });
  await page.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(page.getByText("El motor registró una pausa de ejercicio.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Fin de pausa de ejercicio" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Cambio de fase" })).toHaveCount(0);
});

test("una profesional registra un seguimiento privado para su paciente, separado del CSV", async ({ page }) => {
  await mockProfile360Http(page, { permissions: ["Patients.View", "Program.Profile360View", "Program.Export", "Program.FollowUpView", "Program.FollowUpManage"] });
  await page.route(`${api}?*`, route => route.fulfill({ json: { events: [example], page: 1, hasNext: false } }));
  const note = "Seguimiento sintético. La persona solicitó retomar el contacto el jueves.";
  let saved = false;
  const item = { id: "00000000-0000-4000-8000-000000000488", kind: "note", text: note, createdAt: "2026-11-27T15:00:00Z", channel: null, outcome: null };
  await page.route(`${api}/follow-ups**`, route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { items: saved ? [item] : [], page: 1, hasNext: false } });
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toMatchObject({ kind: "note", text: note });
    expect(route.request().headers()["idempotency-key"]).toMatch(/^[a-f0-9-]{36}$/);
    saved = true;
    return route.fulfill({ status: 201, json: item });
  });
  await page.route(`${api}/export?*`, route => route.fulfill({ contentType: "text/csv; charset=utf-8", body: `"ID","Event"\n"${example.id}","ajuste"\n` }));
  await page.goto(timeline);
  await expect(page.getByText(example.messageEs)).toBeVisible();
  await page.getByRole("button", { name: "Agregar seguimiento" }).click();
  const dialog = page.getByRole("dialog", { name: "Agregar seguimiento" });
  await expect(dialog.getByText("Interna. No es visible para la persona en la app ni se incluye en el CSV.")).toBeVisible();
  await dialog.getByRole("textbox", { name: "Nota", exact: true }).fill(note);
  await dialog.getByRole("button", { name: "Guardar seguimiento" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(note, { exact: true })).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar CSV" }).click();
  const download = await downloadPromise;
  const csv = await readFile((await download.path())!, "utf8");
  expect(csv).toContain(example.id);
  expect(csv).not.toContain(note);
});

test("separa la lectura del seguimiento de la capacidad de escribir", async ({ page }) => {
  await mockProfile360Http(page, { permissions: ["Patients.View", "Program.Profile360View", "Program.FollowUpView"] });
  await page.route(`${api}?*`, route => route.fulfill({ json: { events: [example], page: 1, hasNext: false } }));
  await page.route(`${api}/follow-ups**`, route => {
    expect(route.request().method()).toBe("GET");
    return route.fulfill({ json: { items: [{ id: "note-qa", kind: "note", text: "Nota privada sintética.", createdAt: "2026-11-27T15:00:00Z" }], page: 1, hasNext: false } });
  });
  await page.goto(timeline);
  await expect(page.getByText("Nota privada sintética.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Agregar seguimiento" })).toHaveCount(0);
});

test("no consulta ni muestra seguimientos sin el permiso dedicado", async ({ page }) => {
  await mockProfile360Http(page, { permissions: ["Patients.View", "Program.Profile360View", "Program.Export"] });
  await page.route(`${api}?*`, route => route.fulfill({ json: { events: [example], page: 1, hasNext: false } }));
  let requested = false;
  await page.route(`${api}/follow-ups**`, route => { requested = true; return route.abort(); });
  await page.goto(timeline);
  await expect(page.getByText(example.messageEs)).toBeVisible();
  await expect(page.getByRole("button", { name: "Agregar seguimiento" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Seguimiento interno" })).toHaveCount(0);
  expect(requested).toBe(false);
});

// KAN-151 · sesiones de ejercicio registradas por el equipo (datos sintéticos, sin producción).
const sessionsApi = `${api}/sessions`;
const exerciseItems = [
  { id: "walk-30", minutes: 30, description: { es: "Caminata continua", en: "Continuous walk" } },
  { id: "mobility-10", minutes: 10, description: { es: "Movilidad de cadera", en: "Hip mobility" } },
];
const appLog = { completedExercise: true, adherence: 85, symptoms: ["fatiga"] };
const sessionDay = (day: number, session: Record<string, unknown> | null = null, history: unknown[] = []) => ({
  day, today: 12, localDate: `2026-11-${String(day).padStart(2, "0")}`, planVersion: 8,
  exercise: { minutes: 40, items: exerciseItems }, appLog: day === 12 ? appLog : null, session, history,
});
const staffSession = {
  id: "5b3a8f9e-2f7c-4f1e-9d33-000000000151", day: 12, localDate: "2026-11-12", revision: 1,
  exerciseIds: ["walk-30"], durationMinutes: 28, symptoms: ["mareo"], reason: null as string | null, createdAt: "2026-11-13T03:30:00Z",
};
const sessionPermissions = ["Patients.View", "Program.Profile360View", "Program.Export", "Program.ExerciseSessionView", "Program.ExerciseSessionManage"];

test("el equipo registra una sesión de un día pasado sin tocar el cierre de la app ni el CSV", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await mockProfile360Http(page, { permissions: sessionPermissions });
  await page.route(`${api}?*`, route => route.fulfill({ json: { events: [example], page: 1, hasNext: false } }));
  await page.route(`${api}/export?*`, route => route.fulfill({ contentType: "text/csv; charset=utf-8", body: `"ID","Event"\n"${example.id}","ajuste"\n` }));
  const saved = { ...staffSession, id: "9d1c7c1e-1111-4a2b-8c3d-000000000011", day: 11, localDate: "2026-11-11", exerciseIds: ["walk-30", "mobility-10"], durationMinutes: 25, symptoms: [], createdAt: "2026-11-30T15:00:00Z" };
  const listQueries: URLSearchParams[] = [];
  const dayQueries: (string | null)[] = [];
  let posted: { url: string; body: Record<string, unknown>; key: string } | undefined;
  await page.route(`${sessionsApi}**`, route => {
    const url = new URL(route.request().url());
    if (route.request().method() === "POST") {
      posted = { url: url.pathname, body: route.request().postDataJSON(), key: route.request().headers()["idempotency-key"] };
      return route.fulfill({ status: 201, json: saved });
    }
    if (url.pathname.endsWith("/sessions/day")) {
      dayQueries.push(url.searchParams.get("day"));
      return route.fulfill({ json: sessionDay(Number(url.searchParams.get("day") ?? 12)) });
    }
    listQueries.push(url.searchParams);
    return route.fulfill({ json: { items: posted ? [saved] : [], page: 1, hasNext: false } });
  });
  await page.goto(timeline);
  await page.getByRole("link", { name: "Sesiones del equipo" }).click();
  const section = page.getByRole("region", { name: "Sesiones de ejercicio del equipo" });
  await expect(section.getByText("No hay sesiones registradas por el equipo.")).toBeVisible();
  await section.getByRole("button", { name: "Registrar sesión" }).click();
  const dialog = page.getByRole("dialog", { name: "Registrar sesión" });
  const daySelect = dialog.getByLabel("Día del plan (zona horaria de la persona)");
  await expect(daySelect).toHaveValue("12");
  await expect(daySelect.locator("option")).toHaveCount(12);
  const appCard = dialog.getByRole("region", { name: "Registrado por la persona en la app" });
  await expect(appCard).toContainText("Ejercicio completado: Sí");
  await expect(appCard).toContainText("Fatiga");
  await daySelect.selectOption("11");
  await expect(dialog.getByText("La persona no registró el cierre de este día en la app.")).toBeVisible();
  const duration = dialog.getByLabel("Duración real (min)");
  await expect(duration).toHaveValue("");
  await expect(dialog.getByText("Prescrito: 40 min")).toBeVisible();
  await dialog.getByRole("button", { name: "Guardar sesión" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Marca al menos un ejercicio realizado.");
  await expect(dialog.getByRole("alert")).toContainText("Indica la duración real en minutos enteros (1 a 1440).");
  await expect(dialog.getByRole("alert")).toContainText("Marca los síntomas o «Sin síntomas».");
  expect(posted).toBeUndefined();
  await dialog.getByRole("checkbox", { name: /Caminata continua/ }).check();
  await dialog.getByRole("checkbox", { name: /Movilidad de cadera/ }).check();
  await duration.fill("25");
  await dialog.getByRole("checkbox", { name: "Mareo" }).check();
  await dialog.getByRole("checkbox", { name: /Sin síntomas/ }).check();
  await expect(dialog.getByRole("checkbox", { name: "Mareo" })).not.toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: "Mareo" })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await dialog.getByRole("button", { name: "Guardar sesión" }).click();
  await expect(dialog).toHaveCount(0);
  // StrictMode en desarrollo puede repetir la carga inicial; lo relevante es no pedir ?day=12 tras el día por defecto.
  expect([...new Set(dayQueries)]).toEqual([null, "11"]);
  expect(posted!.url).toMatch(/\/motor-timeline\/sessions\/11$/);
  expect(posted!.key).toMatch(/^[a-f0-9-]{36}$/);
  expect(posted!.body).toEqual({ exerciseIds: ["walk-30", "mobility-10"], durationMinutes: 25, symptoms: [], planVersion: 8, expectedRevision: 0 });
  const card = section.getByRole("listitem").filter({ hasText: "Día 11" });
  await expect(card).toContainText("25 min");
  await expect(card).toContainText("Sin síntomas");
  await expect(card).toContainText("UTC");
  await expect(page.getByRole("status").filter({ hasText: "Sesión registrada" })).toBeAttached();
  await page.getByLabel("Desde (UTC)").fill("2026-11-01");
  await page.getByLabel("Hasta (UTC)").fill("2026-11-30");
  await page.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect.poll(() => listQueries.at(-1) && Object.fromEntries(listQueries.at(-1)!)).toMatchObject({ from: "2026-11-01", to: "2026-11-30", page: "1" });
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar CSV" }).click();
  const csv = await readFile((await (await downloadPromise).path())!, "utf8");
  expect(csv).not.toContain(saved.id);
});

test("corrige con motivo, reintenta con la misma clave y conserva el borrador ante un conflicto", async ({ page }) => {
  await mockProfile360Http(page, { permissions: sessionPermissions });
  await page.route(`${api}?*`, route => route.fulfill({ json: { events: [], page: 1, hasNext: false } }));
  let current: typeof staffSession = staffSession;
  const posts: { body: Record<string, unknown>; key: string }[] = [];
  await page.route(`${sessionsApi}**`, route => {
    const url = new URL(route.request().url());
    if (route.request().method() === "POST") {
      posts.push({ body: route.request().postDataJSON(), key: route.request().headers()["idempotency-key"] });
      if (posts.length === 1) return route.abort("failed");
      if (posts.length === 2) {
        current = { ...staffSession, revision: 2, durationMinutes: 30, reason: "Otra corrección sintética.", createdAt: "2026-11-30T10:00:00Z" };
        return route.fulfill({ status: 409, json: { code: "session_revision_changed" } });
      }
      current = { ...current, revision: 3, durationMinutes: 32, reason: "Duración medida con cronómetro.", createdAt: "2026-11-30T16:00:00Z" };
      return route.fulfill({ json: current });
    }
    if (url.pathname.endsWith("/sessions/day")) return route.fulfill({ json: sessionDay(12, current, [current]) });
    return route.fulfill({ json: { items: [current], page: 1, hasNext: false } });
  });
  await page.goto(timeline);
  const section = page.getByRole("region", { name: "Sesiones de ejercicio del equipo" });
  const card = section.getByRole("listitem").filter({ hasText: "Día 12" });
  await expect(card).toContainText("28 min");
  await expect(card).toContainText("Mareo");
  await card.getByRole("button", { name: "Ver o corregir" }).click();
  const dialog = page.getByRole("dialog", { name: "Sesión del día 12" });
  await expect(dialog.getByRole("region", { name: "Registrado por el equipo" })).toContainText("28 min");
  await expect(dialog.getByRole("region", { name: "Registrado por la persona en la app" })).toContainText("Fatiga");
  await dialog.getByRole("button", { name: "Corregir sesión" }).click();
  await expect(dialog.getByLabel("Duración real (min)")).toHaveValue("28");
  await dialog.getByLabel("Duración real (min)").fill("32");
  await dialog.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Indica el motivo de la corrección.");
  await dialog.getByLabel("Motivo de la corrección").fill("Duración medida con cronómetro.");
  await dialog.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(dialog.getByRole("alert")).toContainText("No se pudo guardar la sesión. Tus datos siguen en el formulario.");
  await dialog.getByRole("button", { name: "Reintentar" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Otra persona del equipo corrigió esta sesión mientras editabas.");
  await expect(dialog.getByLabel("Duración real (min)")).toHaveValue("32");
  await expect(dialog.getByLabel("Motivo de la corrección")).toHaveValue("Duración medida con cronómetro.");
  await expect(dialog.getByRole("region", { name: "Registrado por el equipo" })).toContainText("30 min");
  await dialog.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(dialog).toHaveCount(0);
  expect(posts[0].key).toBe(posts[1].key);
  expect(posts[2].key).not.toBe(posts[1].key);
  expect(posts[1].body).toMatchObject({ durationMinutes: 32, expectedRevision: 1, reason: "Duración medida con cronómetro.", symptoms: ["mareo"], exerciseIds: ["walk-30"] });
  expect(posts[2].body).toMatchObject({ expectedRevision: 2 });
  await expect(card).toContainText("32 min");
  await expect(card).toContainText("Corregida · revisión 3");
});

test("muestra sesiones en inglés sin acciones de escritura y explica un día sin ejercicio prescrito", async ({ page }) => {
  await mockProfile360Http(page, { english: true, permissions: ["Patients.View", "Program.Profile360View", "Program.ExerciseSessionView"] });
  await page.route(`${api}?*`, route => route.fulfill({ json: { events: [], page: 1, hasNext: false } }));
  await page.route(`${sessionsApi}**`, route => {
    expect(route.request().method()).toBe("GET");
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/sessions/day")) return route.fulfill({ json: { ...sessionDay(12, staffSession, [staffSession]), exercise: null } });
    return route.fulfill({ json: { items: [staffSession], page: 1, hasNext: false } });
  });
  await page.goto(timeline);
  const section = page.getByRole("region", { name: "Team exercise sessions" });
  await expect(section.getByRole("button", { name: "Record session" })).toHaveCount(0);
  const card = section.getByRole("listitem").filter({ hasText: "Day 12" });
  await expect(card).toContainText("Dizziness");
  await card.getByRole("button", { name: "View" }).click();
  const dialog = page.getByRole("dialog", { name: "Session for day 12" });
  await expect(dialog.getByText("No exercise session was prescribed for this day.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Correct session" })).toHaveCount(0);
});

test("no consulta ni muestra sesiones del equipo sin el permiso dedicado", async ({ page }) => {
  await mockProfile360Http(page, { permissions: ["Patients.View", "Program.Profile360View", "Program.ExerciseSessionManage"] });
  await page.route(`${api}?*`, route => route.fulfill({ json: { events: [example], page: 1, hasNext: false } }));
  let requested = false;
  await page.route(`${sessionsApi}**`, route => { requested = true; return route.abort(); });
  await page.goto(timeline);
  await expect(page.getByText(example.messageEs)).toBeVisible();
  await expect(page.getByRole("region", { name: "Sesiones de ejercicio del equipo" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Registrar sesión" })).toHaveCount(0);
  expect(requested).toBe(false);
});

for (const english of [false, true]) {
  test(`navega y descarta una sesión con teclado (${english ? "EN" : "ES"})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 850 });
    await mockProfile360Http(page, { english, permissions: sessionPermissions });
    await page.route(`${api}?*`, route => route.fulfill({ json: { events: [], page: 1, hasNext: false } }));
    await page.route(`${sessionsApi}**`, route => {
      expect(route.request().method()).toBe("GET");
      const url = new URL(route.request().url());
      return route.fulfill({ json: url.pathname.endsWith("/sessions/day")
        ? sessionDay(Number(url.searchParams.get("day") ?? 12)) : { items: [], page: 1, hasNext: false } });
    });
    await page.goto(timeline);
    const choose = (es: string, en: string) => english ? en : es;
    const title = choose("Registrar sesión", "Record session");
    const trigger = page.getByRole("button", { name: title });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: title });
    const duration = dialog.getByRole("spinbutton", { name: choose("Duración real (min)", "Actual duration (min)") });
    await expect(duration).toBeVisible();
    const save = dialog.getByRole("button", { name: choose("Guardar sesión", "Save session") });
    await save.focus();
    await page.keyboard.press("Enter");
    const errors = dialog.getByRole("alert");
    await expect(errors).toBeFocused();
    const durationError = errors.getByRole("link", { name: choose("Indica la duración real en minutos enteros (1 a 1440).", "Enter the actual duration in whole minutes (1 to 1440).") });
    await durationError.focus();
    await page.keyboard.press("Enter");
    await expect(duration).toBeFocused();
    await page.keyboard.type("22");

    // Optional locally installed axe-core browser bundle. No CDN or test dependency required.
    if (process.env.MOTOR_TIMELINE_AXE_PATH) {
      await page.addScriptTag({ path: process.env.MOTOR_TIMELINE_AXE_PATH });
      const violations = await page.evaluate(async () => {
        const axe = (window as unknown as {
          axe: { run: (selector: string, options: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> };
        }).axe;
        const { violations } = await axe.run('[role="dialog"]', {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
        });
        return violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }));
      });
      expect(violations).toEqual([]);
    }

    await page.keyboard.press("Escape");
    const keep = dialog.getByRole("button", { name: choose("Seguir editando", "Keep editing") });
    await expect(keep).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(duration).toBeFocused();
    await expect(duration).toHaveValue("22");
    const day = dialog.getByRole("combobox", { name: choose("Día del plan (zona horaria de la persona)", "Plan day (person’s time zone)") });
    await day.focus();
    await page.keyboard.press("ArrowUp");
    await expect(keep).toBeFocused();
    await page.keyboard.press("Tab");
    const discard = dialog.getByRole("button", { name: choose("Descartar", "Discard"), exact: true });
    await expect(discard).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(day).toHaveValue("11");
    await expect(day).toBeFocused();
    await expect(duration).toHaveValue("");
    await duration.focus();
    await page.keyboard.type("31");
    await page.keyboard.press("Escape");
    await expect(keep).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(discard).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
}
