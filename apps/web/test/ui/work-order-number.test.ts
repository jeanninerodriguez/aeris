import { describe, expect, test } from "vitest";
import { reportFileName } from "@/lib/report-download";
import { workOrderNumber } from "@/lib/work-order-number";
import { NUMBERED_ID, WO_NUMBER } from "./helpers/fixtures";

// El mismo formato que imprime el PDF: report_number() de apps/api/src/aeris/reports/model.py
// (`work_order_id.hex[:8].upper()`).
describe("workOrderNumber", () => {
  test("los 8 primeros caracteres hexadecimales del id, en mayúsculas", () => {
    expect(workOrderNumber(NUMBERED_ID)).toBe(WO_NUMBER);
    expect(WO_NUMBER).toBe("391E5EC9");
  });

  test("con el id ya en mayúsculas da el mismo número", () => {
    expect(workOrderNumber(NUMBERED_ID.toUpperCase())).toBe(WO_NUMBER);
  });

  test("conserva los ceros iniciales: siempre 8 caracteres", () => {
    expect(workOrderNumber("000abcde-0000-4000-8000-000000000000")).toBe("000ABCDE");
  });

  test("el nombre de reserva del informe usa el mismo número", () => {
    expect(reportFileName(null, NUMBERED_ID)).toBe(`informe-${workOrderNumber(NUMBERED_ID)}.pdf`);
  });
});
