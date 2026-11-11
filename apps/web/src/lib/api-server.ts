import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import {
  getCustomerApiV1CustomersCustomerIdGet,
  getInstallationApiV1InstallationsInstallationIdGet,
  listCustomersApiV1CustomersGet,
  listEquipmentApiV1EquipmentGet,
  listInstallationsApiV1InstallationsGet,
} from "@aeris/api-client/fetch";
import { LOGIN_PATH } from "./access";
import { actionForStatus, callWithUuid, requestInit } from "./api-request";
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

export async function getCustomerPage(page: number) {
  const init = await authedInit();
  const res = await listCustomersApiV1CustomersGet(
    { limit: PAGE_SIZE, offset: offsetFor(page) },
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
