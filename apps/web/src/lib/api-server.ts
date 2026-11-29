import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import {
  getChecklistApiV1WorkOrdersWorkOrderIdChecklistGet,
  getCustomerApiV1CustomersCustomerIdGet,
  getSignatureApiV1WorkOrdersWorkOrderIdSignatureGet,
  listPhotosApiV1WorkOrdersWorkOrderIdPhotosGet,
  getInstallationApiV1InstallationsInstallationIdGet,
  getWorkOrderApiV1WorkOrdersWorkOrderIdGet,
  listCustomersApiV1CustomersGet,
  listEquipmentApiV1EquipmentGet,
  listInstallationsApiV1InstallationsGet,
  listTechniciansApiV1TechniciansGet,
  listWorkOrdersApiV1WorkOrdersGet,
} from "@aeris/api-client/fetch";
import type { WorkOrderListItem } from "@aeris/api-client/model";
import { LOGIN_PATH } from "./access";
import { errorOf } from "./create-response";
import { actionForStatus, callWithUuid, requestInit } from "./api-request";
import type { CustomerApiFilters } from "./manager-customers-search";
import { DASHBOARD_STATUSES, type DashboardData, type DashboardStatus } from "./manager-dashboard";
import { ALL_STATUSES, type PageSegment, type WorkOrderTotals } from "./manager-work-orders";
import type { ApiFilters } from "./manager-work-orders-search";
import { offsetFor, PAGE_SIZE } from "./pagination";
import { SESSION_COOKIE } from "./session";

// Solo servidor. Lecturas de la API con la cookie de sesión como única cabecera y sin caché
// (requestInit). Las funciones generadas construyen la URL con API_URL; aquí nunca se arma una URL
// ni se usan datos de la petición salvo ids ya validados como UUID y números enteros.

// Máximo que admite la API por página; las fichas muestran hasta ese número de hijos.
export const CHILD_LIMIT = 100;

async function authedInit(): Promise<RequestInit> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) redirect(LOGIN_PATH);
  return requestInit(SESSION_COOKIE, token);
}

function fail(status: number): never {
  const action = actionForStatus(status);
  if (action === "login") redirect(LOGIN_PATH);
  if (action === "not_found") notFound();
  throw new Error(`api_error_${status}`);
}

export async function getCustomerPage(page: number, filters: CustomerApiFilters = {}) {
  const init = await authedInit();
  const res = await listCustomersApiV1CustomersGet(
    { ...filters, limit: PAGE_SIZE, offset: offsetFor(page) },
    init,
  );
  if (res.status !== 200) return fail(res.status);
  return res.data;
}

export async function getCustomer(id: string) {
  const checked = await callWithUuid(id, async (uuid) => {
    const init = await authedInit();
    return getCustomerApiV1CustomersCustomerIdGet(uuid, init);
  });
  if (!checked.valid) return notFound();
  const res = checked.result;
  if (res.status !== 200) return fail(res.status);
  return res.data;
}

export async function getInstallationsOfCustomer(customerId: string) {
  const checked = await callWithUuid(customerId, async (uuid) => {
    const init = await authedInit();
    return listInstallationsApiV1InstallationsGet({ customer_id: uuid, limit: CHILD_LIMIT, offset: 0 }, init);
  });
  if (!checked.valid) return notFound();
  const res = checked.result;
  if (res.status !== 200) return fail(res.status);
  return res.data;
}

export async function getInstallation(id: string) {
  const checked = await callWithUuid(id, async (uuid) => {
    const init = await authedInit();
    return getInstallationApiV1InstallationsInstallationIdGet(uuid, init);
  });
  if (!checked.valid) return notFound();
  const res = checked.result;
  if (res.status !== 200) return fail(res.status);
  return res.data;
}

export async function getEquipmentOfInstallation(installationId: string) {
  const checked = await callWithUuid(installationId, async (uuid) => {
    const init = await authedInit();
    return listEquipmentApiV1EquipmentGet({ installation_id: uuid, limit: CHILD_LIMIT, offset: 0 }, init);
  });
  if (!checked.valid) return notFound();
  const res = checked.result;
  if (res.status !== 200) return fail(res.status);
  return res.data;
}

