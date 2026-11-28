import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { catalogs, renderIntl } from "./helpers/intl";
import {
  NUMBERED_ID,
  OTHER_USER_ID,
  USER_ID,
  WO_NUMBER,
  makeDetail,
  makeEquipment,
  makeItem,
} from "./helpers/fixtures";
import { installCanvas } from "./helpers/canvas";

const nav = vi.hoisted(() => ({ pathname: "/technician" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined }),
  usePathname: () => nav.pathname,
}));

import ErrorPage from "@/app/(app)/technician/error";
import Loading from "@/app/(app)/technician/loading";
import { MyWorkOrdersList } from "@/components/technician/MyWorkOrdersList";
import { WorkOrderCard } from "@/components/technician/WorkOrderCard";
import { WorkOrderDetailView } from "@/components/technician/WorkOrderDetailView";

const es = catalogs.es;
const TODAY = "2026-11-13";

beforeEach(() => {
  installCanvas();
});

describe("WorkOrderCard", () => {
  test("cliente, instalación · población, equipo y estado; enlaza al detalle", () => {
    renderIntl(<WorkOrderCard workOrder={makeItem({ id: "abc" })} today={TODAY} />);
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/technician/work-orders/abc");
    expect(within(link).getByText("Hotel Mar")).toBeTruthy();
    expect(within(link).getByText("Hotel Mar Centro · Gijón")).toBeTruthy();
    expect(within(link).getByText(`${es.Equipment.typology.wall_split} · Daikin FTXM`)).toBeTruthy();
    expect(within(link).getByText(es.WorkOrders.status.assigned)).toBeTruthy();
  });

  test("solo 3–4 datos: no pinta motivo ni descripción, y la fecha es dd/mm/aaaa", () => {
    renderIntl(
      <WorkOrderCard
        today={TODAY}
        workOrder={makeItem({
          reason: "MOTIVO-X",
          description: "DESCRIPCION-X",
          scheduled_date: "2026-11-20",
        })}
      />,
    );
    const text = screen.getByRole("link").textContent ?? "";
    expect(text).not.toContain("MOTIVO-X");
    expect(text).not.toContain("DESCRIPCION-X");
    expect(screen.getByText("20/11/2026").className).toContain("tabular-nums");
  });

  test("muestra Hoy, Mañana, Ayer y dd/mm/aaaa dentro de un span", () => {
    const cases: Array<[string, string]> = [
      ["2026-11-13", es.Technician.dateLabels.today],
      ["2026-11-14", es.Technician.dateLabels.tomorrow],
      ["2026-11-12", es.Technician.dateLabels.yesterday],
      ["2026-11-25", "25/11/2026"],
    ];
    for (const [scheduled_date, label] of cases) {
      const view = renderIntl(<WorkOrderCard workOrder={makeItem({ scheduled_date })} today={TODAY} />);
      expect(screen.getByText(label).tagName).toBe("SPAN");
      view.unmount();
    }
  });

  test("la fecha sale en inglés", () => {
    renderIntl(
      <WorkOrderCard workOrder={makeItem({ scheduled_date: "2026-11-14" })} today={TODAY} />,
      "en",
    );
    expect(screen.getByText(catalogs.en.Technician.dateLabels.tomorrow)).toBeTruthy();
  });

  test("atrasada: muestra la fecha y «Atrasada»", () => {
    renderIntl(
      <WorkOrderCard workOrder={makeItem({ scheduled_date: "2026-11-12" })} today={TODAY} overdue />,
    );
    const link = screen.getByRole("link");
    expect(within(link).getByText(es.Technician.dateLabels.yesterday)).toBeTruthy();
    expect(within(link).getByText(es.Technician.overdueMark)).toBeTruthy();
  });

  test("sin fecha programada: no pinta fecha", () => {
    renderIntl(<WorkOrderCard workOrder={makeItem({ scheduled_date: null })} today={TODAY} />);
    const text = screen.getByRole("link").textContent ?? "";
    for (const label of Object.values(es.Technician.dateLabels)) expect(text).not.toContain(label);
    expect(text).not.toMatch(/\d\d\/\d\d/);
  });

  test("población null: sin separador ni «null»", () => {
    renderIntl(<WorkOrderCard workOrder={makeItem({ installation_city: null })} today={TODAY} />);
    expect(screen.getByText("Hotel Mar Centro")).toBeTruthy();
    expect(screen.getByRole("link").textContent).not.toContain("·  ");
    expect(screen.getByRole("link").textContent).not.toContain("null");
  });

  test("más de dos equipos: muestra dos y «+N»", () => {
    const equipment = [
      makeEquipment({ id: "e1", brand: "Uno", model: "A" }),
      makeEquipment({ id: "e2", brand: "Dos", model: "B" }),
      makeEquipment({ id: "e3", brand: "Tres", model: "C" }),
      makeEquipment({ id: "e4", brand: "Cuatro", model: "D" }),
      makeEquipment({ id: "e5", brand: "Cinco", model: "E" }),
    ];
    renderIntl(<WorkOrderCard workOrder={makeItem({ equipment })} today={TODAY} />);
    const text = screen.getByRole("link").textContent ?? "";
    expect(text).toContain("Uno A");
    expect(text).toContain("Dos B");
    expect(text).not.toContain("Tres");
    expect(screen.getByText("+3")).toBeTruthy();
  });

  test("dos equipos: sin «+N»", () => {
    const equipment = [makeEquipment({ id: "e1" }), makeEquipment({ id: "e2", typology: "cassette" })];
    renderIntl(<WorkOrderCard workOrder={makeItem({ equipment })} today={TODAY} />);
    expect(screen.queryByText(/^\+\d/)).toBeNull();
    expect(screen.getByText(new RegExp(es.Equipment.typology.cassette))).toBeTruthy();
  });

  test("equipo sin marca ni modelo: solo la tipología; sin equipos no rompe", () => {
    const { unmount } = renderIntl(
      <WorkOrderCard workOrder={makeItem({ equipment: [makeEquipment({ brand: null, model: null })] })} today={TODAY} />,
    );
    expect(screen.getByText(es.Equipment.typology.wall_split)).toBeTruthy();
    unmount();
    renderIntl(<WorkOrderCard workOrder={makeItem({ equipment: [] })} today={TODAY} />);
    expect(screen.getByText("Hotel Mar")).toBeTruthy();
  });

  test("etiqueta de estado en inglés", () => {
    renderIntl(<WorkOrderCard workOrder={makeItem({ status: "in_progress" })} today={TODAY} />, "en");
    expect(screen.getByText(catalogs.en.WorkOrders.status.in_progress)).toBeTruthy();
  });

  test("la tarjeta de pendiente de aprobación también enlaza (solo lectura)", () => {
    renderIntl(<WorkOrderCard workOrder={makeItem({ id: "pa", status: "pending_approval" })} today={TODAY} />);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/technician/work-orders/pa");
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("número de OT en la app del técnico", () => {
  test("catálogos: la sigla es «OT {number}» en los dos idiomas", () => {
    expect((es.WorkOrders as Record<string, unknown>).number).toBe("OT {number}");
    expect((catalogs.en.WorkOrders as Record<string, unknown>).number).toBe("OT {number}");
    // Ningún texto visible usa la sigla «WO»; los nombres completos siguen traducidos.
    for (const catalog of [es, catalogs.en]) expect(JSON.stringify(catalog)).not.toMatch(/\bWO\b/);
    expect(catalogs.en.WorkOrders.manager.title).toBe("Work orders");
    expect(catalogs.en.WorkOrders.manager.newWorkOrder).toBe("New work order");
  });

  test.each([
    ["es", "OT"],
    ["en", "OT"],
  ] as const)("tarjeta (%s): arriba, 14 px, ink-muted y cifras tabulares", (locale, prefix) => {
    renderIntl(<WorkOrderCard workOrder={makeItem({ id: NUMBERED_ID })} today={TODAY} />, locale);
    const link = screen.getByRole("link");
    const number = within(link).getByText(`${prefix} ${WO_NUMBER}`);
    expect(link.firstElementChild).toBe(number);
    for (const token of ["text-body-sm", "text-ink-muted", "tabular-nums"]) {
      expect(number.classList.contains(token), token).toBe(true);
    }
  });

  test("las tarjetas por fecha y las pendientes de aprobación lo muestran", () => {
    renderIntl(
      <MyWorkOrdersList
        today={TODAY}
        groups={[{ key: "today", items: [makeItem({ id: NUMBERED_ID })] }]}
        pendingApproval={{
          items: [makeItem({ id: "0a1b2c3d-0000-4000-8000-000000000000", status: "pending_approval" })],
          page: 1,
          pageCount: 1,
        }}
        truncated={false}
      />,
    );
    expect(screen.getByRole("link", { name: new RegExp(`OT ${WO_NUMBER}`) })).toBeTruthy();
    expect(screen.getByRole("link", { name: /OT 0A1B2C3D/ })).toBeTruthy();
  });

  test.each(["assigned", "pending_approval", "completed"] as const)(
    "detalle (%s): una vez, bajo el título y fuera del h1",
    (status) => {
      renderIntl(
        <WorkOrderDetailView
          workOrder={makeDetail({ id: NUMBERED_ID, status })}
          userId={USER_ID}
          checklist={null}
        />,
      );
      const heading = screen.getByRole("heading", { level: 1 });
      expect(heading.textContent).toBe("Hotel Mar");
      const numbers = screen.getAllByText(`OT ${WO_NUMBER}`);
      expect(numbers).toHaveLength(1);
      expect(heading.compareDocumentPosition(numbers[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      const chip = screen.getAllByText(es.WorkOrders.status[status])[0]!;
      expect(numbers[0]!.compareDocumentPosition(chip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    },
  );
});

describe("MyWorkOrdersList", () => {
  const emptyPending = { items: [], page: 1, pageCount: 1 };

  test("vacío: texto amable y sin encabezados de grupo", () => {
    renderIntl(<MyWorkOrdersList today={TODAY} groups={[]} pendingApproval={emptyPending} truncated={false} />);
    expect(screen.getByText(es.Technician.empty)).toBeTruthy();
    expect(screen.queryAllByRole("heading", { level: 2 })).toHaveLength(0);
    expect(screen.queryByRole("status")).toBeNull();
  });

  test("grupos en orden con sus tarjetas", () => {
    renderIntl(
      <MyWorkOrdersList
        today={TODAY}
        groups={[
          { key: "today", items: [makeItem({ id: "b" }), makeItem({ id: "c" })] },
          { key: "overdue", items: [makeItem({ id: "a" })] },
          { key: "undated", items: [makeItem({ id: "d" })] },
        ]}
        pendingApproval={emptyPending}
        truncated={false}
      />,
    );
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      es.Technician.groups.today,
      es.Technician.groups.overdue,
      es.Technician.groups.undated,
    ]);
    expect(screen.getAllByRole("link")).toHaveLength(4);
    expect(screen.queryByText(es.Technician.empty)).toBeNull();
  });

  test("las atrasadas llevan la marca «Atrasada» con texto; el resto no", () => {
    renderIntl(
      <MyWorkOrdersList
        today={TODAY}
        groups={[
          { key: "today", items: [makeItem({ id: "t" })] },
          { key: "overdue", items: [makeItem({ id: "o1" }), makeItem({ id: "o2" })] },
          { key: "upcoming", items: [makeItem({ id: "u" })] },
        ]}
        pendingApproval={emptyPending}
        truncated={false}
      />,
    );
    const mark = es.Technician.overdueMark;
    expect(mark).toBe("Atrasada");
    expect(screen.getAllByText(mark)).toHaveLength(2);
    for (const link of screen.getAllByRole("link")) {
      const isOverdue = /\/(o1|o2)$/.test(link.getAttribute("href") ?? "");
      expect(within(link).queryByText(mark) !== null).toBe(isOverdue);
    }
  });

  test("la marca de atrasada también sale en inglés", () => {
    renderIntl(
      <MyWorkOrdersList
        today={TODAY}
        groups={[{ key: "overdue", items: [makeItem({ id: "o" })] }]}
        pendingApproval={emptyPending}
        truncated={false}
      />,
      "en",
    );
    expect(within(screen.getByRole("link")).getByText(catalogs.en.Technician.overdueMark)).toBeTruthy();
  });

  test("Pendiente de aprobación va aparte, después de los grupos, y paginada", () => {
    renderIntl(
      <MyWorkOrdersList
        today={TODAY}
        groups={[{ key: "today", items: [makeItem({ id: "g1", customer_name: "Cliente Hoy" })] }]}
        pendingApproval={{
          items: [makeItem({ id: "p1", status: "pending_approval", customer_name: "Cliente Pendiente" })],
          page: 2,
          pageCount: 3,
        }}
        truncated={false}
      />,
    );
    const today = screen.getByRole("heading", { name: es.Technician.groups.today });
    const pending = screen.getByRole("heading", { name: es.Technician.pendingApproval.title });
    expect(today.compareDocumentPosition(pending) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Cliente Pendiente")).toBeTruthy();

    const pager = screen.getByRole("navigation", { name: es.Pagination.label });
    expect(within(pager).getByText("Página 2 de 3")).toBeTruthy();
    expect(within(pager).getByRole("link", { name: es.Pagination.previous }).getAttribute("href")).toBe(
      "/technician",
    );
    expect(within(pager).getByRole("link", { name: es.Pagination.next }).getAttribute("href")).toBe(
      "/technician?page=3",
    );
  });

  test("solo pendientes de aprobación: no sale el texto de vacío", () => {
    renderIntl(
      <MyWorkOrdersList
        today={TODAY}
        groups={[]}
        pendingApproval={{ items: [makeItem({ id: "p1", status: "pending_approval" })], page: 1, pageCount: 1 }}
        truncated={false}
      />,
    );
    expect(screen.queryByText(es.Technician.empty)).toBeNull();
    expect(screen.queryByRole("navigation", { name: es.Pagination.label })).toBeNull();
  });

  test("truncated: muestra el aviso; sin truncated no", () => {
    const { unmount } = renderIntl(
      <MyWorkOrdersList today={TODAY} groups={[]} pendingApproval={emptyPending} truncated={true} />,
    );
    expect(screen.getByRole("status").textContent).toContain(es.Technician.truncated);
    unmount();
    renderIntl(<MyWorkOrdersList today={TODAY} groups={[]} pendingApproval={emptyPending} truncated={false} />);
    expect(screen.queryByText(es.Technician.truncated)).toBeNull();
  });

  test("el aviso de truncado también sale en inglés", () => {
    renderIntl(<MyWorkOrdersList today={TODAY} groups={[]} pendingApproval={emptyPending} truncated={true} />, "en");
    expect(screen.getByRole("status").textContent).toContain(catalogs.en.Technician.truncated);
  });
});

describe("loading y error de la ruta", () => {
  test("loading con texto de catálogo y role status", () => {
    renderIntl(<Loading />);
    expect(screen.getByRole("status").textContent).toContain(es.Technician.loading);
  });

  test("error: Reintentar llama a reset y no se muestran trazas", async () => {
    const reset = vi.fn();
    const error = Object.assign(new Error("TRAZA-INTERNA api_error_500"), { digest: "d1" });
    renderIntl(<ErrorPage error={error} reset={reset} />);
    expect(document.body.textContent).not.toContain("TRAZA-INTERNA");
    expect(document.body.textContent).not.toContain("api_error_500");
    await userEvent.click(screen.getByRole("button", { name: es.ErrorPage.retry }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});

describe("WorkOrderDetailView", () => {
  test("muestra todos los datos del alcance", () => {
    renderIntl(<WorkOrderDetailView workOrder={makeDetail()} userId={USER_ID} />);
    const text = document.body.textContent ?? "";
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Hotel Mar");
    expect(text).toContain("Hotel Mar Centro");
    expect(screen.getByText("Calle Mayor 1, 33201 Gijón")).toBeTruthy();
    expect(text).toContain(es.Equipment.typology.wall_split);
    expect(text).toContain("Daikin");
    expect(text).toContain("FTXM");
    expect(text).toContain("Sala 1");
    expect(text).toContain(es.WorkOrders.type.preventive);
    expect(text).toContain("14/07/2026");
    expect(text).toContain(es.WorkOrders.no);
    expect(text).toContain("Revisión anual");
    expect(text).toContain("Limpiar filtros y revisar drenaje");
    expect(text).toContain(es.WorkOrders.status.assigned);
  });

  test("refrigerante sí y fecha dd/mm/aaaa también en inglés", () => {
    renderIntl(
      <WorkOrderDetailView workOrder={makeDetail({ involves_refrigerant: true })} userId={USER_ID} />,
      "en",
    );
    const text = document.body.textContent ?? "";
    expect(text).toContain(catalogs.en.WorkOrders.yes);
    expect(text).toContain("14/07/2026");
  });

  test("sin fecha, motivo ni descripción: «Sin indicar»", () => {
    renderIntl(
      <WorkOrderDetailView
        workOrder={makeDetail({ scheduled_date: null, reason: null, description: null })}
        userId={USER_ID}
      />,
    );
    expect(screen.getAllByText(es.Common.notProvided).length).toBeGreaterThanOrEqual(3);
  });

  test("no pinta NIF, contactos, notas de acceso ni número de serie aunque llegaran", () => {
    const leaky = {
      ...makeDetail({ equipment: [{ ...makeEquipment(), serial_number: "SN-SECRETO-1" } as never] }),
      tax_id: "B12345678",
      contact_name: "CONTACTO-SECRETO",
      contact_phone: "600000000",
      contact_email: "secreto@cliente.test",
      access_notes: "NOTAS-ACCESO-SECRETAS",
      installation: {
        ...makeDetail().installation,
        access_notes: "NOTAS-ACCESO-SECRETAS",
        contact_phone: "600000000",
      },
    };
    renderIntl(<WorkOrderDetailView workOrder={leaky} userId={USER_ID} />);
    const text = document.body.textContent ?? "";
    for (const secret of [
      "B12345678",
      "CONTACTO-SECRETO",
      "600000000",
      "secreto@cliente.test",
      "NOTAS-ACCESO-SECRETAS",
      "SN-SECRETO-1",
    ]) {
      expect(text).not.toContain(secret);
    }
    for (const label of [es.Customers.fields.tax_id, es.Equipment.fields.serial_number, es.Installations.fields.access_notes]) {
      expect(text).not.toContain(label);
    }
  });

  test("«Iniciar intervención» solo si está asignada y es mía", () => {
    const name = es.WorkOrders.start.label;
    const { unmount } = renderIntl(<WorkOrderDetailView workOrder={makeDetail()} userId={USER_ID} />);
    expect(screen.getByRole("button", { name })).toBeTruthy();
    unmount();

    const hidden = [
      makeDetail({ assigned_technician_id: OTHER_USER_ID }),
      makeDetail({ status: "pending" }),
      makeDetail({ status: "in_progress" }),
      makeDetail({ status: "pending_approval" }),
      makeDetail({ status: "completed" }),
      makeDetail({ status: "cancelled" }),
    ];
    for (const workOrder of hidden) {
      const view = renderIntl(<WorkOrderDetailView workOrder={workOrder} userId={USER_ID} />);
      expect(screen.queryByRole("button", { name }), workOrder.status).toBeNull();
      view.unmount();
    }
  });

  test("enlace para volver a Mis OT", () => {
    renderIntl(<WorkOrderDetailView workOrder={makeDetail()} userId={USER_ID} />);
    const back = screen.getByRole("link", { name: es.Technician.nav.myWorkOrders });
    expect(back.getAttribute("href")).toBe("/technician");
  });
});
