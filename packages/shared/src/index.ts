export type DocumentStatus = "queued" | "processing" | "ready" | "failed" | "superseded" | "deleting";

export interface ApiHealth {
  status: "ok";
  service: "doclens-api";
}