// «Mis OT» (V0). El filtro de estado de la API admite un solo valor, así que se pide cada estado
// por separado, de CHILD_LIMIT en CHILD_LIMIT, hasta MAX_PAGES_PER_STATUS páginas. Si un estado
// tiene más, `truncated` es true y la pantalla lo avisa: nunca se recorta en silencio.
// El filtro por técnico se hace aquí porque un gerente que también es técnico recibe de la API todas
// las OT de la empresa (solo V0; ver ADR 0008).
export const MAX_PAGES_PER_STATUS = 10;
export const MY_WORK_ORDER_STATUSES = ["assigned", "in_progress", "pending_approval"] as const;

// `total` es el de la última página recibida: exacto aunque la lista quede truncada.
async function listStatus(status: DashboardStatus, init: RequestInit) {
  const items: WorkOrderListItem[] = [];
  let total = 0;
  for (let pageIndex = 0; pageIndex < MAX_PAGES_PER_STATUS; pageIndex += 1) {
    const offset = pageIndex * CHILD_LIMIT;
    const res = await listWorkOrdersApiV1WorkOrdersGet({ status, limit: CHILD_LIMIT, offset }, init);
    if (res.status !== 200) return fail(res.status);
    items.push(...res.data.items);
    total = res.data.total;
    if (res.data.items.length === 0 || offset + res.data.items.length >= total) {
      return { items, total, truncated: false };
    }
  }
  return { items, total, truncated: true };
}

// Varios estados en paralelo con la misma sesión; el resultado va en el orden pedido.
async function listStatuses(statuses: readonly DashboardStatus[]) {
  const init = await authedInit();
  return Promise.all(statuses.map((status) => listStatus(status, init)));
}

export async function getMyWorkOrders(userId: string) {
  const results = await listStatuses(MY_WORK_ORDER_STATUSES);
  return {
    items: results.flatMap((r) => r.items).filter((item) => item.assigned_technician_id === userId),
    truncated: results.some((r) => r.truncated),
  };
}

// Dashboard del gerente: las OT abiertas de la empresa (sin finalizadas ni canceladas). Si falla
// cualquier estado, lanza: nunca se pintan ceros que no son ciertos. Las filas pueden repetirse si
// una OT cambia de estado entre peticiones; las quita buildDashboard.
export async function getDashboardWorkOrders(): Promise<DashboardData> {
  const results = await listStatuses(DASHBOARD_STATUSES);
  const totals = Object.fromEntries(
    DASHBOARD_STATUSES.map((status, index) => [status, results[index]!.total]),
  ) as DashboardData["totals"];
  return {
    items: results.flatMap((r) => r.items),
    totals,
    truncated: results.some((r) => r.truncated),
  };
}

// Listado de OT del gerente. La API filtra por un solo estado y no cuenta por grupos: los
// contadores salen del `total` de cada estado (una petición de una fila por cada uno). Si falla
// uno, lanza: nunca se pinta un contador falso.
export async function getWorkOrderTotals(filters: ApiFilters = {}): Promise<WorkOrderTotals> {
  const init = await authedInit();
  const entries = await Promise.all(
    ALL_STATUSES.map(async (status) => {
      const res = await listWorkOrdersApiV1WorkOrdersGet({ ...filters, status, limit: 1 }, init);
      if (res.status !== 200) return fail(res.status);
      return [status, res.data.total] as const;
    }),
  );
  return Object.fromEntries(entries) as WorkOrderTotals;
}

// Las filas de una página, tramo a tramo y en el orden pedido (ver pageSegments).
export async function getWorkOrderRows(
  segments: readonly PageSegment[],
  filters: ApiFilters = {},
): Promise<WorkOrderListItem[]> {
  const init = await authedInit();
  const pages = await Promise.all(
    segments.map(async (segment) => {
      const res = await listWorkOrdersApiV1WorkOrdersGet({ ...filters, ...segment }, init);
      if (res.status !== 200) return fail(res.status);
      return res.data.items;
    }),
  );
  return pages.flat();
}

// Nº de OT pendientes de aprobación (contador del menú del gerente; reutilizable en el dashboard).
// Una sola llamada con limit=1 y se lee `total`. Es un adorno: cualquier fallo (sesión, permisos,
// API caída, red, respuesta rara) devuelve null y no redirige ni lanza, para no tumbar la pantalla.
export async function getPendingApprovalCount(): Promise<number | null> {
  try {
    const init = await authedInit();
    const res = await listWorkOrdersApiV1WorkOrdersGet({ status: "pending_approval", limit: 1 }, init);
    if (res.status !== 200) return null;
    const total: unknown = res.data.total;
    return typeof total === "number" && Number.isInteger(total) && total >= 0 ? total : null;
  } catch {
    return null;
  }
}

