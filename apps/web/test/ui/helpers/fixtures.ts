import type {
  ChecklistOut,
  EquipmentSummary,
  MeResponse,
  PhotoOut,
  WorkOrderDetail,
  WorkOrderListItem,
} from "@aeris/api-client/model";

export const USER_ID = "11111111-1111-4111-8111-111111111111";
export const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
export const TENANT_ID = "33333333-3333-4333-8333-333333333333";
export const WO_ID = "44444444-4444-4444-8444-444444444444";
// Id con un número de OT reconocible: sus 8 primeros caracteres, en mayúsculas.
export const NUMBERED_ID = "391e5ec9-0000-4000-8000-000000000000";
export const WO_NUMBER = "391E5EC9";

export function makeEquipment(over: Partial<EquipmentSummary> = {}): EquipmentSummary {
  return {
    id: "55555555-5555-4555-8555-555555555555",
    typology: "wall_split",
    brand: "Daikin",
    model: "FTXM",
    location: "Sala 1",
    ...over,
  };
}

export function makeItem(over: Partial<WorkOrderListItem> = {}): WorkOrderListItem {
  return {
    id: "wo-1",
    status: "assigned",
    type: "preventive",
    criticality: "medium",
    assigned_technician_id: USER_ID,
    assigned_at: null,
    started_at: null,
    submitted_at: null,
    closed_at: null,
    created_at: "2026-07-01T08:00:00Z",
    updated_at: "2026-07-01T08:00:00Z",
    created_by: OTHER_USER_ID,
    customer_name: "Hotel Mar",
    installation_id: "66666666-6666-4666-8666-666666666666",
    installation_name: "Hotel Mar Centro",
    installation_city: "Gijón",
    equipment: [makeEquipment()],
    has_checklist: false,
    involves_refrigerant: false,
    reason: null,
    description: null,
    scheduled_date: null,
    unlocked_blocks: [],
    ...over,
  };
}

export function makeDetail(over: Partial<WorkOrderDetail> = {}): WorkOrderDetail {
  return {
    ...makeItem(),
    has_report: false,
    id: WO_ID,
    installation: {
      id: "66666666-6666-4666-8666-666666666666",
      name: "Hotel Mar Centro",
      address_line: "Calle Mayor 1",
      postal_code: "33201",
      city: "Gijón",
    },
    reason: "Revisión anual",
    description: "Limpiar filtros y revisar drenaje",
    scheduled_date: "2026-07-14",
    ...over,
  };
}

export function makeSession(roles: MeResponse["roles"]): MeResponse {
  return {
    roles,
    tenant: { id: TENANT_ID, name: "Climas Norte" },
    user: { id: USER_ID, language: "es", name: "Ana Técnica" },
  };
}

export function makeChecklist(over: Partial<ChecklistOut> = {}): ChecklistOut {
  return {
    template_code: "wall_split",
    template_version: 1,
    supply_air_temp_c: null,
    return_air_temp_c: null,
    air_speed_ms: null,
    items: [
      {
        code: "filters",
        label: { es: "Filtros limpios", en: "Filters clean" },
        required: true,
        response_type: "ok_incidencia",
        result: null,
        observation: null,
      },
      {
        code: "pump",
        label: { es: "Bomba de condensados", en: "Condensate pump" },
        required: true,
        response_type: "ok_incidencia_na",
        result: null,
        observation: null,
      },
      {
        code: "coil",
        label: { es: "Batería limpia", en: "Coil clean" },
        required: true,
        response_type: "ok_incidencia",
        result: null,
        observation: null,
      },
    ],
    ...over,
  };
}

const PHOTO_ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export function makePhoto(n: number, over: Partial<PhotoOut> = {}): PhotoOut {
  return {
    id: PHOTO_ID(n),
    captured_at: "2026-11-24T09:00:00Z",
    captured_at_source: "device",
    uploaded_at: "2026-11-24T09:00:05Z",
    sha256: "a".repeat(64),
    size_bytes: 120_000,
    width: 1600,
    height: 1200,
    ...over,
  };
}

export const makePhotos = (count: number): PhotoOut[] =>
  Array.from({ length: count }, (_, i) => makePhoto(i + 1));
