"use client";

import { useCallback, useEffect, useState } from "react";

interface Received {
  op_id: string;
  type: string;
  payload: Record<string, unknown>;
  receivedAt: string;
  answered: number;
  duplicateHits: number;
}

export default function ReceivedPage() {
  const [ops, setOps] = useState<Received[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/sync", { cache: "no-store" });
      setOps(((await r.json()) as { ops: Received[] }).ops);
      setError("");
    } catch {
      setError("No se puede leer el servidor (¿sin conexión?).");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function clear() {
    if (!confirm("¿Vaciar lo recibido en el servidor simulado?")) return;
    await fetch("/api/sync", { method: "DELETE" });
    void load();
  }

  const dups = ops.reduce((n, o) => n + o.duplicateHits, 0);

  return (
    <main>
      <h1>Recibido por el servidor simulado</h1>
      <p>
        <a className="btn secondary" href="/">Volver</a>
        <button type="button" onClick={() => void load()}>Actualizar</button>
        <button type="button" className="danger" onClick={clear}>Vaciar .data</button>
      </p>
      {error && <p className="bad">{error}</p>}
      <p>
        Operaciones únicas: <strong>{ops.length}</strong> · Duplicados descartados:{" "}
        <strong>{dups}</strong>
      </p>
      <table>
        <thead>
          <tr><th>Tipo</th><th>op_id</th><th>Detalle</th><th>Resp.</th><th>Dup.</th></tr>
        </thead>
        <tbody>
          {ops.map((o) => (
            <tr key={o.op_id}>
              <td>{o.type}</td>
              <td>{o.op_id.slice(0, 8)}</td>
              <td>
                OT {String(o.payload.wo_id ?? "").slice(0, 8)}
                {o.type === "add_photo" &&
                  ` · ${String(o.payload.sha256 ?? "").slice(0, 10)}… · ${o.payload.size} B`}
                {o.type === "create_wo" && ` · ${String(o.payload.customer ?? "")}`}
              </td>
              <td>{o.answered}</td>
              <td>{o.duplicateHits}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