// Técnicos activos de la empresa (solo gerente y admin). Si falla, la pantalla muestra el error
// habitual: no se sustituye por «Técnico no disponible».
export async function getTechnicians() {
  const init = await authedInit();
  const res = await listTechniciansApiV1TechniciansGet(init);
  if (res.status !== 200) return fail(res.status);
  return res.data;
}

export async function getWorkOrder(id: string) {
  const checked = await callWithUuid(id, async (uuid) => {
    const init = await authedInit();
    return getWorkOrderApiV1WorkOrdersWorkOrderIdGet(uuid, init);
  });
  if (!checked.valid) return notFound();
  const res = checked.result;
  if (res.status !== 200) return fail(res.status);
  return res.data;
}

// Checklist de la OT. null = la OT no tiene checklist (404 con código checklist_not_found); un 404
// de OT inexistente sigue siendo notFound. El código se mira en el cuerpo del error.
export async function getChecklist(id: string) {
  const checked = await callWithUuid(id, async (uuid) => {
    const init = await authedInit();
    return getChecklistApiV1WorkOrdersWorkOrderIdChecklistGet(uuid, init);
  });
  if (!checked.valid) return notFound();
  const res = checked.result;
  if (res.status === 404 && errorOf(res.data)?.code === "checklist_not_found") return null;
  if (res.status !== 200) return fail(res.status);
  return res.data;
}

// «Nueva OT» (S3-B parte 2). Variantes de lectura para la cascada de la URL: un 404 es «null»
// (se ignora el parámetro y se vuelve al paso anterior); 401, 403 y el resto siguen como siempre.
// Los ids ya llegan validados como UUID por resolveCascade.
export async function findCustomer(id: string) {
  const init = await authedInit();
  const res = await getCustomerApiV1CustomersCustomerIdGet(id, init);
  if (res.status === 404) return null;
  if (res.status !== 200) return fail(res.status);
  return res.data;
}

export async function findInstallationsOfCustomer(customerId: string) {
  const init = await authedInit();
  const res = await listInstallationsApiV1InstallationsGet(
    { customer_id: customerId, limit: CHILD_LIMIT, offset: 0 },
    init,
  );
  // El contrato no declara 404 en este listado; se tolera por si el servidor lo diera.
  const status: number = res.status;
  if (status === 404) return null;
  if (res.status !== 200) return fail(res.status);
  return res.data.items;
}

export async function findEquipmentOfInstallation(installationId: string) {
  const init = await authedInit();
  const res = await listEquipmentApiV1EquipmentGet(
    { installation_id: installationId, limit: CHILD_LIMIT, offset: 0 },
    init,
  );
  // El contrato no declara 404 en este listado; se tolera por si el servidor lo diera.
  const status: number = res.status;
  if (status === 404) return null;
  if (res.status !== 200) return fail(res.status);
  return res.data.items;
}

// Primer paso: hasta CHILD_LIMIT clientes. Si hay más, `truncated` es true y la pantalla lo avisa.
export async function getCustomersForNewWorkOrder() {
  const init = await authedInit();
  const res = await listCustomersApiV1CustomersGet({ limit: CHILD_LIMIT, offset: 0 }, init);
  if (res.status !== 200) return fail(res.status);
  return { items: res.data.items, truncated: res.data.total > res.data.items.length };
}

// Resumen de la firma de la OT. null = aún sin firmar (404 signature_not_found); un 404 de OT
// inexistente sigue siendo notFound.
export async function getSignature(id: string) {
  const checked = await callWithUuid(id, async (uuid) => {
    const init = await authedInit();
    return getSignatureApiV1WorkOrdersWorkOrderIdSignatureGet(uuid, init);
  });
  if (!checked.valid) return notFound();
  const res = checked.result;
  if (res.status === 404 && errorOf(res.data)?.code === "signature_not_found") return null;
  if (res.status !== 200) return fail(res.status);
  return res.data;
}

// Fotos de la OT (por hora de captura). Un 404 es una OT que no existe o no es del técnico.
export async function getPhotos(id: string) {
  const checked = await callWithUuid(id, async (uuid) => {
    const init = await authedInit();
    return listPhotosApiV1WorkOrdersWorkOrderIdPhotosGet(uuid, init);
  });
  if (!checked.valid) return notFound();
  const res = checked.result;
  if (res.status !== 200) return fail(res.status);
  return res.data;
}
