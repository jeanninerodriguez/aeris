"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { db, saveWorkOrder, type LogEntry } from "@/lib/db";
import { runSync, startAutoSync } from "@/lib/sync";

interface Panel {
  persisted: string;
  usage: string;
  quota: string;
  pending: number;
  workOrders: number;
  nextRetry: string;
}

const mb = (n?: number) => (n === undefined ? "?" : (n / 1024 / 1024).toFixed(1) + " MB");

export default function Home() {
  const [online, setOnline] = useState(true);
  const [panel, setPanel] = useState<Panel>({
    persisted: "…", usage: "…", quota: "…", pending: 0, workOrders: 0, nextRetry: "",
  });
  const [events, setEvents] = useState<LogEntry[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [customer, setCustomer] = useState("Cliente ficticio S.L.");
  const [description, setDescription] = useState("Revisión de split de prueba");
  const [failMode, setFailMode] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const persistRef = useRef("…");

  const refresh = useCallback(async () => {
    const est = (await navigator.storage?.estimate?.()) ?? {};
    const first = await db.outbox.orderBy("order").first();
    setPanel({
      persisted: persistRef.current,
      usage: mb(est.usage),
      quota: mb(est.quota),
      pending: await db.outbox.count(),
      workOrders: await db.work_orders.count(),
      nextRetry: first?.attempts
        ? `intentos ${first.attempts}, último error: ${first.lastError}`
        : "",
    });
    setEvents(await db.events.orderBy("id").reverse().limit(40).toArray());
    setOnline(navigator.onLine);
  }, []);

  const loadFailMode = useCallback(async () => {
    try {
      const r = await fetch("/api/sync", { cache: "no-store" });
      setFailMode(((await r.json()) as { failMode: boolean }).failMode);
    } catch {
      setFailMode(null);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (navigator.storage?.persist) {
        const was = await navigator.storage.persisted?.();
        const granted = await navigator.storage.persist();
        persistRef.current = granted
          ? was ? "concedido (ya estaba)" : "concedido"
          : "NO concedido";
      } else {
        persistRef.current = "no disponible";
      }
      if (alive) void refresh();
    })();
    const onChange = () => void refresh();
    window.addEventListener("aeris-change", onChange);
    window.addEventListener("online", onChange);
    window.addEventListener("offline", onChange);
    const stop = startAutoSync();
    const iv = setInterval(onChange, 3000);
    void loadFailMode();
    void refresh();
    return () => {
      alive = false;
      stop();
      clearInterval(iv);
      window.removeEventListener("aeris-change", onChange);
      window.removeEventListener("online", onChange);
      window.removeEventListener("offline", onChange);
    };
  }, [refresh, loadFailMode]);

  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  async function onSave() {
    setBusy(true);
    try {
      await saveWorkOrder(customer.trim(), description.trim(), files);
      setFiles([]);
    } finally {
      setBusy(false);
      void refresh();
    }
  }

  async function toggleFail() {
    try {
      const r = await fetch("/api/sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ failMode: !failMode }),
      });
      setFailMode(((await r.json()) as { failMode: boolean }).failMode);
    } catch {
      setFailMode(null);
    }
  }

  return (
    <main>
      <h1>Aeris · prototipo offline (datos ficticios)</h1>

      <section aria-labelledby="h-ot">
        <h2 id="h-ot">Nueva OT ficticia</h2>
        <label htmlFor="customer">Cliente</label>
        <input id="customer" type="text" value={customer}
          onChange={(e) => setCustomer(e.target.value)} />
        <label htmlFor="desc">Descripción</label>
        <textarea id="desc" rows={2} value={description}
          onChange={(e) => setDescription(e.target.value)} />
        <label htmlFor="photo">Añadir foto ({files.length} añadida/s)</label>
        <input id="photo" type="file" accept="image/*" capture="environment"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) setFiles((prev) => [...prev, f]);
            e.target.value = "";
          }} />
        <div className="thumbs">
          {previews.map((u, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={u} src={u} alt={`Foto ${i + 1}`} />
          ))}
        </div>
        <button type="button" onClick={onSave} disabled={busy || !customer.trim()}>
          Guardar OT en el móvil
        </button>
        {files.length > 0 && (
          <button type="button" className="secondary" onClick={() => setFiles([])}>
            Quitar fotos
          </button>
        )}
      </section>

      <section aria-labelledby="h-st">
        <h2 id="h-st">Estado</h2>
        <dl>
          <dt>Red</dt>
          <dd className={online ? "ok" : "bad"}>{online ? "Con conexión" : "Sin conexión"}</dd>
          <dt>persist()</dt>
          <dd>{panel.persisted}</dd>
          <dt>Almacenamiento</dt>
          <dd>{panel.usage} usados de {panel.quota}</dd>
          <dt>OT guardadas</dt>
          <dd>{panel.workOrders}</dd>
          <dt>Pendientes</dt>
          <dd className={panel.pending ? "bad" : "ok"}>{panel.pending}</dd>
          {panel.nextRetry && (<><dt>Cola</dt><dd>{panel.nextRetry}</dd></>)}
          <dt>Modo de fallo del servidor</dt>
          <dd>{failMode === null ? "sin dato (sin red)" : failMode ? "ACTIVADO" : "apagado"}</dd>
        </dl>
        <button type="button" onClick={() => void runSync("botón")}>Sincronizar ahora</button>
        <button type="button" className="secondary" onClick={toggleFail}>
          {failMode ? "Apagar modo de fallo" : "Activar modo de fallo"}
        </button>
        <a className="btn secondary" href="/received">Ver lo recibido</a>
      </section>

      <section aria-labelledby="h-log">
        <h2 id="h-log">Registro de eventos</h2>
        <ol className="log" reversed>
          {events.map((e) => (
            <li key={e.id}>{new Date(e.at).toLocaleTimeString("es-ES")} · {e.msg}</li>
          ))}
        </ol>
      </section>
    </main>
  );
}
