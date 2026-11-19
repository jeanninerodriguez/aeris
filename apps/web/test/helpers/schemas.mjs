// Réplicas de los esquemas generados en @aeris/api-client/zod (Node no puede importar ese paquete
// porque sus archivos generados no llevan extensión). Si cambia la API, cambia el esquema generado:
// actualiza aquí las mismas reglas.
import { z } from "zod";

const optionalText = z.union([z.string(), z.null()]).optional();

export const customerSchema = z.object({
  contact_email: optionalText,
  contact_name: optionalText,
  contact_phone: optionalText,
  name: z.string().min(1),
  report_language: z.enum(["es", "en"]),
  tax_id: optionalText,
  type: z.enum(["company", "individual"]),
});

export const installationSchema = z.object({
  access_notes: optionalText,
  address_line: z.string().min(1),
  building_use: z.enum(["residential", "commercial", "industrial", "other"]),
  city: optionalText,
  contact_name: optionalText,
  contact_phone: optionalText,
  contract_text: optionalText,
  customer_id: z.uuid(),
  name: z.string().min(1),
  postal_code: optionalText,
  province: optionalText,
});

export const equipmentSchema = z.object({
  brand: optionalText,
  installation_id: z.uuid(),
  location: optionalText,
  model: optionalText,
  periodicity_months: z.int().gt(0).max(1200).default(6),
  serial_number: optionalText,
  typology: z.enum([
    "wall_split",
    "cassette",
    "ducted",
    "multisplit_vrv",
    "fancoil",
    "chiller",
    "ahu",
    "rooftop",
    "other",
  ]),
});

export const UUID = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d";

export const workOrderSchema = z.object({
  criticality: z.union([z.enum(["low", "medium", "high"]), z.null()]).optional(),
  description: optionalText,
  equipment_ids: z.array(z.uuid()).min(1).max(50),
  has_checklist: z.boolean(),
  installation_id: z.uuid(),
  involves_refrigerant: z.boolean(),
  reason: optionalText,
  type: z.enum(["preventive", "corrective", "installation"]),
});

export const assignSchema = z.object({
  scheduled_date: z.iso.date(),
  technician_id: z.uuid(),
});

// Réplica de SaveChecklistApiV1WorkOrdersWorkOrderIdChecklistPutBody (checklists.zod.ts).
export const checklistSaveSchema = z.object({
  air_speed_ms: z.union([z.number().min(0).max(100), z.null()]).optional(),
  answers: z
    .array(
      z.object({
        item_code: z.string().min(1).max(100),
        observation: z.union([z.string().max(2000), z.null()]).optional(),
        result: z.enum(["ok", "incident", "na"]),
      }),
    )
    .max(50)
    .default([]),
  return_air_temp_c: z.union([z.number().min(-100).max(100), z.null()]).optional(),
  supply_air_temp_c: z.union([z.number().min(-100).max(100), z.null()]).optional(),
});
