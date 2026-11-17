import { isUuid } from "./api-request.ts";

// Cascada cliente → instalación → equipos de «Nueva OT», guiada por la URL. Todo lo que venga de
// ?customer= o ?installation= se trata como no fiable: lo que no sea UUID, o la API dé por
// inexistente (otra empresa o borrado), o no sea de ese cliente, se ignora y se vuelve al paso
// anterior. Sin errores y sin revelar nada. Los datos los trae quien llama (`loaders`).

export type CascadeParams = {
  customer?: string | string[] | undefined;
  installation?: string | string[] | undefined;
};

// Cada loader devuelve null si la API respondió 404; cualquier otro fallo lo lanza.
export type CascadeLoaders<C, I extends { id: string }, E> = {
  loadCustomer: (id: string) => Promise<C | null>;
  loadInstallations: (customerId: string) => Promise<I[] | null>;
  loadEquipment: (installationId: string) => Promise<E[] | null>;
};

export type Cascade<C, I extends { id: string }, E> = {
  customer: C | null;
  installations: I[];
  installation: I | null;
  equipment: E[];
};

export async function resolveCascade<C, I extends { id: string }, E>(
  params: CascadeParams,
  loaders: CascadeLoaders<C, I, E>,
): Promise<Cascade<C, I, E>> {
  const empty: Cascade<C, I, E> = { customer: null, installations: [], installation: null, equipment: [] };

  const customerId = params.customer;
  if (!isUuid(customerId)) return empty;
  const customer = await loaders.loadCustomer(customerId);
  if (customer === null) return empty;
  const installations = await loaders.loadInstallations(customerId);
  if (installations === null) return empty;

  const atCustomer: Cascade<C, I, E> = { customer, installations, installation: null, equipment: [] };
  const installationId = params.installation;
  if (!isUuid(installationId)) return atCustomer;
  // Solo cuentan las instalaciones de ESE cliente: es lo que impide usar una de otro.
  const installation = installations.find((candidate) => candidate.id === installationId);
  if (!installation) return atCustomer;
  const equipment = await loaders.loadEquipment(installationId);
  if (equipment === null) return atCustomer;
  return { customer, installations, installation, equipment };
}
